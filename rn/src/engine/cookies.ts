// The sign-in WebView's cookie jar on both platforms: iOS through @react-native-cookies (WebKit store),
// Android through drip-audio (android.webkit.CookieManager, the jar the WebView uses).
import { Platform } from 'react-native';

import DripAudio from '../../modules/drip-audio/src/DripAudioModule';

type Cookie = { name: string; value: string; domain?: string; path?: string };
type Jar = Record<string, Cookie>;

const ios = () => require('@react-native-cookies/cookies').default ?? require('@react-native-cookies/cookies');

export const cookies = {
  set(url: string, c: Cookie): Promise<unknown> {
    if (Platform.OS !== 'android') return ios().set(url, c, true);
    return DripAudio.cookieSet!(url, `${c.name}=${c.value}; Domain=${c.domain || ''}; Path=${c.path || '/'}`);
  },
  async get(url: string): Promise<Jar> {
    if (Platform.OS !== 'android') return ios().get(url, true);
    const raw: string = (await DripAudio.cookieGet!(url)) || '';
    const jar: Jar = {};
    for (const part of raw.split(';')) {
      const i = part.indexOf('=');
      if (i <= 0) continue;
      const name = part.slice(0, i).trim(), value = part.slice(i + 1).trim();
      if (name) jar[name] = { name, value };
    }
    return jar;
  },
  clearAll(): Promise<unknown> {
    if (Platform.OS !== 'android') return ios().clearAll(true);
    return DripAudio.cookieClear!();
  },
};
