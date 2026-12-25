// Small JSON documents in the app's Documents folder (survive restarts and updates, not deletion).
import { File, Paths } from 'expo-file-system';

/** Every document by its file name (store/backup.ts reads and writes them through their stores). */
export const documents = new Map<string, { get: () => any; set: (v: any, now?: boolean) => void }>();

export function jsonFile<T>(name: string, fallback: T) {
  const file = new File(Paths.document, name);
  let value: T | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  const subs = new Set<(v: T) => void>();
  const read = (): T => {
    if (value !== null) return value;
    try { value = file.exists ? JSON.parse(file.textSync()) : fallback; } catch { value = fallback; }
    return value as T;
  };
  const flush = () => { timer = null; try { void Promise.resolve(file.write(JSON.stringify(value))).catch(() => {}); } catch { /* disk full etc. */ } };
  const doc = {
    get: read,
    set(v: T, now = false) {
      value = v; subs.forEach((f) => f(v));
      if (timer) clearTimeout(timer);
      if (now) flush(); else timer = setTimeout(flush, 800);
    },
    subscribe(f: (v: T) => void) { subs.add(f); return () => { subs.delete(f); }; },
  };
  documents.set(name, doc);
  return doc;
}
