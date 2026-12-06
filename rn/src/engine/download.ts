// Downloads a whole track into a local file. youtubei.js (in Hermes) resolves the direct googlevideo
// URL; the bytes go straight from the network to disk in native code (expo-file-system), never through JS.
// One download per track at a time, and the player cancels everything except the current track on skip.
import { Directory, File, Paths } from 'expo-file-system';

import { profJob } from '../store/prof';
import { audioSource, sabrAudioChunks, sabrVideoChunks } from '../yt/yt.js';

// Whole-track PCM copies from older builds (~30 MB each): playback now re-wraps instead, so they go.
import DripAudio from '../../modules/drip-audio/src/DripAudioModule';
if (typeof (DripAudio as any).prepare === 'function') try { for (const f of new Directory(Paths.cache).list()) if (f instanceof File && f.name.endsWith('.pcm.caf')) f.delete(); } catch { /* */ }

export type Downloaded = { file: string; mime: string; bytes: number };

type Job = { ctrl: AbortController; promise: Promise<Downloaded>; progress: Set<(b: number) => void> };
const inflight = new Map<string, Job>();

function cached(id: string): Downloaded | null {
  for (const ext of ['m4a', 'webm']) {
    const f = new File(Paths.cache, `audio-${id}.${ext}`);
    if (f.exists && (f.size ?? 0) > 10000) return { file: f.uri, mime: ext === 'webm' ? 'audio/webm' : 'audio/mp4', bytes: f.size ?? 0 };
  }
  return null;
}

export function downloadTrack(id: string, onProgress?: (bytes: number) => void): Promise<Downloaded> {
  const hit = cached(id);
  if (hit) return Promise.resolve(hit);
  const running = inflight.get(id);
  if (running) { if (onProgress) running.progress.add(onProgress); return running.promise; }
  const ctrl = new AbortController();
  const progress = new Set<(b: number) => void>(onProgress ? [onProgress] : []);
  let done = (_b = 0) => {};
  const promise = (async () => {
    const end = profJob('download');
    let ended = false;
    done = (b = 0) => { if (!ended) { ended = true; end(b); } };
    const t0 = Date.now();
    const part = new File(Paths.cache, `audio-${id}.part`);
    let last = 0, how = '', mime = 'audio/mp4';
    const tell = (b: number) => { const now = Date.now(); if (now - last < 250) return; last = now; progress.forEach((f) => f(b)); };
    const clean = () => { try { if (part.exists) part.delete(); } catch { /* */ } };
    const errs: string[] = [];
    // 1) SABR like Boss (account + PO token): chunks go straight to the file as they arrive.
    for (const client of ['WEB', 'MWEB'] as const) {
      if (how) break;
      clean(); part.create();
      const h = part.open();
      try {
        const r = await sabrAudioChunks(id, { onChunk: (u8: Uint8Array) => h.writeBytes(u8), onProgress: tell }, client, ctrl.signal);
        mime = r.mime || mime; how = 'SABR ' + client;
      } catch (e: any) {
        if (ctrl.signal.aborted) { try { h.close(); } catch { /* */ } clean(); throw e; }
        errs.push(client + ': ' + String(e?.message || e).slice(0, 100));
        console.warn('[download]', id, 'SABR', client, 'odrzucony:', String(e?.message || e).slice(0, 140));
      } finally { try { h.close(); } catch { /* */ } }
    }
    // 2) Direct URL from the clients that still give one; native download into the file.
    if (!how) {
      clean();
      try {
        const src = await audioSource(id, ctrl.signal);
        await File.downloadFileAsync(src.url, part, { headers: src.headers, idempotent: true, signal: ctrl.signal, onProgress: ({ bytesWritten }) => tell(bytesWritten) });
        mime = String(src.mime); how = String(src.client);
      } catch (e: any) { clean(); if (ctrl.signal.aborted) throw e; throw new Error([...errs, String(e?.message || e)].join(' | ')); }
    }
    const size = part.size ?? 0;
    if (size < 10000) { clean(); throw new Error(`audio: za mały plik (${size} B, ${how})`); }
    const file = new File(Paths.cache, `audio-${id}.m4a`);
    if (file.exists) file.delete();
    part.move(file);
    done(size);
    console.info('[download]', id, size, 'B', how, Date.now() - t0, 'ms');
    return { file: file.uri, mime, bytes: size };
  })().finally(() => { done(); if (inflight.get(id)?.ctrl === ctrl) inflight.delete(id); });
  inflight.set(id, { ctrl, promise, progress });
  return promise;
}

/** Tracks a "download playlist" is fetching: a skip in the player doesn't cancel them. */
export const keepDownloading = new Set<string>();

/** Stop every download except the given tracks (called on each skip). */
export function cancelOthers(keep: string[]) {
  for (const [id, j] of inflight) {
    if (keep.includes(id) || keepDownloading.has(id)) continue;
    inflight.delete(id);
    j.ctrl.abort();
    console.info('[download] cancelled', id);
  }
}

// Music video picture (video track only) for the Teledysk tab, into video-<id>.mp4. The last 3 are kept.
const videoJobs = new Map<string, Promise<string>>();
export function downloadVideo(id: string, onProgress?: (bytes: number) => void): Promise<string> {
  const f = new File(Paths.cache, `video-${id}.mp4`);
  if (f.exists && (f.size ?? 0) > 100000) return Promise.resolve(f.uri);
  const running = videoJobs.get(id);
  if (running) return running;
  const job = (async () => {
    const part = new File(Paths.cache, `video-${id}.part`);
    const errs: string[] = [];
    for (const client of ['WEB', 'MWEB'] as const) {
      try { if (part.exists) part.delete(); } catch { /* */ }
      part.create();
      const h = part.open();
      try {
        const t0 = Date.now();
        const r: any = await sabrVideoChunks(id, { onChunk: (u8: Uint8Array) => h.writeBytes(u8), onProgress }, client);
        h.close();
        if ((part.size ?? 0) < 100000) throw new Error(`za mały plik (${part.size} B)`);
        if (f.exists) f.delete();
        part.move(f);
        console.info('[video]', id, part.size, 'B', `${r?.height || '?'}p${r?.fps || ''}`, 'SABR', client, Date.now() - t0, 'ms');
        try {
          const old = new Directory(Paths.cache).list().filter((x): x is File => x instanceof File && /^video-.*\.mp4$/.test(x.name) && x.name !== f.name);
          old.sort((a, b) => (b.modificationTime || 0) - (a.modificationTime || 0)).slice(2).forEach((x) => x.delete());
        } catch { /* */ }
        return f.uri;
      } catch (e: any) {
        try { h.close(); } catch { /* */ }
        errs.push(client + ': ' + String(e?.message || e).slice(0, 120));
      }
    }
    try { if (part.exists) part.delete(); } catch { /* */ }
    throw new Error('teledysk: ' + errs.join(' | '));
  })().finally(() => videoJobs.delete(id));
  videoJobs.set(id, job);
  return job;
}
