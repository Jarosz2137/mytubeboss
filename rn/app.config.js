// app.json plus build-time values: the native runtime fingerprint and build stamp (read by OTA).
const { runtime } = require('./scripts/runtime');

module.exports = ({ config }) => ({
  ...config,
  ios: {
    ...config.ios,
    infoPlist: { ...config.ios.infoPlist, DripRuntime: runtime('ios'), DripBuild: process.env.DRIP_BUILD || '0' },
  },
  plugins: [...(config.plugins || []), './plugins/withDripOta'],
});
