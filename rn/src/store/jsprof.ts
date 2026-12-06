// Hermes sampling profiler for the Diagnostics screen: records the JS thread for a while, then logs
// the functions that took the most time (self = the function's own code, total = with what it called).
// Frames are minified positions; the OTA workflow keeps the source maps to translate them.
import { File } from 'expo-file-system';

import DripAudio from '../../modules/drip-audio/src/DripAudioModule';
import { record } from './log';

type Frame = { name?: string; line?: string | number; column?: string | number; parent?: number | string };
let running = false;
export const jsProfileRunning = () => running;

export async function runJsProfile(seconds = 20, onDone?: (msg: string) => void) {
  if (running) return;
  if (!DripAudio.jsProfile) { onDone?.('Ta wersja apki nie ma profilera (potrzebny nowy APK).'); return; }
  if (DripAudio.jsProfile('start') !== 'on') { onDone?.('Profiler JS niedostępny w tej kompilacji.'); return; }
  running = true;
  record(`[jsprof] start ${seconds} s`, true);
  await new Promise((r) => setTimeout(r, seconds * 1000));
  running = false;
  const path = DripAudio.jsProfile('stop');
  if (!path) { onDone?.('Nie udało się zapisać profilu.'); return; }
  try {
    const trace = JSON.parse(await new File(path.startsWith('file://') ? path : `file://${path}`).text());
    const frames: Record<string, Frame> = trace.stackFrames || {};
    const samples: { sf?: number | string; weight?: number }[] = trace.samples || [];
    const label = (id: string) => { const f = frames[id]; if (!f) return '?'; return `${f.name || '(anon)'}${f.line != null ? `@${f.line}:${f.column}` : ''}`; };
    const self = new Map<string, number>(), total = new Map<string, number>();
    let all = 0;
    for (const s of samples) {
      if (s.sf == null) continue;
      const w = Number(s.weight) || 1;
      const leaf = label(String(s.sf));
      // Idle samples (the thread waiting, only the root frame) are not work: left out of the shares.
      if (leaf === '[root]' || leaf.startsWith('[root]')) continue;
      all += w;
      self.set(leaf, (self.get(leaf) || 0) + w);
      const seen = new Set<string>();
      for (let id: string | undefined = String(s.sf), n = 0; id != null && frames[id] && n < 200; id = frames[id].parent != null ? String(frames[id].parent) : undefined, n++) {
        const l = label(id);
        if (l.startsWith('[root]')) continue;
        if (!seen.has(l)) { seen.add(l); total.set(l, (total.get(l) || 0) + w); }
      }
    }
    const top = (m: Map<string, number>, n: number) => [...m].sort((a, b) => b[1] - a[1]).slice(0, n).map(([k, v]) => `${((v / all) * 100).toFixed(1)}% ${k}`);
    record(`[jsprof] ${samples.length} próbek, praca JS ${all} (${samples.length ? Math.round((all / samples.length) * 100) : 0}% czasu)`, true);
    for (const l of top(self, 15)) record(`[jsprof] self ${l}`, true);
    for (const l of top(total, 20)) record(`[jsprof] total ${l}`, true);
    onDone?.(`Gotowe: ${samples.length} próbek, wyniki w logach.`);
  } catch (e) {
    record(`[jsprof] błąd ${(e as Error).message}`, true);
    onDone?.('Błąd odczytu profilu (szczegóły w logach).');
  }
}
