// youtubei.js cache in Documents: the extracted player functions are kept per player version, so the
// heavy parse of YouTube's player script happens once per player update, not on every session start.
import { Directory, File, Paths } from 'expo-file-system';

const dir = new Directory(Paths.document, 'ytcache');
const safe = (k: string) => k.replace(/[^\w.-]/g, '_');
export class FileCache {
  get cache_dir() { return dir.uri; }
  async get(key: string): Promise<ArrayBuffer | undefined> {
    try { const f = new File(dir, safe(key)); if (!f.exists) return undefined; const b = await f.bytes(); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer; } catch { return undefined; }
  }
  async set(key: string, value: ArrayBuffer) {
    try { if (!dir.exists) dir.create({ intermediates: true, idempotent: true }); const f = new File(dir, safe(key)); if (f.exists) f.delete(); f.create(); f.write(new Uint8Array(value)); } catch { /* */ }
  }
  async remove(key: string) { try { const f = new File(dir, safe(key)); if (f.exists) f.delete(); } catch { /* */ } }
}
export const ytCache = new FileCache();

// Session data used to be cached here too, shared by the browsing and the playback session: browsing
// then ran with the playback's iPhone browser context and YouTube Music dropped the artists. Only
// player data is cached now; the old session entry goes.
try { const f = new File(dir, 'innertube_session_data'); if (f.exists) f.delete(); } catch { /* */ }
