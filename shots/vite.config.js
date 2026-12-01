import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';
const mock = path.resolve(__dirname, 'yt.mock.js');
export default defineConfig({
  root: path.resolve(__dirname, '..'),
  plugins: [react(), { name: 'yt-mock', enforce: 'pre', resolveId(src, importer) {
    if (importer && importer !== mock && /\/yt(\.js)?$/.test(src) && importer.includes('/src/')) return mock;
  } }],
});
