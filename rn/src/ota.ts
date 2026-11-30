// Dripring OTA, like Boss's: CI publishes the JS bundle (Hermes bytecode) + assets to a prerelease
// "rn-ios" in the public OTA repo. On launch we check it in the background, download a newer build
// for this exact native runtime into Documents/ota/<build>/, and it runs from the next cold start.
// AppDelegate (plugins/withDripOta.js) falls back to the IPA's bundle if a build crashes twice.
import { Directory, File, Paths } from 'expo-file-system';
import { Platform } from 'react-native';

import DripAudio from '../modules/drip-audio/src/DripAudioModule';

const BASE = 'https://github.com/Jarosz2137/mytubeboss-ota/releases/download/rn-ios';
type Manifest = { build: string; runtime: string; files: { path: string; name: string; size: number; sha256: string }[] };

export type OtaStatus = { running: string; ready?: string; error?: string };
let status: OtaStatus = { running: 'ipa' };
export const otaStatus = () => status;

export async function checkOta() {
  if (Platform.OS !== 'ios' || __DEV__) return;
  let info;
  try { info = DripAudio.otaInfo(); } catch { return; }
  status = { running: info.current || `ipa ${info.build}` };
  // Reaching this point means the running bundle starts fine; give it a few seconds of real use.
  setTimeout(() => { try { DripAudio.otaGood(); } catch { /* */ } }, 6000);
  try {
    const m: Manifest = await (await fetch(`${BASE}/manifest.json?t=${Date.now()}`, { cache: 'no-store' } as RequestInit)).json();
    const newest = [info.current, info.build].filter(Boolean).sort().pop() || '0';
    if (m.runtime !== info.runtime || m.build === info.bad || m.build <= newest) return cleanup(info.current);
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
    status = { ...status, ready: m.build };
    cleanup(info.current, m.build);
  } catch (e: any) {
    status = { ...status, error: e?.message || String(e) };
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
