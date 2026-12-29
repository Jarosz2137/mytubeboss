// Prefer verified synced lyrics; plain results are only a short-lived fallback.
import { CapacitorHttp } from './http';
import * as yt from './yt.js';

const cache = new Map(), inflight = new Map();
const clean = s => String(s || '').replace(/\s*[([].*?(feat|ft\.|official|video|audio|remaster|lyric|prod)[^)\]]*[)\]]/gi, '').trim();
const key = s => clean(s).normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
function parseLrc(lrc) {
  const offset = Number((lrc || '').match(/\[offset:([+-]?\d+)\]/i)?.[1] || 0)/1000;
  const out = [];
  for (const line of (lrc || '').split('\n')) {
    const stamps = [...line.matchAll(/\[(\d+):(\d+(?:\.\d+)?)\]/g)];
    const text = line.replace(/\[[^\]]*\]/g,'').trim();
    for (const t of stamps) out.push({t:Math.max(0,Number(t[1])*60+Number(t[2])+offset),text});
  }
  return out.sort((a,b)=>a.t-b.t);
}
async function request(path, params) {
  const r = await CapacitorHttp.get({url:'https://lrclib.net/api/'+path+'?'+new URLSearchParams(params), headers:{'User-Agent':'MyTubeBoss/1.0'}, responseType:'json', connectTimeout:5000,readTimeout:5000});
  if(r.status>=400)return null;
  return typeof r.data==='string'?JSON.parse(r.data||'null'):r.data;
}
// YouTube Music ends its lines with \r\n; a stray \r is drawn as an empty line of its own.
export const plainLines = text => String(text||'').replace(/\r\n?/g,'\n').trim().replace(/\n{3,}/g,'\n\n').split('\n').map(l=>({text:l.trim()}));
function result(d) {
  const lines=parseLrc(d?.syncedLyrics);
  if(lines.length && lines.some(l=>l.text))return {synced:true,lines,source:'LRCLIB'};
  if(d?.plainLyrics)return {synced:false,lines:plainLines(d.plainLyrics),source:'LRCLIB'};
  return null;
}
export function getLyrics(track) {
  if(!track)return Promise.resolve(null);
  const id=track.id, hit=cache.get(id);
  if(hit && hit.until>Date.now())return Promise.resolve(hit.value);
  if(inflight.has(id))return inflight.get(id);
  const job=fetchLyrics(track).then(value=>{
    cache.set(id,{value,until:Date.now()+(value?.synced?86400000:120000)});
    while(cache.size>100)cache.delete(cache.keys().next().value);
    console.info('[lyrics]',id,value?.source||'none',value?.synced?'synced':'plain/unavailable',value?.lines.length||0);
    return value;
  }).finally(()=>inflight.delete(id));
  inflight.set(id,job);return job;
}
async function fetchLyrics(track) {
  const title=clean(track.title);
  const parts=String(track.subtitle||'').split(' · ').filter(x=>! /^(utwór|song|video|teledysk|album|single)$/i.test(x.trim()));
  const full=clean(track.artists?.find(a=>a?.name)?.name || (parts[0]||'').split(',')[0]);
  // YouTube Music joins several artists ("Gedz oraz 808bros", "A & B", "A x B"); LRCLIB mostly files the
  // track under the first one, so that name is tried too.
  const first=clean(full.split(/\s+(?:oraz|&|x|feat\.?|ft\.?|and)\s+|\s*,\s*/i)[0]);
  const duration=Number(track.duration)||0;
  let fallback=null;
  for(const artist of [...new Set([full,first].filter(Boolean))]){
    const v=await lrclib(title,artist,duration);
    if(v?.synced)return v;
    if(!fallback&&v)fallback=v;
  }
  const timed=await ytTimed(track.id);
  if(timed)return timed;
  if(fallback)return fallback;
  try{
    const ytm=await yt.getYT();
    const l=await ytm.music.getLyrics(track.id);
    const text=yt.txt(l?.description);
    if(text)return {synced:false,lines:plainLines(text),source:'YouTube Music'};
  }catch(e){console.warn('[lyrics] yt',e?.message);}
  return null;
}
/** Timed lines out of YouTube Music's mobile answer, wherever they sit in it; null = it has none. */
export function timedOf(json) {
  let data=null;
  const walk=o=>{ if(data||!o||typeof o!=='object')return; if(Array.isArray(o.timedLyricsData)){data=o.timedLyricsData;return;} for(const k in o)walk(o[k]); };
  walk(json);
  const lines=(data||[]).map(l=>({t:Number(l?.cueRange?.startTimeMilliseconds)/1000,text:String(l?.lyricLine||'').trim()}))
    .filter(l=>Number.isFinite(l.t)).map(l=>({t:l.t,text:l.text==='♪'?'':l.text})).sort((a,b)=>a.t-b.t);
  return lines.some(l=>l.text)&&lines.some(l=>l.t>0)?{synced:true,lines,source:'YouTube Music'}:null;
}
async function ytm(path,client,body){
  const ctrl=new AbortController(), timer=setTimeout(()=>ctrl.abort(),6000);
  try{
    const r=await fetch('https://music.youtube.com/youtubei/v1/'+path+'?prettyPrint=false',{method:'POST',credentials:'omit',signal:ctrl.signal,
      headers:{'Content-Type':'application/json',Origin:'https://music.youtube.com'},body:JSON.stringify({context:{client:{hl:'en',gl:'US',...client}},...body})});
    if(!r.ok)throw new Error(path+' '+r.status);
    return await r.json();
  }finally{clearTimeout(timer);}
}
/** Only the mobile Music client gets lyrics with times. Asked without the account. */
async function ytTimed(id){
  try{
    const next=await ytm('next',{clientName:'WEB_REMIX',clientVersion:'1.20260301.01.00'},{videoId:id,isAudioOnly:true});
    const browseId=JSON.stringify(next).match(/"browseId":"(MPLYt[^"]+)"/)?.[1];
    if(!browseId){console.info('[lyrics] ytm timed: no lyrics page',id);return null;}
    const v=timedOf(await ytm('browse',{clientName:'ANDROID_MUSIC',clientVersion:'7.21.50'},{browseId}));
    console.info('[lyrics] ytm timed',id,v?v.lines.length:'plain only');
    return v;
  }catch(e){console.warn('[lyrics] ytm timed',e?.message);return null;}
}
async function lrclib(title,artist,duration){
  const params={track_name:title,artist_name:artist};
  let fallback=null;
  try {
    const d=await request('get',duration?{...params,duration:String(Math.round(duration))}:params);
    const v=result(d);
    if(v?.synced)return v;
    fallback=v;
  }catch(e){console.warn('[lyrics] exact',e?.message);}
  try {
    const list=await request('search',params);
    const matches=(Array.isArray(list)?list:[]).filter(d=>{
      if(key(d.trackName)!==key(title))return false;
      const names=key(d.artistName), target=key(artist);
      if(!target||!(names===target||names.startsWith(target+' ')))return false;
      return !duration || !d.duration || Math.abs(d.duration-duration)<=5;
    }).sort((a,b)=>Math.abs((a.duration||duration)-duration)-Math.abs((b.duration||duration)-duration));
    for(const d of matches){const v=result(d);if(v?.synced)return v;if(!fallback&&v)fallback=v;}
  }catch(e){console.warn('[lyrics] search',e?.message);}
  return fallback;
}
