// Downloads a whole track through the engine (SABR) into a local file. Same path for playback,
// offline and cache (plan, step 2). Bytes arrive as base64 'audio' events while downloading.
import { File, Paths } from 'expo-file-system';

import { b64ToBytes } from './base64';
import { engine } from './engine';
import { profJob } from '../store/prof';

export type Downloaded = { file: string; mime: string; bytes: number };

let jobSeq = 0;
const extFor = (mime: string) => (mime.includes('webm') ? 'webm' : 'm4a');

export async function downloadTrack(id: string, onProgress?: (bytes: number) => void): Promise<Downloaded> {
  // Already downloaded this session or earlier (cache dir): reuse it.
  for (const ext of ['m4a', 'webm']) {
    const f = new File(Paths.cache, `audio-${id}.${ext}`);
    if (f.exists && (f.size ?? 0) > 10000) return { file: f.uri, mime: ext === 'webm' ? 'audio/webm' : 'audio/mp4', bytes: f.size ?? 0 };
  }
  const jobId = 'dl' + (++jobSeq);
  const done = profJob('download');
  const parts: Uint8Array[] = [];
  let got = 0;
  const off = engine.on('audio', (d) => {
    if (d?.jobId !== jobId || !d.b64) return;
    const u8 = b64ToBytes(d.b64);
    parts[d.seq] = u8;
    got += u8.length;
    onProgress?.(got);
  });
  try {
    const r = await engine.call<{ mime: string; bytes: number; chunks: number }>('download', jobId, id);
    // postMessage keeps order, but wait a tick for the last events before the reply.
    await new Promise((res) => setTimeout(res, 0));
    if (parts.filter(Boolean).length !== r.chunks) throw new Error(`download: ${parts.length}/${r.chunks} części`);
    const all = new Uint8Array(got);
    let o = 0;
    for (const p of parts) { all.set(p, o); o += p.length; }
    const file = new File(Paths.cache, `audio-${id}.${extFor(r.mime)}`);
    if (file.exists) file.delete();
    file.create();
    file.write(all);
    done(all.length);
    console.info('[download]', id, all.length, 'B', r.mime);
    return { file: file.uri, mime: r.mime, bytes: all.length };
  } finally {
    off();
  }
}

export const cancelDownload = (jobId: string) => engine.call('cancel', jobId);
