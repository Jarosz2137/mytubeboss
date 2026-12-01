// YouTube player analysis (youtubei.js Player.create's extraction step), bundled for a throwaway
// JavaScriptCore context in native code: the multi-MB parse runs with JIT and its memory is freed
// with the context, instead of growing the app's Hermes heap by ~200 MB at every player update.
import { JsAnalyzer } from '../../node_modules/youtubei.js/dist/src/utils/javascript/JsAnalyzer.js';
import { JsExtractor } from '../../node_modules/youtubei.js/dist/src/utils/javascript/JsExtractor.js';
import { nsigMatcher, timestampMatcher } from '../../node_modules/youtubei.js/dist/src/utils/javascript/matchers.js';

globalThis.__extract = (playerJs) => {
  const extractions = [
    { friendlyName: 'nsigFunction', match: nsigMatcher },
    { friendlyName: 'signatureTimestampVar', match: timestampMatcher, collectDependencies: false },
  ];
  const result = new JsExtractor(new JsAnalyzer(playerJs, { extractions })).buildScript({
    disallowSideEffectInitializers: true, exportRawValues: true, rawValueOnly: ['signatureTimestampVar'],
  });
  return JSON.stringify(result);
};
