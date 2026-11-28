import { analyseStructure, sectionAt, motionAt } from './beatStructure.js';
import { estimateBeatGrid } from './beatGrid.js';
import { rememberEdges } from './transition.js';
import { computeBeat, BAND_HZ } from './beatCompute.js';
import { traceBegin } from './lagTrace.js';
import { energyLevel } from './energy.js';
import { profStart, profEnd, profJob, profReport, profilerPanel, profIsolated } from './profiler.js';
// BEAT: pulse the cover to the bass of the playing song.
// iOS gives Web Audio silence for MediaSource playback, so instead of analysing the live output
// we decode the already-downloaded audio file offline (8 kHz mono, low-passed), turn it into a
// bass "kick" envelope (one value per 20 ms) and drive the pulse from the element's currentTime.
// Playback itself never goes through Web Audio, so background play is unaffected.
import { Preferences } from '@capacitor/preferences';
import { audioElement, current } from './player.js';

const RATE = 8000; // 20 ms frames
const envs = new Map(); // track id -> Float32Array (0..1) bass kick envelope (BEAT)
const spectra = new Map(); // track id -> Float32Array[] one level envelope per band (visualizer)
const structures=new Map();
export const beatStructure=id=>structures.get(id)||null;
export const beatSection=(id,time)=>sectionAt(beatStructure(id),time);
function keepStructure(id,bands,env,existing){
  const valid=existing?.version===1&&existing.energy instanceof Float32Array&&Array.isArray(existing.sections)&&existing.duration>0;
  const p=valid?existing:analyseStructure(bands,env);
  if(p){structures.delete(id);structures.set(id,p);while(structures.size>12)structures.delete(structures.keys().next().value);}
  return p;
}
const grids = new Map();
export const beatGrid = id => grids.get(id) || null;
function keepGrid(id,env,existing){const grid=existing || estimateBeatGrid(env);if(grid){grids.delete(id);grids.set(id,grid);while(grids.size>24)grids.delete(grids.keys().next().value);}return grid;}
const drops = new Map(); // track id -> seconds of the drop/chorus
const dropSubs = new Set();
export const dropTime = (id) => drops.get(id);
export const onDrop = (f) => { dropSubs.add(f); return () => dropSubs.delete(f); };
export { BAND_HZ };
const busy = new Set();
let raf = 0, target = null, cur = 1, enabled = false;
const subs = new Set();
export const beatOn = () => enabled;
export const onBeat = (f) => { subs.add(f); return () => subs.delete(f); };
export let beatStatus = '';
const status = (s) => { beatStatus = s; subs.forEach((f) => f(enabled)); };

// Versioned binary analysis cache. IndexedDB failures never block playback.
let dbPromise;
function db() {
  if (!dbPromise) dbPromise = new Promise((resolve,reject) => {
    const req = indexedDB.open('mtb-beat-v1',2);
    req.onupgradeneeded = () => {
      const d = req.result;
      const tracks = d.objectStoreNames.contains('tracks') ? req.transaction.objectStore('tracks') : d.createObjectStore('tracks',{keyPath:'id'});
      const meta = d.createObjectStore('metadata',{keyPath:'id'});
      const cursor = tracks.openCursor();
      cursor.onsuccess = () => {
        const c = cursor.result;
        if (!c) return;
        const {id,bytes,at} = c.value;
        meta.put({id,bytes,at});
        c.continue();
      };
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = req.onblocked = () => reject(req.error || Error('cache unavailable'));
  }).catch(()=>null);
  return dbPromise;
}
async function readAnalysis(id) {
  const d=await db(); if(!d) return null;
  return new Promise(resolve=>{
    const req=d.transaction('tracks').objectStore('tracks').get(id);
    req.onsuccess=()=>resolve(req.result || null); req.onerror=()=>resolve(null);
  });
}
async function saveAnalysis(id,env,bands,drop,edges,grid,structure) {
  const bytes=env.byteLength+bands.reduce((n,b)=>n+b.byteLength,0)+(structure?.energy?.byteLength||0)+(structure?.sections?.length||0)*48;
  if(bytes>4*1024*1024) return;
  const d=await db(); if(!d) return;
  const endTrace=traceBegin('beat.idb.write','async');
  const tx=d.transaction(['tracks','metadata'],'readwrite'), store=tx.objectStore('tracks'), meta=tx.objectStore('metadata');
  tx.addEventListener('complete',endTrace,{once:true});tx.addEventListener('abort',endTrace,{once:true});
  const endSync=traceBegin('beat.idb.enqueue','sync');
  const at=Date.now();
  store.put({id,env,bands,drop,edges,grid,structure,bytes,at});
  meta.put({id,bytes,at});
  const req=meta.getAll();endSync();
  req.onsuccess=()=>{
    let total=0;
    req.result.sort((a,b)=>b.at-a.at).forEach((v,i)=>{
      total+=v.bytes;
      if(i>=48 || total>24*1024*1024) { store.delete(v.id); meta.delete(v.id); }
    });
  };
}

let analysing=false,queued=null,worker=null,workerJob=null;
function disposeWorker(){
  if(worker){worker.terminate();worker=null;}
}
function cancelWorkerIfStale(){
  if(workerJob&&(document.hidden||current()?.id!==workerJob.id||energyLevel()>=3)){
    const job=workerJob;workerJob=null;disposeWorker();
    job.reject(new DOMException('Cancelled','AbortError'));
    console.info('[beat-worker] cancelled',job.id);
  }
}
window.addEventListener('mtb-track-change',cancelWorkerIfStale);
document.addEventListener('visibilitychange',cancelWorkerIfStale);
window.addEventListener('mtb-energy',cancelWorkerIfStale);
function runWorker(id,decoded){
  return new Promise((resolve,reject)=>{
    try{
      if(!worker)worker=new Worker(new URL('./beat.worker.js',import.meta.url),{type:'module'});
      worker.onmessage=({data})=>{
        if(!workerJob||data.id!==workerJob.id)return;
        const job=workerJob;workerJob=null;
        if(data.error)job.reject(Error(data.error));else job.resolve(data);
      };
      worker.onerror=e=>{
        const job=workerJob;workerJob=null;disposeWorker();
        job?.reject(Error(e.message||'worker failed'));
      };
      const end=traceBegin('beat.pcm.transfer','sync');
      try{
        // AudioBuffer backing memory belongs to WebKit; transfer a dedicated PCM copy.
        const channels=Array.from({length:decoded.numberOfChannels},(_,i)=>decoded.getChannelData(i).slice());
        workerJob={id,resolve,reject};
        worker.postMessage({id,channels,rate:decoded.sampleRate},channels.map(ch=>ch.buffer));
      }finally{end();}
    }catch(e){workerJob=null;disposeWorker();reject(e);}
  });
}
function analyse(id, parts, mime) {
  if (energyLevel() >= 3 || !id || envs.has(id) || !parts?.length || document.hidden || current()?.id !== id) return;
  queued = { id, parts, mime };
  if (!analysing) void drainAnalysis();
}
async function drainAnalysis() {
  analysing = true;
  try {
    while (queued) {
      const job = queued; queued = null;
      if (!document.hidden && current()?.id === job.id) await analyseNow(job.id, job.parts, job.mime);
    }
  } finally { analysing = false; }
}
async function analyseNow(id, parts, mime) {
  if (envs.has(id) || busy.has(id) || !parts?.length) return;
  busy.add(id);
  const finishProfile = profJob('beat.analysis');
  try {
    const hit = await readAnalysis(id).catch(()=>null);
    if (document.hidden || current()?.id !== id || energyLevel() >= 3) return;
    if (hit?.env instanceof Float32Array && hit.bands?.length === BAND_HZ.length && hit.bands.every(x=>x instanceof Float32Array && x.length===hit.env.length)) {
      envs.set(id,hit.env); spectra.set(id,hit.bands);
      rememberEdges(id,hit.edges);
      keepGrid(id,hit.env,hit.grid);
      keepStructure(id,hit.bands,hit.env,hit.structure);
      if(Number.isFinite(hit.drop)) drops.set(id,hit.drop);
      while(envs.size>3) envs.delete(envs.keys().next().value);
      while(spectra.size>3) spectra.delete(spectra.keys().next().value);
      while(drops.size>20) drops.delete(drops.keys().next().value);
      pending.delete(id); dropSubs.forEach(f=>f()); status('');
      console.info('[beat] disk cache hit',id);
      return;
    }
    const OAC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
    const bytes = await new Blob(parts, { type: (mime || '').split(';')[0] }).arrayBuffer();
    const finishDecode = profJob('beat.decode');
    const decoded = await new OAC(1, RATE, RATE).decodeAudioData(bytes).finally(()=>finishDecode(bytes.byteLength));
    const obsolete=()=>energyLevel()>=3||document.hidden||current()?.id!==id;
    if(obsolete())return;
    let result;
    const finishWorker=profJob('beat.worker');
    try{
      const data=await runWorker(id,decoded);
      result=data.result;
      console.info('[beat-worker] complete',JSON.stringify({id,ms:data.workerMs,stages:data.stages}));
    }catch(e){
      if(obsolete()||e?.name==='AbortError')return;
      console.warn('[beat-worker] fallback',e?.message);
      const channels=Array.from({length:decoded.numberOfChannels},(_,i)=>decoded.getChannelData(i));
      result=await computeBeat(channels,decoded.sampleRate,{obsolete,yieldWork:true});
    }finally{finishWorker();}
    if(obsolete())return;
    const applyEnd=traceBegin('beat.apply','sync');
    const {env,bands,drop,edges,grid,structure}=result;
    try{
      envs.set(id,env);spectra.set(id,bands);rememberEdges(id,edges);
      if(grid){grids.delete(id);grids.set(id,grid);while(grids.size>24)grids.delete(grids.keys().next().value);}
      if(structure){structures.delete(id);structures.set(id,structure);while(structures.size>12)structures.delete(structures.keys().next().value);}
      if(Number.isFinite(drop))drops.set(id,drop);
      while(envs.size>3)envs.delete(envs.keys().next().value);
      while(spectra.size>3)spectra.delete(spectra.keys().next().value);
      while(drops.size>20)drops.delete(drops.keys().next().value);
      pending.delete(id);dropSubs.forEach(f=>f());
      void saveAnalysis(id,env,bands,drops.get(id),edges,grid,structure).catch(()=>{});
      if(structure)console.info('[beat] structure',id,structure.sections.length,'sections');
      console.info('[beat] analysed',id,env.length,'frames');
    }finally{applyEnd();}
    if (current()?.id === id) status('');
  } catch (e) {
    if(e?.name==='AbortError')return;
    console.warn('[beat] analyse failed', e?.message || e);
    if (current()?.id === id) status('nie da się przeanalizować tego utworu');
  } finally { busy.delete(id); finishProfile(); }
}

// player.js announces every fully downloaded track
const pending = new Map();
window.addEventListener('mtb-audio', (e) => {
  const { id, parts, mime } = e.detail || {};
  if (!id || envs.has(id)) return;
  pending.set(id, { parts, mime });
  while (pending.size > 3) pending.delete(pending.keys().next().value);
  // In the background nobody sees the animations: don't burn CPU, analyse when the app comes back.
  if (current()?.id === id && !document.hidden) analyse(id, parts, mime);
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden) return;
  const t = current(), p = t && pending.get(t.id);
  if (p && !envs.has(t.id)) analyse(t.id, p.parts, p.mime);
});

window.addEventListener('mtb-energy', () => {
  if (energyLevel() >= 3 || document.hidden) return;
  const t = current(), p = t && pending.get(t.id);
  if (p && !envs.has(t.id)) analyse(t.id, p.parts, p.mime);
});
let lastT = 0, lastEnergyWrite = 0;
const lastV = {};
function put(st, k, v) { if (Math.abs((lastV[k] ?? -9) - v) < 0.004) return; lastV[k] = v; const s2 = v.toFixed(3); for (const el of targets) el.style.setProperty(k, s2); }
// ONE clock for every animation: the music is read once per frame here, everything else
// (visualizer, scene, cover) just gets the result. Full display rate (120 Hz on ProMotion).
const frameSubs = new Set();
const SAMPLE_MS = 1000 / 30;
let prevL = null, nextL = null, readAt = 0, blend = [], lastKey = '', slow = 0, good = 0, prevNow = 0;
let motion=1,motionTarget=1;
function wakeRender() {
  const visible=!document.hidden&&document.documentElement.classList.contains('np-open');
  if(!visible){if(raf)cancelAnimationFrame(raf);raf=0;lastT=0;prevNow=0;return;}
  if(!raf&&(enabled||frameSubs.size))raf=requestAnimationFrame(loop);
}
export function onFrame(f) { frameSubs.add(f); wakeRender(); return () => frameSubs.delete(f); }
window.addEventListener('mtb-render-wake', wakeRender);
document.addEventListener('visibilitychange', wakeRender);
audioElement.addEventListener('play', wakeRender);
audioElement.addEventListener('pause', wakeRender);
function loop(now = 0) {
  raf = 0;
  if ((!enabled && !frameSubs.size) || document.hidden || !document.documentElement.classList.contains('np-open')) { lastT = 0; prevNow = 0; return; }
  if (audioElement.paused) {
    lastT = 0; prevNow = 0; prevL = nextL = null; lastKey = '';
    cur = 1; kick = 0; sm.bass = sm.mid = sm.high = 0;motion=motionTarget=1;
    for (const el of targets) {
      el.style.setProperty('--pulse','1');
      for (const k of ['--bass','--mid','--high','--kick']) el.style.setProperty(k,'0');
    }
    for (const k in lastV) delete lastV[k];
    frameSubs.forEach(f => f(null, now));
    return;
  }
  raf = requestAnimationFrame(loop);
  const fk = Math.min(4, Math.max(0.25, (now - (lastT || now - 16.7)) / 16.7)); // frame-rate independent
  lastT = now;
  // Music is sampled at 30 Hz (one step ahead, so interpolation adds no lag);
  // every 120 Hz frame in between just blends the two samples.
  const key = (current()?.id || '') + (audioElement.paused ? 'p' : '');
  if (now - readAt >= SAMPLE_MS || key !== lastKey) {
    if(key!==lastKey){motion=motionTarget=1;prevL=nextL=null;}
    lastKey = key;
    motionTarget=enabled&&energyLevel()<2&&!document.documentElement.classList.contains('lite')?motionAt(beatStructure(current()?.id),audioElement.currentTime):1;
    prevL = nextL; nextL = bandLevels(SAMPLE_MS / 1000); readAt = now;
    if (!prevL || !nextL || prevL.length !== nextL.length) prevL = nextL;
  }
  let L = null;
  if (nextL) {
    const a = Math.min(1, (now - readAt) / SAMPLE_MS);
    L = blend.length === nextL.length ? blend : (blend = new Array(nextL.length));
    for (let k = 0; k < nextL.length; k++) L[k] = prevL[k] + (nextL[k] - prevL[k]) * a;
  }
  const subscriberStart = profStart();
  motion+=(motionTarget-motion)*(1-Math.pow(.94,fk));
  frameSubs.forEach((f) => f(L, now, motion));
  profEnd('beat.subscribers', subscriberStart);
  // Adaptive quality: if frames keep coming late, drop the heavy effects (weaker / hot phones).
  // <~22 fps counts as slow; a steady 30 fps cap from iOS (heat / low power) is fine
  if (fk > 2.7 && !document.hidden) slow++; else if (slow > 0) slow -= 0.25;
  const lite = document.documentElement.classList.contains('lite');
  if (slow > 90 && !lite) { document.documentElement.classList.add('lite'); console.log('[perf] lite mode on'); good = 0; }
  // ...and back to full effects after ~20 s of smooth frames
  if (lite) { good = fk < 2.2 ? good + now - (prevNow || now) : 0; if (good > 20000) { document.documentElement.classList.remove('lite'); slow = 0; good = 0; console.log('[perf] lite mode off'); } }
  prevNow = now;
  if (!target || !enabled || !document.documentElement.classList.contains('np-open')) return;
  const t = current();
  const env = t && envs.get(t.id);
  let v = 0;
  if (env && !audioElement.paused) {
    const x = audioElement.currentTime * 50, i = Math.floor(x), f = x - i;
    v = (env[i] || 0) * (1 - f) + (env[i + 1] || 0) * f;
  }
  cur = Math.max(1 + v * 0.11 * Math.min(1.16,motion), 1 + (cur - 1) * Math.pow(0.86, fk));
  kick = Math.max(v, kick * Math.pow(0.82, fk)); // fast-decaying flash on every bass hit
  // Whole scene: bass / mid / high energy, fast attack and slow release so quiet parts calm down.
  let bass = 0, mid = 0, high = 0;
  if (L) {
    bass = Math.max((L[0] + L[1]) / 2, v);
    mid = (L[2] + L[3] + L[4]) / 3;
    high = (L[5] + L[6] + L[7]) / 3;
  }
  const ease = (prev, t) => prev + (t - prev) * (1 - Math.pow(1 - (t > prev ? 0.6 : 0.08), fk));
  sm.bass = ease(sm.bass, bass); sm.mid = ease(sm.mid, mid); sm.high = ease(sm.high, high);
  if (energyLevel() >= 2 && now - lastEnergyWrite < 32) return;
  lastEnergyWrite = now;
  const st = target.style;
  put(st, '--pulse', cur); put(st, '--bass', sm.bass); put(st, '--mid', sm.mid); put(st, '--high', sm.high); put(st, '--kick', kick);
}
const sm = { bass: 0, mid: 0, high: 0 };
let kick = 0;

// Vars go only to the layers that actually react (not the whole player), so one bass hit
// doesn't make iOS restyle every element in the sheet.
let targets = [];
export function setBeatTarget(el) {
  target = el;
  targets = el ? Array.from(el.querySelectorAll('.np-art, .np-scene, .np-bg, .np-blobs')) : [];
  for (const k in lastV) delete lastV[k];
  wakeRender();
}

// Levels (0..1) for every band at the current playback time, or null if not analysed yet.
export function bandLevels(ahead = 0) {
  const t = current();
  const bands = t && spectra.get(t.id);
  if (!bands || audioElement.paused) return null;
  const i = Math.floor((audioElement.currentTime + ahead) * 50);
  return bands.map((e) => e[i] || 0);
}

export async function setBeat(on) {
  enabled = on;
  Preferences.set({ key: 'beat', value: on ? '1' : '0' });
  if (on) {
    const t = current();
    const p = t && pending.get(t.id);
    if (p) analyse(t.id, p.parts, p.mime); else if (t && !envs.has(t.id)) status('złapie od następnego utworu');
    wakeRender();
  } else {
    for (const el of targets) { el.style.setProperty('--pulse', '1'); ['--bass', '--mid', '--high', '--kick'].forEach((k) => el.style.setProperty(k, '0')); }
    for (const k in lastV) delete lastV[k];
  }
  wakeRender();
  subs.forEach((f) => f(enabled));
}

export async function restoreBeat() {
  const { value } = await Preferences.get({ key: 'beat' });
  if (value !== '0') setBeat(true); // on by default (it no longer touches playback)
}
