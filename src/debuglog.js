import {traceBegin} from './lagTrace.js';
// Keeps the last few hundred console lines so they can be copied from the app.
import { Logger, LogLevel } from 'googlevideo/utils';

// Full diagnostics by default; Lite remains available for an explicit A/B test.
export const BLACKBOX_LITE = (()=>{try{return localStorage.getItem('mtb_blackbox_lite')==='1';}catch{return false;}})();
const lines = [], incidents = [];
let incident = null;
function keepIncident(line){
  if(line.includes('[life] SKOK:')){
    incident=[line]; incidents.push(incident); if(incidents.length>16)incidents.shift();
  }else if(line.includes('[lag-trace]') && incident && incident.length<40){incident.push(line);}
  else if(line.includes('[lag-longtask]') || (line.includes('[perf-input]') && /"delayMs":\d{3,}/.test(line))){
    incidents.push([line]);if(incidents.length>16)incidents.shift();
  }
}
const incidentLines=()=>incidents.flat();
const MAX = 400;
const KEY = 'mtb.blackbox.v1', PREV = KEY+'.previous';
const session = Date.now().toString(36);
let previous = '', dirty = false, timer = null;
try {
  const old = localStorage.getItem(KEY);
  if (old && !BLACKBOX_LITE) localStorage.setItem(PREV,old);
  previous = old || localStorage.getItem(PREV) || '';
} catch {}
const trail = [];
const redact = s => s.replace(/https?:\/\/[^\s"<>]+/g,'[url]').slice(0,700);
function flush(manual=false) {
  if(BLACKBOX_LITE && !manual)return;
  if(timer !== null) { clearTimeout(timer); timer=null; }
  if(!dirty) return;
  const end=traceBegin('blackbox.flush','sync');
  try { localStorage.setItem(KEY, JSON.stringify({session,at:new Date().toISOString(),hidden:document.hidden,lines:BLACKBOX_LITE?[...incidentLines(),...trail]:trail})); dirty=false; } catch {} finally{end();}
}
function record(line, urgent=false) {
  const safe=redact(line); trail.push(safe); if(trail.length>100) trail.shift();
  keepIncident(safe);
  dirty=true;
  // In Lite, absolutely no automated synchronous storage writes, even on pagehide.
  if(BLACKBOX_LITE)return;
  if(urgent) flush();
  else if(timer===null) timer=setTimeout(flush,1500);
}
record('[blackbox] boot '+session+' mode='+(BLACKBOX_LITE?'lite':'full'),true);
window.addEventListener('error',e=>record('[uncaught] '+(e.message||'resource error')+' '+(e.error?.stack||''),true));
window.addEventListener('unhandledrejection',e=>record('[rejection] '+String(e.reason?.stack||e.reason),true));
document.addEventListener('visibilitychange',()=>record('[visibility] hidden='+document.hidden,true));
window.addEventListener('pagehide',e=>record('[pagehide] persisted='+e.persisted,true));
window.addEventListener('pageshow',e=>record('[pageshow] persisted='+e.persisted,true));
const fmt = (a) => {
  if (a instanceof Error) return a.message;
  if (typeof a === 'object') { try { return JSON.stringify(a).slice(0, 300); } catch { return String(a); } }
  return String(a);
};
for (const lvl of ['log', 'info', 'warn', 'error', 'debug']) {
  const orig = console[lvl].bind(console);
  console[lvl] = (...args) => {
    if(BLACKBOX_LITE && (lvl==='debug' || (typeof args[0]==='string' && (args[0].startsWith('[DEBUG]') || args[0].startsWith('[prof] css')))))return;
    const t = new Date().toISOString().slice(11, 19);
    lines.push(`${t} ${lvl[0].toUpperCase()} ${args.map(fmt).join(' ')}`);
    if (lines.length > MAX) lines.shift();
    if (lvl === 'error' || lvl === 'warn' || (lvl !== 'debug' && !String(args[0]).startsWith('[DEBUG]') && !String(args[0]).startsWith('[prof] css'))) record(lines[lines.length-1],lvl==='error');
    // Keep warnings/errors visible to native debugging; routine logs stay in the RAM buffer.
    if(!BLACKBOX_LITE || lvl==='warn' || lvl==='error')orig(...args);
  };
}
try { const verbose=localStorage.getItem('mtb_sabr_debug')==='1';Logger.getInstance().setLogLevels(LogLevel.ERROR,LogLevel.WARN,LogLevel.INFO,...(verbose?[LogLevel.DEBUG]:[])); } catch { /* */ }

export const getLogs = () => {
  flush(true);
  let old = '';
  try { const p=JSON.parse(previous); old='[blackbox previous] '+p.session+' last='+p.at+' hidden='+p.hidden+'\n'+p.lines.join('\n')+'\n'; } catch {}
  return old+'[blackbox incidents] '+session+' mode='+(BLACKBOX_LITE?'lite':'full')+'\n'+(incidentLines().join('\n')||'none')+'\n[blackbox current] '+session+'\n'+lines.join('\n');
};
export const clearLogs = () => { lines.length=0; trail.length=0; incidents.length=0; incident=null; previous=''; dirty=false; if(timer!==null){clearTimeout(timer);timer=null;} try {localStorage.removeItem(KEY);localStorage.removeItem(PREV);} catch {} };
