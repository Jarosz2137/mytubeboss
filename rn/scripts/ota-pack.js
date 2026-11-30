// Turns the exported bundle folder into release assets + manifest.json for src/ota.ts.
// Release assets are flat, so the bundle gets a per-build name and assets are named by content hash.
// usage: node scripts/ota-pack.js <exportDir> <outDir> <build> <runtime>
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const [src, out, build, runtime] = process.argv.slice(2);
fs.mkdirSync(out, { recursive: true });
const files = [];
(function walk(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) { walk(p); continue; }
    const rel = path.relative(src, p).split(path.sep).join('/');
    const data = fs.readFileSync(p);
    const sha256 = crypto.createHash('sha256').update(data).digest('hex');
    const name = rel === 'main.jsbundle' ? `main-${build}.hbc` : `a-${sha256.slice(0, 20)}${path.extname(rel)}`;
    fs.copyFileSync(p, path.join(out, name));
    files.push({ path: rel, name, size: data.length, sha256 });
  }
})(src);
fs.writeFileSync(path.join(out, 'manifest.json'), JSON.stringify({ build, runtime, files }, null, 1));
console.log(JSON.stringify({ build, runtime, files: files.length }));
