// Release builds load the downloaded OTA bundle (Documents/ota/<build>/main.jsbundle) when it was
// built for this exact native runtime; after two launches that never reached otaGood() it falls back
// to the bundle inside the IPA and remembers that build as bad.
const { withAppDelegate, withAndroidManifest, AndroidConfig } = require('expo/config-plugins');
const { runtime } = require('../scripts/runtime');

const SWIFT = `
// Dripring OTA (plugins/withDripOta.js)
enum DripOTA {
  static func bundleURL() -> URL? {
    let embedded = Bundle.main.url(forResource: "main", withExtension: "jsbundle")
    let d = UserDefaults.standard
    guard let build = d.string(forKey: "dripOta.current"), !build.isEmpty,
          let docs = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask).first else { return embedded }
    let file = docs.appendingPathComponent("ota/\\(build)/main.jsbundle")
    let runtime = Bundle.main.object(forInfoDictionaryKey: "DripRuntime") as? String ?? ""
    let ipaBuild = Bundle.main.object(forInfoDictionaryKey: "DripBuild") as? String ?? "0"
    let older = build.compare(ipaBuild, options: .numeric) != .orderedDescending
    // No crash rollback: an update stays until a newer one or a new IPA replaces it.
    if older || d.string(forKey: "dripOta.runtime") != runtime || !FileManager.default.fileExists(atPath: file.path) {
      d.removeObject(forKey: "dripOta.current")
      return embedded
    }
    return file
  }
}
`;

// Android: the APK's runtime and build stamp as manifest meta-data, read by DripAudioPackage (which
// picks the OTA bundle through Expo's host handlers, so MainApplication stays untouched).
function withDripOtaAndroid(config) {
  return withAndroidManifest(config, (c) => {
    const app = AndroidConfig.Manifest.getMainApplicationOrThrow(c.modResults);
    AndroidConfig.Manifest.addMetaDataItemToMainApplication(app, 'DripRuntime', runtime('android'));
    AndroidConfig.Manifest.addMetaDataItemToMainApplication(app, 'DripBuild', process.env.DRIP_BUILD || '0');
    return c;
  });
}

module.exports = function withDripOta(config) {
  config = withDripOtaAndroid(config);
  return withAppDelegate(config, (c) => {
    let src = c.modResults.contents;
    const from = 'return Bundle.main.url(forResource: "main", withExtension: "jsbundle")';
    if (!src.includes('enum DripOTA')) {
      if (!src.includes(from)) throw new Error('withDripOta: AppDelegate bundleURL not found');
      src = src.replace(from, 'return DripOTA.bundleURL()') + SWIFT;
    }
    c.modResults.contents = src;
    return c;
  });
};
