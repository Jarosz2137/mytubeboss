// Everything that talks to YouTube. Ported from MyTube Boss (src/yt.js) to run directly in Hermes:
// no WebView, requests leave through React Native's native networking, audio downloads natively to a file.
import './polyfills';
import { AppState } from 'react-native';
import { Innertube, Platform, Constants, Player } from 'youtubei.js';
import DripAudio from '../../modules/drip-audio/src/DripAudioModule';
import extractorSource from './extractorSource';
import { sha1hex } from './sha1';
import { Preferences, CapacitorCookies } from './prefs';
import { ytCache } from './cache';
import { SabrStream } from 'googlevideo/sabr-stream';
import { buildSabrFormat, EnabledTrackTypes, Logger, LogLevel } from 'googlevideo/utils';

// SABR's own log into the black box (debug routed as info), capped per download, to see where it waits.
let sabrLogBudget = 0;
try {
  const L = Logger.getInstance();
  L.setLogLevels(LogLevel.ALL);
  L.log = (level, tag, ...m) => {
    if (level === LogLevel.ERROR || level === LogLevel.WARN) { console.warn('[SABR:' + tag + ']', ...m); return; }
    if (sabrLogBudget-- > 0) console.info('[SABR:' + tag + ']', ...m.map((x) => (typeof x === 'string' ? x.slice(0, 200) : x)));
  };
} catch { /* */ }

// youtubei.js needs a JS evaluator to run YouTube's player code (n/sig decipher). Hermes compiles source at runtime.
// The extracted functions are compiled once per player, not on every URL.
const compiled = new Map();
Platform.shim.eval = (data, env) => {
  let fn = compiled.get(data.output);
  if (!fn) { fn = new Function('n', 'sp', 'sig', `${data.output}\nreturn process(n, sp, sig);`); compiled.clear(); compiled.set(data.output, fn); }
  return fn(env.n ?? '', env.sp ?? '', env.sig ?? '');
};
Platform.shim.sha1Hash = async (str) => sha1hex(str);

const isNative = true;
// One browser identity for playback (www.youtube.com + googlevideo; not music.youtube.com, where a
// mobile UA changes the responses and track artists went missing), like Boss (its requests carried the WebView's UA):
// the PO token is minted in a WebView with this UA, so the session and the stream must use it too.
export const WEB_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148';
const CREDS_KEY = 'yt_oauth_creds';

/* ---------------- fetch adapters ---------------- */

function headersToObject(h) {
  const out = {};
  new Headers(h || {}).forEach((v, k) => { out[k] = v; });
  return out;
}

async function readRequest(input, init = {}) {
  const req = input instanceof Request ? input : null;
  const url = req ? req.url : input instanceof URL ? input.href : String(input);
  const method = (init.method || req?.method || 'GET').toUpperCase();
  const headers = headersToObject(init.headers || req?.headers);
  let body = init.body;
  if (body == null && req && method !== 'GET' && method !== 'HEAD') body = await req.clone().text();
  if (body instanceof URLSearchParams) body = body.toString();
  let binary = null;
  if (body instanceof Blob) body = new Uint8Array(await body.arrayBuffer());
  if (body instanceof ArrayBuffer) body = new Uint8Array(body);
  if (ArrayBuffer.isView(body)) binary = new Uint8Array(body.buffer, body.byteOffset, body.byteLength);
  return { url, method, headers, body, binary };
}

function makeResponse(status, data, headers) {
  const noBody = status === 204 || status === 304 || status < 200;
  const text = data == null ? '' : typeof data === 'string' ? data : JSON.stringify(data);
  return new Response(noBody ? null : text, { status, headers: headers || {} });
}

// Native iOS: requests leave the phone directly, no CORS, residential IP.
// YouTube's current auth header: one hash per SAPISID variant, computed for the
// ORIGIN THE REQUEST GOES TO (music.youtube.com vs www.youtube.com).
// youtubei.js always hashes for www.youtube.com, so YT Music saw us as logged out.
let currentCookie = null;
const ck = (c, name) => (c.match(new RegExp('(?:^|;\\s*)' + name.replace(/[$]/g, '\\$&') + '=([^;]+)')) || [])[1];
async function authHeaders(url) {
  if (!currentCookie) return null;
  const u = new URL(url);
  if (!/(^|\.)youtube\.com$/.test(u.hostname) || !u.pathname.startsWith('/youtubei/')) return null;
  const origin = 'https://' + u.hostname;
  const ts = Math.floor(Date.now() / 1000);
  const parts = [];
  for (const [scheme, name] of [['SAPISIDHASH', 'SAPISID'], ['SAPISID1PHASH', '__Secure-1PAPISID'], ['SAPISID3PHASH', '__Secure-3PAPISID']]) {
    const v = ck(currentCookie, name) || (name === 'SAPISID' ? ck(currentCookie, '__Secure-3PAPISID') : null);
    if (v) parts.push(`${scheme} ${ts}_${await sha1hex(`${ts} ${v} ${origin}`)}`);
  }
  if (!parts.length) return null;
  return { authorization: parts.join(' '), 'x-origin': origin, origin, 'x-goog-authuser': '0', cookie: currentCookie };
}
function applyAuth(headers, extra) {
  if (!extra) return;
  for (const k of Object.keys(headers)) {
    if (['authorization', 'x-origin', 'origin', 'x-goog-authuser', 'cookie'].includes(k.toLowerCase())) delete headers[k];
  }
  Object.assign(headers, extra);
}


let httpActive=0,httpPeak=0,httpDiscarded=0,httpQueueDropped=0;
const httpQueue=[];
const HTTP_MAX=4;
export const httpDiagnostics=()=>({httpActive,httpPeak,httpDiscarded,httpQueued:httpQueue.length,httpQueueDropped});
const abortError=()=>{const e=new Error('Cancelled');e.name='AbortError';return e;};
function checkAbort(signal){if(signal?.aborted)throw abortError();}
function pumpHttp(){
  while(httpActive<HTTP_MAX){
    let best=-1,priority=Infinity;
    for(let i=0;i<httpQueue.length;i++){
      const n=httpQueue[i].priority();
      // Leave capacity for audio/player traffic during artwork and feed requests.
      if(n>=2&&httpActive>=2)continue;
      if(n<priority){priority=n;best=i;}
    }
    if(best<0)return;
    const job=httpQueue.splice(best,1)[0];
    job.signal?.removeEventListener('abort',job.cancel);
    if(job.signal?.aborted){httpQueueDropped++;job.reject(abortError());continue;}
    httpActive++;httpPeak=Math.max(httpPeak,httpActive);
    let released=false;
    job.resolve(()=>{if(released)return;released=true;httpActive--;pumpHttp();});
  }
}
function acquireHttp(signal,priority){
  return new Promise((resolve,reject)=>{
    if(signal?.aborted){httpQueueDropped++;reject(abortError());return;}
    const job={signal,priority,resolve,reject,cancel:null};
    job.cancel=()=>{
      const i=httpQueue.indexOf(job);
      if(i<0)return;
      httpQueue.splice(i,1);httpQueueDropped++;reject(abortError());pumpHttp();
    };
    httpQueue.push(job);
    signal?.addEventListener('abort',job.cancel,{once:true});
    pumpHttp();
  });
}
async function nativeFetch(input, init) {
  const signal=init?.signal||(input instanceof Request?input.signal:undefined);
  checkAbort(signal);
  const { url, method, headers, body, binary } = await readRequest(input, init);
  checkAbort(signal);
  applyAuth(headers, await authHeaders(url));
  if (binary && !Object.keys(headers).some((k) => k.toLowerCase() === 'content-type')) headers['content-type'] = 'application/x-protobuf';
  if (!Object.keys(headers).some((k) => k.toLowerCase() === 'user-agent') && /^(www\.youtube\.com|[^/]*\.googlevideo\.com)(\/|:|$)/.test(url.split('/')[2] + '/')) headers['user-agent'] = WEB_UA;
  const priority=typeof init?.mtbPriority==='function'?init.mtbPriority:()=>/googlevideo\.com|\/youtubei\/v1\/player(?:[?/#]|$)/.test(url)?1:2;
  const release=await acquireHttp(signal,priority);
  try{
    checkAbort(signal);
    // Cookies only from our own header (signed-in account); never the system jar.
    const r=await fetch(url,{method,headers,body:method==='GET'||method==='HEAD'?undefined:(binary||body),signal,credentials:'omit'});
    if(signal?.aborted){httpDiscarded++;checkAbort(signal);}
    return r;
  }finally{release();}
}

const devFetch = nativeFetch;

/* ---------------- player id ---------------- */

// youtubei.js scrapes the player id from /iframe_api and fails on some responses
// (e.g. logged-in). Do it ourselves with looser patterns and a second source.
let playerIdPromise = null;
// Last id that worked, and a known-good fallback: a player script stays valid for weeks, so a slightly old
// id beats failing outright when YouTube answers the scrape with a consent/odd page on some devices.
const PLAYER_ID_KEY = 'yt_player_id';
const PLAYER_ID_FALLBACK = '4a1e575f';
const ID_RES = [/player\\?\/([A-Za-z0-9_-]{6,})\\?\//, /\/s\/player\/([A-Za-z0-9_-]{6,})\//, /"jsUrl":"\\?\/s\\?\/player\\?\/([A-Za-z0-9_-]{6,})/];
function getPlayerId() {
  if (!playerIdPromise) {
    playerIdPromise = (async () => {
      const f = isNative ? nativeFetch : devFetch;
      const urls = [
        'https://www.youtube.com/iframe_api',
        'https://www.youtube.com/embed/',
        'https://music.youtube.com/',
        'https://www.youtube.com/watch?v=jNQXAC9IVRw',
      ];
      for (const url of urls) {
        try {
          const t = await (await f(url)).text();
          for (const re of ID_RES) {
            const m = t.match(re);
            if (m) {
              console.info('[player] id', m[1], 'from', url);
              try { Preferences.setSync(PLAYER_ID_KEY, m[1]); } catch { /* */ }
              return m[1];
            }
          }
          console.warn('[player] no id in', url, t.slice(0, 120));
        } catch (e) { console.warn('[player] fetch failed', url, e?.message); }
      }
      let saved = null;
      try { saved = Preferences.getSync(PLAYER_ID_KEY); } catch { /* */ }
      console.warn('[player] scrape failed, using', saved ? 'saved id' : 'built-in id');
      return saved || PLAYER_ID_FALLBACK;
    })();
  }
  return playerIdPromise;
}

/* ---------------- session ---------------- */

// Login = YouTube Music cookies pasted once (OAuth "TV" tokens get HTTP 400 from YT Music).
const COOKIE_KEY = 'yt_cookie';

let ytPromise = null;
const listeners = new Set();
export const onAuthEvent = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };
const emit = (e) => listeners.forEach((fn) => fn(e));

export function getYT() {
  if (!ytPromise) {
    ytPromise = (async () => {
      // Old OAuth tokens break every request -> drop them.
      await Preferences.remove({ key: CREDS_KEY });
      const cookie = (await Preferences.get({ key: COOKIE_KEY })).value || undefined;
      currentCookie = cookie || null;
      if (cookie) await syncNativeCookies(cookie);
      const player_id = await getPlayerId();
      return Innertube.create({
        player_id,
        fetch: isNative ? nativeFetch : devFetch,
        cache: ytCache, enable_session_cache: false,
        generate_session_locally: !cookie,
        retrieve_player: false, // browsing needs no player; only playback (getPlayYT) loads it
        lang: 'pl',
        location: 'PL',
        cookie,
      });
    })();
    const job=ytPromise;
    job.catch(() => { if(ytPromise===job)ytPromise = null; });
  }
  return ytPromise;
}

async function syncNativeCookies(cookie) {
  if (!isNative) return;
  const pairs = cookie.split(';').map((c) => c.trim()).filter((c) => c.includes('='));
  for (const url of ['https://music.youtube.com', 'https://www.youtube.com']) {
    for (const pair of pairs) {
      const i = pair.indexOf('=');
      try { await CapacitorCookies.setCookie({ url, key: pair.slice(0, i), value: pair.slice(i + 1) }); } catch { /* ignore */ }
    }
  }
}

export async function isSignedIn() {
  return !!(await Preferences.get({ key: COOKIE_KEY })).value;
}

export async function signInWithCookie(raw) {
  let cookie = String(raw || '').trim().replace(/^cookie:\s*/i, '');
  if (!/SAPISID=|__Secure-3PAPISID=/.test(cookie)) {
    throw new Error('To nie wygląda na cookies z zalogowanego YouTube Music (brakuje SAPISID).');
  }
  await Preferences.set({ key: COOKIE_KEY, value: cookie });
  ytPromise = null;
  resetPlaySession();
  await getYT();
  emit({ type: 'signed-in' });
}

export async function signOut() {
  currentCookie = null;
  await Preferences.remove({ key: COOKIE_KEY });
  resetPlaySession();
  if (isNative) { try { await CapacitorCookies.clearAllCookies(); } catch { /* ignore */ } }
  ytPromise = null;
  emit({ type: 'signed-out' });
}

/* ---------------- normalizers ---------------- */

export function txt(t) {
  if (t == null) return '';
  if (typeof t === 'string') return t;
  if (typeof t.text === 'string') return t.text;
  if (Array.isArray(t.runs)) return t.runs.map((r) => r.text).join('');
  if (typeof t.toString === 'function' && t.toString !== Object.prototype.toString) return t.toString();
  return '';
}

function findThumbs(n, depth = 0) {
  if (!n || depth > 4) return [];
  if (Array.isArray(n)) {
    if (n.length && typeof n[0]?.url === 'string') return n;
    for (const x of n) {
      const r = findThumbs(x, depth + 1);
      if (r.length) return r;
    }
    return [];
  }
  if (typeof n === 'object') {
    const keys = ['thumbnails', 'thumbnail', 'foreground_thumbnail', 'background', 'strapline_thumbnail'];
    if (String(n.type || '').includes('Thumbnail')) keys.push('contents');
    for (const k of keys) {
      let v;
      try { v = n[k]; } catch { v = undefined; }
      if (v) {
        const r = findThumbs(v, depth + 1);
        if (r.length) return r;
      }
    }
  }
  return [];
}

// Ask Google's image CDN for a big version of the cover.
export function hq(url, size = 1200) {
  if (!url) return '';
  if (url.startsWith('//')) url = 'https:' + url;
  if (/googleusercontent\.com|ggpht\.com/.test(url)) {
    // Size suffix anywhere before an optional query (some URLs carry ?… after it and kept their 60 px size).
    if (/=w\d+-h\d+/.test(url)) return url.replace(/=w\d+-h\d+[^&?#]*/, `=w${size}-h${size}-l90-rj`);
    if (/=s\d+/.test(url)) return url.replace(/=s\d+[^&?#]*/, `=s${size}`);
    // No size suffix: ask for one (the default is small).
    if (/lh3\.googleusercontent\.com\/[^=?#]+$/.test(url)) return `${url}=w${size}-h${size}-l90-rj`;
  }
  return url;
}

export function bestThumb(n, size) {
  const list = findThumbs(n);
  if (!list.length) return '';
  // Widest first; among equals prefer 16:9 frames over 4:3 ones with black bars (hqdefault/sddefault),
  // which looked cut off once cropped to a square cover.
  const bars = (u) => /\/(hq|sd|mq)?default\.jpg/.test(u || '');
  const best = [...list].sort((a, b) => (b.width || 0) - (a.width || 0) || (bars(a.url) ? 1 : 0) - (bars(b.url) ? 1 : 0))[0];
  return hq(best.url, size);
}

export function norm(it, fallback = {}) {
  if (!it) return null;
  const type = it.item_type || fallback.type || 'song';
  let title = '';
  try { title = it.title != null ? txt(it.title) : it.name || txt(it.flex_columns?.[0]?.title); } catch { /* */ }
  if (!title && it.name) title = it.name;
  const author = typeof it.author === 'string' ? { name: it.author } : it.author;
  const artists = (it.artists?.length ? it.artists : it.authors?.length ? it.authors : author ? [author] : fallback.artists) || [];
  let subtitle = artists.map((a) => a?.name).filter(Boolean).join(', ');
  if (!subtitle) subtitle = txt(it.subtitle);
  // List rows (quick picks etc.) whose artist runs came without artist links: youtubei.js leaves
  // `artists` empty, but the second column still reads "Artist(s) • 66 tys. odtworzeń" / "Artist • Album".
  if (!subtitle && it.flex_columns?.length > 1) {
    try {
      // first part that isn't a type label ("Utwór • Artist • …"), a play count or a duration
      const first = txt(it.flex_columns[1]?.title).split(' • ').map((x) => x.trim())
        .find((x) => x && !/^(utwór|teledysk|album|singiel|ep|playlista|wykonawca|podcast|odcinek|song|video|single|playlist|artist|episode)$/i.test(x) && !/odtworze|wyświetle|views|plays|^\d+:\d+$/i.test(x)) || '';
      if (first) subtitle = first;
    } catch { /* */ }
  }
  if (!subtitle) subtitle = fallback.subtitle || '';
  let thumb = '';
  try { thumb = bestThumb(it); } catch { /* */ }
  return {
    type,
    id: it.id,
    title: title || 'Bez tytułu',
    subtitle,
    artists,
    artistId: artists.find((a) => a?.channel_id)?.channel_id,
    album: it.album?.name ? it.album : fallback.album,
    duration: it.duration?.seconds || 0,
    thumb: thumb || fallback.thumb || '',
  };
}

const PLAYABLE = new Set(['song', 'video', 'non_music_track']);
export const isPlayable = (x) => !!(x && PLAYABLE.has(x.type) && /^[\w-]{11}$/.test(x.id || ''));

function sectionItems(s) {
  let raw = [];
  try { raw = s.contents ?? s.items ?? []; } catch { raw = []; }
  return Array.from(raw || []).map((i) => norm(i)).filter((x) => x && x.id);
}

export function toSections(list) {
  return Array.from(list || [])
    .map((s) => {
      let title = '';
      try { title = txt(s.header?.title ?? s.title ?? s.header?.text); } catch { /* */ }
      return { title, items: sectionItems(s) };
    })
    .filter((s) => s.items.length);
}

/* ---------------- API ---------------- */

function tagSection(raw, sec) {
  const t = (sec.title || '').toLowerCase();
  const perCol = raw?.num_items_per_column || 0;
  if (/szybki wyb|quick pick/.test(t) || (perCol > 1 && sec.items.every(isPlayable))) return 'quick';
  if (/jeszcze raz|listen again|ponownie/.test(t)) return 'again';
  return 'normal';
}

const homeJobs = new Map();
let homeTail = Promise.resolve();
let listeningRevision = 0;
export function invalidateHomeAfterListen() { listeningRevision++; }
let previousHomeSignature = new Map();
export function home(filter) {
  const key = filter || '';
  if (homeJobs.has(key)) { console.info('[home] reuse pending refresh'); return homeJobs.get(key); }
  const job = homeTail.then(() => fetchHome(filter, key));
  homeJobs.set(key, job);
  homeTail = job.then(() => {}, () => {});
  const clear = () => { if (homeJobs.get(key) === job) homeJobs.delete(key); };
  job.then(clear, clear);
  return job;
}
async function fetchHome(filter, key) {
  const revision = listeningRevision;
  const started = performance.now();
  console.info('[home] refresh start', 'full', 'listen revision', revision);
  const yt = await getYT();
  let feed = await yt.music.getHomeFeed();
  const chips = (() => { try { return feed.filters || []; } catch { return []; } })();
  if (filter) feed = await feed.applyFilter(filter);
  const sections = [];
  for (let page = 0; page < 3; page++) {
    for (const raw of feed.sections || []) {
      const [sec] = toSections([raw]);
      if (!sec) continue;
      sec.kind = tagSection(raw, sec);
      sec.strapline = txt(raw.header?.strapline);
      sections.push(sec);
    }
    console.info('[home] page', page + 1, 'sections', sections.length);
    if (page === 2 || !feed.has_continuation) break;
    await new Promise(resolve => setTimeout(resolve, 0));
    try { feed = await feed.getContinuation(); } catch (e) { console.warn('[home] continuation', e?.message); break; }
  }
  const order = { quick: 0, again: 1, normal: 2 };
  sections.sort((a, b) => order[a.kind] - order[b.kind]);
  const signature = sections.map(s => s.kind+':'+s.title+':'+s.items.map(i=>i.id).join(',')).join('|');
  console.info('[home] server recommendations', previousHomeSignature.has(key) ? (previousHomeSignature.get(key)===signature?'unchanged':'changed') : 'first fetch');
  previousHomeSignature.delete(key); previousHomeSignature.set(key,signature);
  while(previousHomeSignature.size>6) previousHomeSignature.delete(previousHomeSignature.keys().next().value);
  console.info('[home] refresh ready', sections.length, 'sections', Math.round(performance.now()-started), 'ms');
  return { chips, sections };
}

// Search shows music only: YouTube Music also returns plain YouTube uploads (the "Filmy" shelf, video
// items mixed into the top result), podcasts, episodes and profiles. Songs, albums, artists and
// playlists stay; a music video has its song version in the songs list.
const NON_MUSIC_SHELF = /^(filmy|wideo|videos?|odcinki|episodes?|podcasty|podcasts?|profile|profiles?)$/i;
const musicOnly = (x) => ['song', 'album', 'artist', 'playlist', 'library_artist'].includes(x.type) || /^(UC|MPRE|VL|PL|OLAK|RDCLAK)/.test(x.id || '');

export async function search(q) {
  const yt = await getYT();
  const res = await yt.music.search(q);
  const sections = [];
  for (const s of res.contents || []) {
    if (s.type === 'MusicCardShelf') {
      const top = norm(s);
      if (top) {
        // The card itself is the "top result"; its id is hidden in the endpoint.
        const ep = s.on_tap?.payload || {};
        top.id = top.id || ep.videoId || ep.browseId;
        top.type = ep.videoId ? 'song' : ep.browseId?.startsWith('UC') ? 'artist' : ep.browseId?.startsWith('MPRE') ? 'album' : top.type;
      }
      const items = [top, ...sectionItems(s)].filter((x) => x && x.id && musicOnly(x));
      if (items.length) sections.push({ title: 'Najlepszy wynik', items });
    } else {
      const [sec] = toSections([s]);
      if (!sec || NON_MUSIC_SHELF.test(sec.title)) continue;
      sec.items = sec.items.filter(musicOnly);
      if (sec.items.length) sections.push(sec);
    }
  }
  return sections;
}

// Best single song match for "title artist" (used by playlist import).
export async function searchSong(q) {
  const yt = await getYT();
  try {
    const res = await yt.music.search(q, { type: 'song' });
    const items = toSections(res.contents || []).flatMap((s) => s.items).filter(isPlayable);
    if (items[0]) return { ...items[0], type: 'song' };
  } catch { /* fall back to the general search */ }
  const secs = await search(q);
  return secs.flatMap((s) => s.items).find(isPlayable) || null;
}

export async function suggestions(q) {
  const yt = await getYT();
  const res = await yt.music.getSearchSuggestions(q);
  const out = [];
  for (const sec of res || []) {
    for (const c of sec.contents || []) {
      const s = txt(c.suggestion);
      if (s) out.push(s);
    }
  }
  return [...new Set(out)].slice(0, 8);
}

export async function artist(id) {
  const a = await artistPage(id);
  const h = a.header || {};
  return {
    title: txt(h.title),
    description: txt(h.description),
    thumb: bestThumb(h, 1600),
    sections: toSections(a.sections),
  };
}

// One artist page fetch shared by the overview, the song list and the releases (2 min).
const artistPages = new Map();
async function artistPage(id) {
  const c = artistPages.get(id);
  if (c && Date.now() - c.at < 120000) return c.page;
  const yt = await getYT();
  const page = yt.music.getArtist(id);
  artistPages.set(id, { at: Date.now(), page });
  page.catch(() => artistPages.delete(id));
  return page;
}

// Every song of the artist: the "Songs" shelf opens a full playlist (YouTube's own list).
export async function artistSongs(id) {
  const yt = await getYT();
  const a = await artistPage(id);
  const shelves = Array.from(a.sections || []).filter((s) => s.type === 'MusicShelf');
  const shelf = shelves.find((s) => s.endpoint);
  const top = shelves.flatMap((s) => sectionItems(s)).filter(isPlayable);
  const browseId = shelf?.endpoint?.payload?.browseId || '';
  try {
    if (browseId.startsWith('VL')) { const p = await playlist(browseId.slice(2), 12); if (p.tracks.length) return p.tracks; }
    else if (shelf) {
      const page = await shelf.endpoint.call(yt.actions, { client: 'YTMUSIC', parse: true });
      const ps = page.contents_memo?.get('MusicPlaylistShelf')?.[0];
      const list = Array.from(ps?.contents || []).map((t) => norm(t, { type: 'song' })).filter(isPlayable);
      if (list.length) return list;
    }
  } catch (e) { console.warn('[artist] songs', e?.message || e); }
  return top;
}

// Every release from the album and single shelves (their "more" pages hold the full lists),
// marked album / single / EP with the year.
export async function artistReleases(id) {
  const yt = await getYT();
  const a = await artistPage(id);
  const out = [], seen = new Set();
  for (const s of Array.from(a.sections || [])) {
    if (s.type !== 'MusicCarouselShelf') continue;
    let items = Array.from(s.contents || []);
    const isRelease = (it) => String(it?.id || it?.endpoint?.payload?.browseId || '').startsWith('MPRE');
    if (!items.some(isRelease)) continue;
    let title = '';
    try { title = txt(s.header?.title); } catch { /* */ }
    const shelfSingles = /singl|\bep\b/i.test(title);
    const more = s.header?.more_content?.endpoint;
    if (more) {
      try {
        const page = await more.call(yt.actions, { client: 'YTMUSIC', parse: true });
        const all = page.contents_memo?.get('MusicTwoRowItem');
        if (all?.length) items = Array.from(all);
      } catch (e) { console.warn('[artist] releases more', e?.message || e); }
    }
    for (const it of items) {
      if (!isRelease(it)) continue;
      const n = norm(it, { type: 'album' });
      if (!n?.id || seen.has(n.id)) continue;
      seen.add(n.id);
      let sub = '';
      try { sub = txt(it.subtitle); } catch { /* */ }
      const ep = /\bep\b/i.test(sub);
      const single = ep || /singiel|single/i.test(sub) || (shelfSingles && !/album/i.test(sub));
      const year = (sub.match(/\b(19|20)\d\d\b/) || [])[0] || '';
      out.push({ ...n, type: 'album', subtitle: [ep ? 'EP' : single ? 'Singiel' : 'Album', year].filter(Boolean).join(' · '), single, year });
    }
  }
  return out.sort((x, y) => (Number(y.year) || 0) - (Number(x.year) || 0));
}

// Artist page id for a name (tracks saved before artist ids were kept, or names without a link).
export async function findArtist(name) {
  const yt = await getYT();
  const r = await yt.music.search(name, { type: 'artist' });
  const items = Array.from(r.contents || []).flatMap((s) => Array.from(s.contents || []));
  const want = String(name).toLowerCase();
  const found = items.map((i) => norm(i, { type: 'artist' })).filter((x) => x?.id?.startsWith('UC'));
  const best = found.find((x) => x.title.toLowerCase() === want) || found[0];
  return best ? { id: best.id, name: best.title } : null;
}

export async function album(id) {
  const yt = await getYT();
  const a = await yt.music.getAlbum(id);
  const h = a.header || {};
  const thumb = bestThumb(h) || bestThumb(a.background);
  const artistName = txt(h.strapline_text_one) || txt(h.author?.name);
  const fallback = { thumb, subtitle: artistName, artists: artistName ? [{ name: artistName }] : [], type: 'song' };
  return {
    title: txt(h.title),
    subtitle: [artistName, txt(h.subtitle)].filter(Boolean).join(' · '),
    meta: txt(h.second_subtitle),
    thumb,
    tracks: (a.contents || []).map((t) => norm(t, fallback)).filter(isPlayable),
    more: toSections(a.sections),
  };
}

export async function playlist(id, maxPages = 4) {
  const yt = await getYT();
  let p = await yt.music.getPlaylist(id);
  const h = p.header?.header || p.header || {};
  const thumb = bestThumb(h) || bestThumb(p.background);
  const tracks = [];
  const take = (pl) => (pl.items || []).forEach((t) => { const n = norm(t, { type: 'song' }); if (isPlayable(n)) tracks.push(n); });
  take(p);
  for (let i = 1; i < maxPages && p.has_continuation; i++) {
    try { p = await p.getContinuation(); take(p); } catch { break; }
  }
  return {
    title: txt(h.title),
    subtitle: [txt(h.strapline_text_one), txt(h.subtitle)].filter(Boolean).join(' · '),
    meta: txt(h.second_subtitle),
    thumb: thumb || tracks[0]?.thumb || '',
    tracks,
    more: [],
  };
}

export async function library() {
  const yt = await getYT();
  const sections = [];
  try {
    const lib = await yt.music.getLibrary();
    sections.push(...toSections(lib.contents).map((s) => ({ ...s, title: s.title || 'Twoje playlisty' })));
  } catch (e) {
    console.warn('library failed', e);
  }
  return sections;
}

export async function upNext(videoId) {
  const yt = await getYT();
  const panel = await yt.music.getUpNext(videoId, true);
  return (panel.contents || [])
    .map((i) => {
      const n = norm(i, { type: 'song' });
      if (n && !n.id) n.id = i.video_id;
      if (n && !n.duration && i.duration?.seconds) n.duration = i.duration.seconds;
      return n;
    })
    .filter((n) => n && n.id && n.id !== videoId);
}

// Artist of a track that arrived without one (some radio/related items carry no artist runs).
export async function authorOf(id) {
  const yt = await getYT();
  const info = await yt.getBasicInfo(id);
  return String(info?.basic_info?.author || '').replace(/ - Topic$/, '');
}

// "Related" tab of YouTube Music: shelves of songs similar to THIS track (not the shared radio queue).
export async function related(videoId) {
  const yt = await getYT();
  const r = await yt.music.getRelated(videoId);
  const list = r && 'contents' in r ? r.contents : [];
  return toSections(list).flatMap((s) => s.items).filter((x) => isPlayable(x) && x.id !== videoId);
}

/* ---------------- streams ---------------- */

// Playback like Boss: the account session attested with a PO token from BotGuard (MWEB + token gives
// direct stream URLs, as yt-dlp recommends). BotGuard needs a browser engine, so a tiny WebView mints
// one token (bound to the account's DataSync ID, or the visitor) and is gone; the token is reused
// until it expires. Clients without a token stay as fallbacks.
const SIGNED_CLIENTS = ['TV', 'TV_SIMPLY', 'WEB_EMBEDDED'];
const ANON_CLIENTS = ['ANDROID_VR', 'IOS'];
export let poStatus = 'brak';
let playPromise = null, anonPromise = null, lastClient = null, playPo = null;
function resetPlaySession(){ playPromise = null; anonPromise = null; lastClient = null; playPo = null; poStatus = 'brak'; }

async function fetchDataSyncId(cookie) {
  try {
    const html = await (await nativeFetch('https://www.youtube.com/', { headers: { cookie } })).text();
    const m = html.match(/"DATASYNC_ID":"([^"]+)"/);
    return m ? m[1].split('||')[0] : null;
  } catch { return null; }
}
async function poToken(binding, minLeft = 300000) {
  const saved = (() => { try { return JSON.parse(Preferences.getSync('po2') || 'null'); } catch { return null; } })();
  if (saved && saved.binding === binding && saved.exp > Date.now() + minLeft) return saved;
  const { mintPoToken } = require('./minter');
  const started = Date.now();
  const r = await mintPoToken(binding);
  const ttl = Math.min(Math.max(600, r.ttl), 6 * 3600) * 1000;
  const made = { binding, token: r.token, exp: Date.now() + ttl, at: Date.now() };
  Preferences.setSync('po2', JSON.stringify(made));
  console.info('[PO] minted in', Date.now() - started, 'ms, valid', Math.round(ttl / 60000), 'min');
  return made;
}

// New YouTube player version: analyse it natively (throwaway JavaScriptCore) and put the result in
// youtubei.js's player cache, so Innertube.create finds it there and never parses the player in Hermes.
// Older IPAs without extractPlayer: youtubei.js does it itself as before.
// The throwaway JavaScriptCore (iOS) / JavaScriptSandbox (Android) context has no structuredClone, which
// the bundled parser calls for some string literals: the analysis failed and youtubei.js then parsed the
// player in Hermes (1.6 s JS stall). A plain deep copy is enough for the parser's literal nodes.
const CLONE_POLYFILL = "if(typeof structuredClone==='undefined'){globalThis.structuredClone=function c(v){if(v===null||typeof v!=='object')return v;if(v instanceof RegExp)return new RegExp(v.source,v.flags);if(Array.isArray(v))return v.map(c);var o={};for(var k in v)if(Object.prototype.hasOwnProperty.call(v,k))o[k]=c(v[k]);return o;};}\n";
let ensuring = null;
function ensurePlayer(player_id) {
  if (!ensuring) { ensuring = ensurePlayerOnce(player_id).finally(() => { ensuring = null; }); }
  return ensuring;
}
async function ensurePlayerOnce(player_id) {
  try {
    if (typeof DripAudio.extractPlayer !== 'function' || await ytCache.get(player_id)) return;
    const t0 = Date.now();
    const m0 = await DripAudio.diag().catch(() => null);
    const json = await DripAudio.extractPlayer(`https://www.youtube.com/s/player/${player_id}/player_es6.vflset/en_US/base.js`, CLONE_POLYFILL + extractorSource);
    if (!json) return;
    const data = JSON.parse(json);
    await Player.fromSource(player_id, { cache: ytCache, signature_timestamp: parseInt(data.exportedRawValues?.signatureTimestampVar) || 0, data });
    const m1 = await DripAudio.diag().catch(() => null);
    console.info('[player] analysed natively', player_id, Date.now() - t0, 'ms; memory', Math.round(m0?.mem || 0), '->', Math.round(m1?.mem || 0), 'MB');
    // and once more a bit later, after the throwaway context has been freed
    setTimeout(() => { DripAudio.diag().then((m2) => console.info('[player] memory 5 s later', Math.round(m2?.mem || 0), 'MB')).catch(() => {}); }, 5000);
  } catch (e) { console.warn('[player] native analysis failed', String(e?.message || e).slice(0, 160)); }
}

function session(withAccount, commit = (po) => { playPo = po; }, minLeft) {
  return (async () => {
    const player_id = await getPlayerId();
    await ensurePlayer(player_id);
    const cookie = withAccount ? (await Preferences.get({ key: COOKIE_KEY })).value || undefined : undefined;
    const base = { player_id, fetch: nativeFetch, cache: ytCache, enable_session_cache: false, retrieve_player: true, lang: 'pl', location: 'PL', cookie, user_agent: WEB_UA };
    if (!withAccount) return Innertube.create({ ...base, generate_session_locally: false });
    const first = await Innertube.create({ ...base, generate_session_locally: false });
    const visitorData = first.session.context.client.visitorData;
    let binding = visitorData;
    if (cookie) { const ds = await fetchDataSyncId(cookie); if (ds) binding = ds; }
    console.info('[PO] binding', cookie ? (binding !== visitorData ? 'konto (DataSync ID)' : 'visitorData — brak DataSync ID mimo konta') : 'visitorData (bez konta)');
    try {
      const po = await poToken(binding, minLeft), po_token = po.token;
      poStatus = 'ok' + (cookie ? ' (konto)' : '');
      const yt = await Innertube.create({ ...base, visitor_data: visitorData, po_token });
      commit({ po_token, binding, visitorData, exp: po.exp, at: po.at || 0 });
      return yt;
    } catch (e) {
      poStatus = 'błąd: ' + String(e?.message || e).slice(0, 200);
      console.warn('[PO]', poStatus);
      return first;
    }
  })();
}
function getPlayYT() {
  if (!playPromise) { const job = playPromise = session(true); job.catch(() => { if (playPromise === job) playPromise = null; }); return job; }
  // The session used to live as long as the app with the token it started with (valid 6 h at most): after
  // hours of listening YouTube held every download back until a timeout.
  if (!playPo) return playPromise; // still starting, or no token could be made (see renewIfDue)
  const left = playPo.exp - Date.now(), ahead = Math.min(RENEW_AHEAD, (playPo.exp - playPo.at) / 3);
  if (left > ahead) return playPromise;
  const renewed = renewPlaySession('expires in ' + Math.round(left / 60000) + ' min', ahead);
  if (left > 0) return playPromise; // still good: the new one takes over when it is ready
  const old = playPromise;
  return Promise.race([renewed, new Promise((r) => setTimeout(r, 8000))]).then(() => playPromise || old);
}
const RENEW_AHEAD = 60 * 60000, RENEW_EVERY = 10 * 60000;
let renewing = null, renewTriedAt = 0;
/** New playback session and token next to the running one, swapped in when ready; true = swapped. */
function renewPlaySession(why, minLeft) {
  if (renewing) return renewing;
  if (!playPromise || Date.now() - renewTriedAt < RENEW_EVERY) return Promise.resolve(false);
  renewTriedAt = Date.now();
  const cur = playPromise;
  let po = null;
  console.info('[PO] renewing:', why);
  renewing = session(true, (x) => { po = x; }, minLeft).then((yt) => {
    if (!po || playPromise !== cur) return false; // no token this time, or signed in/out meanwhile
    playPo = po; playPromise = Promise.resolve(yt);
    return true;
  }).catch((e) => { console.warn('[PO] renewal failed', String(e?.message || e).slice(0, 120)); return false; }).finally(() => { renewing = null; });
  return renewing;
}
// YouTube refused the token in the middle of a download: unless it is brand new, get another one.
const tokenRefused = () => (playPo && Date.now() - playPo.at > RENEW_EVERY ? renewPlaySession('refused', Infinity) : Promise.resolve(false));
// Minting needs a WebView, which iOS may hold still in the background: renew while the app is on screen.
AppState.addEventListener('change', (st) => { if (st === 'active') renewIfDue(); });
function renewIfDue() {
  if (!playPromise) return;
  void playPromise.then(() => (playPo ? getPlayYT() : renewPlaySession('no token', 300000))).catch(() => {});
}
function getAnonYT() {
  if (!anonPromise) { const job = anonPromise = session(false); job.catch(() => { if (anonPromise === job) anonPromise = null; }); }
  return anonPromise;
}
export const audioClient = () => lastClient;
export function initPlaybackWarmup() { void getPlayYT().catch(() => {}); }

const uaFor = (client) => Constants?.CLIENTS?.[client]?.USER_AGENT;

// Best AAC (m4a) audio-only stream: a direct googlevideo URL the native downloader fetches into a file.
export async function audioSource(id, signal) {
  await getYT().catch(() => {}); // sets the account cookie the request headers are signed with
  const signed = !!currentCookie;
  const all = SIGNED_CLIENTS.map((c) => [c, true]).concat(ANON_CLIENTS.map((c) => [c, false]));
  const order = lastClient ? [...all.filter(([c]) => c === lastClient), ...all.filter(([c]) => c !== lastClient)] : all;
  const errs = [];
  for (const [client, account] of order) {
    checkAbort(signal);
    try {
      const yt = account ? await getPlayYT() : await getAnonYT();
      checkAbort(signal);
      const f = await yt.getStreamingData(id, { type: 'audio', quality: 'best', format: 'mp4', client });
      checkAbort(signal); // skipped meanwhile: stop here, don't try the other clients
      if (!f?.url) throw new Error('brak URL');
      const bytes = Number(f.content_length) || 0;
      const url = bytes ? f.url + (f.url.includes('?') ? '&' : '?') + 'range=0-' + (bytes - 1) : f.url;
      /** @type {Record<string, string>} */
      const headers = {};
      const ua = uaFor(client);
      if (ua) headers['User-Agent'] = ua;
      lastClient = client;
      console.info('[audio]', id, client, account ? 'konto' : 'anonim', f.itag, bytes, 'B');
      return { url, headers, mime: f.mime_type || 'audio/mp4', bytes, client };
    } catch (e) {
      if (e?.name === 'AbortError') throw e;
      errs.push(client + ': ' + String(e?.message || e).slice(0, 80));
      console.warn('[audio]', id, client, 'odrzucony:', String(e?.message || e).slice(0, 120));
    }
  }
  throw new Error('audio' + (signed ? '' : ' (niezalogowany)') + ': ' + errs.join(' | '));
}


// SABR: YouTube's own streaming protocol (what the web player uses; MWEB/WEB give no direct URLs any
// more). Ported from Boss: the account session + PO token, audio-only AAC, chunks handed to onChunk as
// they arrive (the caller appends them to the file). Expo's fetch streams the response bodies.
const b64urlToBytes = (t) => {
  const b = t.replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(b.padEnd(b.length + ((4 - (b.length % 4)) % 4), '='));
  const u = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
  return u;
};
const SABR_CLIENTS = { MWEB: { id: 2, version: '2.20260205.04.01' }, WEB: { id: 1, version: null } };
export const sabrAudioChunks = (id, cbs = {}, client = 'WEB', signal) => sabrChunks(id, cbs, client, signal, false);
// The music video's picture for the Teledysk tab: the same signed-in SABR session as the audio (IOS HLS
// and the direct-URL clients are refused now), the video track kept (H.264 MP4 up to 720p). The sound stays
// with the audio engine.
export const sabrVideoChunks = (id, cbs = {}, client = 'WEB', signal) => sabrChunks(id, cbs, client, signal, true);
const isAv1 = (f) => /av01/.test(f?.mimeType || '');
// What YouTube calls the quality: a wide film in 1080p is 1920x800, an upright one 1080x1920.
const level = (f) => { const w = f?.width || 0, h = f?.height || 0; return !w || !h ? h : w >= h ? Math.max(h, Math.round(w * 9 / 16)) : w; };
// Playable here. AV1 without the 10-bit (HDR) versions: they would come out grey or too bright next to the rest of the app.
const playable = (formats, av1) => formats.filter((f) => /video\/mp4/.test(f.mimeType || '') && (/avc1/.test(f.mimeType) || (av1 && isAv1(f) && !/av01\.[\w.]*\.10/.test(f.mimeType))));
const pickVideo = (max, av1) => (formats) => {
  const mp4 = playable(formats, av1);
  const ok = mp4.filter((f) => level(f) <= max + 8);
  const pool = ok.length ? ok : mp4.length ? mp4.sort((a, b) => level(a) - level(b)).slice(0, 1) : formats.filter((f) => /video\/mp4/.test(f.mimeType || ''));
  // The tallest, then 30 fps over 60, then the best bitrate. (30 fps first gave 480p on every 60 fps clip.)
  const fps = (f) => ((f.fps || 30) > 30 ? 1 : 0);
  return pool.sort((a, b) => level(b) - level(a) || fps(a) - fps(b) || Number(isAv1(b)) - Number(isAv1(a)) || (b.bitrate || 0) - (a.bitrate || 0))[0];
};
async function sabrChunks(id, { onMeta, onChunk, onProgress, maxHeight = 720, av1 = false } = {}, client = 'WEB', signal, video = false) {
  const check = () => checkAbort(signal);
  check();
  // Where the time of a download went, one log line each: our network (net) or YouTube telling us to wait
  // (backoff, which the SABR library obeys without a word).
  const t = { start: Date.now(), session: 0, info: 0, first: 0, gap: 0, cuts: 0, timeouts: 0, bad: '', token: 0, reqs: 0, net: 0, slowest: 0, backoff: 0, hosts: new Set() };
  let live = null;
  let yt = await getPlayYT();
  t.session = Date.now() - t.start;
  const po = playPo;
  let po_token = po?.po_token;
  const binding = po?.binding, visitorData = po?.visitorData;
  const anonymous = !(binding && binding !== visitorData);
  const loadInfo = async () => {
    check();
    const info = await yt.getBasicInfo(id, { client, po_token }); check();
    const url = info.streaming_data?.server_abr_streaming_url;
    return {
      info,
      serverAbrStreamingUrl: url ? await yt.session.player.decipher(url) : undefined,
      videoPlaybackUstreamerConfig: info.player_config?.media_common_config?.media_ustreamer_request_config?.video_playback_ustreamer_config,
    };
  };
  const first = await loadInfo();
  t.info = Date.now() - t.start - t.session;
  const info = first.info, sd = info.streaming_data, ps = info.playability_status;
  if (ps && ps.status && ps.status !== 'OK') throw new Error('SABR: ' + ps.status + ' ' + (ps.reason || ''));
  if (!sd?.server_abr_streaming_url) throw new Error('SABR ' + client + ': brak URL');
  if (!first.videoPlaybackUstreamerConfig) throw new Error('SABR: brak ustreamer config');
  const formats = (sd.adaptive_formats || []).map((f) => buildSabrFormat(f));
  const c = yt.session.context.client;
  let cfg = { serverAbrStreamingUrl: first.serverAbrStreamingUrl, videoPlaybackUstreamerConfig: first.videoPlaybackUstreamerConfig };
  let meta = null, bytes = 0, sps = '';
  const durationMsTotal = Number(sd.adaptive_formats?.find((f) => f.mime_type?.startsWith(video ? 'video/mp4' : 'audio/mp4'))?.approx_duration_ms) || 0;

  // Each SABR response is read to the end, then handed over as a finished body. Expo's streamed body
  // did not report its end, so every request hung until the 25 s watchdog (~20 s of audio per cut).
  const sabrFetch = async (input, init) => {
    check();
    // Both the download's signal (skip) and SABR's own per-request timeout must be able to abort.
    const ctl = new AbortController();
    const fwd = () => ctl.abort();
    signal?.addEventListener('abort', fwd, { once: true });
    init?.signal?.addEventListener?.('abort', fwd, { once: true });
    if (signal?.aborted || init?.signal?.aborted) ctl.abort();
    const t0 = Date.now();
    t.reqs++; t.backoff += Number(live?.nextRequestPolicy?.backoffTimeMs) || 0;
    // A request that hangs (dead edge server, lost connection) used to wait for the system timeout,
    // 30+ s per track. Give it 10 s, then fail like a timeout (not an abort, so SABR retries on its
    // fallback server instead of stopping). A clip's answers are megabytes: on a slow net one takes longer than that.
    let timer;
    const timeout = new Promise((_, rej) => { timer = setTimeout(() => { t.timeouts++; rej(new Error('The request timed out.')); ctl.abort(); }, video ? 30000 : 10000); });
    let r, buf;
    try {
      [r, buf] = await Promise.race([
        (async () => { const x = await nativeFetch(input, { ...init, signal: ctl.signal, mtbPriority: () => 1 }); return [x, new Uint8Array(await x.arrayBuffer())]; })(),
        timeout,
      ]);
    } finally { clearTimeout(timer); const ms = Date.now() - t0; t.net += ms; t.slowest = Math.max(t.slowest, ms); }
    if (!r.ok) t.bad += ' ' + r.status;
    try { t.hosts.add(new URL(String(input?.url || input)).hostname.split('.')[0]); } catch { /* */ }
    if (sabrLogBudget > 0) console.info('[SABR] response', r.status, buf.byteLength, 'B in', Date.now() - t0, 'ms');
    check();
    return {
      ok: r.ok, status: r.status, statusText: r.statusText, headers: r.headers, url: r.url, redirected: r.redirected,
      body: new ReadableStream({ start(c) { if (buf.byteLength) c.enqueue(buf); c.close(); } }),
      arrayBuffer: async () => buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength),
      text: async () => new TextDecoder().decode(buf),
    };
  };
  sabrLogBudget = 0; // set >0 to log SABR steps into the black box
  const runSession = (startTimeMs, snapshot) => new Promise((resolve, reject) => {
    const sabr = new SabrStream({
      videoId: id,
      fetchFunction: sabrFetch,
      serverAbrStreamingUrl: cfg.serverAbrStreamingUrl,
      videoPlaybackUstreamerConfig: cfg.videoPlaybackUstreamerConfig,
      poToken: po_token,
      formats,
      clientInfo: { clientName: SABR_CLIENTS[client].id, clientVersion: SABR_CLIENTS[client].version || c.clientVersion, osName: c.osName, osVersion: c.osVersion },
      callbacks: {
        // Logged in, the GVS token is bound to the account: the cached one is the right one.
        // SABR wants the token as bytes (Boss's minter.mint() gave bytes); a string broke the next request
        // ("invalid uint32: undefined").
        onMintPoToken: po_token ? async () => b64urlToBytes(po_token) : undefined,
        onReloadPlayerResponse: async () => {
          const r = await loadInfo();
          return { serverAbrStreamingUrl: r.serverAbrStreamingUrl, videoPlaybackUstreamerConfig: r.videoPlaybackUstreamerConfig };
        },
      },
    });
    live = sabr;
    let bufferedMs = startTimeMs, pending = false, sabrErr = null;
    try { sabr.on('streamProtectionStatusUpdate', (x) => { sps = String(x?.status ?? ''); pending = x?.status === 2 || x?.status === 3; }); } catch { /* */ }
    try { sabr.on('trackStateUpdate', (tc) => { const b = tc?.buffered; if (Number.isFinite(b) && b > bufferedMs) bufferedMs = b; }); } catch { /* */ }
    try { sabr.on('error', (e) => { sabrErr = e; }); } catch { /* */ }
    const { audioStream, videoStream, selectedFormats } = sabr.start({
      ...(video
        // SABR no longer serves video alone: video + the smallest audio, the audio part is thrown away.
        ? { enabledTrackTypes: EnabledTrackTypes.VIDEO_AND_AUDIO, videoFormat: pickVideo(maxHeight, av1), audioPreferences: { container: 'mp4', preferredAudioCodec: 'aac', quality: 'AUDIO_QUALITY_MEDIUM' } }
        : { enabledTrackTypes: EnabledTrackTypes.AUDIO_ONLY, audioPreferences: { container: 'mp4', preferredAudioCodec: 'aac', quality: 'AUDIO_QUALITY_MEDIUM' } }),
      isPostLiveDvr: false,
      ...(snapshot ? { snapshot } : { startTimeMs }),
    });
    if (!meta) {
      const fmt = video ? selectedFormats?.videoFormat : selectedFormats?.audioFormat;
      meta = { mime: fmt?.mimeType || (video ? 'video/mp4' : 'audio/mp4; codecs="mp4a.40.2"'), durationMs: Number(fmt?.approxDurationMs) || durationMsTotal, height: video ? level(fmt) : 0, fps: fmt?.fps || 0, av1: video && isAv1(fmt),
        // The best of this clip that plays here, and the best YouTube has at all.
        best: video ? Math.max(0, ...playable(formats, av1).map(level)) : 0, top: video ? Math.max(0, ...formats.map(level)) : 0 };
      onMeta?.(meta);
    }
    const other = video ? audioStream : videoStream;
    if (other) (async () => { const r = other.getReader(); try { for (;;) { const { done } = await r.read(); if (done) break; } } finally { try { r.releaseLock(); } catch { /* */ } } })().catch(() => {});
    const reader = (video ? videoStream : audioStream).getReader();
    const abort = () => { Promise.resolve(sabr.abort()).catch(() => {}); reader.cancel().catch(() => {}); };
    signal?.addEventListener('abort', abort, { once: true });
    if (signal?.aborted) abort();
    let lastChunk = Date.now(), cut = false, snap = null;
    const startBytes = bytes;
    // Attestation wall: stop early, resume in a new session from a snapshot of what we have.
    const watchdog = setInterval(() => {
      const idle = Date.now() - lastChunk;
      if ((pending && idle > (video ? 9000 : 5000)) || idle > (video ? 33000 : 12000)) {
        cut = true; clearInterval(watchdog);
        try { const tracks = sabr.trackCollection?.snapshot?.() || []; if (tracks.length) snap = { playerTimeMs: bufferedMs, tracks }; } catch (e) { console.warn('[SABR] snapshot failed', e?.message); }
        Promise.resolve(sabr.abort()).catch(() => {});
        reader.cancel(new Error('stall')).catch(() => {});
      }
    }, 1000);
    (async () => {
      try {
        for (;;) {
          let res;
          try { res = await reader.read(); } catch (e) { if (cut) break; throw e; }
          check();
          if (res.done) break;
          if (!t.first) t.first = Date.now() - t.start; else t.gap = Math.max(t.gap, Date.now() - lastChunk);
          await onChunk?.(res.value);
          bytes += res.value.byteLength;
          lastChunk = Date.now();
          onProgress?.(bytes);
        }
        clearInterval(watchdog);
        if (sabrErr && !cut) throw sabrErr;
        resolve({ cut, endMs: bufferedMs, snapshot: snap, gained: bytes - startBytes });
      } catch (e) { clearInterval(watchdog); reject(e); }
      finally { signal?.removeEventListener('abort', abort); try { reader.releaseLock(); } catch { /* */ } }
    })();
  });

  const report = (end) => {
    const ms = Date.now() - t.start;
    if (!signal?.aborted) console.info('[SABR]', ms > 4000 ? 'slow' : 'time', id, ms, 'ms', end, '| requests', t.reqs, 'net', t.net, 'slowest', t.slowest, 'backoff', t.backoff, 'hosts', [...t.hosts].join(',') || '-', '| session', t.session, 'info', t.info, 'first byte', t.first, 'longest pause', t.gap, 'cuts', t.cuts, 'timeouts', t.timeouts, 'token wait', t.token, 'sps', sps || '-', 'http', t.bad || 'ok', 'token age', playPo ? Math.round((Date.now() - playPo.at) / 60000) + ' min' : 'none', AppState.currentState);
  };
  let startMs = 0, snapshot = null;
  try { for (let n = 0; n < 40; n++) {
    check();
    let r;
    try { r = await runSession(startMs, snapshot); }
    catch (e) { check(); throw new Error('SABR: ' + (e?.message || e) + ' po ' + Math.round(bytes / 1024) + ' KB (sps ' + sps + ')'); }
    const total = meta?.durationMs || durationMsTotal;
    if (!r.cut || (total && r.endMs >= total - 1500)) break;
    if (anonymous) throw new Error('SABR: limit gościa po ' + Math.round(bytes / 1024) + ' KB');
    if (n > 0 && (r.gained < 20000 || r.endMs <= startMs)) throw new Error('SABR: stanął po ' + Math.round(bytes / 1024) + ' KB (sps ' + sps + ')');
    console.info('[SABR] session', n + 1, 'cut at', r.endMs, 'ms, sps', sps, Math.round(bytes / 1024), 'KB, continuing');
    startMs = r.endMs; snapshot = r.snapshot; t.cuts++;
    if (sps === '2' || sps === '3') {
      // Held back once is often just a moment: go on at once with what we have, a new token is made aside.
      // Held back again in the same track: the token is the problem, wait for the new one.
      const w = Date.now(), renewed = tokenRefused();
      if (t.cuts > 1) await Promise.race([renewed, new Promise((ok) => setTimeout(ok, 12000))]);
      t.token += Date.now() - w; check();
      yt = await getPlayYT(); po_token = playPo?.po_token || po_token;
    }
    const next = await loadInfo();
    cfg = { serverAbrStreamingUrl: next.serverAbrStreamingUrl, videoPlaybackUstreamerConfig: next.videoPlaybackUstreamerConfig };
  } } catch (e) { report('failed'); throw e; }
  report('done');
  return { ...meta, bytes, netMs: t.net };
}

export async function streamUrl(id, mode, client) {
  const yt = await getPlayYT();
  if (mode === 'video' && client === 'IOS') {
    const info = await yt.getBasicInfo(id, { client: 'IOS' });
    if (info.streaming_data?.hls_manifest_url) return info.streaming_data.hls_manifest_url;
  }
  const base = mode === 'video'
    ? { type: 'video+audio', quality: 'best', format: 'mp4', client }
    : { type: 'audio', quality: 'best', format: 'mp4', client };
  const f = await yt.getStreamingData(id, base);
  return f?.url || null;
}

// Music video for the Teledysk tab, on the same signed-in session as the audio. Tried in order:
// 1) HLS from the IOS client of the account session with its PO token on the manifest path (without
//    it YouTube answered 400), 2) the same from the anonymous session, 3) a progressive MP4 with
//    audio (lower quality, but plays everywhere). Returns what expo-video needs.
export async function videoSource(id) {
  const errs = [];
  for (const [label, get] of [['konto', getPlayYT], ['anonim', getAnonYT]]) {
    try {
      const yt = await get();
      const info = await yt.getBasicInfo(id, { client: 'IOS' });
      let u = info.streaming_data?.hls_manifest_url;
      if (!u) throw new Error('brak HLS (' + (info.playability_status?.status || '?') + ')');
      const pot = label === 'konto' ? playPo?.po_token : null;
      if (pot && !u.includes('/pot/')) u = u.replace(/\/$/, '') + '/pot/' + pot;
      console.info('[video]', id, 'HLS', label);
      return { url: u, headers: {}, kind: 'hls' };
    } catch (e) { errs.push('HLS ' + label + ': ' + String(e?.message || e).slice(0, 80)); }
  }
  for (const [client, account] of SIGNED_CLIENTS.map((c) => [c, true]).concat(ANON_CLIENTS.map((c) => [c, false]))) {
    try {
      const yt = account ? await getPlayYT() : await getAnonYT();
      const f = await yt.getStreamingData(id, { type: 'video+audio', quality: 'best', format: 'mp4', client });
      if (!f?.url) throw new Error('brak URL');
      const headers = {};
      const ua = uaFor(client);
      if (ua) headers['User-Agent'] = ua;
      console.info('[video]', id, 'MP4', client, f.quality_label || f.itag);
      return { url: f.url, headers, kind: 'mp4' };
    } catch (e) { errs.push(client + ': ' + String(e?.message || e).slice(0, 60)); }
  }
  throw new Error('teledysk: ' + errs.join(' | '));
}

export async function hlsUrl(id) {
  const yt = await getPlayYT();
  const info = await yt.getBasicInfo(id, { client: 'IOS' });
  const u = info.streaming_data?.hls_manifest_url;
  if (!u) throw new Error('brak HLS (' + (info.playability_status?.status || '?') + ')');
  return u;
}

// Image bytes (cover colors read the pixels with Skia).
export async function imageBytes(url) {
  const r = await nativeFetch(url);
  if (!r.ok) throw new Error('img ' + r.status);
  return new Uint8Array(await r.arrayBuffer());
}

// Album tracks often have a linked music video ("counterpart"); its HLS stream works.
export async function counterpartId(id) {
  const yt = await getYT();
  const panel = await yt.music.getUpNext(id, false);
  for (const it of panel.contents || []) {
    const primary = it.primary || it;
    const vid = primary.video_id || primary.id;
    if (vid !== id) continue;
    const cp = it.counterpart?.[0];
    if (cp?.video_id) return cp.video_id;
  }
  return null;
}

export async function rate(id, like) {
  const yt = await getYT();
  return like ? yt.interact.like(id) : yt.interact.removeRating(id);
}
