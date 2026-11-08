// Bundles main, preload and renderer into dist/ (plan.md, Project Structure).
import { build } from 'esbuild';
import fs from 'node:fs';

const outdir = 'dist';
fs.rmSync(outdir, { recursive: true, force: true });

// Native modules stay outside the bundle; both are N-API, so the same binary loads in Node and Electron.
const external = ['electron', 'better-sqlite3', 'sqlite-vec'];

await Promise.all([
  build({ entryPoints: ['src/main/index.ts'], outfile: `${outdir}/main.cjs`, bundle: true, platform: 'node', format: 'cjs', target: 'node22', external }),
  build({ entryPoints: ['src/preload/bridge.ts'], outfile: `${outdir}/preload.cjs`, bundle: true, platform: 'node', format: 'cjs', target: 'node22', external: ['electron'] }),
  build({ entryPoints: ['src/renderer/main.ts'], outfile: `${outdir}/renderer.js`, bundle: true, platform: 'browser', format: 'iife', target: 'chrome140' }),
]);

fs.copyFileSync('src/renderer/index.html', `${outdir}/index.html`);
fs.copyFileSync('src/renderer/styles.css', `${outdir}/styles.css`);
fs.cpSync('prompts', `${outdir}/prompts`, { recursive: true });
