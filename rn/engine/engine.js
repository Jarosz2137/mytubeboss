// Dripring data engine: the proven yt.js/po.js code running headless in a WebView.
// It renders nothing; the React Native app talks to it through bridge.js.
import { getLogs } from '../../src/debuglog.js';
import * as yt from '../../src/yt.js';
import { serve, emit } from './bridge.js';
import { coverColors } from '../../src/colors.js';
import { readPlaylist, matchTracks } from '../../src/importer.js';
import { getLyrics } from '../../src/lyrics.js';
import { computeBeat } from '../../src/beatCompute.js';

// Last few downloads kept in memory so BEAT can analyse the current track without sending it back.
const recent = new Map();
const remember = (id, parts, mime) => { recent.delete(id); recent.set(id, { parts, mime }); while (recent.size > 3) recent.delete(recent.keys().next().value); };

const CHUNK = 256 * 1024; // bytes per message (base64 ~340 KB)
const b64 = (u8) => { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); };
const jobs = new Map();

serve({
  ping: () => ({ ok: true, ua: navigator.userAgent }),
  isSignedIn: () => yt.isSignedIn(),
  signInWithCookie: (raw) => yt.signInWithCookie(raw),
  signOut: () => yt.signOut(),
  home: (filter) => yt.home(filter),
  search: (q) => yt.search(q),
  suggestions: (q) => yt.suggestions(q),
  playlist: (id) => yt.playlist(id),
  album: (id) => yt.album(id),
  artist: (id) => yt.artist(id),
  library: () => yt.library(),
  upNext: (id) => yt.upNext(id),
  related: (id) => yt.related(id),
  warmup: () => { yt.initPlaybackWarmup(); return true; },
  // Whole audio track through SABR; bytes go to the host as 'audio' events while downloading.
  download: async (jobId, id) => {
    const ctrl = new AbortController();
    jobs.set(jobId, ctrl);
    let sent = 0;
    try {
      const r = await yt.sabrAudioChunks(id, {
        onMeta: (meta) => emit('audio', { jobId, meta }),
        onChunk: (u8) => {
          for (let i = 0; i < u8.length; i += CHUNK) {
            const part = u8.subarray(i, i + CHUNK);
            emit('audio', { jobId, seq: sent++, b64: b64(part) });
          }
        },
      }, 'WEB', ctrl.signal);
      const bytes = r.parts.reduce((n, p) => n + p.byteLength, 0);
      if (bytes < 10000) throw new Error('SABR: za mały plik (' + bytes + ' B)');
      remember(id, r.parts, r.mime);
      return { mime: r.mime, bytes, chunks: sent };
    } finally { jobs.delete(jobId); }
  },
  cancel: (jobId) => { jobs.get(jobId)?.abort(); return true; },
  // Same palette code as Boss (3 cover colors + hybrid accent), computed on a canvas in the engine.
  coverColors: (url) => coverColors(url),
  // A track the app already had on disk: its bytes arrive in chunks, then analyse() can run.
  feedBytes: (id, seq, total, mime, b64s) => {
    const bin = atob(b64s), u = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
    const key = 'feed:' + id;
    const job = recent.get(key) || { parts: [], mime };
    job.parts[seq] = u;
    recent.delete(key); recent.set(key, job);
    if (job.parts.filter(Boolean).length === total) { recent.delete(key); remember(id, job.parts, mime); }
    while (recent.size > 4) recent.delete(recent.keys().next().value);
    return true;
  },
  // BEAT like Boss: decode at 8 kHz mono, then the same computeBeat (drop, beat grid, energy structure).
  analyse: async (id) => {
    const job = recent.get(id);
    if (!job) return null;
    const OAC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
    const bytes = await new Blob(job.parts, { type: (job.mime || '').split(';')[0] }).arrayBuffer();
    const decoded = await new OAC(1, 8000, 8000).decodeAudioData(bytes);
    const channels = Array.from({ length: decoded.numberOfChannels }, (_, i) => decoded.getChannelData(i));
    const r = await computeBeat(channels, decoded.sampleRate, { yieldWork: true });
    // Envelope (bass hits) and 8 band curves at 50 Hz, quantised to bytes for the trip to the app.
    const q = (f32) => { const u = new Uint8Array(f32.length); for (let i = 0; i < f32.length; i++) u[i] = Math.max(0, Math.min(255, Math.round(f32[i] * 255))); return b64(u); };
    return { drop: Number.isFinite(r.drop) ? r.drop : null, bpm: r.grid?.bpm || null, structure: r.structure ? { duration: r.structure.duration, sections: r.structure.sections } : null,
      env: q(r.env), bands: r.bands.map(q) };
  },
  // Video mode: HLS of the music video (or the linked video of an album track), like Boss.
  hlsUrl: async (id) => { try { return await yt.hlsUrl(id); } catch (e) { const cid = await yt.counterpartId(id).catch(() => null); if (cid) return yt.hlsUrl(cid); throw e; } },
  // Engine's own console black box (Boss debuglog.js), for "Kopiuj logi".
  logs: () => getLogs(),
  // Lyrics from LRCLIB (Boss lyrics.js): synced lines when available. Track in Boss shape.
  lyrics: (t) => getLyrics(t),
  // Like / unlike on YouTube Music.
  rate: (id, like) => yt.rate(id, like),
  // Import from Spotify / Apple Music (Boss's importer): read the public page, then find each track on YouTube.
  importRead: (link) => readPlaylist(link),
  importMatch: (tracks) => matchTracks(tracks, (done, total, matched) => emit('importProgress', { done, total, matched })),
  // Hidden feature switches (kept in the engine's localStorage, like Boss keeps them in its own).
  getFlag: (name) => { try { return JSON.parse(localStorage.getItem('drip.features') || '{}')[name] === true; } catch { return false; } },
  toggleFlag: (name) => { let f = {}; try { f = JSON.parse(localStorage.getItem('drip.features') || '{}'); } catch { /* */ } f[name] = !f[name]; localStorage.setItem('drip.features', JSON.stringify(f)); return f[name]; },
});
