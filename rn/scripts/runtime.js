// Native fingerprint of the app: an OTA bundle only runs on an IPA with the same value.
// Covers native packages (anything with iOS/Android code or an Expo module config), our local
// modules, the RN version and the native parts of app.json. Pure-JS changes don't move it.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const root = path.join(__dirname, '..');
function walk(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) { if (e.name !== 'build' && e.name !== 'node_modules') walk(p, out); }
    else out.push(p);
  }
  return out;
}
function runtime() {
  const h = crypto.createHash('sha256');
  const pkg = require(path.join(root, 'package.json'));
  for (const name of Object.keys(pkg.dependencies || {}).sort()) {
    const dir = path.join(root, 'node_modules', name);
    if (!fs.existsSync(dir)) continue;
    const native = ['ios', 'android', 'expo-module.config.json'].some((f) => fs.existsSync(path.join(dir, f)))
      || fs.readdirSync(dir).some((f) => f.endsWith('.podspec'));
    if (native) h.update(name + '@' + require(path.join(dir, 'package.json')).version + '\n');
  }
  const mods = path.join(root, 'modules');
  if (fs.existsSync(mods)) {
    for (const f of walk(mods).filter((f) => /\/(ios|android)\/|\.podspec$|expo-module\.config\.json$/.test(f)).sort()) {
      h.update(path.relative(root, f) + '\n'); h.update(fs.readFileSync(f));
    }
  }
  for (const f of walk(path.join(root, 'plugins')).sort()) h.update(fs.readFileSync(f));
  const app = require(path.join(root, 'app.json')).expo;
  h.update(JSON.stringify({ ios: app.ios, android: app.android, plugins: app.plugins, scheme: app.scheme }));
  return h.digest('hex').slice(0, 12);
}
module.exports = { runtime };
if (require.main === module) process.stdout.write(runtime());
