// Stand-in for Boss's @capacitor/preferences: a small JSON file in Documents (stays on this phone).
import { jsonFile } from '../store/jsonFile';

const store = jsonFile<Record<string, string>>('yt-prefs.json', {});

export const Preferences = {
  get: async ({ key }: { key: string }) => ({ value: store.get()[key] ?? null }),
  set: async ({ key, value }: { key: string; value: string }) => { store.set({ ...store.get(), [key]: value }, true); },
  remove: async ({ key }: { key: string }) => { const v = { ...store.get() }; delete v[key]; store.set(v, true); },
  getSync: (key: string) => store.get()[key] ?? null,
  setSync: (key: string, value: string) => { if (store.get()[key] !== value) store.set({ ...store.get(), [key]: value }); },
};

// The cookie string is sent explicitly in our own header; nothing goes into a system cookie jar.
export const CapacitorCookies = {
  setCookie: async (_o: unknown) => {},
  clearAllCookies: async () => {},
};
