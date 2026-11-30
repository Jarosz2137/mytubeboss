import {traceBegin,tracePoint} from './lagTrace.js';
import { buildMusicDNA } from './musicDNA.js';
import { WAVE_LAYERS, WAVE_BITS } from './emblemWave.js';
import { feature, toggleFeature } from './features.js';
import {carCommand,carRecommendations} from './carCommands.js';
import {nativeVoiceAvailable,voiceToken,nativeListen,nativeStop} from './nativeVoice.js';
import { energyLevel } from './energy.js';
import { profStart, profEnd, profJob, profReport, profilerPanel, profIsolated } from './profiler.js';
import { useEffect, useLayoutEffect, useRef, useState, useCallback, memo } from 'react';
import * as yt from './yt.js';
import { Preferences } from '@capacitor/preferences';
import { Haptics, ImpactStyle } from '@capacitor/haptics';
import { useCoverColors, coverColors } from './colors.js';
import { getLogs, clearLogs } from './debuglog.js';
import {
  usePlayer, current, queueIdSet, playList, addNext, addLast, getAudioDetails, setSmartTransition, hasNativeAutomix, setNativeAutomix, jump, toggle, next, prev, seek, setMode, videoElement, audioElement,
  cycleRepeat, toggleShuffle, toggleLike, useTime, getRate, togglePip, pickOutput, canPickOutput, dismissLoginPrompt, pipIfVideo, RATES, setRate, setSleep, readListeningHistory,
} from './player.js';
import { setBeat, beatOn, onBeat, setBeatTarget, restoreBeat, beatStatus, bandLevels, onFrame, dropTime, onDrop, beatGrid, beatStructure, beatSection } from './beat.js';
import { onOta, otaState, applyNow, BUILD, recheck } from './ota.js';
import { canGoogleLogin, googleSignIn } from './googleLogin.js';
import { loadLocal, onLocal, localLists, getLocal, createLocal, addToLocal, removeFromLocal, renameLocal, deleteLocal, localCard, isLocalId, onAddSheet, openAddSheet } from './local.js';
import { readPlaylist, matchTracks, detectSource } from './importer.js';
import { getLyrics } from './lyrics.js';
import { loadIndex, onOffline, offlineState, isDownloaded, isQueued, downloadTracks, downloadedTracks, removeDownload } from './offline.js';

/* ---------------- helpers ---------------- */

const tap = (style = ImpactStyle.Light) => { Haptics.impact({ style }).catch(() => {}); };

// Share visibility tracking: offscreen marquees need neither animation nor a GPU layer.
const marqueeVisibility = typeof IntersectionObserver !== 'undefined' ? new IntersectionObserver(entries => {
  for (const e of entries) e.target.classList.toggle('mq-visible', e.isIntersecting);
}) : null;
const marqueeChecks = new WeakMap();
const marqueeResize = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(entries => {
  for (const e of entries) marqueeChecks.get(e.target)?.();
}) : null;
// Long text scrolls like a car-radio display instead of being cut off.
const Marquee = memo(function Marquee({ text }) {
  const box = useRef(null);
  const inner = useRef(null);
  const [run, setRun] = useState(0);
  useLayoutEffect(() => {
    const check = () => {
      const b = box.current, i = inner.current;
      if (!b || !i) return;
      const w = i.scrollWidth - (parseFloat(getComputedStyle(i).paddingRight) || 0);
      setRun(w - b.clientWidth > 2 ? Math.ceil(w) : 0);
    };
    const node = box.current;
    if(!node.closest('.feed-section')) check();
    marqueeChecks.set(node, check);
    marqueeResize?.observe(node);
    if (marqueeVisibility) marqueeVisibility.observe(node);
    else node.classList.add('mq-visible');
    return () => { marqueeResize?.unobserve(node); marqueeChecks.delete(node); marqueeVisibility?.unobserve(node); };

  }, [text]);
  const dur = run ? Math.max(8, (run + 48) / 32) : 0; // ~32 px/s
  return (
    <span ref={box} className={`mq ${run ? 'run' : ''}`} style={run ? { '--mq-d': `${dur}s`, '--mq-w': `${run + 48}px` } : undefined}>
      <span className="mq-track">
        <span ref={inner} className="mq-item">{text}</span>
        {run ? <span className="mq-item" aria-hidden="true">{text}</span> : null}
      </span>
    </span>
  );
});

function Wordmark({ size = "md", showEgzey = false }) {
  return (
    <div className={`wm wm-${size}`} aria-label="Dripring">
      {showEgzey && <span className="wm-egzey">EGZEY</span>}
      <span className="wm-word"><span className="wm-drip">drip</span><span className="wm-ring">ring</span></span>
    </div>
  );
}

// Dripring emblem: the DR letters with a code-drawn sound wave, inside a quiet ring.
// mode="intro" (launch): one short sequence, then it stays still.
// mode="beat" (home): nothing moves unless music plays; then the wave only expands on each beat
// (scaleY via the Web Animations API, compositor-only). Beat times come from the track's beat grid;
// without a grid it falls back to a steady 120 BPM while playing.
const LETTERS = `${import.meta.env.BASE_URL}dr-letters.webp`;
function useWaveBeat(ref, on) {
  const playing = usePlayer(s => s.playing);
  const id = current()?.id;
  const time = useTime(s => s.time);
  const anchor = useRef({ t: 0, at: 0 });
  anchor.current = { t: time, at: performance.now() };
  useEffect(() => {
    const el = ref.current;
    if (!on || !el || !playing || !id || typeof el.animate !== 'function') return;
    let timer = 0, dead = false;
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (reduce) return;
    const tick = () => {
      if (dead) return;
      if (document.hidden) { timer = setTimeout(tick, 500); return; }
      const a = anchor.current, rate = getRate() || 1;
      const t = a.t + (performance.now() - a.at) / 1000 * rate;
      const grid = beatGrid(id);
      const period = grid?.period > 0.25 && grid.period < 1.5 ? grid.period : 0.5;
      const phase = grid ? grid.phase : 0;
      const k = Math.ceil((t - phase) / period + 1e-3);
      const wait = Math.max(60, ((phase + k * period) - t) / rate * 1000);
      timer = setTimeout(() => {
        if (dead) return;
        el.animate([{ transform: 'scaleY(1.5)' }, { transform: 'scaleY(.9)', offset: .45 }, { transform: 'scaleY(1)' }],
          { duration: Math.min(420, period * 850), easing: 'cubic-bezier(.2,.8,.3,1)' });
        tick();
      }, wait);
    };
    tick();
    return () => { dead = true; clearTimeout(timer); };
  }, [on, playing, id, ref]);
}
function Emblem({ size = 'md', mode = 'beat' }) {
  const wave = useRef(null);
  useWaveBeat(wave, mode === 'beat');
  return (
    <div className={`emb emb-${size} emb-${mode}`} aria-hidden="true">
      <i className="emb-ring" />
      <div className="emb-art">
        <img className="emb-logo" src={LETTERS} alt="" decoding="async" />
        <div className="emb-wave"><div className="emb-wave-beat" ref={wave}>
          <svg viewBox="0 0 800 100" preserveAspectRatio="none">
            {WAVE_LAYERS.map((l, i) => <path key={i} className={`w${i}`} d={l.d} fill={l.fill} stroke={i === 0 ? '#0d0820' : 'none'} strokeWidth="2" vectorEffect="non-scaling-stroke" />)}
            {WAVE_BITS.map((b, i) => <rect key={i} x={b.x} y={b.y} width={b.s} height={b.s * 1.6} fill={b.fill} />)}
          </svg>
        </div></div>
      </div>
    </div>
  );
}

function Splash({ homeStatus }) {
  const [gone, setGone] = useState(false);
  const [hide, setHide] = useState(false);
  const [minimum, setMinimum] = useState(false);
  const started = useRef(performance.now());
  const dismissed = useRef(false);
  const dismiss = useCallback(reason => {
    if(dismissed.current)return;
    dismissed.current=true;
    console.info('[splash] reveal',JSON.stringify({reason,ms:Math.round(performance.now()-started.current)}));
    setHide(true);
  }, []);
  useEffect(() => {
    const min = setTimeout(() => setMinimum(true), 1300);
    const max = setTimeout(() => dismiss('timeout'), 8000);
    return () => { clearTimeout(min); clearTimeout(max); };
  }, [dismiss]);
  useEffect(() => {
    if(minimum&&homeStatus)dismiss(homeStatus);
  }, [minimum,homeStatus,dismiss]);
  useEffect(() => {
    if(!hide)return;
    const timer=setTimeout(()=>setGone(true),600);
    return()=>clearTimeout(timer);
  }, [hide]);
  if (gone) return null;
  return (
    <div className={`splash ${hide ? 'hide' : ''}`}>
      <Emblem size="xl" mode="intro" />
      <Wordmark size="xl" />
    </div>
  );
}

const greeting = () => {
  const h = new Date().getHours();
  if (h < 5) return 'Nocna zmiana';
  if (h < 12) return 'Dzień dobry';
  if (h < 18) return 'Siema';
  return 'Dobry wieczór';
};

const fmt = (s) => {
  if (!Number.isFinite(s) || s < 0) return '0:00';
  const m = Math.floor(s / 60);
  return `${m}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
};

function kindOf(item) {
  const id = item.id || '';
  if (isLocalId(id)) return 'local';
  if (item.type === 'downloads') return 'downloads';
  if (item.type === 'wrapped') return 'wrapped';
  if (item.type === 'music-dna') return 'music-dna';
  if (yt.isPlayable(item)) return 'track';
  if (item.type === 'artist' || item.type === 'library_artist' || id.startsWith('UC')) return 'artist';
  if (item.type === 'album' || id.startsWith('MPR')) return 'album';
  return 'playlist';
}

function useAsync(fn, deps) {
  const [s, setS] = useState({ loading: true, data: null, error: '' });
  useEffect(() => {
    let alive = true;
    setS((prev) => ({ loading: true, data: prev.data, error: '' })); // stale-while-revalidate
    fn().then(
      (data) => alive && setS({ loading: false, data, error: '' }),
      (e) => alive && setS({ loading: false, data: null, error: e?.message || String(e) }),
    );
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return s;
}

const Icon = {
  play: <svg viewBox="0 0 24 24"><path d="M8 5.5v13a1 1 0 0 0 1.5.86l10.6-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5Z" /></svg>,
  pause: <svg viewBox="0 0 24 24"><rect x="6" y="5" width="4.2" height="14" rx="1.2" /><rect x="13.8" y="5" width="4.2" height="14" rx="1.2" /></svg>,
  next: <svg viewBox="0 0 24 24"><path d="M4 6.2v11.6a1 1 0 0 0 1.55.83L13 13.6V17.8a1 1 0 0 0 1.55.83l8.2-5.8a1 1 0 0 0 0-1.66l-8.2-5.8A1 1 0 0 0 13 6.2v4.2L5.55 5.37A1 1 0 0 0 4 6.2Z" /></svg>,
  prev: <svg viewBox="0 0 24 24" style={{ transform: 'scaleX(-1)' }}><path d="M4 6.2v11.6a1 1 0 0 0 1.55.83L13 13.6V17.8a1 1 0 0 0 1.55.83l8.2-5.8a1 1 0 0 0 0-1.66l-8.2-5.8A1 1 0 0 0 13 6.2v4.2L5.55 5.37A1 1 0 0 0 4 6.2Z" /></svg>,
  back: <svg viewBox="0 0 24 24"><path d="M15 5 8 12l7 7" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" /></svg>,
  down: <svg viewBox="0 0 24 24"><path d="m5 9 7 7 7-7" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" /></svg>,
  home: <svg viewBox="0 0 24 24"><path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1v-9.5Z" /></svg>,
  search: <svg viewBox="0 0 24 24"><circle cx="10.5" cy="10.5" r="6.5" fill="none" stroke="currentColor" strokeWidth="2.4" /><path d="m15.5 15.5 5 5" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" /></svg>,
  lib: <svg viewBox="0 0 24 24"><rect x="3" y="4" width="3.5" height="16" rx="1" /><rect x="8.5" y="4" width="3.5" height="16" rx="1" /><path d="m14.5 5.2 3.4-.9 3.6 15.4-3.4.8z" /></svg>,
  queue: <svg viewBox="0 0 24 24"><path d="M4 6h12M4 11h12M4 16h8" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" fill="none" /><path d="M17 14v7l5-3.5z" /></svg>,
  heart: <svg viewBox="0 0 24 24"><path d="M12 20.5s-7.5-4.6-9.3-9.2C1.4 7.8 3.6 4.5 7 4.5c2 0 3.6 1.1 5 3 1.4-1.9 3-3 5-3 3.4 0 5.6 3.3 4.3 6.8-1.8 4.6-9.3 9.2-9.3 9.2Z" /></svg>,
  heartO: <svg viewBox="0 0 24 24"><path d="M12 20.5s-7.5-4.6-9.3-9.2C1.4 7.8 3.6 4.5 7 4.5c2 0 3.6 1.1 5 3 1.4-1.9 3-3 5-3 3.4 0 5.6 3.3 4.3 6.8-1.8 4.6-9.3 9.2-9.3 9.2Z" fill="none" stroke="currentColor" strokeWidth="2" /></svg>,
  shuffle: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 7h3.5c2 0 3.2 1 4.3 2.7l2.4 4.6C14.3 16 15.5 17 17.5 17H21M17.5 4 21 7l-3.5 3M3 17h3.5c1.4 0 2.4-.5 3.2-1.3M13.3 8.3C14.1 7.5 15.1 7 16.5 7H21M17.5 14l3.5 3-3.5 3" /></svg>,
  repeat: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M17 2.5 20.5 6 17 9.5" /><path d="M3.5 11.5V10a4 4 0 0 1 4-4h13M7 21.5 3.5 18 7 14.5" /><path d="M20.5 12.5V14a4 4 0 0 1-4 4h-13" /></svg>,
  plus: <svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" /></svg>,
  minus: <svg viewBox="0 0 24 24"><path d="M5 12h14" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" /></svg>,
  addList: <svg viewBox="0 0 24 24"><path d="M4 6h11M4 11h11M4 16h7M18 13v8M14 17h8" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>,
  download: <svg viewBox="0 0 24 24"><path d="M12 4v11m0 0l-4.5-4.5M12 15l4.5-4.5M5 19h14" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" /></svg>,
  check: <svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" /></svg>,
};

function Cover({ src, round, className = '' }) {
  const [ok, setOk] = useState(true);
  return (
    <div className={`cover ${round ? 'round' : ''} ${className}`}>
      {src && ok ? <img src={src} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" onError={() => setOk(false)} /> : <div className="cover-ph">♪</div>}
    </div>
  );
}

function Loader() {
  return <div className="loader"><span /><span /><span /></div>;
}

function Err({ text }) {
  return <div className="err">{text}</div>;
}

/* ---------------- building blocks ---------------- */

// Hold a track (or right-click) to add it to a playlist.
function useHold(onHold) {
  const tm = useRef(null);
  const fired = useRef(false);
  const clear = () => { clearTimeout(tm.current); tm.current = null; };
  useEffect(()=>()=>clearTimeout(tm.current),[]);
  return {
    onTouchStart: () => { fired.current = false; clear(); tm.current = setTimeout(() => { fired.current = true; tap(ImpactStyle.Medium); onHold(); }, 480); },
    onTouchMove: clear, onTouchEnd: clear, onTouchCancel: clear,
    onContextMenu: (e) => { e.preventDefault(); fired.current = true; onHold(); },
    held: () => { const f = fired.current; fired.current = false; return f; },
  };
}

const PIN_KEY='mtb_quick_pins_v1';
let quickPins=[];
try {const saved=JSON.parse(localStorage.getItem(PIN_KEY)||'[]');if(Array.isArray(saved))quickPins=saved.filter(t=>t?.id&&t?.title).slice(0,24);}catch{}
function togglePin(track){
  quickPins=quickPins.some(t=>t.id===track.id)?quickPins.filter(t=>t.id!==track.id):[track,...quickPins].slice(0,24);
  try{localStorage.setItem(PIN_KEY,JSON.stringify(quickPins));}catch{}
  window.dispatchEvent(new Event('mtb-pins'));
}
function openTrackMenu(track,fromPlayer=false){
  if(track?.id)window.dispatchEvent(new CustomEvent('mtb-track-menu',{detail:{track,fromPlayer}}));
}
function TrackRow({ t, list, i, onOpen, showCover = true, index, onRemove }) {
  const rowState = usePlayer(s => s.queue[s.index]?.id === t.id ? (s.playing ? 2 : 1) : 0);
  const active = rowState !== 0;
  const hold = useHold(() => openTrackMenu(t));
  const { held, ...holdProps } = hold;
  return (
    <div {...holdProps} className={`row stagger ${active ? 'active' : ''}`} style={{ '--i': Math.min(i, 14) }} onClick={() => { if (held()) return; tap(); playList(list, i); }}>
      {showCover ? <Cover src={t.thumb} className="row-cover" /> : <div className="row-index">{index ?? i + 1}</div>}
      <div className="row-text">
        <div className="row-title"><Marquee text={t.title} /></div>
        <div className="row-sub">
          {t.type === 'video' && <span className="pill">Teledysk</span>}
          <span
            className={t.artistId ? 'link' : ''}
            onClick={(e) => { if (t.artistId) { e.stopPropagation(); onOpen({ type: 'artist', id: t.artistId }); } }}
          ><Marquee text={t.subtitle} /></span>
        </div>
      </div>
      {isDownloaded(t.id) && <span className="row-dl" aria-label="Pobrane">{Icon.download}</span>}
      {rowState === 2 ? <div className="eq"><span /><span /><span /></div> : <div className="row-dur">{t.duration ? fmt(t.duration) : ''}</div>}
      {onRemove
        ? <button className="icon-btn small" onClick={(e) => { e.stopPropagation(); tap(); onRemove(); }} aria-label="Usuń z playlisty">{Icon.minus}</button>
        : <button className="icon-btn small" onClick={(e) => { e.stopPropagation(); addNext(t); }} aria-label="Zagraj następne">{Icon.plus}</button>}
    </div>
  );
}

function Card({ item, onOpen, i = 0 }) {
  const kind = kindOf(item);
  return (
    <div className="card stagger" style={{ '--i': Math.min(i, 10) }} onClick={() => { tap(); onOpen(item); }}>
      <Cover src={item.thumb} round={kind === 'artist'} />
      <div className="card-title"><Marquee text={item.title} /></div>
      <div className="card-sub"><Marquee text={kind === 'artist' ? 'Wykonawca' : item.subtitle} /></div>
    </div>
  );
}

// Horizontal shelf that loops forever, with a cover-flow style depth effect.
function LoopShelf({ items, onOpen }) {
  const ref = useRef();
  const loop = items.length >= 4;
  const list = loop ? [...items, ...items, ...items] : items;
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const setW = () => el.scrollWidth / 3;
    if (loop) el.scrollLeft = setW();
    let raf = 0;
    const paint = () => {
      raf = 0;
      if (loop) {
        const w = setW();
        if (el.scrollLeft < w * 0.5) el.scrollLeft += w;
        else if (el.scrollLeft > w * 1.5) el.scrollLeft -= w;
      }
      const box = el.getBoundingClientRect();
      if (!box.width || !box.height) return;
      const mid = box.left + box.width / 2;
      // Batch layout reads before writes, avoiding forced layout per card.
      const cards = Array.from(el.children, c => ({cov:c.firstChild,r:c.getBoundingClientRect()}))
        .filter(({r}) => r.right >= box.left-box.width && r.left <= box.right+box.width);
      for (const {cov,r} of cards) {
        const d = Math.max(-1.6, Math.min(1.6, (r.left + r.width / 2 - mid) / box.width));
        if (cov) {
          cov.style.transform = `perspective(600px) rotateY(${d * -14}deg) scale(${1 - Math.abs(d) * 0.1})`;
          cov.style.opacity = String(1 - Math.abs(d) * 0.3);
        }
      }
    };
    const onScroll = () => { if (!raf) raf = requestAnimationFrame(paint); };
    paint();
    const resizeObserver = new ResizeObserver(onScroll);
    resizeObserver.observe(el);
    el.addEventListener('scroll', onScroll, { passive: true });
    return () => { resizeObserver.disconnect(); el.removeEventListener('scroll', onScroll); if (raf) cancelAnimationFrame(raf); };
  }, [items, loop]);
  return (
    <div className="shelf loop" ref={ref}>
      {list.map((it, i) => <Card key={(it.id || '') + i} i={i % items.length} item={it} onOpen={(x) => (yt.isPlayable(x) ? playList([x], 0) : onOpen(x))} />)}
    </div>
  );
}

function Section({ s, onOpen }) {
  const tracks = s.items.filter(yt.isPlayable);
  const mostlyTracks = tracks.length >= s.items.length * 0.7;
  return (
    <section className="section">
      {s.title && <h2>{s.title}</h2>}
      {mostlyTracks ? (
        <div className="track-grid">
          {tracks.slice(0, 12).map((t, i) => <TrackRow key={t.id + i} t={t} list={tracks} i={i} onOpen={onOpen} />)}
        </div>
      ) : (
        <LoopShelf items={s.items} onOpen={onOpen} />
      )}
    </section>
  );
}

/* ---------------- views ---------------- */

function QuickPickRow({t,tracks,i}){
  const hold=useHold(()=>openTrackMenu(t));
  const {held,...props}=hold;
  return <div {...props} className="qp-row stagger" style={{'--i':i}} onClick={()=>{if(held())return;tap();playList(tracks,i);}}>
    <Cover src={t.thumb} className="qp-cover"/>
    <div className="row-text"><div className="row-title"><Marquee text={t.title}/></div><div className="row-sub"><Marquee text={t.subtitle}/></div></div>
    <button className="icon-btn small" aria-label="Zagraj następne" onTouchStart={e=>e.stopPropagation()} onClick={e=>{e.stopPropagation();tap();addNext(t);}}>{Icon.plus}</button>
  </div>;
}
function QuickPicks({ s }) {
  const tracks = s.items.filter(yt.isPlayable);
  const pages = [];
  for (let i = 0; i < tracks.length; i += 4) pages.push(tracks.slice(i, i + 4));
  return (
    <section className="section">
      <div className="sec-head"><h2>{s.title || 'Szybki wybór'}</h2><button className="sec-play" onClick={() => { tap(); playList(tracks, 0); }}>{Icon.play} Odtwórz</button></div>
      <div className="qp-pages">
        {pages.map((pg, pi) => (
          <div className="qp-page" key={pi}>
            {pg.map((t, j) => {
              const i = pi * 4 + j;
              return (
                <QuickPickRow key={t.id+i} t={t} tracks={tracks} i={i}/>
              );
            })}
          </div>
        ))}
      </div>
    </section>
  );
}

function ListenAgain({ s, onOpen }) {
  return (
    <section className="section">
      {s.strapline && <div className="strap">{s.strapline}</div>}
      <h2>{s.title || 'Posłuchaj jeszcze raz'}</h2>
      <div className="la-grid">
        {s.items.map((it, i) => {
          const kind = kindOf(it);
          return (
            <div className="la-tile stagger" style={{ '--i': i }} key={(it.id || '') + i} onClick={() => { tap(); yt.isPlayable(it) ? playList(s.items.filter(yt.isPlayable), s.items.filter(yt.isPlayable).indexOf(it)) : onOpen(it); }}>
              <Cover src={it.thumb} round={kind === 'artist'} />
              <div className="la-title"><Marquee text={it.title} /></div>
            </div>
          );
        })}
      </div>
    </section>
  );
}

// "Now playing" pill on the home hero (taps open the player via the mini player)
function NowChip() {
  const p = usePlayer();
  const t = current();
  if (!t) return null; // nothing playing: no tagline, the now-playing chip appears once a track is loaded
  return (
    <div className={`hh-now ${p.playing ? 'on' : ''}`}>
      <span className="eq"><span /><span /><span /></span>
      <span className="hh-now-t"><Marquee text={`${t.title} · ${t.subtitle}`} /></span>
    </div>
  );
}

// Keep measured space for distant feed sections without retaining their card DOM.
const feedVisibilityCallbacks = new WeakMap();
const feedVisibility = typeof IntersectionObserver !== 'undefined' ? new IntersectionObserver(entries => {
  for (const e of entries) feedVisibilityCallbacks.get(e.target)?.(e.isIntersecting);
}, {rootMargin:'1000px 0px'}) : null;
const FeedSection = memo(function FeedSection({ sec, onOpen, eager }) {
  const ref = useRef(null);
  const height = useRef(0);
  const retire = useRef(0);
  const [visible,setVisible] = useState(eager || !feedVisibility);
  useLayoutEffect(() => {
    const node=ref.current;
    if (!node || !feedVisibility) return;
    const update = near => {
      // A hidden tab has no usable geometry; retain its last measured height.
      clearTimeout(retire.current);
      if (near) setVisible(true);
      else retire.current=setTimeout(()=>{
        // Never tear down a large shelf during an active scroll gesture.
        if(document.documentElement.classList.contains('feed-scrolling')) { update(false); return; }
        const h=node.getBoundingClientRect().height;
        if(h>0) height.current=h;
        setVisible(false);
      },900);
    };
    feedVisibilityCallbacks.set(node,update);
    feedVisibility.observe(node);
    return () => {clearTimeout(retire.current);feedVisibility.unobserve(node);feedVisibilityCallbacks.delete(node);};
  }, []);
  return <div ref={ref} className="feed-section" style={visible ? undefined : {minHeight:height.current || 280}}>
    {visible && (sec.kind === 'quick' ? <QuickPicks s={sec} /> : sec.kind === 'again' ? <ListenAgain s={sec} onOpen={onOpen} /> : <Section s={sec} onOpen={onOpen} />)}
  </div>;
});

function HomeView({ onOpen, fresh, onInitialReady }) {
  const [chip, setChip] = useState(null);
  const [pins,setPins]=useState(quickPins);
  useEffect(()=>{const f=()=>setPins(quickPins);window.addEventListener('mtb-pins',f);return()=>window.removeEventListener('mtb-pins',f);},[]);
  const lastFeed = useRef(null);
  const s = useAsync(async () => {
    const next = await yt.home(chip);
    const old = lastFeed.current;
    if(old?.chip===chip) {
      const byKey=new Map(old.data.sections.map(sec=>[sec.kind+':'+sec.title,sec]));
      next.sections=next.sections.map(sec=>{
        const prev=byKey.get(sec.kind+':'+sec.title);
        return prev && JSON.stringify(prev)===JSON.stringify(sec) ? prev : sec;
      });
    }
    lastFeed.current={chip,data:next};
    return next;
  }, [chip, fresh]);
  useEffect(() => {
    if (!s.loading && s.data) console.info('[home] rendered', s.data.sections.length, 'sections');
  }, [s.loading, s.data]);
  // Let the first feed commit and a frame of layout happen behind the splash.
  // This is a one-shot boot signal, not a gate on later refreshes or artwork downloads.
  const initialReported=useRef(false);
  useEffect(()=>{
    if(initialReported.current||s.loading)return;
    let second=0;
    const first=requestAnimationFrame(()=>{
      second=requestAnimationFrame(()=>{
        initialReported.current=true;
        onInitialReady(s.error?'home-error':'home-ready');
      });
    });
    return()=>{cancelAnimationFrame(first);cancelAnimationFrame(second);};
  },[s.loading,s.data,s.error,onInitialReady]);
  const [chips, setChips] = useState([]);
  useEffect(() => { if (s.data?.chips?.length && !chips.length) setChips(s.data.chips); }, [s.data]);
  return (
    <div className="view">
      <div className="home-hero">
        <div className="hh-content">
          <div className="hh-top">
            <div className="hh-brand">
              <div className="greet">{greeting()}</div>
              <Wordmark showEgzey={false} />
            </div>
            <div className="hh-emb"><Emblem /></div>
          </div>
          <NowChip />
        </div>
      </div>
      {chips.length > 0 && (
        <div className="chips">
          <button className={!chip ? 'on' : ''} onClick={() => { tap(); setChip(null); }}>Wszystko</button>
          {chips.map((c) => <button key={c} className={chip === c ? 'on' : ''} onClick={() => { tap(); setChip(chip === c ? null : c); }}>{c}</button>)}
        </div>
      )}
      {s.loading && (s.data ? <div className="refreshing" /> : <Loader />)}
      {s.error && <Err text={s.error} />}
      {!chip && pins.length>0 && <div className="feed-section"><QuickPicks s={{title:'Przypięte do szybkiego wyboru',items:pins}} /></div>}
      {s.data?.sections.map((sec, i) => <FeedSection key={i + ':' + sec.kind + ':' + (sec.title || '')} sec={sec} onOpen={onOpen} eager={i<2} />)}
    </div>
  );
}

// Keep a small, durable search snapshot across navigation, reloads and OTA.
const SEARCH_KEY='mtb_search_v1';
let searchSnapshot={q:'',term:'',data:null,history:[]};
try {
  const saved=JSON.parse(localStorage.getItem(SEARCH_KEY)||'null');
  if(saved&&typeof saved.q==='string'&&Array.isArray(saved.history)) searchSnapshot={q:saved.q.slice(0,300),term:typeof saved.term==='string'?saved.term:'',data:Array.isArray(saved.data)?saved.data:null,history:saved.history.filter(x=>typeof x==='string').slice(0,30)};
}catch{}
function saveSearch(patch) {
  searchSnapshot={...searchSnapshot,...patch};
  try {
    const json=JSON.stringify(searchSnapshot);
    localStorage.setItem(SEARCH_KEY,json.length<=400000?json:JSON.stringify({...searchSnapshot,data:null}));
  }catch{}
}
function SearchView({ onOpen }) {
  const [q,setQ]=useState(searchSnapshot.q);
  const [history,setHistory]=useState(searchSnapshot.history);
  const [sug,setSug]=useState([]);
  const [editing,setEditing]=useState(false);
  const [res,setRes]=useState({loading:false,data:searchSnapshot.data,error:''});
  const request=useRef(0);
  const suggestion=useRef(0);
  const timer=useRef();
  const live=useRef(true);
  useEffect(()=>{live.current=true;return()=>{live.current=false;request.current++;suggestion.current++;clearTimeout(timer.current);};},[]);
  const change=(value)=>{
    request.current++;
    suggestion.current++;
    clearTimeout(timer.current);
    const v=value.slice(0,300);
    setQ(v);setEditing(true);setSug([]);
    setRes(prev=>({loading:false,data:prev.data,error:''}));
    saveSearch({q:v});
  };
  useEffect(()=>{
    clearTimeout(timer.current);
    const token=++suggestion.current;
    if(!editing||!q.trim()) {setSug([]);return;}
    timer.current=setTimeout(()=>yt.suggestions(q.trim()).then(items=>{if(live.current&&token===suggestion.current)setSug(items);}).catch(()=>{}),220);
    return()=>{clearTimeout(timer.current);suggestion.current++;};
  },[q,editing]);
  const run=async(query)=>{
    const term=(query??q).trim().slice(0,300);
    if(!term)return;
    const token=++request.current;
    suggestion.current++;clearTimeout(timer.current);
    const recent=[term,...searchSnapshot.history.filter(x=>x.toLocaleLowerCase()!==term.toLocaleLowerCase())].slice(0,30);
    setQ(term);setHistory(recent);setEditing(false);setSug([]);
    document.activeElement?.blur?.();
    saveSearch({q:term,term,data:null,history:recent});
    setRes({loading:true,data:null,error:''});
    try {
      const data=await yt.search(term);
      if(!live.current||token!==request.current)return;
      saveSearch({data});
      setRes({loading:false,data,error:''});
    }catch(e){if(live.current&&token===request.current)setRes({loading:false,data:null,error:e?.message||String(e)});}
  };
  const clear=()=>{
    request.current++;suggestion.current++;clearTimeout(timer.current);
    setQ('');setSug([]);setEditing(false);setRes({loading:false,data:null,error:''});
    saveSearch({q:'',term:'',data:null});
  };
  const remove=(term)=>{
    const recent=searchSnapshot.history.filter(x=>x!==term);
    setHistory(recent);saveSearch({history:recent});
  };
  return (
    <div className="view">
      <h1 className="big">Szukaj</h1>
      <form className="searchbar" onSubmit={(e)=>{e.preventDefault();run();}}>
        {Icon.search}
        <input value={q} onChange={(e)=>change(e.target.value)} onFocus={()=>setEditing(true)} placeholder="Wykonawcy, utwory, albumy" enterKeyHint="search" autoCorrect="off" autoCapitalize="off"/>
        {q&&<button type="button" className="clear" onClick={clear} aria-label="Wyczyść wyszukiwanie">✕</button>}
      </form>
      {sug.length>0&&editing&&<div className="suggest">{sug.map((item)=><div key={item} onClick={()=>run(item)}>{Icon.search}<span>{item}</span></div>)}</div>}
      {!q.trim()&&history.length>0&&<section className="search-history">
        <div className="search-history-head"><h2>Ostatnie wyszukiwania</h2><button onClick={()=>{setHistory([]);saveSearch({history:[]});}}>Wyczyść</button></div>
        {history.map(term=><div className="search-history-row" key={term}><button className="search-history-term" onClick={()=>run(term)}><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8"/><path d="M12 7v5l3 2"/></svg><span>{term}</span></button><button className="search-history-remove" aria-label={'Usuń '+term} onClick={()=>remove(term)}>×</button></div>)}
      </section>}
      {res.loading&&<Loader/>}
      {res.error&&<Err text={res.error}/>}
      {!res.loading&&!res.data&&q.trim()&&searchSnapshot.term===q&&!res.error&&<button className="search-restore" onClick={()=>run(q)}>Pokaż wyniki ponownie</button>}
      {q.trim()&&res.data?.map((sec,i)=><Section key={i} s={sec} onOpen={onOpen}/>)}
    </div>
  );
}

// Playlists stored on the phone + import from Spotify / Apple Music.
// ---- Dripped (ex Boss Wrapped): your stats any day of the year (from history kept on the phone) ----
function MusicDNAView(){
  const [rows,setRows]=useState(null);
  const [range,setRange]=useState(30);
  const [refresh,setRefresh]=useState(0);
  useEffect(()=>{
    let live=true;
    readListeningHistory().then(x=>{if(live)setRows(x);}).catch(()=>{if(live)setRows([]);});
    return()=>{live=false;};
  },[refresh]);
  if(!rows)return <div className="view"><Loader/></div>;
  const d=buildMusicDNA(rows,range);
  const metrics=[['Różnorodność',d.variety,'Unikalne utwory / odtworzenia'],['Powroty',d.repeat,'Czas kolejnych odsłuchów tych samych utworów'],['Nocny rytm',d.night,'Czas sesji rozpoczętych między 22:00 a 06:00']];
  return <div className="view dna-view">
    <div className="wr-kicker">DRIPPED / MUSIC DNA</div>
    <div className="dna-title"><h1 className="big">Twój kod muzyczny.</h1><button aria-label="Odśwież profil" onClick={()=>{tap();setRefresh(x=>x+1);}}><svg viewBox="0 0 24 24"><path d="M20 7v5h-5M20 12a8 8 0 1 0-3 6"/></svg></button></div>
    <div className="dna-ranges">{[[7,'7 dni'],[30,'30 dni'],[0,'Całość']].map(([n,label])=><button key={n} className={range===n?'on':''} aria-pressed={range===n} onClick={()=>{tap();setRange(n);}}>{label}</button>)}</div>
    {!d.plays?<div className="dna-empty"><b>Twój profil dopiero powstaje.</b><p>Posłuchaj kilku utworów przez co najmniej 30 sekund. DNA wykorzystuje zapisane odsłuchy, nie przypuszczenia.</p></div>:<>
      <section className="dna-hero">
        <svg className="dna-helix" viewBox="0 0 180 144" aria-hidden="true">
          {Array.from({length:15},(_,i)=>{const y=9+i*9,x=90+46*Math.sin(i*.48),z=180-x;return <g key={i}><line x1={x} y1={y} x2={z} y2={y} stroke="currentColor" opacity=".22"/><circle cx={x} cy={y} r={3.5} fill="currentColor"/><circle cx={z} cy={y} r={3} fill="#e1c4ff" opacity=".7"/></g>;})}
        </svg>
        <div className="dna-hero-content"><small>SYGNATURA ODSŁUCHÓW</small><h2>{d.title}</h2><p>{d.plays<5?'Potrzeba co najmniej 5 odsłuchów, aby opisać wzorzec.':d.title==='Powracający'?'Dużą część czasu poświęcasz kolejnym odsłuchom znanych utworów.':d.title==='Odkrywca'?'W tym okresie często wybierasz różne utwory.':'Łączysz powroty do muzyki z różnorodnymi wyborami.'}</p></div>
        <div className="dna-counts"><div><b>{d.unique}</b><small>utworów</small></div><div><b>{d.plays}</b><small>odsłuchów</small></div><div><b>{d.days}</b><small>aktywnych dni</small></div></div>
      </section>
      <section className="dna-section"><h2>Wzorce słuchania</h2><div className="dna-metrics">{metrics.map(([label,val,note],i)=><div className="dna-metric" key={label}><div><b>{label}</b><strong>{val}%</strong></div><div className="dna-meter"><i style={{width:val+'%',background:['#c3a2ff','#ffba78','#75d9e3'][i]}}/></div><small>{note}</small></div>)}</div></section>
      <section className="dna-section"><h2>Twój rytm dnia</h2><div className="dna-clock"><div className="dna-clock-top"><span>Najwięcej czasu</span><b>{String(d.peak).padStart(2,'0')}:00</b></div><div className="dna-hour-bars">{d.hours.map((v,i)=><i key={i} style={{height:Math.max(3,100*v/(Math.max(...d.hours)||1))+'%'}} className={i===d.peak?'on':''}/>)}</div><div className="wr-hours-l"><span>00:00</span><span>06:00</span><span>12:00</span><span>18:00</span><span>23:00</span></div><small>Według godziny rozpoczęcia sesji.</small></div></section>
      {d.artists.length>0&&<section className="dna-section"><h2>Twoja orbita</h2><div className="dna-artists">{d.artists.map((x,i)=><div key={x.name}><span className="dna-rank">{String(i+1).padStart(2,'0')}</span><span>{x.name}<small>{Math.round(x.sec/60)} min</small></span><b>{x.share}%</b></div>)}</div><p className="dna-note">Udział w czasie kwalifikowanych odsłuchów z oznaczonym wykonawcą. Wspólne wykonania liczone razem.</p></section>}
      {d.ranked.length>0&&<section className="dna-section"><div className="sec-head"><h2>Twój rdzeń</h2><button className="sec-play" onClick={()=>{tap();playList(d.ranked.slice(0,12),0);}}>{Icon.play} Odtwórz</button></div><div className="wr-list">{d.ranked.slice(0,5).map((t,i)=><button className="wr-row" key={t.id} onClick={()=>{tap();playList(d.ranked.slice(0,12),i);}}><span className="dna-rank">{String(i+1).padStart(2,'0')}</span><Cover src={t.thumb} className="row-cover"/><span className="wr-txt"><b>{t.title}</b><small>{t.subtitle}</small></span><span className="wr-n">{t.plays}×</span></button>)}</div></section>}
    </>}
    <p className="dna-note">Dane lokalne z Dripped. Wzorce dotyczą wybranego okresu, nie określają gatunków ani osobowości. Odsłuch kwalifikowany po 30 sekundach.</p>
  </div>;
}
function WrappedView({ onOpen }) {
  const [h, setH] = useState(null);
  const [range, setRange] = useState(30);
  useEffect(() => { let live=true; const refresh=()=>readListeningHistory().then(rows=>{if(live)setH(rows);}); refresh(); const timer=setInterval(()=>{if(!document.hidden)refresh();},15000); return()=>{live=false;clearInterval(timer);}; }, []);
  if (!h) return <div className="view"><Loader /></div>;
  const since = range ? Date.now() - range * 864e5 : 0;
  const list = h.filter((x) => x.at >= since);
  const totalMin = Math.round(list.reduce((a, x) => a + x.sec, 0) / 60);
  const by = (key) => {
    const m = new Map();
    for (const x of list) { const k = key(x); if (!k) continue; const e = m.get(k) || { n: 0, sec: 0, x }; e.n += x.qualified ? 1 : 0; e.sec += x.sec; m.set(k, e); }
    return [...m.values()].filter(e=>e.n>0).sort((a, b) => b.sec - a.sec);
  };
  // Ranked by plays (what the row shows as N×); listening time only breaks ties.
  const topTracks = by((x) => x.id).sort((a, b) => b.n - a.n || b.sec - a.sec).slice(0, 5);
  const topArtists = by((x) => (x.subtitle || '').split(',')[0].trim()).slice(0, 5);
  const hours = new Array(24).fill(0); list.forEach((x) => { hours[new Date(x.at).getHours()] += x.sec; });
  const peak = hours.indexOf(Math.max(...hours));
  const days = new Set(h.filter(x=>x.qualified).map((x) => new Date(x.at).toDateString()));
  let streak = 0; for (let d = new Date(); days.has(d.toDateString()); d.setDate(d.getDate() - 1)) streak++;
  const vibe = peak < 5 ? 'Nocny drip' : peak < 11 ? 'Poranny rozruch' : peak < 17 ? 'Dzienna zmiana' : peak < 22 ? 'Wieczorny cruise' : 'Nocny drip';
  return (
    <div className="view wrapped">
      <div className="wr-hero">
        <div className="wr-kicker">DRIPPED</div>
        <h1 className="big">Twoje słuchanie</h1>
        <p className="empty-note">Nowe statystyki od aktualizacji. Odtworzenie liczone po 30 sekundach słuchania.</p>
        <div className="chips">
          {[[7, '7 dni'], [30, '30 dni'], [365, 'Rok'], [0, 'Zawsze']].map(([v, l]) => (
            <button key={l} className={range === v ? 'on' : ''} onClick={() => { tap(); setRange(v); }}>{l}</button>
          ))}
        </div>
      </div>
      {!list.length ? <p className="empty-note">Jeszcze nic tu nie ma. Posłuchaj trochę muzyki, a statystyki zbudują się same.</p> : (
        <>
          <div className="wr-stats">
            <div className="wr-stat big"><b>{totalMin.toLocaleString('pl-PL')}</b><span>minut muzyki</span></div>
            <div className="wr-stat"><b>{list.filter(x=>x.qualified).length}</b><span>odtworzeń</span></div>
            <div className="wr-stat"><b>{streak}</b><span>{streak === 1 ? 'dzień' : 'dni'} z rzędu</span></div>
            <div className="wr-stat"><b>{String(peak).padStart(2, '0')}:00</b><span>{vibe}</span></div>
          </div>
          <section className="section">
            <div className="sec-head"><h2>Top utwory</h2></div>
            <div className="wr-list">
              {topTracks.map((e, i) => (
                <button key={e.x.id} className="wr-row" onClick={() => { tap(); playList(topTracks.map((t) => ({ type: 'song', id: t.x.id, title: t.x.title, subtitle: t.x.subtitle, thumb: t.x.thumb })), i); }}>
                  <span className="wr-rank">{i + 1}</span>
                  <Cover src={e.x.thumb} className="row-cover" />
                  <span className="wr-txt"><b><Marquee text={e.x.title} /></b><small>{e.x.subtitle}</small></span>
                  <span className="wr-n">{e.n}×</span>
                </button>
              ))}
            </div>
          </section>
          <section className="section">
            <div className="sec-head"><h2>Top wykonawcy</h2></div>
            <div className="wr-list">
              {topArtists.map((e, i) => (
                <div key={i} className="wr-row"><span className="wr-rank">{i + 1}</span><Cover src={e.x.thumb} className="row-cover round" /><span className="wr-txt"><b>{(e.x.subtitle || '').split(',')[0]}</b><small>{Math.round(e.sec / 60)} min</small></span><span className="wr-n">{e.n}×</span></div>
              ))}
            </div>
          </section>
          <section className="section">
            <div className="sec-head"><h2>Kiedy słuchasz</h2></div>
            <div className="wr-hours">{hours.map((v, i) => <i key={i} style={{ transform: `scaleY(${Math.max(0.04, v / (Math.max(...hours) || 1))})` }} className={i === peak ? 'peak' : ''} />)}</div>
            <div className="wr-hours-l"><span>0</span><span>6</span><span>12</span><span>18</span><span>23</span></div>
          </section>
        </>
      )}
    </div>
  );
}

function LocalShelf({ onOpen, signedIn = false }) {
  const [lists, setLists] = useState(localLists());
  const [importing, setImporting] = useState(false);
  useEffect(() => { loadLocal().then(setLists); return onLocal((l) => setLists([...l])); }, []);
  const create = async () => {
    const n = prompt('Nazwa nowej playlisty', 'Moja playlista');
    if (!n) return;
    const l = await createLocal(n.trim());
    onOpen(localCard(l));
  };
  const off = useOffline();
  return (
    <section className="local-shelf">
      <div className="lib-grid">
        {signedIn && (
          <button className="lt lt-liked" onClick={() => { tap(); onOpen({ type: 'playlist', id: 'LM', title: 'Polubione' }); }}>
            <span className="lt-ico">♥</span><span className="lt-t">Polubione</span><span className="lt-s">z Twojego konta YouTube</span><i className="lt-shine" />
          </button>
        )}
        <button className="lt lt-dl" onClick={() => { tap(); onOpen({ type: 'downloads', id: 'downloads' }); }}>
          <span className="lt-ico">{Icon.download}</span><span className="lt-t">Pobrane</span><span className="lt-s">{off.count ? `${off.count} utw. offline` : 'gra bez internetu'}</span>
        </button>
        <button className="lt lt-imp" onClick={() => { tap(); setImporting(true); }}>
          <span className="lt-ico">⇄</span><span className="lt-t">Import</span><span className="lt-s">Spotify · Apple Music</span>
        </button>
        <button className="lt lt-new" onClick={() => { tap(); create(); }}>
          <span className="lt-ico">{Icon.plus}</span><span className="lt-t">Nowa playlista</span><span className="lt-s">w telefonie</span>
        </button>
        <button className="lt lt-wrap" onClick={() => { tap(); onOpen({ type: 'wrapped', id: 'wrapped' }); }}>
          <span className="lt-ico">✦</span><span className="lt-t">Dripped</span><span className="lt-s">Twoje statystyki</span>
        </button>
        <button className="lt lt-dna" onClick={()=>{tap();onOpen({type:'music-dna',id:'music-dna'});}}>
          <span className="lt-ico"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"><path d="M5 2c0 10 14 10 14 20M19 2C19 12 5 12 5 22M8 5h8M8 19h8M9 10h6M9 14h6"/></svg></span><span className="lt-t">Music DNA</span><span className="lt-s">Twój kod muzyczny</span>
        </button>
        <div className="lt lt-stat" aria-hidden="true">
          <span className="lt-num">{lists.length}</span><span className="lt-s">{lists.length === 1 ? 'playlista' : 'playlist'} w telefonie</span>
        </div>
      </div>
      {lists.length > 0 && (
        <section className="section">
          <div className="sec-head"><h2>Playlisty w telefonie</h2></div>
          <div className="local-row">
            {lists.map((l, i) => <Card key={l.id} item={localCard(l)} onOpen={onOpen} i={i} />)}
          </div>
        </section>
      )}
      {importing && <ImportSheet onClose={() => setImporting(false)} onDone={(l) => { setImporting(false); onOpen(localCard(l)); }} />}
    </section>
  );
}

function ImportSheet({ onClose, onDone }) {
  const [link, setLink] = useState('');
  const [phase, setPhase] = useState('idle'); // idle | reading | matching
  const [prog, setProg] = useState({ done: 0, total: 0, matched: 0 });
  const [err, setErr] = useState('');
  const src = detectSource(link);
  const go = async () => {
    setErr(''); setPhase('reading');
    try {
      const pl = await readPlaylist(link);
      setPhase('matching'); setProg({ done: 0, total: pl.tracks.length, matched: 0 });
      const found = await matchTracks(pl.tracks, (done, total, matched) => setProg({ done, total, matched }));
      const tracks = found.filter(Boolean);
      if (!tracks.length) throw new Error('Nie znalazłem żadnego z tych utworów na YouTube.');
      const l = await createLocal(pl.title, tracks, pl.source);
      onDone(l);
    } catch (e) { setErr(e?.message || String(e)); setPhase('idle'); }
  };
  return (
    <div className="sheet-backdrop" onClick={phase === 'idle' ? onClose : undefined}>
      <div className="sheet" onClick={(e) => e.stopPropagation()}>
        <div className="np-grabber" />
        <h3>Import playlisty</h3>
        <p className="hint">Wklej link do publicznej playlisty albo albumu ze Spotify lub Apple Music. Apka znajdzie te utwory na YouTube i zrobi z nich playlistę w telefonie.</p>
        <label className="sr-only" htmlFor="imp-link">Link do playlisty</label>
        <input id="imp-link" className="text-input" value={link} onChange={(e) => setLink(e.target.value)} placeholder="https://open.spotify.com/playlist/…" disabled={phase !== 'idle'} />
        {link && !src && <p className="hint warn">To nie wygląda na link ze Spotify ani Apple Music.</p>}
        {phase === 'reading' && <p className="hint">Czytam playlistę…</p>}
        {phase === 'matching' && (
          <div className="imp-prog">
            <div className="imp-bar"><i style={{ transform: `scaleX(${prog.total ? prog.done / prog.total : 0})` }} /></div>
            <p className="hint">Szukam na YouTube: {prog.done}/{prog.total} · znalezione {prog.matched}</p>
          </div>
        )}
        {err && <Err text={err} />}
        <div className="sheet-actions">
          <button className="ghost" onClick={onClose} disabled={phase !== 'idle'}>Anuluj</button>
          <button className="primary" onClick={go} disabled={!src || phase !== 'idle'}>Importuj</button>
        </div>
      </div>
    </div>
  );
}

// "Add to playlist" sheet, opened from anywhere via openAddSheet(track)
const discoveryCache=new Map(), discoveryPending=new Map();
let discoveryGeneration=0;
yt.onAuthEvent(()=>{discoveryGeneration++;discoveryCache.clear();discoveryPending.clear();});
function openDiscovery(track){if(track?.id)window.dispatchEvent(new CustomEvent('mtb-discovery',{detail:track}));}
function cachedDiscovery(id){
  const cached=discoveryCache.get(id);
  return cached&&Date.now()-cached.at<300000?cached.tracks:null;
}
function discoverTracks(id,refresh=false){
  const cached=cachedDiscovery(id);
  if(!refresh&&cached!==null)return Promise.resolve(cached);
  if(discoveryPending.has(id))return discoveryPending.get(id);
  const generation=discoveryGeneration;
  // Track-specific "Related" first, then Up Next. Up Next alone is the automix radio, which is nearly the
  // same for every song of one session (and mostly already in the queue) -> "always the same" results.
  const job=Promise.allSettled([yt.related(id),yt.upNext(id)]).then(([rel,up])=>{
    const items=[...(rel.status==='fulfilled'?rel.value:[]),...(up.status==='fulfilled'?up.value:[])];
    if(!items.length&&rel.status==='rejected'&&up.status==='rejected')throw up.reason;
    const queued=queueIdSet();
    const seen=new Set([id]);
    const uniq=items.filter(t=>{if(!yt.isPlayable(t)||!t.id||seen.has(t.id))return false;seen.add(t.id);return true;});
    // Prefer songs that are not already coming up in the queue; top up only if too few are left.
    const fresh=uniq.filter(t=>!queued.has(t.id));
    const tracks=(fresh.length>=6?fresh:[...fresh,...uniq.filter(t=>queued.has(t.id))]).slice(0,12);
    console.info('[discovery] sources',id,'related',rel.status==='fulfilled'?rel.value.length:'x','upnext',up.status==='fulfilled'?up.value.length:'x','fresh',fresh.length);
    if(generation!==discoveryGeneration)return [];
    discoveryCache.delete(id);discoveryCache.set(id,{at:Date.now(),tracks});
    while(discoveryCache.size>8)discoveryCache.delete(discoveryCache.keys().next().value);
    console.info('[discovery] ready',id,tracks.length);
    return tracks;
  }).finally(()=>{if(discoveryPending.get(id)===job)discoveryPending.delete(id);});
  discoveryPending.set(id,job);
  return job;
}
// Only one automatic recommendation request at a time. Manual opens can join it.
let discoveryPreload=null;
function DiscoveryPreloader(){
  const activeId=usePlayer(s=>s.mode==='audio'?(s.queue[s.index]?.id||null):null);
  useEffect(()=>{
    if(!activeId)return;
    let live=true,timer=null;
    const generation=discoveryGeneration;
    const valid=()=>live&&!document.hidden&&current()?.id===activeId&&generation===discoveryGeneration;
    const run=async()=>{
      if(!valid()||cachedDiscovery(activeId)!==null)return;
      if(discoveryPreload){await discoveryPreload;}
      if(!valid()||cachedDiscovery(activeId)!==null)return;
      // A newer automatic request may have started while this effect was waiting.
      if(discoveryPreload){schedule();return;}
      const job=discoverTracks(activeId).catch(()=>{});
      discoveryPreload=job;
      try{await job;}finally{if(discoveryPreload===job)discoveryPreload=null;}
    };
    const schedule=()=>{clearTimeout(timer);if(valid())timer=setTimeout(()=>{void run();},20000);/* preload only once a track is actually being listened to; opening the sheet earlier fetches on demand */};
    schedule();document.addEventListener('visibilitychange',schedule);
    return()=>{live=false;clearTimeout(timer);document.removeEventListener('visibilitychange',schedule);};
  },[activeId]);
  return null;
}
function DiscoverySheet(){
  const [seed,setSeed]=useState(null);
  const [items,setItems]=useState(null);
  const [error,setError]=useState(false);
  const [retry,setRetry]=useState(0);
  useEffect(()=>{
    const f=e=>{setItems(cachedDiscovery(e.detail.id));setError(false);setRetry(0);setSeed({...e.detail});};
    window.addEventListener('mtb-discovery',f);
    const off=yt.onAuthEvent(()=>setSeed(null));
    return()=>{window.removeEventListener('mtb-discovery',f);off?.();};
  },[]);
  useEffect(()=>{
    if(!seed)return;
    let live=true;
    setItems(retry>0?null:cachedDiscovery(seed.id));setError(false);
    discoverTracks(seed.id,retry>0).then(t=>{if(live)setItems(t);}).catch(()=>{if(live)setError(true);});
    return()=>{live=false;};
  },[seed,retry]);
  if(!seed)return null;
  const close=()=>setSeed(null);
  const play=i=>{tap();playList(items,i);close();};
  return <div className="sheet-backdrop" onClick={close}>
    <div className="sheet discovery-sheet" role="dialog" aria-modal="true" aria-label="Dripcovery" onClick={e=>e.stopPropagation()}>
      <div className="np-grabber"/>
      <div className="tm-kicker">DRIPCOVERY <button aria-label="Zamknij" onClick={close}>×</button></div>
      <div className="discovery-intro"><h3>Odkrywaj dalej.</h3><p>Muzyka polecana na podstawie tego utworu.</p></div>
      <div className="discovery-seed"><Cover src={seed.thumb}/><div><small>PUNKT WYJŚCIA</small><b>{seed.title}</b><span>{seed.subtitle}</span></div></div>
      {error?<div className="discovery-empty">Nie udało się pobrać rekomendacji.<button onClick={()=>setRetry(x=>x+1)}>Spróbuj ponownie</button></div>:items===null?<Loader/>:!items.length?<div className="discovery-empty">Brak rekomendacji dla tego utworu.<button onClick={()=>setRetry(x=>x+1)}>Odśwież</button></div>:<>
        <div className="discovery-heading"><span>NASTĘPNY KIERUNEK</span><button onClick={()=>setRetry(x=>x+1)} aria-label="Odśwież rekomendacje"><svg viewBox="0 0 24 24"><path d="M20 7v5h-5M20 12a8 8 0 1 0-3 6"/></svg></button></div>
        <div className="discovery-feature">
          <button className="discovery-feature-main" onClick={()=>play(0)}><Cover src={items[0].thumb}/><div><small>POLECANE</small><b>{items[0].title}</b><span>{items[0].subtitle}</span></div><i><svg viewBox="0 0 24 24"><path d="m9 5 11 7-11 7z"/></svg></i></button>
          <button className="discovery-add" aria-label="Dodaj polecany utwór jako następny" onClick={()=>{tap();addNext(items[0]);close();}}>{Icon.plus}</button>
        </div>
        <div className="discovery-list">{items.slice(1).map((t,i)=><div className="discovery-row" key={t.id}>
          <button className="discovery-track" onClick={()=>play(i+1)}><Cover src={t.thumb}/><span><b>{t.title}</b><small>{t.subtitle}</small></span></button>
          <button className="discovery-add" aria-label={'Zagraj następnie '+t.title} onClick={()=>{tap();addNext(t);close();}}>{Icon.plus}</button>
        </div>)}</div>
        <button className="discovery-mix" onClick={()=>play(0)}><svg viewBox="0 0 24 24"><path d="m9 5 11 7-11 7z"/></svg>Odtwórz miks <small>{items.length} utworów</small></button>
      </>}
    </div>
  </div>;
}
const SECTION_LABEL={intro:'Spokojny początek',build:'Narastanie',peak:'Wysoka energia',break:'Wyciszenie',outro:'Spokojne zakończenie',steady:'Stabilna energia'};
const SECTION_COLOR={intro:'#6b8298',build:'#e8ac69',peak:'#d8a0f4',break:'#5d9caa',outro:'#6b8298',steady:'#8c8d9f'};
function TrackBeatDetails({id}){
  const time=useTime(s=>Math.floor(s.time));
  const [,refresh]=useState(0);
  useEffect(()=>onBeat(()=>refresh(x=>x+1)),[]);
  const p=beatStructure(id),grid=beatGrid(id),playing=current()?.id===id;
  const active=playing?beatSection(id,time):null;
  return <div className="tm-beat-details">
    <div className="tm-beat-head"><span>BEAT / STRUKTURA</span><b>{grid?Math.round(grid.bpm)+' BPM':'BPM —'}</b></div>
    {p?<><div className="tm-beat-timeline" aria-label="Mapa energii utworu">{p.sections.map((x,i)=><i key={i} style={{flexGrow:x.end-x.start,background:SECTION_COLOR[x.kind]||'#888'}}/>)}{playing&&<em style={{left:Math.max(0,Math.min(100,time/p.duration*100))+'%'}}/>}</div><div className="tm-beat-caption"><span>{active?SECTION_LABEL[active.kind]:'Mapa energii utworu'}</span><small>{p.sections.length} fragmentów</small></div></>:<p className="tm-beat-caption">Brak analizy BEAT dla tego utworu.</p>}
    <small className="tm-beat-disclaimer">Szacowana struktura energii, nie rozpoznane zwrotki ani refreny.</small>
  </div>;
}
function TrackMenu() {
  const smart=usePlayer(s=>s.smartTransition);
  const automix=usePlayer(s=>s.nativeAutomix);
  const [entry,setEntry]=useState(null);
  const [stats,setStats]=useState(null);
  const [details,setDetails]=useState(false);
  useEffect(()=>{const f=e=>{setEntry(e.detail);setStats(null);setDetails(false);};window.addEventListener('mtb-track-menu',f);return()=>window.removeEventListener('mtb-track-menu',f);},[]);
  useEffect(()=>{
    if(!entry||!details)return;
    let live=true;
    readListeningHistory().then(rows=>{if(live){const list=rows.filter(x=>x.id===entry.track.id);setStats({plays:list.filter(x=>x.qualified).length,sec:list.reduce((n,x)=>n+(x.sec||0),0)});}}).catch(()=>{if(live)setStats({error:true});});
    return()=>{live=false;};
  },[entry,details]);
  if(!entry)return null;
  const {track:t,fromPlayer}=entry;
  const close=()=>setEntry(null);
  const act=f=>{tap();close();f();};
  const pinned=quickPins.some(x=>x.id===t.id);
  const media=getAudioDetails(t.id);
  const action=(path,title,sub,fn)=><button className="tm-action" onClick={fn}><svg viewBox="0 0 24 24" aria-hidden="true"><path d={path}/></svg><span><b>{title}</b>{sub&&<small>{sub}</small>}</span><svg className="tm-chevron" viewBox="0 0 24 24" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg></button>;
  return <div className="sheet-backdrop" onClick={close}>
    <div className="sheet track-menu" role="dialog" aria-modal="true" aria-label="Opcje utworu" onClick={e=>e.stopPropagation()}>
      <div className="np-grabber"/>
      <div className="tm-kicker">DRIPRING / UTWÓR <button aria-label="Zamknij" onClick={close}>×</button></div>
      <div className="tm-head"><Cover src={t.thumb}/><div><h3>{t.title}</h3><p>{t.subtitle}</p>{t.duration>0&&<small>{fmt(t.duration)}</small>}</div></div>
      <div className="tm-grid">
        <button onClick={()=>act(()=>addNext(t))}><svg viewBox="0 0 24 24"><path d="M3 5h14M3 10h14M3 15h8m5-2 5 4-5 4z"/></svg>Zagraj następny</button>
        <button onClick={()=>act(()=>addLast(t))}><svg viewBox="0 0 24 24"><path d="M3 5h18M3 10h18M3 15h9m5-3v8m-4-4h8"/></svg>Dodaj do kolejki</button>
        <button onClick={()=>act(()=>openAddSheet(t))}><svg viewBox="0 0 24 24"><path d="M4 5h16M4 10h12M4 15h8m6-2v8m-4-4h8"/></svg>Dodaj do playlisty</button>
        <button className={pinned?'tm-pinned':''} onClick={()=>{tap();togglePin(t);setEntry({...entry});}}><svg viewBox="0 0 24 24"><path d="m9 3 12 12-4 1-3 3-4-4-6 6m5-18-1 5-5 5 3 3 5-5"/></svg>{pinned?'Odepnij':'Przypnij'}</button>
      </div>
      <div className="tm-list">
        {action('M12 3v12m-5-5 5 5 5-5M4 17v4h16v-4',isDownloaded(t.id)?'Usuń pobranie':'Pobierz offline',isDownloaded(t.id)?'Zapisane na urządzeniu':'Słuchaj bez internetu',()=>act(()=>isDownloaded(t.id)?removeDownload(t.id):downloadTracks([t])))}
        {action('M12 2 15 9l7 3-7 3-3 7-3-7-7-3 7-3z','Dripcovery','Odkryj podobne utwory',()=>act(()=>openDiscovery(t)))}
        {fromPlayer&&hasNativeAutomix()&&<button className="tm-action tm-smart" role="switch" aria-checked={automix} onClick={()=>{tap();setNativeAutomix(!automix);}}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 5v14m4-10v6m4-12v18m4-16v14m4-10v6M22 5v14"/></svg><span><b>Automix · beta</b><small>{automix?'Aktywny dla gotowych utworów':'Dwa kanały · miks około 2 sekund'}</small></span><i className={'tm-switch'+(automix?' on':'')}/></button>}
        {fromPlayer&&<button className="tm-action tm-smart" role="switch" aria-checked={smart} onClick={()=>{tap();setSmartTransition(!smart);}}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12h3l3-6 4 12 4-9 3 3h3"/></svg><span><b>Smart Transition</b><small>{smart?'Aktywne · pomijanie wykrytej ciszy':'Płynniejsza zmiana utworów · opcjonalne'}</small></span><i className={'tm-switch'+(smart?' on':'')}/></button>}
        {action('M4 19V9m5 10V5m6 14v-7m5 7V3','Szczegóły i statystyki',details?'Zwiń':'Audio · Twoje odsłuchy',()=>{tap();setDetails(v=>!v);})}
      </div>
      {details&&<div className="tm-details">
        <div><small>Odtworzenia ≥ 30 s</small><b>{stats?.error?'—':stats?.plays??'…'}</b></div>
        <div><small>Czas słuchania</small><b>{stats&&!stats.error?fmt(Math.floor(stats.sec)):'…'}</b></div>
        <div><small>Format audio</small><b>{media?.mime?.split(';')[0]||'Brak danych'}</b></div>
        <div><small>Rozmiar transferu</small><b>{media?.bytes?(media.bytes/1048576).toFixed(2)+' MB':'Brak danych'}</b></div>
        <TrackBeatDetails id={t.id}/>
      </div>}
    </div>
  </div>;
}
function AddSheet() {
  const [track, setTrack] = useState(null);
  const [lists, setLists] = useState(localLists());
  const [done, setDone] = useState('');
  useEffect(() => onAddSheet((t) => { setDone(''); setTrack(t); loadLocal().then((l) => setLists([...l])); }), []);
  useEffect(() => onLocal((l) => setLists([...l])), []);
  if (!track) return null;
  const close = () => setTrack(null);
  const add = async (id, title) => { tap(); await addToLocal(id, track); setDone(title); setTimeout(close, 700); };
  return (
    <div className="sheet-backdrop" onClick={close}>
      <div className="sheet" onClick={(e) => e.stopPropagation()}>
        <div className="np-grabber" />
        <div className="add-head">
          <Cover src={track.thumb} className="row-cover" />
          <div className="row-text"><div className="row-title"><Marquee text={track.title} /></div><div className="row-sub"><Marquee text={track.subtitle} /></div></div>
        </div>
        {done ? <p className="add-done">{Icon.check} Dodano do „{done}”</p> : (
          <>
            <button className="add-item new" onClick={async () => { const n = prompt('Nazwa nowej playlisty', 'Moja playlista'); if (!n) return; const l = await createLocal(n.trim()); add(l.id, l.title); }}>{Icon.plus} Nowa playlista</button>
            {lists.map((l) => (
              <button key={l.id} className="add-item" onClick={() => add(l.id, l.title)}>
                <Cover src={l.tracks[0]?.thumb} className="add-cover" />
                <span><b>{l.title}</b><small>{l.tracks.length} utw.</small></span>
                {l.tracks.some((x) => x.id === track.id) && <i className="add-has">{Icon.check}</i>}
              </button>
            ))}
            <button className="add-item" onClick={() => { tap(); addNext(track); close(); }}>{Icon.next} Zagraj jako następny</button>
            {isDownloaded(track.id)
              ? <button className="add-item" onClick={() => { tap(); removeDownload(track.id); close(); }}>{Icon.minus} Usuń z pobranych</button>
              : <button className="add-item" onClick={() => { tap(); downloadTracks([track]); setDone('pobierania'); setTimeout(close, 700); }}>{Icon.download} Pobierz na telefon</button>}
          </>
        )}
      </div>
    </div>
  );
}

function LibraryView({ onOpen, fresh }) {
  const [signed, setSigned] = useState(null);
  const [cookie, setCookie] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [reload, setReload] = useState(0);

  useEffect(() => {
    yt.isSignedIn().then(setSigned).catch((e) => setErr(e.message));
    return yt.onAuthEvent((e) => {
      if (e.type === 'signed-in') { setSigned(true); setReload((x) => x + 1); }
      if (e.type === 'signed-out') setSigned(false);
    });
  }, []);

  const lib = useAsync(() => (signed ? yt.library() : Promise.resolve([])), [signed, reload, fresh]);

  if (signed === null) return <div className="view"><h1 className="big">Biblioteka</h1><Loader /></div>;

  if (!signed) {
    const submit = async () => {
      setErr(''); setBusy(true);
      try { await yt.signInWithCookie(cookie); setCookie(''); } catch (e) { setErr(e.message); }
      setBusy(false);
    };
    const google = async () => {
      setErr(''); setBusy(true);
      try { await googleSignIn(); } catch (e) { if (!/cancel/i.test(e?.message || '')) setErr(e?.message || String(e)); }
      setBusy(false);
    };
    return (
      <div className="view">
        <h1 className="big">Biblioteka</h1>
        <div className="login">
          {canGoogleLogin() && (
            <>
              <p>Zaloguj się swoim kontem Google, a apka pokaże twoje playlisty, polubione i spersonalizowaną główną.</p>
              <button className="primary google-btn" disabled={busy} onClick={google}>
                <svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M21.6 12.2c0-.7-.1-1.4-.2-2H12v3.8h5.4a4.6 4.6 0 0 1-2 3v2.5h3.2c1.9-1.7 3-4.3 3-7.3ZM12 22c2.7 0 5-.9 6.6-2.4l-3.2-2.5c-.9.6-2 1-3.4 1-2.6 0-4.8-1.8-5.6-4.1H3.1v2.6A10 10 0 0 0 12 22Zm-5.6-8a6 6 0 0 1 0-3.9V7.5H3.1a10 10 0 0 0 0 9.1L6.4 14Zm5.6-8c1.5 0 2.8.5 3.8 1.5l2.9-2.9A10 10 0 0 0 3.1 7.5L6.4 10C7.2 7.7 9.4 6 12 6Z" /></svg>
                {busy ? 'Łączę…' : 'Zaloguj przez Google'}
              </button>
              <p className="hint">Logujesz się bezpośrednio w Google. Sesja zostaje tylko w tym telefonie, nikt inny jej nie widzi.</p>
              {err && <Err text={err} />}
            </>
          )}
          <details className="manual-login" open={!canGoogleLogin()}>
          <summary>Zaloguj ręcznie (wklejenie cookies)</summary>
          <p>Wklej cookies z zalogowanego YouTube Music, a apka będzie widziała twoje playlisty i polubione.</p>
          <ol className="steps">
            <li>Na kompie otwórz <b>music.youtube.com</b> (zalogowany).</li>
            <li>F12 / Cmd+Opt+I → zakładka <b>Network</b> → odśwież stronę.</li>
            <li>Kliknij dowolne zapytanie <b>browse</b> albo <b>next</b> → <b>Request Headers</b> → skopiuj całą wartość <b>cookie</b>.</li>
            <li>Wyślij to sobie na telefon (np. notatka) i wklej tutaj.</li>
          </ol>
          <textarea className="cookie-box" value={cookie} onChange={(e) => setCookie(e.target.value)} placeholder="SAPISID=...; __Secure-3PAPISID=...; ..." rows={4} />
          <button className="primary" disabled={busy || !cookie.trim()} onClick={submit}>{busy ? 'Łączę…' : 'Zaloguj'}</button>
          <p className="hint">Cookies zostają tylko w telefonie. Kto je ma, ten ma dostęp do konta, więc nie wrzucaj ich nigdzie indziej.</p>
          {!canGoogleLogin() && err && <Err text={err} />}
          </details>
        </div>
        <LocalShelf onOpen={onOpen} />
        <VersionLine />
      </div>
    );
  }

  return (
    <div className="view">
      <h1 className="big">Biblioteka</h1>
      <LocalShelf onOpen={onOpen} signedIn />
      {lib.loading && (lib.data ? <div className="refreshing" /> : <Loader />)}
      {lib.error && <Err text={lib.error} />}
      {lib.data?.map((sec, i) => <Section key={i} s={sec} onOpen={onOpen} />)}
      <div className="lib-account">
        {canGoogleLogin() && <button className="ghost" onClick={async () => { await yt.signOut(); try { await googleSignIn(); } catch { /* cancelled */ } }}>Zmień konto</button>}
        <button className="ghost" onClick={() => yt.signOut()}>Wyloguj</button>
      </div>
      <VersionLine />
    </div>
  );
}

function ArtistView({ id, onOpen }) {
  const s = useAsync(() => yt.artist(id), [id]);
  if (s.loading) return <div className="view"><Loader /></div>;
  if (s.error) return <div className="view"><Err text={s.error} /></div>;
  const a = s.data;
  const firstTracks = a.sections.find((x) => x.items.some(yt.isPlayable));
  return (
    <div className="view no-pad-top">
      <div className="hero" style={{ backgroundImage: a.thumb ? `url(${a.thumb})` : undefined }}>
        <div className="hero-fade" />
        <h1 className="hero-title">{a.title}</h1>
        {firstTracks && (
          <button className="play-fab" onClick={() => playList(firstTracks.items.filter(yt.isPlayable), 0)}>{Icon.play}</button>
        )}
      </div>
      {a.sections.map((sec, i) => <Section key={i} s={sec} onOpen={onOpen} />)}
      {a.description && <p className="about">{a.description}</p>}
    </div>
  );
}

function useOffline() {
  const [st, setSt] = useState({ ...offlineState, count: 0 });
  useEffect(() => { loadIndex(); return onOffline(setSt); }, []);
  return st;
}

function DownloadAllButton({ tracks }) {
  const st = useOffline();
  const playable = (tracks || []).filter(yt.isPlayable);
  if (!playable.length) return null;
  const have = playable.filter((t) => isDownloaded(t.id)).length;
  const busy = playable.some((t) => isQueued(t.id));
  const all = have === playable.length;
  return (
    <button className={`secondary dl-btn ${all ? 'done' : ''}`} disabled={all || busy} onClick={() => { tap(); downloadTracks(playable); }}>
      {all ? Icon.check : Icon.download} {all ? 'Pobrane' : busy ? `Pobieram ${have}/${playable.length}` : have ? `Pobierz resztę (${playable.length - have})` : 'Pobierz'}
      {st.error && !busy && <span className="dl-err" />}
    </button>
  );
}

// Banner while songs download in the background
function OfflineBar() {
  const st = useOffline();
  if (!st.current) return null;
  return (
    <div className="offline-bar">
      {Icon.download}<span><Marquee text={`Pobieram: ${st.current.title} · ${(st.progress / 1048576).toFixed(1)} MB${st.queue.length ? ` · jeszcze ${st.queue.length}` : ''}`} /></span>
    </div>
  );
}

function DownloadsView({ onOpen }) {
  const st = useOffline();
  const tracks = downloadedTracks();
  return (
    <div className="view">
      <h1 className="big">Pobrane</h1>
      <p className="hint">{tracks.length} utworów w telefonie. Grają bez internetu.</p>
      {tracks.length > 0 && (
        <div className="coll-actions">
          <button className="primary" onClick={() => playList(tracks, 0)}>{Icon.play} Odtwórz</button>
          <button className="secondary" onClick={() => playList(tracks.slice().sort(() => Math.random() - 0.5), 0)}>⤮ Losowo</button>
        </div>
      )}
      {st.error && <Err text={st.error} />}
      <div className="tracklist">
        {tracks.map((t, i) => <TrackRow key={t.id} t={t} list={tracks} i={i} onOpen={onOpen} onRemove={() => { if (confirm(`Usunąć „${t.title}” z pobranych?`)) removeDownload(t.id); }} />)}
      </div>
      {!tracks.length && <p className="empty-note">Nic jeszcze nie pobrałeś. Przytrzymaj utwór i wybierz „Pobierz na telefon” albo użyj przycisku „Pobierz” na playliście.</p>}
    </div>
  );
}

function LocalCollection({ id, onOpen, onBack }) {
  const [, force] = useState(0);
  useEffect(() => { loadLocal().then(() => force((x) => x + 1)); return onLocal(() => force((x) => x + 1)); }, []);
  const c = getLocal(id);
  if (!c) return <div className="view"><Loader /></div>;
  const total = c.tracks.reduce((a, t) => a + (t.duration || 0), 0);
  return (
    <div className="view">
      <div className="coll-head">
        <div className="coll-bg" style={{ backgroundImage: c.tracks[0]?.thumb ? `url(${c.tracks[0].thumb})` : undefined }} />
        <Cover src={c.tracks[0]?.thumb} className="coll-cover" />
        <h1 onClick={() => { const n = prompt('Nazwa playlisty', c.title); if (n && n.trim()) renameLocal(id, n.trim()); }}>{c.title}</h1>
        <div className="coll-sub">W telefonie{c.source ? ` · z ${c.source}` : ''}</div>
        <div className="coll-meta">{c.tracks.length} utworów{total ? ` · ${Math.round(total / 60)} min` : ''}</div>
        <div className="coll-actions">
          <button className="primary" disabled={!c.tracks.length} onClick={() => playList(c.tracks, 0)}>{Icon.play} Odtwórz</button>
          <button className="secondary" disabled={!c.tracks.length} onClick={() => playList(c.tracks.slice().sort(() => Math.random() - 0.5), 0)}>⤮ Losowo</button>
          <DownloadAllButton tracks={c.tracks} />
        </div>
      </div>
      {!c.tracks.length && <p className="empty-note">Pusta playlista. Przytrzymaj dowolny utwór albo użyj przycisku w playerze, żeby go tu dodać.</p>}
      <div className="tracklist">
        {c.tracks.map((t, i) => <TrackRow key={t.id + i} t={t} list={c.tracks} i={i} onOpen={onOpen} onRemove={() => removeFromLocal(id, i)} />)}
      </div>
      <button className="ghost danger" onClick={() => { if (confirm(`Usunąć playlistę „${c.title}”?`)) { deleteLocal(id); onBack?.(); } }}>Usuń playlistę</button>
    </div>
  );
}

function CollectionView({ id, kind, onOpen }) {
  const s = useAsync(() => (kind === 'album' ? yt.album(id) : yt.playlist(id)), [id, kind]);
  if (s.loading) return <div className="view"><Loader /></div>;
  if (s.error) return <div className="view"><Err text={s.error} /></div>;
  const c = s.data;
  const total = c.tracks.reduce((a, t) => a + (t.duration || 0), 0);
  return (
    <div className="view">
      <div className="coll-head">
        <div className="coll-bg" style={{ backgroundImage: c.thumb ? `url(${c.thumb})` : undefined }} />
        <Cover src={c.thumb} className="coll-cover" />
        <h1>{c.title}</h1>
        <div className="coll-sub">{c.subtitle}</div>
        <div className="coll-meta">{c.meta || `${c.tracks.length} utworów${total ? ' · ' + Math.round(total / 60) + ' min' : ''}`}</div>
        <div className="coll-actions">
          <button className="primary" onClick={() => playList(c.tracks, 0)}>{Icon.play} Odtwórz</button>
          <button className="secondary" onClick={() => {
            const sh = c.tracks.slice().sort(() => Math.random() - 0.5);
            playList(sh, 0);
          }}>⤮ Losowo</button>
          <DownloadAllButton tracks={c.tracks} />
        </div>
      </div>
      <div className="tracklist">
        {c.tracks.map((t, i) => <TrackRow key={t.id + i} t={t} list={c.tracks} i={i} onOpen={onOpen} showCover={kind !== 'album'} />)}
      </div>
      {c.more.map((sec, i) => <Section key={i} s={sec} onOpen={onOpen} />)}
    </div>
  );
}

/* ---------------- player UI ---------------- */

function MiniProgress() {
  const { time, duration } = useTime();
  const pct = duration ? (time / duration) * 100 : 0;
  return <div className="mini-progress" style={{ transform: `scaleX(${pct / 100})` }} />;
}

// Replay on every interaction; no animation loop or React state.
const iconMotion = new WeakMap();
function animateControl(button, kind) {
  if(document.hidden || Number(document.documentElement.dataset.energy||0)>=2 || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const svg=button?.querySelector('svg');
  if(!svg?.animate)return;
  if(kind.startsWith('nav-')) {
    const move=(node,frames,duration=360)=>{
      if(!node?.animate)return;
      iconMotion.get(node)?.cancel();
      const motion=node.animate(frames,{duration,easing:'cubic-bezier(.22,.75,.25,1)'});
      iconMotion.set(node,motion);
    };
    const paths=svg.querySelectorAll('path');
    if(kind==='nav-home'){
      move(paths[0],[{transform:'translateY(0)'},{transform:'translateY(-3.5px)',offset:.32},{transform:'translateY(1px)',offset:.72},{transform:'none'}]);
      move(paths[1],[{transform:'translateY(0)'},{transform:'translateY(3px)',offset:.32},{transform:'none'}]);
      move(paths[2],[{opacity:1},{opacity:.2,offset:.3},{opacity:1}],360);
    }else if(kind==='nav-search'){
      move(svg,[{transform:'translate(0,0)'},{transform:'translate(-4px,2px) rotate(-18deg)',offset:.28},{transform:'translate(4px,-2px) rotate(12deg)',offset:.65},{transform:'none'}],420);
      move(paths[1],[{opacity:1},{opacity:.15,offset:.35},{opacity:1}],420);
    }else if(kind==='nav-library'){
      move(paths[0],[{transform:'none'},{transform:'translateX(2px)',offset:.4},{transform:'none'}],380);
      move(paths[1],[{transform:'none'},{transform:'translateX(3px)',offset:.48},{transform:'none'}],380);
      move(paths[2],[{transform:'none'},{transform:'translateX(-4px) rotate(-9deg)',offset:.4},{transform:'none'}],380);
      move(paths[3],[{transform:'none'},{transform:'translateX(-4px) rotate(-9deg)',offset:.4},{transform:'none'}],380);
    }
    return;
  }
  iconMotion.get(svg)?.cancel();
  const frames={
    toggle:[{transform:'rotate(-24deg) scale(.86)'},{transform:'rotate(6deg) scale(1.04)',offset:.7},{transform:'none'}],
    prev:[{transform:'translateX(0)'},{transform:'translateX(-5px) scale(.94)',offset:.45},{transform:'none'}],
    next:[{transform:'translateX(0)'},{transform:'translateX(5px) scale(.94)',offset:.45},{transform:'none'}],
    shuffle:[{transform:'scaleX(.65)',opacity:.65},{transform:'none',opacity:1}],
    repeat:[{transform:'rotate(-45deg)'},{transform:'none'}]
  }[kind];
  if(!frames)return;
  const motion=svg.animate(frames,{duration:kind==='toggle'?230:180,easing:'cubic-bezier(.2,.8,.25,1)'});
  iconMotion.set(svg,motion);
}
function MiniPlayer({ hidden, onDrag, onDragEnd }) {
  const p = usePlayer();
  const t = current();
  const ref = useRef();
  const cb = useRef({ onDrag, onDragEnd });
  cb.current = { onDrag, onDragEnd };

  // Native, non-passive listeners: preventDefault on move so iOS can't take the gesture.
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let s0 = null;
    const start = (e) => {
      if (e.target.closest('button')) return;
      const y = e.touches[0].clientY;
      s0 = { y, ly: y, lt: performance.now(), v: 0, moved: false };
    };
    const move = (e) => {
      if (!s0) return;
      e.preventDefault();
      const y = e.touches[0].clientY, now = performance.now();
      s0.v = (y - s0.ly) / Math.max(1, now - s0.lt); s0.ly = y; s0.lt = now;
      if (Math.abs(y - s0.y) > 3) s0.moved = true;
      cb.current.onDrag(Math.min(0, y - s0.y));
    };
    const end = (e) => {
      if (!s0) return;
      const y = e.changedTouches?.[0]?.clientY ?? s0.ly;
      const st = s0; s0 = null;
      cb.current.onDragEnd(st.moved ? y - st.y : 0, st.v);
    };
    el.addEventListener('touchstart', start, { passive: true });
    el.addEventListener('touchmove', move, { passive: false });
    el.addEventListener('touchend', end, { passive: true });
    el.addEventListener('touchcancel', end, { passive: true });
    return () => {
      el.removeEventListener('touchstart', start);
      el.removeEventListener('touchmove', move);
      el.removeEventListener('touchend', end);
      el.removeEventListener('touchcancel', end);
    };
  }, [!!t]);

  if (!t) return null;
  return (<>
    {/* bed behind the floating mini player: scrolling content fades out instead of peeking through the gap */}
    <div className={`mini-bed ${hidden ? 'mini-hidden' : ''}`} aria-hidden="true" />
    <div ref={ref} className={`mini ${hidden ? 'mini-hidden' : ''}`}>
      <div className="mini-glow" style={{ backgroundImage: t.thumb ? `url(${t.thumb})` : undefined }} />
      <MiniProgress />
      <Cover key={t.id} src={t.thumb} className={`mini-cover ${p.playing ? 'spin-in' : ''}`} />
      <div className="mini-text" key={'t' + t.id}>
        <div className="mini-title"><Marquee text={t.title} /></div>
        <div className="mini-sub">{p.error ? p.error : t.subtitle}</div>
      </div>
      <button className="icon-btn mini-transport" aria-label="Poprzedni utwór" onClick={(e) => { e.stopPropagation(); animateControl(e.currentTarget,"prev"); tap(); prev(); }}><svg viewBox="0 0 32 32" aria-hidden="true"><g><path d="M24 7 11 12v8l13 5z" opacity=".28"/><path d="M19 5 6 11v10l13 6z" opacity=".55"/><path d="M14 4 2.5 10v12L14 28z"/></g></svg></button>
      <button className="icon-btn mini-transport" aria-label={p.playing ? 'Pauza' : 'Odtwórz'} onClick={(e) => { e.stopPropagation(); animateControl(e.currentTarget,"toggle"); tap(); toggle(); }}>{p.loading ? <span className="spin" /> : <svg viewBox="0 0 32 32" aria-hidden="true">{p.playing?<><path d="M8 5 13 7v18l-5 2z"/><path d="m24 5-5 2v18l5 2z"/></>:<><path d="m9 4 16 12L9 28z"/><path d="m5 8 0 16" opacity=".4"/></>}</svg>}</button>
      <button className="icon-btn mini-transport" aria-label="Następny utwór" onClick={(e) => { e.stopPropagation(); animateControl(e.currentTarget,"next"); tap(); next(); }}><svg viewBox="0 0 32 32" aria-hidden="true"><g transform="translate(32 0) scale(-1 1)"><path d="M24 7 11 12v8l13 5z" opacity=".28"/><path d="M19 5 6 11v10l13 6z" opacity=".55"/><path d="M14 4 2.5 10v12L14 28z"/></g></svg></button>
    </div>
  </>);
}

// Modern live waveform: thin rounded bars growing from the centre, driven by the song's real
// band levels (bass in the middle, highs to the sides), smoothed, tinted by the cover.
function Visualizer() {
  const N = 41;
  const wrap = useRef(null);
  useEffect(() => {
    const bars = Array.from(wrap.current?.querySelectorAll('i') || []);
    const level = new Float32Array(N);
    const t0 = performance.now();
    const off = onFrame((L, now) => {
      if (!document.documentElement.classList.contains('np-open')) return; // player closed: nobody sees the bars
      const paused = audioElement.paused;
      const mid = (N - 1) / 2;
      for (let k = 0; k < N; k++) {
        const d = Math.abs(k - mid) / mid; // 0 centre .. 1 edge
        let target = 0.08 + 0.04 * Math.sin((now - t0) / 700 + k * 0.5); // idle shimmer
        if (L) {
          const pos = d * (L.length - 1), a = Math.floor(pos), f = pos - a;
          const v = L[a] * (1 - f) + (L[a + 1] ?? L[a]) * f;
          target = Math.max(0.08, v * (1 - d * 0.35));
        }
        level[k] = paused ? 0.08 : level[k] + (target - level[k]) * (target > level[k] ? 0.3 : 0.07);
        const v = level[k].toFixed(2);
        if (bars[k]._v !== v) { bars[k]._v = v; bars[k].style.transform = `scaleY(${v})`; }
      }
    });
    return off;
  }, []);
  return (
    <div className="viz wave" ref={wrap} aria-hidden="true">
      {[...Array(N)].map((_, i) => <i key={i} />)}
    </div>
  );
}

// Apple-Music-style scrubber: grab anywhere, drag is relative (no jump on touch),
// bar thickens while dragging, tap jumps to the spot.
function SleepChip() {
  const p = usePlayer();
  const [, tick] = useState(0);
  useEffect(() => { const i = setInterval(() => tick((x) => x + 1), 15000); return () => clearInterval(i); }, []);
  const cur = p.sleep === 'track' ? 'track' : p.sleep ? 'time' : 0;
  const label = cur === 'track' ? 'Do końca' : cur === 'time' ? `${Math.max(1, Math.round((p.sleep - Date.now()) / 60000))} min` : 'Timer';
  const cycle = () => {
    tap();
    const mins = cur === 'time' ? Math.round((p.sleep - Date.now()) / 60000) : 0;
    const pick = cur === 0 ? 15 : cur === 'track' ? 0 : mins < 15 ? 30 : mins < 30 ? 45 : mins < 45 ? 60 : 'track';
    setSleep(pick);
  };
  return <button className={'np-key'+(cur ? ' on' : '')} aria-label={cur === 'track' ? 'Timer: koniec utworu' : `Timer: ${label}`} aria-pressed={!!cur} onClick={cycle}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 15.5A8.8 8.8 0 0 1 8.5 4 8.8 8.8 0 1 0 20 15.5z"/></svg><span>{label}</span></button>;
}

// WRUUM WRUUM: no background microphone, no moving visualisations.
function CarProgress(){
  const {time,duration}=useTime();
  const fraction=duration>0?Math.max(0,Math.min(1,time/duration)):0;
  return <div className="car-progress"><div className="car-progress-line"><i style={{transform:'scaleX('+fraction+')'}}/></div><div><span>{fmt(time)}</span><span>{fmt(duration)}</span></div></div>;
}
function CarMode({onEnter}){
  const [on,setOn]=useState(false);
  useEffect(()=>{
    const enter=()=>{onEnter();setMode('audio');setOn(true);};
    window.addEventListener('mtb-car',enter);
    return()=>window.removeEventListener('mtb-car',enter);
  },[onEnter]);
  useLayoutEffect(()=>{
    if(!on)return;
    document.documentElement.classList.add('car-open');
    console.info('[car] opened');
    window.dispatchEvent(new Event('mtb-render-wake'));
    return()=>{document.documentElement.classList.remove('car-open');window.dispatchEvent(new Event('mtb-render-wake'));console.info('[car] closed');};
  },[on]);
  return on?<CarDashboard onClose={()=>{tap();setOn(false);}}/>:null;
}
function CarDashboard({onClose}){
  const p=usePlayer(),t=current();
  const previous=p.index>0?p.queue[p.index-1]:null;
  const upcoming=p.queue[p.index+1]||(p.repeat==='all'&&p.queue.length?p.queue[0]:null);
  const [history,setHistory]=useState(null);
  const [notice,setNotice]=useState('');
  const [busy,setBusy]=useState(false);
  const [listening,setListening]=useState(false);
  const [awake,setAwake]=useState(false);
  const live=useRef(true),request=useRef(0),working=useRef(false),gesture=useRef(null);
  const recognition=useRef(null),voiceTimer=useRef(0),wake=useRef(null),wakeWanted=useRef(false),wakePending=useRef(false);
  const actions=useRef(null);
  const Speech=window.SpeechRecognition||window.webkitSpeechRecognition;
  const nativeVoice=nativeVoiceAvailable(),canVoice=nativeVoice||!!Speech;
  const canWake=typeof navigator.wakeLock?.request==='function';
  const refreshHistory=()=>{
    readListeningHistory().then(rows=>{if(live.current)setHistory(buildMusicDNA(rows,30).ranked);}).catch(()=>{if(live.current)setHistory([]);});
  };
  const stopVoice=()=>{
    clearTimeout(voiceTimer.current);
    const r=recognition.current;recognition.current=null;
    if(r?.nativeToken)void nativeStop(r.nativeToken).catch(()=>{});
    else if(r){r.onresult=r.onerror=r.onend=null;try{r.abort();}catch{}}
    if(live.current)setListening(false);
  };
  const releaseWake=()=>{
    const w=wake.current;wake.current=null;
    if(w)void w.release().catch(()=>{});
    if(live.current)setAwake(false);
  };
  const acquireWake=async()=>{
    if(!canWake||!wakeWanted.current||document.hidden||wake.current||wakePending.current)return;
    wakePending.current=true;
    try{
      const w=await navigator.wakeLock.request('screen');
      if(!live.current||!wakeWanted.current||document.hidden){void w.release().catch(()=>{});return;}
      wake.current=w;setAwake(true);
      w.addEventListener('release',()=>{if(wake.current===w){wake.current=null;if(live.current)setAwake(false);}});
    }catch{if(live.current){wakeWanted.current=false;setNotice('Nie udało się utrzymać ekranu.');}}
    finally{wakePending.current=false;}
  };
  useEffect(()=>{
    live.current=true;refreshHistory();
    const vis=()=>{if(document.hidden){stopVoice();releaseWake();request.current++;working.current=false;setBusy(false);}else void acquireWake();};
    const auth=yt.onAuthEvent(()=>{request.current++;working.current=false;setBusy(false);stopVoice();refreshHistory();});
    document.addEventListener('visibilitychange',vis);
    return()=>{live.current=false;request.current++;working.current=false;stopVoice();wakeWanted.current=false;releaseWake();auth();document.removeEventListener('visibilitychange',vis);};
  },[]);
  const like=()=>{const track=current();if(track&&!p.liked[track.id]){void toggleLike(track);setNotice('Dodano do ulubionych');}};
  const familiar=()=>{
    if(!history?.length){setNotice('Music DNA potrzebuje zapisanych odsłuchów.');return;}
    const tracks=history.filter(x=>x.id!==current()?.id).slice(0,20);
    if(!tracks.length){setNotice('Za mało różnych utworów w Music DNA.');return;}
    request.current++;working.current=false;setBusy(false);
    playList(tracks,0);setNotice('Twoje hity • Music DNA');
  };
  const discover=async()=>{
    const id=current()?.id;
    if(!id||working.current)return;
    working.current=true;setBusy(true);setNotice('Szukam podobnej muzyki…');
    const token=++request.current;
    try{
      const items=await discoverTracks(id);
      if(!live.current||token!==request.current||current()?.id!==id||document.hidden)return;
      const tracks=carRecommendations(items,history||[],id);
      if(!tracks.length){setNotice('Brak nowych propozycji.');return;}
      playList(tracks,0);setNotice('Radio podobnych utworów');
    }catch{if(live.current&&token===request.current)setNotice('Nie udało się pobrać propozycji.');}
    finally{if(live.current&&token===request.current){working.current=false;setBusy(false);}}
  };
  actions.current=cmd=>{
    if(!live.current||document.hidden)return;
    switch(cmd){
      case 'next':if(current())void next();break;
      case 'prev':if(current())prev();break;
      case 'pause':if(p.playing)toggle();break;
      case 'play':if(current()&&!p.playing)toggle();break;
      case 'like':like();break;
      case 'familiar':familiar();break;
      case 'discovery':void discover();break;
      case 'mixOn':case 'mixOff':
        if(hasNativeAutomix()){setNativeAutomix(cmd==='mixOn');setNotice(cmd==='mixOn'?'Automix włączony':'Automix wyłączony');}
        else setNotice('Automix wymaga nowej wersji natywnej.');
        break;
    }
  };
  const voice=()=>{
    if(recognition.current){stopVoice();setNotice('Mikrofon wyłączony');return;}
    if(!canVoice||document.hidden){setNotice('Rozpoznawanie mowy niedostępne w tej wersji.');return;}
    if(nativeVoice){
      const r={nativeToken:voiceToken()};recognition.current=r;setListening(true);setNotice('Słucham…');
      void nativeListen(r.nativeToken).then(result=>{
        if(recognition.current!==r||!live.current||document.hidden)return;
        recognition.current=null;setListening(false);
        if(result.status==='ok'){
          const cmd=carCommand(result.phrase);
          if(cmd){setNotice('Polecenie rozpoznane');actions.current(cmd);}
          else setNotice('Nie rozpoznano polecenia. Spróbuj np. „następna”.');
        }else setNotice(({ 'speech-denied':'Zezwól na rozpoznawanie mowy w ustawieniach iOS.', 'mic-denied':'Zezwól na mikrofon w ustawieniach iOS.',timeout:'Koniec nasłuchiwania.',cancelled:'Mikrofon wyłączony',interrupted:'Nasłuchiwanie przerwane.'})[result.status]||'Rozpoznawanie mowy niedostępne.');
      }).catch(()=>{if(recognition.current===r&&live.current){stopVoice();setNotice('Błąd natywnego mikrofonu.');}});
      return;
    }
    try{
      const r=new Speech();recognition.current=r;r.lang='pl-PL';r.continuous=false;r.interimResults=false;r.maxAlternatives=1;
      r.onresult=e=>{
        if(recognition.current!==r||!live.current||document.hidden)return;
        const phrase=e.results?.[e.resultIndex||0]?.[0]?.transcript;
        const cmd=carCommand(phrase);
        stopVoice();
        if(cmd){setNotice('Polecenie rozpoznane');actions.current(cmd);}
        else setNotice('Nie rozpoznano polecenia. Spróbuj np. „następna”.');
      };
      r.onerror=()=>{if(recognition.current===r){stopVoice();setNotice('Mikrofon lub rozpoznawanie niedostępne.');}};
      r.onend=()=>{if(recognition.current===r){stopVoice();setNotice('Nasłuchiwanie zakończone.');}};
      r.start();setListening(true);setNotice('Słucham…');
      voiceTimer.current=setTimeout(()=>{if(recognition.current===r){stopVoice();setNotice('Koniec nasłuchiwania.');}},8000);
    }catch{stopVoice();setNotice('Rozpoznawanie mowy niedostępne.');}
  };
  const down=e=>{if(!e.isPrimary||e.button!==0)return;gesture.current={id:e.pointerId,x:e.clientX,y:e.clientY};try{e.currentTarget.setPointerCapture(e.pointerId);}catch{}};
  const up=e=>{const g=gesture.current;gesture.current=null;if(!g||g.id!==e.pointerId||!current())return;const dx=e.clientX-g.x,dy=e.clientY-g.y;if(Math.abs(dx)>=65&&Math.abs(dx)>Math.abs(dy)*1.5){tap();if(dx<0)void next();else prev();}};
  return <div className="car" role="dialog" aria-modal="true" aria-label="WRUUM WRUUM">
    <header className="car-header"><div className="car-brand"><small>DRIPRING / DRIVE</small><strong>WRUUM WRUUM</strong></div><div className="car-head-actions">
      {canWake&&<button className={awake?'on':''} aria-label="Nie wygaszaj ekranu" aria-pressed={awake} onClick={()=>{tap();wakeWanted.current=!wakeWanted.current;if(wakeWanted.current)void acquireWake();else releaseWake();}}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="12" cy="12" r="4"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2m10 10 2 2M5 19l2-2M17 7l2-2"/></svg></button>}
      {canPickOutput()&&<button aria-label="Wyjście audio" onClick={()=>{tap();pickOutput();}}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="3" y="4" width="18" height="13" rx="2"/><path d="m7 21 5-6 5 6z" fill="currentColor"/></svg></button>}
      <button className="car-x" onClick={onClose} aria-label="Zamknij WRUUM WRUUM">×</button></div></header>
    <div className="car-main" onPointerDown={down} onPointerUp={up} onPointerCancel={()=>{gesture.current=null;}}>
      <Cover key={t?.id||'empty'} src={t?.thumb} className="car-cover"/>
      <div className="car-meta"><div className="car-state">{p.loading?'ŁADOWANIE':p.playing?'TERAZ GRA':'GOTOWY DO DROGI'}</div><div className="car-title">{t?.title||'Wybierz muzykę'}</div><div className="car-sub">{t?.subtitle||'Twoje hity z Music DNA'}</div><CarProgress/><div className="car-neighbours"><div><span>Poprzedni</span><b>{previous?.title||(t?'Początek kolejki':'—')}</b></div><div><span>Następny</span><b>{upcoming?.title||(t?'Kolejne utwory z radia':'—')}</b></div></div><div className="car-gesture">Przesuń w lewo: następny · w prawo: poprzedni</div></div>
    </div>
    <div className="car-controls"><div className="car-ctl">
      <button disabled={!t} onClick={()=>{tap();prev();}} aria-label="Poprzedni">{Icon.prev}</button>
      <button disabled={!t} className="car-play" onClick={()=>{tap(ImpactStyle.Medium);toggle();}} aria-label={p.playing?'Pauza':'Odtwarzaj'}>{p.playing?Icon.pause:Icon.play}</button>
      <button disabled={!t} onClick={()=>{tap();void next();}} aria-label="Następny">{Icon.next}</button>
      </div><div className="car-secondary">
      <button disabled={!t} className={p.liked[t?.id]?'on':''} aria-label="Ulubione" aria-pressed={!!p.liked[t?.id]} onClick={()=>{tap();if(t)void toggleLike(t);}}>{p.liked[t?.id]?Icon.heart:Icon.heartO}<span>Polubione</span></button>
      <button disabled={!history?.length} onClick={()=>{tap();familiar();}}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M4 3c16 0 0 18 16 18M20 3C4 3 20 21 4 21M7 6h10M9 10h6M9 14h6M7 18h10"/></svg><span>Moje hity</span></button>
      <button disabled={!t||busy} onClick={()=>{tap();void discover();}}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="12" cy="12" r="9"/><path d="m15.5 8.5-2 5-5 2 2-5z"/></svg><span>Odkrywaj</span></button>
      <button className={listening?'on voice-on':''} disabled={!canVoice} onClick={voice} aria-pressed={listening} aria-label={listening?'Zatrzymaj nasłuchiwanie':'Polecenie głosowe'}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="9" y="2" width="6" height="13" rx="3"/><path d="M5 11v1a7 7 0 0 0 14 0v-1M12 19v3M8 22h8"/></svg><span>{listening?'Słucham':canVoice?'Głos':'Głos niedost.'}</span></button>
      </div><div className="car-notice" role="status">{notice||(canVoice?'Głos na żądanie: „następna”, „pauza”, „moje hity”.':'Sterowanie głosowe wymaga obsługi systemowej.')}</div></div>
  </div>;
}

// Drop jump + playback speed, above the scrubber
function NpTools({open}) {
  const p = usePlayer();
  const t = current();
  const [, force] = useState(0);
  useEffect(() => onDrop(() => force((x) => x + 1)), []);
  const drop = t && dropTime(t.id);
  const rate = p.rate || 1;
  const label = `${rate}×`;
  const nextRate = () => { tap(); const i = RATES.indexOf(rate); setRate(RATES[(i + 1) % RATES.length]); };
  if (p.mode === 'video' || !open) return null;
  return (
    <div className={`np-tools ${open ? 'open' : ''}`}>
      {(
        <div className="np-tools-more np-console" role="group" aria-label="Narzędzia odtwarzacza">
          {drop ? <button className="np-key drop-ready" aria-label={`Przejdź do dropu ${fmt(drop)}`} onClick={() => { tap(ImpactStyle.Medium); seek(Math.max(0, drop - 1.5)); }}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m13 3-8 11h7l-1 7 8-11h-7z"/></svg><span>Drop · {fmt(drop)}</span></button>
            : <button className="np-key" disabled aria-label="Szukam dropu"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m13 3-8 11h7l-1 7 8-11h-7z"/></svg><span>Drop · …</span></button>}
          <button className={'np-key'+(rate !== 1 ? ' on' : '')} aria-label={`Prędkość odtwarzania ${label}`} onClick={nextRate} onContextMenu={(e) => { e.preventDefault(); setRate(1); }}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4.2 18a9 9 0 1 1 15.6 0H4.2zM12 14l4-5M6 13h1M12 6v1M17 13h1"/><circle cx="12" cy="14" r="1"/></svg><span>{label}</span></button>
          <SleepChip />
          <button className="np-key" aria-label="Tryb samochodowy" onClick={() => { tap(); window.dispatchEvent(new Event('mtb-car')); }}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 10 2-5h10l2 5M4 10h16l1 3v5H3v-5l1-3zM6 18v2M18 18v2M6 14h2M16 14h2"/></svg><span>WRUUM</span></button>
        </div>
      )}
    </div>
  );
}

function Scrubber() {
  const { time, duration } = useTime();
  const [drag, setDrag] = useState(null);
  const bar = useRef();
  const [, forceDrop] = useState(0);
  useEffect(() => onDrop(() => forceDrop((x) => x + 1)), []);
  const dropAt = current() && dropTime(current().id);
  const g = useRef(null);
  const max = duration || 1;
  const clamp = (v) => Math.max(0, Math.min(max, v));
  const val = drag ?? time;
  const onStart = (e) => {
    const r = bar.current.getBoundingClientRect();
    g.current = { x: e.touches[0].clientX, left: r.left, w: r.width, start: time, moved: false, v: time };
  };
  const onMove = (e) => {
    const s0 = g.current;
    if (!s0) return;
    const dx = e.touches[0].clientX - s0.x;
    if (!s0.moved && Math.abs(dx) < 4) return;
    if (!s0.moved) { s0.moved = true; tap(); }
    s0.v = clamp(s0.start + (dx / s0.w) * max);
    setDrag(s0.v);
  };
  const onEnd = (e) => {
    const s0 = g.current;
    g.current = null;
    if (!s0) return;
    if (!s0.moved) {
      const x = (e.changedTouches?.[0]?.clientX ?? s0.x) - s0.left;
      seek(clamp((x / s0.w) * max));
      tap();
    } else {
      seek(s0.v);
      tap(ImpactStyle.Medium);
    }
    setDrag(null);
  };
  return (
    <div className={`scrub ${drag != null ? 'active' : ''}`} ref={bar}
      onTouchStart={onStart} onTouchMove={onMove} onTouchEnd={onEnd} onTouchCancel={onEnd}>
      <div className="scrub-track"><div className="scrub-fill" style={{ transform: `scaleX(${val / max})` }} /></div>
      {dropAt && max > 0 && <i className="scrub-drop" style={{ left: `${(dropAt / max) * 100}%` }} />}
      <div className="scrub-times"><span>{fmt(val)}</span><span>-{fmt(Math.max(0, (duration || 0) - val))}</span></div>
    </div>
  );
}

// Background scene picked per song (same song = same scene), all react to --bass / --mid / --high.
// 'grid' (synthwave floor) is out of the rotation for now; its code stays for a later revival.
const SCENES = ['drip', 'rings', 'tunnel', 'hex', 'dots', 'prism', 'rain', 'storm'];
// rain: night rain on a wet street. Thin slanted streaks fall to a floor under the cover and
// leave small flat ripples there (farther = smaller and higher). Fixed pseudo-random drops.
const RAIN = Array.from({ length: 44 }, (_, i) => {
  const r = (n) => { const x = Math.sin(i * 57.31 + n * 21.73) * 43758.5453; return x - Math.floor(x); };
  return { x: (r(1) - .5) * 1.15, z: r(2), period: 1.4 + r(3) * 1.2, offset: r(4) * 3 };
});
// drip: rain on a water surface seen from above. Fixed pseudo-random drops (same look every render).
const DRIPS = Array.from({ length: 9 }, (_, i) => {
  const r = (n) => { const x = Math.sin(i * 91.17 + n * 13.37) * 43758.5453; return x - Math.floor(x); };
  return { x: (r(1) - .5) * .9, y: -.42 + r(2) * 1.05, period: 3.2 + r(3) * 1.8, offset: r(4) * 5 };
});
// warp starfield: fixed pseudo-random angles/speeds so it looks the same every render
const STARS = Array.from({ length: 46 }, (_, i) => {
  const r = (n) => { const x = Math.sin(i * 12.9898 + n * 78.233) * 43758.5453; return x - Math.floor(x); };
  return { '--a': `${r(1) * 360}deg`, '--d': `${2.2 + r(2) * 2.6}s`, '--o': `${-r(3) * 4}s`, '--s': `${2 + r(4) * 3}px` };
});
function sceneFor(id = '') { let h = 0; for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) >>> 0; return SCENES[h % SCENES.length]; }
// One clipped canvas for the three vector scenes; reuse the existing beat frame clock.
function GeometryScene({ kind, id }) {
  const ref = useRef(null);
  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext('2d');
    if (!ctx) return;
    const sheet = canvas.closest('.np');
    let w = 0, h = 0, ratio = 1, elapsed = 0, last = 0, drawn = false;
    let color = '#65d9ff', bass = 0, mid = 0, kick = 0;
    let bolt = null, lastBolt = -9; // storm scene: current lightning and when the last one struck
    // rain/storm: on pause the drops already falling finish and no new ones start; on play they come back gradually
    let resumeAt = 0, pauseAt = -Infinity, wasPlaying = false; // -Infinity: opened while paused = nothing to land
    // particle scenes wind down on pause and ramp up on play; geometric ones simply freeze
    const weather = ['rain', 'storm', 'drip', 'dots'].includes(kind);
    const windDown = { rain: 2.7, storm: 2.7, drip: 5.2, dots: 5 }[kind] || 0;
    const visible = (elapsed, offset, period, rank) => {
      const start = Math.floor((elapsed + offset) / period) * period - offset;
      return start >= resumeAt + rank * 2 && start <= pauseAt;
    };
    let colorDirty = true;
    const paletteChanged = () => { colorDirty = true; drawn = false; window.dispatchEvent(new Event('mtb-render-wake')); };
    const paletteObserver = new MutationObserver(paletteChanged);
    const app = canvas.closest('.app');
    if (app) paletteObserver.observe(app, {attributes:true, attributeFilter:['style']});
    const resize = () => {
      w = canvas.clientWidth; h = canvas.clientHeight;
      if (!w || !h) return;
      ratio = Math.min(window.devicePixelRatio || 1, energyLevel() >= 2 ? 1 : 1.5, 1200 / Math.max(w, h));
      const bw = Math.max(1, Math.round(w * ratio)), bh = Math.max(1, Math.round(h * ratio));
      if (canvas.width !== bw) canvas.width = bw;
      if (canvas.height !== bh) canvas.height = bh;
      drawn = false;
      window.dispatchEvent(new Event('mtb-render-wake'));
    };
    const observer = new ResizeObserver(resize);
    observer.observe(canvas); resize();
    window.addEventListener('mtb-energy', resize);
    const poly = (points, scale, angle, alpha, width) => {
      ctx.save(); ctx.rotate(angle); ctx.scale(scale, scale);
      ctx.globalAlpha = alpha; ctx.lineWidth = width / scale;
      ctx.beginPath();
      points.forEach(([x,y], i) => i ? ctx.lineTo(x,y) : ctx.moveTo(x,y));
      ctx.closePath(); ctx.stroke(); ctx.restore();
    };
    const hex = [[0,-80],[69,-40],[69,40],[0,80],[-69,40],[-69,-40]];
    const tri = [[0,-70],[61,35],[-61,35]];
    const stars = STARS.map(s => ({
      angle: parseFloat(s['--a'])*Math.PI/180,
      duration: parseFloat(s['--d']), offset: -parseFloat(s['--o']),
      size: parseFloat(s['--s'])
    }));
    // Cache one tiny glow sprite, instead of 46 animated CSS shadows.
    const sprite = document.createElement('canvas');
    sprite.width = sprite.height = 32;
    const glow = sprite.getContext('2d');
    let spriteColor = '';
    function updateSprite() {
      if (!glow || spriteColor === color) return;
      spriteColor = color;
      glow.clearRect(0,0,32,32);
      const g = glow.createRadialGradient(16,16,2,16,16,16);
      g.addColorStop(0,color); g.addColorStop(.3,color); g.addColorStop(1,'transparent');
      glow.fillStyle = g; glow.fillRect(0,0,32,32);
    }
    const off = onFrame((levels, now, motion = 1) => {
      if (profIsolated('scene')) return;
      if (!w || !h || !sheet?.classList.contains('open')) { last = 0; return; }
      const playing = sheet.classList.contains('is-playing');
      if (weather && playing !== wasPlaying) {
        if (playing) { resumeAt = elapsed; pauseAt = Infinity; } else pauseAt = elapsed;
        wasPlaying = playing;
      }
      const winding = weather && !playing && elapsed < pauseAt + windDown; // let the last particles finish
      if (((!playing && !winding) || energyLevel() >= 3) && drawn) { last = 0; return; }
      const dt = last ? Math.min(50, now-last) : 0;
      // Cap drawing at ~60 Hz, not the whole UI. No catch-up work after hiding.
      if (last && now-last < 15) return;
      const prof = profStart();
      last = now;
      if (playing || winding) elapsed += dt / 1000 * (sheet.classList.contains('beat-on')?motion:1);
      if (colorDirty) {
        color = getComputedStyle(canvas).color; colorDirty = false;
      }
      const reactive = sheet.classList.contains('beat-on') && playing;
      const b = reactive && levels ? (levels[0]+levels[1])/2 : 0;
      const m = reactive && levels ? (levels[2]+levels[3]+levels[4])/3 : 0;
      kick = Math.max(b, kick * .82);
      bass += (b-bass)*.35; mid += (m-mid)*.35;
      const unit = Math.max(w,h)*1.15/200;
      const intensity=reactive?Math.min(1.18,motion):1;
      const pulse = kind === 'hex' ? 1+(bass*.14+kick*.1)*intensity : kind === 'prism' ? 1+(mid*.18+kick*.1)*intensity : 1+kick*.06*intensity;
      ctx.setTransform(ratio,0,0,ratio,0,0);
      ctx.clearRect(0,0,w,h);
      ctx.translate(w/2,h*.38);
      ctx.strokeStyle = color; ctx.lineJoin = 'round';
      ctx.scale(unit*pulse,unit*pulse);
      if (kind === 'hex') {
        for(let i=0;i<5;i++) {
          const s=.25+i*.22;
          poly(hex,s,elapsed*2*Math.PI/(30+i*6)*(i%2?-1:1),.5*(reactive ? .65+kick*.35 : 1),(reactive?1:.6)*s);
        }
      } else if (kind === 'prism') {
        for(let i=0;i<6;i++) {
          const phase=(1-Math.cos((elapsed+i*1.4)*2*Math.PI/14))/2, s=.3+i*.2;
          poly(tri,s,(i*20+phase*60)*Math.PI/180,(.5+.05*phase)*(reactive ? .65+kick*.35 : 1),(reactive?1:.6)*s);
        }
      } else if (kind === 'rings') {
        ctx.scale(1/unit/pulse,1/unit/pulse);
        const scale = reactive ? 1+bass*.2+kick*.15 : 1;
        for(let i=0;i<6;i++) {
          const p=((elapsed+i)%6)/6, s=.05+.95*p;
          // visible from the first frame: line starts at 1.5 px instead of a fraction of a pixel
          ctx.globalAlpha=.75*Math.min(p/.12,(1-p)/.88);
          ctx.lineWidth=(1.5+2*s)*scale;
          ctx.beginPath(); ctx.arc(0,0,Math.max(w,h)*.525*s*scale,0,Math.PI*2); ctx.stroke();
        }
      } else if (kind === 'drip') {
        // A drop shows as a shrinking glowing point (falling into the surface), then 3 flattened
        // ripples spread out and fade. Kicks make the ripples bigger and brighter.
        ctx.scale(1/unit/pulse,1/unit/pulse);
        updateSprite();
        const vmax=Math.max(w,h), R=vmax*.2*(reactive ? 1+bass*.25+kick*.3 : 1);
        for(let i=0;i<DRIPS.length;i++) {
          const d=DRIPS[i];
          if (!visible(elapsed, d.offset, d.period, i/DRIPS.length)) continue;
          const p=((elapsed+d.offset)%d.period)/d.period;
          const cx=d.x*w, cy=d.y*h;
          if (p<.16) {
            const f=p/.16, sz=9-6*f;
            ctx.globalAlpha=Math.min(1,f*3)*.9;
            ctx.drawImage(sprite,cx-sz*2,cy-sz*2,sz*4,sz*4);
            continue;
          }
          const q=(p-.16)/.84;
          for(let k=0;k<3;k++) {
            const t=q-k*.13; if (t<=0) continue;
            const rx=R*t;
            ctx.globalAlpha=Math.max(0,.95*(1-t))*(reactive ? Math.min(1,.75+kick*.5) : .85);
            ctx.lineWidth=.8+2.4*(1-t);
            ctx.beginPath(); ctx.ellipse(cx,cy,rx,rx*.42,0,0,Math.PI*2); ctx.stroke();
          }
        }
      } else if (kind === 'rain' || kind === 'storm') {
        ctx.scale(1/unit/pulse,1/unit/pulse);
        const top=-h*.48, boost=reactive ? 1+bass*.3+kick*.4 : 1;
        for(let i=0;i<RAIN.length;i++) {
          const d=RAIN[i];
          const p=((elapsed+d.offset)%d.period)/d.period;
          // a drop's cycle shows only if it started after its staggered return (2 s ramp after play)
          // and before the pause; cycles in flight at the pause finish, new ones don't start
          if (!visible(elapsed, d.offset, d.period, i/RAIN.length)) continue;
          const depth=.35+.65*d.z;                 // 0.35 far .. 1 near
          const floor=h*(.25+.32*d.z);            // relative to the scene centre (38% of height)
          const x=d.x*w;
          if (p<.72) {
            const f=p/.72, y=top+(floor-top)*f, len=(26+30*depth);
            ctx.globalAlpha=.75*depth;
            ctx.lineWidth=1+1.1*depth;
            ctx.beginPath(); ctx.moveTo(x+len*.18,y-len); ctx.lineTo(x,y); ctx.stroke();
            continue;
          }
          const q=(p-.72)/.28, rx=(8+36*q)*depth*boost;
          ctx.globalAlpha=Math.max(0,.95*(1-q))*depth*(reactive ? Math.min(1,.75+kick*.5) : .85);
          ctx.lineWidth=.9+1.8*(1-q)*depth;
          ctx.beginPath(); ctx.ellipse(x,floor,rx,rx*.28,0,0,Math.PI*2); ctx.stroke();
        }
        if (kind === 'storm') {
          // Lightning on a strong kick (or every ~7 s without beat sync). At most one per 1.5 s and a
          // faint screen flash, so it never turns into a strobe.
          const strike = reactive ? kick > .72 : Math.floor(elapsed / 7) !== Math.floor((elapsed - dt / 1000) / 7);
          if (strike && playing && elapsed - lastBolt > 1.5) {
            lastBolt = elapsed;
            const pts = []; let bx = (Math.random() - .5) * w * .8, by = -h * .48;
            const end = h * (.12 + Math.random() * .2);
            while (by < end) { pts.push([bx, by]); by += h * (.02 + Math.random() * .025); bx += (Math.random() - .5) * w * .12; }
            pts.push([bx, end]);
            const k = 2 + Math.floor(Math.random() * (pts.length - 3));
            const fork = [pts[k]]; let fx = pts[k][0], fy = pts[k][1];
            for (let j = 0; j < 4; j++) { fx += (Math.random() - .3) * w * .07; fy += h * .035; fork.push([fx, fy]); }
            bolt = { pts, fork, t: elapsed };
          }
          if (bolt) {
            const age = elapsed - bolt.t;
            if (age > .4) bolt = null;
            else {
              const a = 1 - age / .4;
              ctx.save();
              ctx.globalAlpha = .12 * Math.max(0, 1 - age / .15); ctx.fillStyle = color;
              ctx.fillRect(-w, -h, w * 2, h * 2);
              ctx.strokeStyle = '#fff'; ctx.lineJoin = 'round';
              for (const [line, width] of [[bolt.pts, 2.6], [bolt.fork, 1.4]]) {
                ctx.globalAlpha = a * .35; ctx.lineWidth = width * 4; ctx.strokeStyle = color;
                ctx.beginPath(); line.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)); ctx.stroke();
                ctx.globalAlpha = a; ctx.lineWidth = width; ctx.strokeStyle = '#fff';
                ctx.beginPath(); line.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)); ctx.stroke();
              }
              ctx.restore();
            }
          }
        }
      } else if (kind === 'dots') {
        ctx.scale(1/unit/pulse,1/unit/pulse);
        updateSprite();
        const scale=reactive ? 1+bass*.25+kick*.2 : 1;
        const high=reactive && levels ? (levels[5]+levels[6]+levels[7])/3 : 0;
        const vmax=Math.max(w,h);
        for(let i=0;i<stars.length;i++) {
          const star=stars[i];
          if (!visible(elapsed, star.offset, star.duration, i/stars.length)) continue;
          const p=((elapsed+star.offset)%star.duration)/star.duration;
          const q=p*p;
          const distance=vmax*(.04+.71*q)*scale;
          const sx=star.size*(.3+4.7*q), sy=star.size*(.3+.9*q);
          ctx.save(); ctx.rotate(star.angle); ctx.translate(distance,0);
          ctx.globalAlpha=Math.min(1,p/.15)*(reactive ? Math.min(1,.75+high*.25+kick*.3) : 1);
          ctx.drawImage(sprite,-sx*1.5,-sy*2.5,sx*3,sy*5);
          ctx.fillStyle=color; ctx.beginPath(); ctx.ellipse(0,0,sx/2,sy/2,0,0,Math.PI*2); ctx.fill();
          ctx.restore();
        }
      } else {
        // Tunnel: aligned squares flying at you with perspective (exponential scale = even spacing in depth).
        // The whole tunnel turns slowly as one piece; per-square rotation made it look crooked.
        const N=9, turn=(elapsed*4+mid*7)*Math.PI/180;
        for(let i=0;i<N;i++) {
          const p=((elapsed/9+i/N)%1), s=.03*Math.pow(40,p);
          ctx.save(); ctx.rotate(turn); ctx.scale(s,s);
          ctx.globalAlpha=.8*Math.min(p/.12,(1-p)/.25,1);
          ctx.lineWidth=(1.2+3*p)/(unit*pulse*s);
          ctx.beginPath(); if (ctx.roundRect) ctx.roundRect(-60,-60,120,120,10); else ctx.rect(-60,-60,120,120); ctx.stroke(); ctx.restore();
        }
      }
      drawn = true;
      profEnd('canvas.'+kind, prof);
    });
    return () => { off(); observer.disconnect(); paletteObserver.disconnect(); window.removeEventListener('mtb-energy', resize); canvas.width=1;canvas.height=1; };
  }, [kind,id]);
  return <canvas ref={ref} className={'sc-geometry geometry-'+kind} />;
}
function Scene({ id }) {
  const kind = sceneFor(id);
  const geometry = kind !== 'grid';
  return (
    <div className={`np-scene ${geometry ? 'sc-geometry-wrap' : 'sc-'+kind}`} key={kind} aria-hidden="true">
      {kind === 'grid' && (<><div className="np-sun" /><div className="np-grid" /></>)}
      {geometry && <GeometryScene kind={kind} id={id} />}
    </div>
  );
}

function LyricsPanel({ t }) {
  const [ly, setLy] = useState(undefined);
  const box = useRef(null);
  useEffect(() => { setLy(undefined); let alive = true; getLyrics(t).then((r) => alive && setLy(r)); return () => { alive = false; }; }, [t?.id]);
  const { time } = useTime();
  let cur = -1;
  if (ly?.synced) {
    for (let i = 0; i < ly.lines.length; i++) {
      if (ly.lines[i].t <= time + .25) cur = i;
      else break;
    }
  }
  useEffect(() => {
    const el = box.current?.querySelector('.ly-line.on');
    if (el && box.current) box.current.scrollTo({ top: el.offsetTop - box.current.clientHeight * 0.38, behavior: 'smooth' });
  }, [cur]);
  return (
    <div className="np-lyrics" ref={box}>
      {ly === undefined && <Loader />}
      {ly === null && <p className="ly-empty">Nie znalazłem tekstu do tego utworu.</p>}
      {ly?.lines.map((l, i) => (
        <p key={i} className={`ly-line ${ly.synced ? (i === cur ? 'on' : i < cur ? 'past' : '') : 'plain'}`}
          onClick={() => { if (ly.synced) { tap(); seek(l.t); } }}>{l.text || '♪'}</p>
      ))}
      {ly && <p className="ly-src">Tekst: {ly.source}{ly.synced ? ' · zsynchronizowany' : ''}</p>}
    </div>
  );
}

// Bake the expensive full-screen blur once per artwork, not on every composite.
const backdropCache = new Map();
function BgBlur({ src }) {
  const ref = useRef(null);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext('2d');
    if (!ctx || !src) return;
    let alive = true;
    const cached = backdropCache.get(src);
    if (cached) { ctx.drawImage(cached, 0, 0); setReady(true); return; }
    const image = new Image();
    image.onload = () => {
      if (!alive) return;
      const w = image.naturalWidth, h = image.naturalHeight;
      if (!w || !h) return;
      const tile = document.createElement('canvas');
      tile.width = tile.height = 48;
      const c = tile.getContext('2d');
      if (!c) return;
      const scale = 48 / Math.min(w,h);
      c.drawImage(image,(48-w*scale)/2,(48-h*scale)/2,w*scale,h*scale);
      // Repeated low-resolution resampling produces a soft texture without live CSS blur.
      const small = document.createElement('canvas');
      small.width = small.height = 6;
      const sc = small.getContext('2d');
      if (!sc) return;
      sc.drawImage(tile,0,0,6,6);
      c.imageSmoothingQuality = 'high';
      c.drawImage(small,0,0,48,48);
      ctx.drawImage(tile,0,0);
      backdropCache.set(src,tile);
      while (backdropCache.size > 12) backdropCache.delete(backdropCache.keys().next().value);
      setReady(true);
    };
    image.src = src;
    return () => { alive = false; image.onload = null; };
  }, [src]);
  return <div className={'np-bg'+(ready?' baked':'')} style={!ready && src ? {backgroundImage:`url(${src})`} : undefined}><canvas ref={ref} width={48} height={48} /></div>;
}

function NowPlaying({ open, onClose, onOpen, sheetRef }) {
  const p = usePlayer();
  const t = current();
  const videoBox = useRef();
  const sheet = sheetRef;
  const [showQueue, setShowQueue] = useState(false);
  const [showLyrics, setShowLyrics] = useState(false);
  const [showTools, setShowTools] = useState(false);
  useEffect(()=>{if(!open||p.mode==='video')setShowTools(false);},[open,p.mode]);
  const [slide, setSlide] = useState('');
  const g = useRef(null);
  const [beat, setBeatState] = useState(beatOn());
  const goFull = () => {
    tap();
    const v = videoElement;
    if (v.webkitEnterFullscreen) v.webkitEnterFullscreen(); // iOS native player, rotates to landscape
    else v.requestFullscreen?.();
  };
  const [, bumpBeat] = useState(0);
  useEffect(() => onBeat((v) => { setBeatState(v); bumpBeat((x) => x + 1); }), []);
  useEffect(() => { restoreBeat(); }, []);
  useLayoutEffect(() => {setBeatTarget(open?sheet.current:null);return()=>setBeatTarget(null);}, [t?.id,p.mode,open,showLyrics,showQueue]);
  // Only one screen animates at a time: the player when open, the app behind it otherwise.
  useEffect(() => {const end=traceBegin('view.player.css-switch','sync');try{document.documentElement.classList.toggle('np-open',!!open);window.dispatchEvent(new Event('mtb-render-wake'));}finally{end();}},[open]);

  // Move the single <video> engine into view when in video mode.
  useEffect(() => {
    const holder = document.getElementById('engine-holder');
    const pop = document.getElementById('video-pop-box');
    if (open && p.mode === 'video' && videoBox.current) videoBox.current.appendChild(videoElement);
    else if (!open && p.mode === 'video' && pop) pop.appendChild(videoElement); // floating window
    // While a music video is on (incl. system PiP), don't park it in the hidden holder:
    // moving the element mid-PiP closes the PiP window.
    else if (p.mode !== 'video' && holder && videoElement.parentElement !== holder) holder.appendChild(videoElement);
    if (!videoElement.paused) videoElement.play().catch(() => {}); // moving the node can pause it
  }, [open, p.mode]);

  // Interactive drag: down = shrink into the mini player, sideways on the cover = skip.
  const setT = (dy, animate) => {
    const el = sheet.current;
    if (!el) return;
    const h = window.innerHeight;
    const k = Math.min(1, Math.max(0, dy / h));
    el.style.transition = animate ? '' : 'none';
    el.style.transform = dy ? `translate3d(0, ${dy}px, 0) scale(${1 - k * 0.06})` : '';
    el.style.borderRadius = dy ? `${Math.min(36, 14 + k * 60)}px` : '';
  };
  const onStart = (e) => {
    if (e.target.closest('.scrub, button, .np-queue, input')) return;
    const tt = e.touches[0];
    g.current = { x: tt.clientX, y: tt.clientY, axis: null, onArt: !!e.target.closest('.np-art'), ly: tt.clientY, lt: performance.now(), v: 0, t0: performance.now() };
  };
  const onMove = (e) => {
    const s0 = g.current;
    if (!s0) return;
    const tt = e.touches[0];
    const dx = tt.clientX - s0.x, dy = tt.clientY - s0.y;
    const now = performance.now();
    s0.v = (tt.clientY - s0.ly) / Math.max(1, now - s0.lt); s0.ly = tt.clientY; s0.lt = now;
    if (!s0.axis) {
      if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
      s0.axis = Math.abs(dy) > Math.abs(dx) ? 'y' : 'x';
    }
    if (s0.axis === 'y' && dy > 0) setT(dy, false);
    if (s0.axis === 'x' && s0.onArt) {
      s0.dx = dx;
      const strip = sheet.current.querySelector('.np-strip, .np-video');
      if (strip) { strip.style.transition = 'none'; strip.style.transform = `translate3d(${dx}px, 0, 0)`; if (strip.classList.contains('np-strip')) setProg(strip, dx, false); }
    }
  };
  const onEnd = (e) => {
    const s0 = g.current;
    g.current = null;
    if (!s0) return;
    const tt = e.changedTouches?.[0];
    const dy = (tt ? tt.clientY : s0.ly) - s0.y;
    if (s0.axis === 'y') {
      setT(0, true);
      if (dy > 120 || (dy > 30 && s0.v > 0.5)) { tap(); onClose(); }
    }
    if (s0.axis === 'x') {
      const strip = sheet.current.querySelector('.np-strip, .np-video');
      const dx = s0.dx || 0;
      const vx = dx / Math.max(1, performance.now() - (s0.t0 || performance.now() - 300));
      const goNext = dx < 0 && p.queue[p.index + 1];
      const goPrev = dx > 0 && (p.queue[p.index - 1] || true);
      if (strip && s0.onArt && (Math.abs(dx) > 70 || Math.abs(vx) > 0.6) && (goNext || goPrev)) {
        tap();
        const step = (strip.parentElement?.clientWidth || window.innerWidth) * 0.51;
        strip.style.transition = 'transform .24s cubic-bezier(.25,.8,.3,1)';
        strip.style.transform = `translate3d(${dx < 0 ? -step : step}px, 0, 0)`;
        if (strip.classList.contains('np-strip')) setProg(strip, dx < 0 ? -step : step, true);
        let fired = false;
        const go = () => { if (fired) return; fired = true; strip.removeEventListener('transitionend', go); setSlide('none'); dx < 0 ? next() : prev(); };
        strip.addEventListener('transitionend', go);
        setTimeout(go, 320);
      } else if (strip) {
        strip.style.transition = 'transform .35s cubic-bezier(.2,1.3,.3,1)';
        strip.style.transform = '';
        if (strip.classList.contains('np-strip')) setProg(strip, 0, true);
      }
    }
  };

  // Swipe progress -> centre cover shrinks, incoming side cover grows into the centre
  const setProg = (strip, dx, animate) => {
    const step = (strip.parentElement?.clientWidth || window.innerWidth) * 0.51;
    const k = Math.min(1, Math.abs(dx) / step);
    strip.classList.toggle('dragging', !animate);
    strip.style.setProperty('--sp', k.toFixed(3));
    strip.style.setProperty('--pl', dx > 0 ? k.toFixed(3) : '0');
    strip.style.setProperty('--pr', dx < 0 ? k.toFixed(3) : '0');
    strip.dataset.dir = dx < 0 ? 'r' : dx > 0 ? 'l' : '';
  };

  // New track is centred now -> snap the strip back with no animation, before paint.
  useLayoutEffect(() => {
    const strip = sheet.current?.querySelector('.np-strip');
    if (strip) {
      strip.style.transition = 'none'; strip.style.transform = '';
      strip.classList.add('dragging');
      ['--sp', '--pl', '--pr'].forEach((v) => strip.style.setProperty(v, '0'));
      strip.dataset.dir = '';
      requestAnimationFrame(() => requestAnimationFrame(() => strip.classList.remove('dragging')));
    }
  }, [t?.id]);

  if (!t) return null;
  const liked = !!p.liked[t.id];
  return (
    <div
      ref={sheet}
      className={`np mode-${p.mode} ${open ? 'open' : ''} ${p.playing ? 'is-playing' : ''} ${beat ? 'beat-on' : ''}`}
      onTouchStart={onStart} onTouchMove={onMove} onTouchEnd={onEnd} onTouchCancel={onEnd}
    >
      <BgBlur key={'bg' + t.id} src={t.thumb} />
      <div className="np-blobs"><i className="b1" /><i className="b2" /><i className="b3" /></div>
      <div className="np-grain" />
      <Scene id={t.id} />
      <div className="np-inner">
        <div className="np-grabber" />
        {beat && beatStatus && <div className="beat-note">BEAT: {beatStatus}</div>}
        <div className="np-top np-console" role="group" aria-label="Sterowanie odtwarzaczem">
          <button className="np-key" onClick={() => { tap(); if (!pickOutput()) alert('Zmień wyjście w Centrum sterowania (ikona AirPlay przy odtwarzaczu).'); }} aria-label="Wybierz urządzenie"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 17H4a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1h16a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1h-2"/><path d="m12 14 5 6H7z"/></svg></button>
          <button className={'np-key'+(p.mode === 'audio' ? ' on' : '')} aria-pressed={p.mode === 'audio'} onClick={() => { tap(); setMode('audio'); }}><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="2.5"/><path d="M5.5 9.5a7 7 0 0 1 4-4M14.5 18.5a7 7 0 0 0 4-4"/></svg><span>Utwór</span></button>
          <button className={'np-key'+(p.mode === 'video' ? ' on' : '')} aria-pressed={p.mode === 'video'} onClick={() => { tap(); setMode('video'); }}><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="3"/><path d="m10 9 5 3-5 3z"/></svg><span>Teledysk</span></button>
          <button className={'np-key'+(beat ? ' on' : '')} aria-label="Puls do beatu" aria-pressed={beat} onClick={() => { tap(); setBeat(!beat); }}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 12h3l3-7 4 14 3-10 2 3h3"/></svg><span>Beat</span></button>
          <button className={'np-key'+(showLyrics ? ' on' : '')} aria-pressed={showLyrics} onClick={() => { tap(); setShowQueue(false); setShowLyrics((x) => !x); }} aria-label="Tekst"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h16M4 10h16M4 15h10M4 20h7"/></svg></button>
          <button className={'np-key'+(showQueue ? ' on' : '')} aria-pressed={showQueue} onClick={() => { tap(); setShowLyrics(false); setShowQueue((x) => !x); }} aria-label="Kolejka"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h16M4 10h16M4 15h9M4 20h9m4-6 4 3-4 3z"/></svg></button>
        </div>

        {showLyrics && !showQueue ? (
          <LyricsPanel t={t} />
        ) : showQueue ? (
          <div className="np-queue">
            <h3>Kolejka</h3>
            {p.queue.map((q, i) => (
              <div key={q.id + i} style={{ '--i': Math.min(i, 20) }} className={`row stagger ${i === p.index ? 'active' : ''} ${i < p.index ? 'past' : ''}`} onClick={() => { tap(); jump(i); }}>
                <Cover src={q.thumb} className="row-cover" />
                <div className="row-text"><div className="row-title"><Marquee text={q.title} /></div><div className="row-sub"><Marquee text={q.subtitle} /></div></div>
              </div>
            ))}
          </div>
        ) : (
          <div className="np-art">
            {p.mode === 'video'
              ? (
                <div className="np-video" ref={videoBox} onDoubleClick={goFull}>
                  <button className="np-full pip" onClick={(e) => { e.stopPropagation(); tap(); togglePip(); }} aria-label="Obraz w obrazie">
                    <svg viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="14" rx="2" fill="none" stroke="currentColor" strokeWidth="2" /><rect x="12" y="12" width="7" height="5" rx="1" fill="currentColor" /></svg>
                  </button>
                  <button className="np-full" onClick={(e) => { e.stopPropagation(); goFull(); }} aria-label="Pełny ekran">
                    <svg viewBox="0 0 24 24"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>
                  </button>
                </div>
              )
              : (
                <div className="np-sway"><div className="np-strip">
                  {p.queue[p.index - 1] && (
                    <div className="np-side left" key={'l' + p.queue[p.index - 1].id} onClick={() => { tap(); prev(); }}>
                      <Cover src={p.queue[p.index - 1].thumb} />
                    </div>
                  )}
                  <Cover key={t.id} src={t.thumb} className={`np-cover ${p.playing ? 'big' : ''} ${slide === 'none' ? 'no-anim' : ''}`} />
                  {p.queue[p.index + 1] && (
                    <div className="np-side right" key={'r' + p.queue[p.index + 1].id} onClick={() => { tap(); next(); }}>
                      <Cover src={p.queue[p.index + 1].thumb} />
                    </div>
                  )}
                </div></div>
              )}
          </div>
        )}

        <div className="np-nav" key={'n' + t.id}>
          <button className="np-nav-item left" disabled={!p.queue[p.index - 1]} onClick={() => { tap(); prev(); }}>
            <span className="np-nav-label">‹ Poprzednio</span>
            <span className="np-nav-title"><Marquee text={p.queue[p.index - 1]?.title || '—'} /></span>
          </button>
          <button className="np-nav-item right" disabled={!p.queue[p.index + 1]} onClick={() => { tap(); next(); }}>
            <span className="np-nav-label">Następnie ›</span>
            <span className="np-nav-title"><Marquee text={p.queue[p.index + 1]?.title || 'Radio z tego utworu'} /></span>
          </button>
        </div>
        <div className="np-info">
          <div className="np-meta" key={'m' + t.id}>
            <div className="np-title"><Marquee text={t.title} /></div>
            <div
              className={`np-artist ${t.artistId ? 'link' : ''}`}
              onClick={() => { if (t.artistId) { onClose(); onOpen({ type: 'artist', id: t.artistId }); } }}
            ><Marquee text={t.subtitle} /></div>
          </div>
          <button className="icon-btn more-btn" onClick={() => { tap(); openTrackMenu(t,true); }} aria-label="Więcej opcji">
            <svg viewBox="0 0 24 24"><circle cx="5" cy="12" r="2" fill="currentColor" /><circle cx="12" cy="12" r="2" fill="currentColor" /><circle cx="19" cy="12" r="2" fill="currentColor" /></svg>
          </button>
          <button className={`icon-btn more-btn ${showTools?'lit':''} ${(p.rate||1)!==1||p.sleep?'dot':''}`} disabled={p.mode==='video'} style={p.mode==='video'?{opacity:.35}:undefined} aria-label="Narzędzia odtwarzacza" aria-expanded={showTools&&p.mode==='audio'} onClick={()=>{tap();setShowTools(v=>!v);}}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><path d="M3 5h5m5 0h8M3 12h10m5 0h3M3 19h3m5 0h10"/><circle cx="10.5" cy="5" r="2.5"/><circle cx="15.5" cy="12" r="2.5"/><circle cx="8.5" cy="19" r="2.5"/></svg></button>
          <button className={`icon-btn like ${liked ? 'on' : ''}`} onClick={() => { tap(ImpactStyle.Medium); toggleLike(t); }}>{liked ? Icon.heart : Icon.heartO}</button>
        </div>
        {p.error && <div className="np-error">{p.error}</div>}
        {p.error && (
          <div className="dbg">
            <button onClick={() => { navigator.clipboard?.writeText(getLogs()).then(() => alert('Skopiowane — wklej Claude')).catch(() => {}); }}>Kopiuj logi</button>
            <button onClick={() => clearLogs()}>Wyczyść</button>
          </div>
        )}
        <Visualizer />
        <NpTools open={showTools} />
        <Scrubber />
        <div className="np-controls np-transport" role="group" aria-label="Sterowanie muzyką">
          <button className={'transport-key secondary'+(p.shuffle?' lit':'')} aria-label="Losowo" aria-pressed={p.shuffle} onClick={(e) => { animateControl(e.currentTarget,"shuffle"); tap(); toggleShuffle(); }}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 6h4l10 12h4m-3-3 3 3-3 3M3 18h4l3-4m4-4 3-4h4m-3-3 3 3-3 3"/></svg></button>
          <button className="transport-key skip" aria-label="Poprzedni utwór" onClick={(e) => { animateControl(e.currentTarget,"prev"); tap(); setSlide('from-left'); prev(); }}><svg viewBox="0 0 32 32" aria-hidden="true"><g className="transport-planes"><path d="M24 7 11 12v8l13 5z" opacity=".28"/><path d="M19 5 6 11v10l13 6z" opacity=".55"/><path d="M14 4 2.5 10v12L14 28z" fill="none"/></g></svg></button>
          <button className="transport-key transport-main" aria-label={p.playing?'Pauza':'Odtwórz'} onClick={(e) => { animateControl(e.currentTarget,"toggle"); tap(ImpactStyle.Medium); toggle(); }}>{p.loading ? <span className="spin big" /> : <svg viewBox="0 0 32 32" aria-hidden="true">{p.playing?<><path d="M8 5 13 7v18l-5 2z"/><path d="m24 5-5 2v18l5 2z"/></>:<><path d="m9 4 16 12L9 28z"/><path d="m5 8 0 16" opacity=".4"/></>}</svg>}</button>
          <button className="transport-key skip" aria-label="Następny utwór" onClick={(e) => { animateControl(e.currentTarget,"next"); tap(); setSlide('from-right'); next(); }}><svg viewBox="0 0 32 32" aria-hidden="true"><g transform="translate(32 0) scale(-1 1)"><g className="transport-planes"><path d="M24 7 11 12v8l13 5z" opacity=".28"/><path d="M19 5 6 11v10l13 6z" opacity=".55"/><path d="M14 4 2.5 10v12L14 28z" fill="none"/></g></g></svg></button>
          <button className={'transport-key secondary'+(p.repeat!=='off'?' lit':'')} aria-label={p.repeat==='one'?'Powtarzaj utwór':p.repeat==='all'?'Powtarzaj kolejkę':'Powtarzanie wyłączone'} aria-pressed={p.repeat!=='off'} onClick={(e) => { animateControl(e.currentTarget,"repeat"); tap(); cycleRepeat(); }}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 11V8l4-3h14m-4-3 4 3-4 3M21 13v3l-4 3H3m4-3-4 3 4 3"/></svg>{p.repeat==='one'&&<b className="transport-one">1</b>}</button>
        </div>
        {p.mode==='audio'&&<button className="np-discovery-link" onClick={()=>{tap();openDiscovery(t);}} aria-label="Odkryj podobną muzykę"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2 15 9l7 3-7 3-3 7-3-7-7-3 7-3z"/></svg><span>DRIPCOVERY</span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 15 6-6 6 6" transform="translate(-3 0)"/></svg></button>}
      </div>
    </div>
  );
}

/* ---------------- app shell ---------------- */

// Music video keeps playing in a small floating window when the big player is closed.
function VideoPop({ show, onOpen }) {
  const p = usePlayer();
  if (!show || p.mode !== 'video' || p.pip || !current()) return null;
  return (
    <div className="vpop" onClick={() => { tap(); onOpen(); }}>
      <div id="video-pop-box" className="vpop-box" />
      <div className="vpop-bar">
        <button onClick={(e) => { e.stopPropagation(); tap(); togglePip(); }} aria-label="Obraz w obrazie">
          <svg viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="14" rx="2" fill="none" stroke="currentColor" strokeWidth="2" /><rect x="12" y="12" width="7" height="5" rx="1" fill="currentColor" /></svg>
        </button>
        <button onClick={(e) => { e.stopPropagation(); tap(); setMode('audio'); }} aria-label="Tylko dźwięk">
          <svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" /></svg>
        </button>
      </div>
    </div>
  );
}

// Small version line at the bottom of the Library: shows what's running and what OTA is doing.
function VersionLine() {
  const [o, setO] = useState(otaState);
  const taps = useRef({ current: 0, last: 0 }).current;
  useEffect(() => onOta(setO), []);
  const label = { idle: '', checking: 'sprawdzam…', latest: 'aktualna', downloading: `pobieram ${o.version}…`, ready: 'nowa wersja gotowa', error: `błąd: ${o.message || ''}` }[o.status] || o.status;
  return (
    <div className="version-wrap">
      <button className="version-line" onClick={() => {
        // Hidden: 5 quick taps toggle the premium cover-matched visual accent.
        const now = Date.now(); taps.current = now - taps.last < 600 ? taps.current + 1 : 1; taps.last = now;
        if (taps.current >= 5) { taps.current = 0; alert('Przełamanie z okładki: ' + (toggleFeature('smartAccent') ? 'włączone' : 'wyłączone') + '. Zadziała od następnego utworu.'); return; }
        o.status === 'ready' ? applyNow() : recheck();
      }}>
        Dripring build {BUILD || 'dev'}{o.remote ? ` · serwer ${o.remote}` : ''}{label ? ` · ${label}` : ''}
      </button>
      <button className="version-line logs" onClick={profilerPanel}>Profiler wydajności</button>
      <button className="version-line logs" onClick={() => { navigator.clipboard?.writeText(getLogs()).then(() => alert('Logi skopiowane, wklej je Claude')).catch(() => alert('Nie udało się skopiować')); }}>Kopiuj logi</button>
    </div>
  );
}

// First launch: sign in with Google, or continue as a guest.
function Welcome() {
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  useEffect(() => {
    (async () => {
      const { value } = await Preferences.get({ key: 'welcome_seen' });
      if (value) return;
      if (await yt.isSignedIn().catch(() => false)) return;
      setShow(true);
    })();
  }, []);
  if (!show) return null;
  const close = () => { Preferences.set({ key: 'welcome_seen', value: '1' }); setShow(false); };
  const login = async () => {
    setErr(''); setBusy(true);
    try { await googleSignIn(); close(); } catch (e) { if (!/cancel/i.test(e?.message || '')) setErr(e?.message || String(e)); }
    setBusy(false);
  };
  return (
    <div className="welcome">
      <div className="welcome-inner">
        <Wordmark size="xl" />
        <p className="welcome-lead">Twoja muzyka z YouTube, bez reklam, w tle i z ekranem blokady.</p>
        {canGoogleLogin() ? (
          <button className="primary google-btn" disabled={busy} onClick={login}>{busy ? 'Łączę…' : 'Zaloguj przez Google'}</button>
        ) : (
          <p className="hint">Zalogować się możesz w zakładce Biblioteka.</p>
        )}
        <p className="hint">Z kontem utwory grają w całości, a apka pokazuje Twoje playlisty i polubione. Sesja zostaje tylko w tym telefonie.</p>
        {err && <Err text={err} />}
        <button className="ghost" onClick={close}>Kontynuuj bez logowania</button>
        <p className="hint small">Bez logowania YouTube daje tylko ok. 70 sekund z każdego utworu.</p>
      </div>
    </div>
  );
}

// Guest hit YouTube's ~70 s limit
function LoginPrompt() {
  const p = usePlayer();
  const [busy, setBusy] = useState(false);
  if (!p.loginPrompt) return null;
  return (
    <div className="sheet-backdrop" onClick={dismissLoginPrompt}>
      <div className="sheet" onClick={(e) => e.stopPropagation()}>
        <div className="np-grabber" />
        <h3>Zaloguj się, żeby słuchać całości</h3>
        <p className="hint">Bez logowania YouTube daje tylko ok. 70 sekund z każdego utworu. Z kontem Google grają w całości.</p>
        <div className="sheet-actions">
          <button className="ghost" onClick={() => { dismissLoginPrompt(); next(); }}>Następny utwór</button>
          {canGoogleLogin()
            ? <button className="primary" disabled={busy} onClick={async () => { setBusy(true); try { await googleSignIn(); dismissLoginPrompt(); toggle(); } catch { /* cancelled */ } setBusy(false); }}>{busy ? 'Łączę…' : 'Zaloguj przez Google'}</button>
            : <button className="primary" onClick={dismissLoginPrompt}>OK</button>}
        </div>
      </div>
    </div>
  );
}

function OtaPill() {
  const [o, setO] = useState(otaState);
  const taps = useRef({ current: 0, last: 0 }).current;
  useEffect(() => onOta(setO), []);
  if (o.status !== 'ready') return null;
  return (
    <button className="ota-pill" onClick={() => { tap(); applyNow(); }}>
      <b>Nowa wersja gotowa</b><span>Dotknij, żeby przeładować</span>
    </button>
  );
}

export default function App() {
  const [homeStatus,setHomeStatus]=useState(null);
  const [tab, setTab] = useState('home');
  const [fresh, setFresh] = useState({ home: 0, search: 0, library: 0 });
  const bump = (t) => setFresh((f) => ({ ...f, [t]: (f[t] || 0) + 1 }));
  const [stack, setStack] = useState([]);
  const [npOpen, setNpOpenState]=useState(false);
  const viewTrace=useRef(null);
  const setNpOpen=next=>{
    if(next===npOpen)return;
    viewTrace.current?.end();
    viewTrace.current={next,end:traceBegin(next?'view.open.request':'view.close.request','async')};
    setNpOpenState(next);
  };
  useLayoutEffect(()=>{
    const job=viewTrace.current;
    tracePoint(npOpen?'view.open.commit':'view.close.commit');
    if(!job||job.next!==npOpen)return;
    job.end();viewTrace.current=null;
    const end=traceBegin(npOpen?'view.open.next-frame':'view.close.next-frame','async');
    const raf=requestAnimationFrame(()=>end());
    return()=>{cancelAnimationFrame(raf);end();};
  },[npOpen]);
  const homeNeedsRefresh = useRef(false);
  const homeLastListenRefresh = useRef(0);
  useEffect(() => { const mark = () => { homeNeedsRefresh.current = true; }; window.addEventListener('mtb-listened', mark); return () => window.removeEventListener('mtb-listened', mark); }, []);
  useEffect(() => {
    if(npOpen || tab !== 'home' || stack.length) return;
    const refresh = () => { if(document.hidden || !homeNeedsRefresh.current || Date.now()-homeLastListenRefresh.current<60000 || Date.now()-scrollAt.current<700 || (scroller.current?.scrollTop||0)>80) return; homeNeedsRefresh.current=false; homeLastListenRefresh.current=Date.now(); bump('home'); };
    const settle=setTimeout(refresh,850);
    const timer=setInterval(refresh,15000);
    document.addEventListener('visibilitychange',refresh);
    return () => {clearTimeout(settle);clearInterval(timer);document.removeEventListener('visibilitychange',refresh);};
  }, [npOpen,tab,stack.length]);
  const scroller = useRef();
  const sheetRef = useRef();
  const scrollAt = useRef(0);
  useEffect(()=>{
    const node=scroller.current;
    if(!node)return;
    const root=document.documentElement;
    let timer=0;
    const scroll=()=>{
      if(node.scrollLeft!==0)node.scrollLeft=0;
      scrollAt.current=Date.now();
      if(!root.classList.contains('feed-scrolling'))root.classList.add('feed-scrolling');
      clearTimeout(timer);
      timer=setTimeout(()=>root.classList.remove('feed-scrolling'),180);
    };
    node.addEventListener('scroll',scroll,{passive:true});
    return()=>{node.removeEventListener('scroll',scroll);clearTimeout(timer);root.classList.remove('feed-scrolling');};
  },[]);

  // Drag up from the mini player: the full player follows the finger.
  const dragSheet = (dy) => {
    const el = sheetRef.current;
    if (!el) return;
    const h = window.innerHeight;
    const up = Math.min(h, -dy);
    const k = up / h; // 0 = closed, 1 = open
    el.style.transition = 'none';
    el.style.transform = `translate3d(0, ${h - up}px, 0) scale(${0.94 + 0.06 * k})`;
    el.style.borderRadius = `${36 - 36 * k}px`;
    el.style.opacity = '1';
    const mini = document.querySelector('.mini');
    if (mini) { mini.style.transition = 'none'; mini.style.opacity = String(1 - Math.min(1, k * 3)); }
  };
  const endDragSheet = (dy, v = 0) => {
    const el = sheetRef.current;
    const mini = document.querySelector('.mini');
    if (el) { el.style.transition = ''; el.style.transform = ''; el.style.borderRadius = ''; el.style.opacity = ''; }
    if (mini) { mini.style.transition = ''; mini.style.opacity = ''; }
    if (-dy > 90 || (-dy > 20 && v < -0.4) || Math.abs(dy) < 6) { tap(); setNpOpen(true); }
  };

  const open = useCallback((item) => {
    if (yt.isPlayable(item)) return playList([item], 0);
    setStack((s) => [...s, { kind: kindOf(item), id: item.id }]);
    scroller.current?.scrollTo(0, 0);
  }, []);
  const back = () => setStack((s) => s.slice(0, -1));
  const switchTab = (t) => {
    setTab(t); setStack([]); scroller.current?.scrollTo(0, 0);
    bump(t); // every tap on a tab re-fetches it, like a reload in YT Music
  };
  const tabRef = useRef(tab); tabRef.current = tab;
  useEffect(() => {
    let hiddenAt = 0;
    const onVis = () => {
      if (document.hidden) hiddenAt = Date.now();
      // Home already refreshes itself after real listening (mtb-listened above), so a plain return to the app
      // only reloads it after a long absence; other tabs keep the quick 20 s rule.
      else if (hiddenAt && !document.documentElement.classList.contains('np-open')) {
        const away = Date.now() - hiddenAt, t = tabRef.current;
        if (away > (t === 'home' ? 10 * 60000 : 20000)) bump(t);
      }
    };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, []);

  const top = stack[stack.length - 1];
  const curThumb = usePlayer(s => s.queue[s.index]?.thumb);
  const nextThumb = usePlayer(s => s.queue[s.index + 1]?.thumb);
  useEffect(() => {
    if (!nextThumb || nextThumb === curThumb) return;
    const timer = setTimeout(() => { if (!document.hidden && energyLevel() < 2) coverColors(nextThumb); }, 1800);
    return () => clearTimeout(timer);
  }, [nextThumb, curThumb]);
  const cols = useCoverColors(curThumb);
  const vars = cols ? { '--c1': cols[0], '--c2': cols[1], '--c3': cols[2], ...(cols[3] && feature('smartAccent') ? { '--ca': cols[3] } : {}) } : {};

  return (
    <div className="app" style={vars}>
      <Splash homeStatus={homeStatus} />
      <div className="ambient" aria-hidden="true"><i className="a1" /><i className="a2" /><i className="a3" /></div>
      <div id="engine-holder" className="engine-holder" />
      <main ref={scroller} className="scroller" onScroll={(e) => {
        const y = e.currentTarget.scrollTop;
        e.currentTarget.style.setProperty('--sy', String(y));
        e.currentTarget.parentElement.classList.toggle('scrolled', y > 90);
      }}>
        <div className="topbar"><span className="tb-title">{top ? '' : ({ home: 'Główna', search: 'Szukaj', library: 'Biblioteka' })[tab]}</span></div>
        {top && <button className="back" onClick={back}>{Icon.back}</button>}
        <div style={{ display: top ? 'none' : 'block' }}>
          <div style={{ display: tab === 'home' ? 'block' : 'none' }}><HomeView onOpen={open} fresh={fresh.home} onInitialReady={setHomeStatus} /></div>
          <div style={{ display: tab === 'search' ? 'block' : 'none' }}><SearchView onOpen={open} /></div>
          <div style={{ display: tab === 'library' ? 'block' : 'none' }}><LibraryView onOpen={open} fresh={fresh.library} /></div>
        </div>
        {top?.kind === 'artist' && <ArtistView key={top.id} id={top.id} onOpen={open} />}
        {(top?.kind === 'album' || top?.kind === 'playlist') && <CollectionView key={top.id} id={top.id} kind={top.kind} onOpen={open} />}
        {top?.kind === 'local' && <LocalCollection key={top.id} id={top.id} onOpen={open} onBack={back} />}
        {top?.kind === 'downloads' && <DownloadsView key="dl" onOpen={open} />}
        {top?.kind === 'wrapped' && <WrappedView key="wr" onOpen={open} />}
        {top?.kind === 'music-dna' && <MusicDNAView key="dna"/>}
      </main>
      <MiniPlayer hidden={npOpen} onDrag={dragSheet} onDragEnd={endDragSheet} />
      <nav className="tabs">
        <button className={tab === 'home' ? 'on' : ''} onClick={(e) => { animateControl(e.currentTarget,"nav-home"); switchTab('home'); }}><svg viewBox="0 0 24 24" aria-hidden="true"><path className="nav-signature" d="M3 13 12 4l9 9"/><path d="M5.5 14v5.5h13V14"/><path className="nav-signature" d="M9.5 19.5v-4h5v4M2 22h20"/></svg><span>Główna</span></button>
        <button className={tab === 'search' ? 'on' : ''} onClick={(e) => { animateControl(e.currentTarget,"nav-search"); switchTab('search'); }}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M17 15a7.5 7.5 0 1 0-2 2l5 4"/><path className="nav-signature" d="M6.5 10.5a4 4 0 0 1 4-4M18 3v3m-1.5-1.5h3"/></svg><span>Szukaj</span></button>
        <button className={tab === 'library' ? 'on' : ''} onClick={(e) => { animateControl(e.currentTarget,"nav-library"); switchTab('library'); }}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15 4 4 2v12l-4 2" opacity=".55"/><path d="m19 5 3 2v10l-3 2" opacity=".3"/><path d="M3 6 13 3v18L3 18z"/><path className="nav-signature" d="M6 14.5v-5l4-1v5m-4 1a1.2 1.2 0 1 1-1.2-1.2H6m4-.8a1.2 1.2 0 1 1-1.2-1.2H10"/></svg><span>Biblioteka</span></button>
      </nav>
      <OtaPill />
      <CarMode onEnter={()=>setNpOpen(false)} />
      <Welcome />
      <LoginPrompt />
      <OfflineBar />
      <TrackMenu />
      <DiscoveryPreloader />
      <DiscoverySheet />
      <AddSheet />
      <VideoPop show={!npOpen} onOpen={() => setNpOpen(true)} />
      <NowPlaying sheetRef={sheetRef} open={npOpen} onClose={() => { pipIfVideo(); setNpOpen(false); }} onOpen={open} />
    </div>
  );
}
