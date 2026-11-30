// Dripring OTA, like Boss's: CI publishes the JS bundle (Hermes bytecode) + assets to a prerelease
// "rn-ios" in the public OTA repo. On launch we check it in the background, download a newer build
// for this exact native runtime into Documents/ota/<build>/, and it runs from the next cold start.
// AppDelegate (plugins/withDripOta.js) falls back to the IPA's bundle if a build crashes twice.
import { Directory, File, Paths } from 'expo-file-system';
import { reloadAppAsync } from 'expo';
import { useEffect, useState } from 'react';
import { Platform } from 'react-native';

import DripAudio from '../modules/drip-audio/src/DripAudioModule';

const BASE = 'https://github.com/Jarosz2137/mytubeboss-ota/releases/download/rn-ios';
type Manifest = { build: string; runtime: string; files: { path: string; name: string; size: number; sha256: string }[] };

export type OtaStatus = { running: string; ready?: string; error?: string; checking?: boolean; upToDate?: boolean };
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
  if (Platform.OS !== 'ios' || __DEV__) return;
  let info;
  try { info = DripAudio.otaInfo(); } catch { return; }
  if (!started) {
    started = true;
    runningBuild = info.current;
    // Reaching this point means the running bundle starts fine. Marked good after a moment: closing the
    // app twice within a few seconds used to count as two crashes and roll a working update back.
    setTimeout(() => { try { DripAudio.otaGood(); } catch { /* */ } }, 1500);
  }
  const ready = status.ready;
  setStatus({ running: runningBuild || `ipa ${info.build}`, ready, checking: true });
  try {
    // Each native runtime has its own channel, so an older IPA keeps getting updates it can run.
    const get = async (name: string) => { const r = await fetch(`${BASE}/${name}?t=${Date.now()}`, { cache: 'no-store' } as RequestInit); if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json() as Promise<Manifest>; };
    const m: Manifest = await get(`manifest-${info.runtime}.json`).catch(() => get('manifest.json'));
    const newest = [info.current, info.build].filter(Boolean).sort().pop() || '0';
    if (m.runtime !== info.runtime) {
      setStatus({ ...status, checking: false, error: `ta aktualizacja wymaga nowej IPA (apka ${info.runtime || '?'}, OTA ${m.runtime})` });
      return cleanup(runningBuild, info.current);
    }
    if (m.build === info.bad) {
      setStatus({ ...status, checking: false, error: `wersja ${m.build} wywaliła apkę przy starcie, wróciłem do poprzedniej` });
      return cleanup(runningBuild, info.current);
    }
    if (m.build <= newest) {
      setStatus({ ...status, checking: false, upToDate: !ready });
      return cleanup(runningBuild, info.current);
    }
    const dir = new Directory(Paths.document, 'ota', m.build);
    dir.create({ intermediates: true, idempotent: true });
    for (const f of m.files) {
      const target = new File(dir, f.path);
      target.parentDirectory.create({ intermediates: true, idempotent: true });
      if (!(target.exists && target.size === f.size)) {
        await File.downloadFileAsync(`${BASE}/${f.name}`, target, { idempotent: true });
      }
      if (target.size !== f.size) throw new Error(`zły rozmiar ${f.path}`);
      const sum = (await target.digest('SHA-256')).toLowerCase();
      if (/^[0-9a-f]{64}$/.test(sum) && sum !== f.sha256) throw new Error(`zła suma ${f.path}`);
    }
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
