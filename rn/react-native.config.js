// @react-native-cookies/cookies is iOS-only here: its Android part doesn't build with current Gradle
// (jcenter) and Android reads the WebView cookies through drip-audio instead (src/engine/cookies.ts).
module.exports = {
  dependencies: {
    '@react-native-cookies/cookies': { platforms: { android: null } },
  },
};
