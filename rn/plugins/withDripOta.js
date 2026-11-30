// Release builds load the downloaded OTA bundle (Documents/ota/<build>/main.jsbundle) when it was
// built for this exact native runtime; after two launches that never reached otaGood() it falls back
// to the bundle inside the IPA and remembers that build as bad.
const { withAppDelegate } = require('expo/config-plugins');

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
    let boots = d.integer(forKey: "dripOta.boots")
    let ipaBuild = Bundle.main.object(forInfoDictionaryKey: "DripBuild") as? String ?? "0"
    let older = build.compare(ipaBuild, options: .numeric) != .orderedDescending
    if older || d.string(forKey: "dripOta.runtime") != runtime || boots >= 2 || !FileManager.default.fileExists(atPath: file.path) {
      if boots >= 2 { d.set(build, forKey: "dripOta.bad") }
      d.removeObject(forKey: "dripOta.current")
      d.set(0, forKey: "dripOta.boots")
      return embedded
    }
    d.set(boots + 1, forKey: "dripOta.boots")
    return file
  }
}
`;

module.exports = function withDripOta(config) {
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
