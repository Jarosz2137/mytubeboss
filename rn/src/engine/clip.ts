// The music video's picture (video track only) for the Teledysk tab. It is played while it still downloads: the file
// only ever holds whole fragments, and take() gives a copy of what is there (instant on iOS: the disk shares the
// blocks). The finished ones are kept, the last 3.
import { Directory, File, Paths } from 'expo-file-system';

import { clipHeight, clipPrefs, noteSpeed, wantAv1, type ClipQuality } from '../store/clipPrefs';
import { jsonFile } from '../store/jsonFile';
import { record } from '../store/log';
import { sabrVideoChunks } from '../yt/yt.js';
import { mp4Parts } from './mp4Parts';

export type Reel = { uri: string; /** seconds it can be played to; Infinity = the whole clip */ until: number };
export type Feed = {
  /** Seconds ready so far. */ until: number; done: boolean; err: string; bytes: number; av1: boolean;
  take: () => Reel | null; close: () => void;
};
const files = () => { try { return new Directory(Paths.cache).list().filter((x): x is File => x instanceof File && /^video-/.test(x.name)); } catch { return []; } };
const drop = (f: File) => { try { if (f.exists) f.delete(); } catch { /* */ } };
let serial = 0;
/** The best quality of a clip that plays here, once it was looked up. Kept on disk: a clip already downloaded isn't looked up again. */
const best = jsonFile<Record<string, number>>('clip-best.json', {});
export const clipBest = (vid: string) => best.get()[vid] || 0;
function keepBest(vid: string, p: number) {
  if (!p || best.get()[vid] === p) return;
  const all = Object.entries(best.get()).filter(([k]) => k !== vid).slice(-200);
  best.set(Object.fromEntries([...all, [vid, p]]));
}

export function openClip(vid: string, q?: ClipQuality): Feed {
  const max = clipHeight(q), av1 = wantAv1(), tag = av1 ? '-av1' : '';
  // One already here? A quality picked by hand means exactly that one; on Auto a better one will do.
  for (const h of [1440, 1080, 720, 480, 360].filter((x) => ((q ?? clipPrefs().q) === 'auto' ? x >= max : x === max))) {
    const f = new File(Paths.cache, `video-${vid}-${h}${tag}.mp4`);
    if (f.exists && (f.size ?? 0) > 100000) return { until: Infinity, done: true, err: '', bytes: f.size ?? 0, av1, take: () => ({ uri: f.uri, until: Infinity }), close: () => {} };
  }
  const key = `video-${vid}-${max}${tag}`, run = ++serial;
  for (const f of files()) if (!f.name.startsWith(key) && /\.(part|cut)/.test(f.name)) drop(f); // left by an earlier run
  const part = new File(Paths.cache, `${key}.${run}.part`), whole = new File(Paths.cache, `${key}.mp4`);
  const ctrl = new AbortController(), copies: File[] = [];
  let closed = false;
  const feed: Feed = {
    until: 0, done: false, err: '', bytes: 0, av1: false,
    take() {
      if (feed.done) return { uri: whole.uri, until: Infinity };
      if (!feed.until) return null;
      const c = new File(Paths.cache, `${key}.${run}.cut${copies.length}.mp4`);
      drop(c);
      part.copySync(c);
      copies.push(c);
      return { uri: c.uri, until: feed.until };
    },
    close() { closed = true; if (!feed.done) ctrl.abort(); setTimeout(() => copies.forEach(drop), 3000); },
  };
  void (async () => {
    const errs: string[] = [];
    for (const client of ['WEB', 'MWEB'] as const) {
      const t0 = Date.now();
      let firstAt = 0;
      drop(part); part.create();
      const h = part.open();
      try {
        const parts = mp4Parts((u8) => h.writeBytesSync(u8));
        const r: any = await sabrVideoChunks(vid, {
          maxHeight: max, av1,
          onMeta: (m: any) => { feed.av1 = !!m.av1; keepBest(vid, m.best); },
          onChunk: (u8: Uint8Array) => { parts.push(u8); feed.until = parts.until; if (!firstAt && parts.until > 0) firstAt = Date.now() - t0; },
          onProgress: (b: number) => { feed.bytes = b; },
        }, client, ctrl.signal);
        parts.end();
        if (parts.sidxAt >= 0) { h.offset = parts.sidxAt + 4; h.writeBytesSync(new Uint8Array([115, 105, 100, 120])); } // whole again: the index back in its place
        h.close();
        const size = part.size ?? 0;
        if (size < 100000) throw new Error(`za mały plik (${size} B)`);
        drop(whole);
        part.moveSync(whole);
        feed.done = true;
        noteSpeed(r.bytes, r.netMs);
        record(`[video] ${vid} ${size} B ${r.height || '?'}p${r.fps || ''} ${r.av1 ? 'AV1' : 'H.264'} (asked ${max}, best here ${r.best}, on YouTube ${r.top}) SABR ${client}, playable after ${firstAt} ms, whole after ${Date.now() - t0} ms`);
        files().filter((x) => /-\d+(-av1)?\.mp4$/.test(x.name) && x.name !== `${key}.mp4`).sort((a, b) => (b.modificationTime || 0) - (a.modificationTime || 0)).slice(2).forEach(drop);
        return;
      } catch (e: any) {
        try { h.close(); } catch { /* */ }
        if (closed) { drop(part); return; }
        feed.until = 0;
        errs.push(client + ': ' + String(e?.message || e).slice(0, 120));
      }
    }
    drop(part);
    feed.err = 'teledysk: ' + errs.join(' | ');
    record(`[video] ${vid} ${feed.err}`, true);
  })();
  return feed;
}
