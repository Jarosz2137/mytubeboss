// Black box like Boss debuglog.js: last 400 console lines in memory, incidents (JS stalls), and the
// previous session's trail kept on disk (written only on warnings/errors and when the app goes to the
// background, never per log line). "Kopiuj logi" merges the app's and the engine's logs.
import { AppState } from 'react-native';

import { jsonFile } from './jsonFile';

const MAX = 400;
const lines: string[] = [], trail: string[] = [], incidents: string[] = [];
const session = Date.now().toString(36);
const box = jsonFile<{ session: string; at: string; lines: string[] } | null>('blackbox.json', null);
const previous = box.get();
const redact = (s: string) => s.replace(/https?:\/\/[^\s"<>]+/g, '[url]').slice(0, 700);
const fmt = (a: unknown) => {
  if (a instanceof Error) return a.message;
  if (typeof a === 'object') { try { return JSON.stringify(a).slice(0, 300); } catch { return String(a); } }
  return String(a);
};
function save() { box.set({ session, at: new Date().toISOString(), lines: [...trail] }); }
export function record(line: string, urgent = false) {
  const t = new Date().toISOString().slice(11, 19);
  const l = `${t} ${redact(line)}`;
  lines.push(l); if (lines.length > MAX) lines.shift();
  trail.push(l); if (trail.length > 100) trail.shift();
  if (urgent) save();
}
export function incident(line: string) { incidents.push(line); if (incidents.length > 16) incidents.shift(); record(line, true); }
for (const lvl of ['log', 'info', 'warn', 'error'] as const) {
  const orig = console[lvl].bind(console);
  console[lvl] = (...args: unknown[]) => { record(`${lvl[0].toUpperCase()} ${args.map(fmt).join(' ')}`, lvl === 'error' || lvl === 'warn'); if (__DEV__ || lvl !== 'log') orig(...args); };
}
const g = globalThis as any;
const prevHandler = g.ErrorUtils?.getGlobalHandler?.();
g.ErrorUtils?.setGlobalHandler?.((e: Error, fatal?: boolean) => { record(`[uncaught${fatal ? ' fatal' : ''}] ${e?.message} ${e?.stack || ''}`, true); prevHandler?.(e, fatal); });
AppState.addEventListener('change', (s) => record(`[app] ${s}`, s !== 'active'));
record(`[blackbox] boot ${session}`, true);

// JS stall detector (Boss [lag-longtask]): a 1 s timer that fires late means the JS thread was blocked.
let tick = Date.now(), stall: ReturnType<typeof setInterval> | null = null;
const watch = (s: string) => {
  if (s === 'active' && !stall) { tick = Date.now(); stall = setInterval(() => {
    const now = Date.now(), late = now - tick - 1000;
    tick = now;
    if (late > 250) incident(`[lag] JS zablokowany ${late} ms`);
  }, 1000); }
  else if (s !== 'active' && stall) { clearInterval(stall); stall = null; }
};
watch(AppState.currentState || 'active');
AppState.addEventListener('change', watch);

export function getLogs(engineLogs = '') {
  save();
  const old = previous ? `[blackbox previous] ${previous.session} last=${previous.at}\n${previous.lines.join('\n')}\n` : '';
  return `${old}[blackbox incidents] ${session}\n${incidents.join('\n') || 'none'}\n[blackbox current] ${session}\n${lines.join('\n')}\n${engineLogs ? `[engine]\n${engineLogs}` : ''}`;
}
export const incidentList = () => incidents;
export function clearLogs() { lines.length = 0; trail.length = 0; incidents.length = 0; box.set(null, true); }
