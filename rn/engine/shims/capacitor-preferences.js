// Engine-side stand-in for @capacitor/preferences: the WebView's own localStorage persists per app.
const P = 'drip.';
export const Preferences = {
  get: async ({ key }) => ({ value: localStorage.getItem(P + key) }),
  set: async ({ key, value }) => { localStorage.setItem(P + key, value); },
  remove: async ({ key }) => { localStorage.removeItem(P + key); },
  keys: async () => ({ keys: Object.keys(localStorage).filter(k => k.startsWith(P)).map(k => k.slice(P.length)) }),
  clear: async () => { Object.keys(localStorage).filter(k => k.startsWith(P)).forEach(k => localStorage.removeItem(k)); },
};
