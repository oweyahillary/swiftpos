/**
 * lib-core.mjs — loads a file of packages/core/src the way the apps build it, for a test that RUNS it.
 *
 * Node runs a .ts file itself (type stripping), but not its extension-less imports ('./words/define'), which every
 * app resolves through its bundler. A core file that imports another (businessTerms → its word list, multilingual
 * phase 2b) is bundled here with esbuild — the apps' own — into one ES module, once per file, and imported.
 *
 *   const T = await loadCore('businessTerms.ts');
 *   const N = await loadTs('apps/desktop/src/renderer/lib/managerNav.ts');   // any .ts, by its path from the repo root
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// esbuild from whichever is installed: the dashboard's (the offline suites), the desktop's (its CI job installs only
// apps/desktop — esbuild comes with its vite), else the root's (the migration jobs install only the root packages).
const esbuild = (() => {
  for (const app of ['apps/dashboard', 'apps/desktop', '.']) {
    try { return createRequire(path.join(ROOT, app, 'package.json'))('esbuild'); } catch { /* not installed here */ }
  }
  throw new Error('lib-core.mjs: esbuild not found — run npm ci in apps/dashboard or apps/desktop, or npm install at the root');
})();
const outDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zaptill-core-'));
const loaded = new Map();

/** The module at <file> (a path from the repo root, or absolute), with what it imports — bundled the way the apps build it. */
export function loadTs(file) {
  const abs = path.resolve(ROOT, file);
  if (!loaded.has(abs)) {
    const out = path.join(outDir, path.relative(ROOT, abs).replace(/[\\/:]/g, '_').replace(/\.tsx?$/, '.mjs'));
    loaded.set(abs, esbuild.build({
      entryPoints: [abs], bundle: true, format: 'esm', platform: 'node', outfile: out, logLevel: 'silent',
    }).then(() => import(pathToFileURL(out).href)));
  }
  return loaded.get(abs);
}

/** The module at packages/core/src/<file> (e.g. 'businessTerms.ts'), with what it imports. */
export function loadCore(file) {
  return loadTs(path.join('packages/core/src', file));
}
