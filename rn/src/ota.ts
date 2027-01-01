// Dripring OTA, like Boss's: CI publishes the JS bundle (Hermes bytecode) + assets to a prerelease
// "rn-ios" in the public OTA repo. On launch we check it in the background, download a newer build
// for this exact native runtime into Documents/ota/<build>/, and it runs from the next cold start.
// AppDelegate (plugins/withDripOta.js) falls back to the IPA's bundle if a build crashes twice.
import { isMac } from './ui/wide';
import { Directory, File, Paths } from 'expo-file-system';
import { reloadAppAsync } from 'expo';
import { useEffect, useState } from 'react';
import { Platform } from 'react-native';

import DripAudio from '../modules/drip-audio/src/DripAudioModule';
import { jsonFile } from './store/jsonFile';
import { record } from './store/log';

// Each platform has its own prerelease channel (rn-ios / rn-android) and, inside it, a manifest per native runtime.
// Every push lands in the test channel (rn-<platform>-beta) first; only a tested build is promoted to the
// stable one (workflow "Dripring OTA promote"), per platform. A phone follows stable unless switched to test.
const channelStore = jsonFile<{ beta: boolean }>('ota-channel.json', { beta: isMac }); // the Mac app is as new as the test channel: there is no stable build of it yet
export const otaBeta = () => channelStore.get().beta;
export function setOtaBeta(beta: boolean) { channelStore.set({ beta }, true); setStatus({ ...status, error: undefined, upToDate: false }); void checkOta(); }
const base = () => `https://github.com/Jarosz2137/mytubeboss-ota/releases/download/rn-${Platform.OS === 'android' ? 'android' : 'ios'}${otaBeta() ? '-beta' : ''}`;
type Manifest = { build: string; runtime: string; files: { path: string; name: string; size: number; sha256: string }[] };

export type OtaStatus = { running: string; ready?: string; error?: string; checking?: boolean; upToDate?: boolean; /** the newest build the server has */ server?: string };
let status: OtaStatus = { running: 'ipa' };
const subs = new Set<(s: OtaStatus) => void>();
const setStatus = (s: OtaStatus) => { status = s; subs.forEach((f) => f(s)); };
export const otaStatus = () => status;
export function useOta() {
  const [s, setS] = useState(status);
  useEffect(() => { subs.add(setS); return () => { subs.delete(setS); }; }, []);
  return s;
}
/** Start the downloaded build now (JS reload; AppDelegate picks the new bundle). */
export const applyOta = () => reloadAppAsync('OTA');

let running: Promise<void> | null = null;
let started = false;
let runningBuild = ''; // OTA build this process started with ('' = the IPA's own bundle)
export function checkOta() {
  if (!running) running = doCheck().finally(() => { running = null; });
  return running;
}

async function doCheck() {
  if (__DEV__) return;
  let info;
  try { info = DripAudio.otaInfo(); } catch { return; }
  if (!info.runtime) return; // a native build without OTA support (the first Android stub)
  if (!started) {
    started = true;
    runningBuild = info.current;
    // No crash rollback (older IPAs still count boots: reset that counter straight away).
    try { DripAudio.otaGood(); } catch { /* */ }
  }
  const ready = status.ready;
  setStatus({ running: runningBuild || `ipa ${info.build}`, ready, checking: true });
  try {
    // Each native runtime has its own channel, so an older IPA keeps getting updates it can run.
    const BASE = base();
    const get = async (name: string) => { const r = await fetch(`${BASE}/${name}?t=${Date.now()}`, { cache: 'no-store', headers: { 'Cache-Control': 'no-cache', Pragma: 'no-cache' } } as RequestInit); if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json() as Promise<Manifest>; };
    const m: Manifest = await get(`manifest-${info.runtime}.json`).catch(() => get('manifest.json'));
    const newest = [info.current, info.build].filter(Boolean).sort().pop() || '0';
    if (m.runtime !== info.runtime) {
      setStatus({ ...status, checking: false, error: `aktualizacja z serwera jest dla innej wersji IPA (apka ${info.runtime || '?'}, serwer ${m.runtime})` });
      return cleanup(runningBuild, info.current);
    }
    record(`[ota] server ${m.build}, on disk ${info.current || '-'}, running ${runningBuild || info.build}`);
    if (m.build <= newest) {
      // Downloaded earlier but not the one that runs (another copy of the app did it, a start that was cut): it waits
      // for the button, and is not "the newest version you have".
      const waiting = info.current && info.current > (runningBuild || info.build) ? info.current : ready;
      setStatus({ ...status, ready: waiting, checking: false, upToDate: !waiting, server: m.build });
      return cleanup(runningBuild, info.current);
    }
    const dir = new Directory(Paths.document, 'ota', m.build);
    dir.create({ intermediates: true, idempotent: true });
    // Files that have not changed (covers of the stations, fonts) are already on the phone, in the build that runs:
    // copied from there instead of downloaded one by one every time. The checks below are the same for both.
    const have = info.current && info.current !== m.build ? new Directory(Paths.document, 'ota', info.current) : null;
    const began = Date.now();
    let copied = 0, fetched = 0;
    for (const f of m.files) {
      const target = new File(dir, f.path);
      target.parentDirectory.create({ intermediates: true, idempotent: true });
      if (!(target.exists && target.size === f.size) && have && !f.path.endsWith('.jsbundle')) try {
        const old = new File(have, f.path);
        if (old.exists && old.size === f.size && (await old.digest('SHA-256')).toLowerCase() === f.sha256) {
          if (target.exists) target.delete();
          await old.copy(target);
          copied++;
        }
      } catch { /* downloaded then */ }
      if (!(target.exists && target.size === f.size)) {
        fetched++;
        await File.downloadFileAsync(`${BASE}/${f.name}`, target, { idempotent: true });
      }
      if (target.size !== f.size) throw new Error(`zły rozmiar ${f.path}`);
      const sum = (await target.digest('SHA-256')).toLowerCase();
      if (/^[0-9a-f]{64}$/.test(sum) && sum !== f.sha256) throw new Error(`zła suma ${f.path}`);
    }
    record(`[ota] ${m.build}: ${fetched} files downloaded, ${copied} copied, ${((Date.now() - began) / 1000).toFixed(1)} s`);
    DripAudio.otaSet(m.build, m.runtime);
    setStatus({ ...status, ready: m.build, checking: false, upToDate: false });
    cleanup(runningBuild, m.build);
  } catch (e: any) {
    setStatus({ ...status, checking: false, error: e?.message || String(e) });
  }
}

// Keep only the running build and the one waiting for the next start.
function cleanup(...keep: string[]) {
  try {
    const root = new Directory(Paths.document, 'ota');
    if (!root.exists) return;
    for (const d of root.list()) if (d instanceof Directory && !keep.includes(d.name)) d.delete();
  } catch { /* */ }
}
