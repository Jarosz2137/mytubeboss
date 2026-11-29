// Engine-side stand-in for @capacitor/core. yt.js runs unchanged inside a hidden WebView;
// its native HTTP and cookie calls are forwarded to the React Native host (no CORS there).
import { call } from '../bridge.js';

const platform = () => (globalThis.__DRIP_PLATFORM__ || 'ios');
export const Capacitor = {
  isNativePlatform: () => true,
  getPlatform: platform,
  isPluginAvailable: () => false,
};
// Native plugins of the old app (energy, voice...) are not available in the engine.
export const registerPlugin = (name) => new Proxy({}, { get: () => async () => { throw new Error(name + ' not available in engine'); } });

// Same contract as CapacitorHttp.request: dataType 'file' = base64 body, responseType 'arraybuffer' = base64 data.
export const CapacitorHttp = {
  request: (opts) => call('http', opts),
};

// Cookies live in the host's cookie jar (shared with the Google sign-in sheet later).
export const CapacitorCookies = {
  getCookies: (opts) => call('cookies.get', opts),
  setCookie: (opts) => call('cookies.set', opts),
  clearAllCookies: () => call('cookies.clear', {}),
};
export default { Capacitor, CapacitorHttp, CapacitorCookies, registerPlugin };
