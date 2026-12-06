// Native fingerprint of the app, per platform: an OTA bundle only runs on an IPA / APK with the same
// value. Covers native packages (anything with native code for that platform or an Expo module
// config), our local modules' code for that platform, the config plugins and the native parts of
// app.json for that platform. Pure-JS changes don't move it, and Android work doesn't move the iOS
// value (or the other way round).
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
function runtime(platform = 'ios') {
  const dirName = platform === 'android' ? 'android' : 'ios';
  const h = crypto.createHash('sha256');
  const pkg = require(path.join(root, 'package.json'));
  for (const name of Object.keys(pkg.dependencies || {}).sort()) {
    const dir = path.join(root, 'node_modules', name);
    if (!fs.existsSync(dir)) continue;
    const native = [dirName, 'expo-module.config.json'].some((f) => fs.existsSync(path.join(dir, f)))
      || (platform === 'ios' && fs.readdirSync(dir).some((f) => f.endsWith('.podspec')));
    if (native) h.update(name + '@' + require(path.join(dir, 'package.json')).version + '\n');
  }
  const mods = path.join(root, 'modules');
  if (fs.existsSync(mods)) {
    const own = platform === 'android' ? /\/android\/|expo-module\.config\.json$/ : /\/ios\/|\.podspec$|expo-module\.config\.json$/;
    for (const f of walk(mods).filter((f) => own.test(f)).sort()) {
      h.update(path.relative(root, f) + '\n'); h.update(fs.readFileSync(f));
    }
  }
  for (const f of walk(path.join(root, 'plugins')).sort()) h.update(fs.readFileSync(f));
  const app = require(path.join(root, 'app.json')).expo;
  h.update(platform + '\n');
  h.update(JSON.stringify({ [dirName]: app[dirName], plugins: app.plugins, scheme: app.scheme }));
  return h.digest('hex').slice(0, 12);
}
module.exports = { runtime };
if (require.main === module) process.stdout.write(runtime(process.argv[2] || 'ios'));
