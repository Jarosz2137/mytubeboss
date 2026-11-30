// BotGuard minter page (bundled into src/yt/minterHtml.ts by scripts/build-minter.sh).
// Runs YouTube's BotGuard VM once, mints one PO token for the given binding, posts it back, done.
import { BotGuardClient, getChallenge } from 'bgutils-js/botguard';
import { WebPoMinter } from 'bgutils-js/webpo';
import { buildURL, getHeaders } from 'bgutils-js/utils';

const REQUEST_KEY = 'O43z0dpjhgX20SCx4KAo';
const post = (m) => window.ReactNativeWebView.postMessage(JSON.stringify(m));

async function attempt(useYouTubeAPI, binding) {
  const ch = await getChallenge({ requestKey: REQUEST_KEY, fetchFunction: (u, i) => fetch(u, i), useYouTubeAPI });
  let js = ch.interpreterJavascript?.privateDoNotAccessOrElseSafeScriptWrappedValue;
  if (!js) {
    const url = ch.interpreterUrl?.privateDoNotAccessOrElseTrustedResourceUrlWrappedValue;
    if (!url) throw new Error('brak interpretera');
    js = await (await fetch(url.startsWith('//') ? 'https:' + url : url)).text();
  }
  const s = document.createElement('script'); s.textContent = js; document.head.appendChild(s);
  const client = await BotGuardClient.create({ program: ch.program, globalName: ch.globalName, globalObject: window });
  const webPoSignalOutput = [];
  const botguardResponse = await client.snapshot({ webPoSignalOutput });
  const r = await fetch(buildURL('GenerateIT', useYouTubeAPI), { method: 'POST', headers: getHeaders(), body: JSON.stringify([REQUEST_KEY, botguardResponse]) });
  const text = await r.text();
  let resp; try { resp = JSON.parse(text); } catch { resp = null; }
  if (typeof resp?.[0] !== 'string') throw new Error('GenerateIT ' + r.status + ': ' + text.slice(0, 80));
  const minter = await WebPoMinter.create({ integrityToken: resp[0], estimatedTtlSecs: resp[1] }, webPoSignalOutput);
  return { token: await minter.mintAsWebsafeString(binding), ttl: resp[1] || 3600 };
}

window.__mint = async (binding) => {
  const errs = [];
  for (const yt of [true, false]) {
    try { post({ ok: true, ...(await attempt(yt, binding)) }); return; }
    catch (e) { errs.push((yt ? 'yt' : 'waa') + ': ' + (e?.message || e)); }
  }
  post({ ok: false, error: errs.join(' / ') });
};
post({ ready: true });
