// Dripring data engine: the proven yt.js/po.js code running headless in a WebView.
// It renders nothing; the React Native app talks to it through bridge.js.
import * as yt from '../../src/yt.js';
import { serve, emit } from './bridge.js';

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
      return { mime: r.mime, bytes, chunks: sent };
    } finally { jobs.delete(jobId); }
  },
  cancel: (jobId) => { jobs.get(jobId)?.abort(); return true; },
});
