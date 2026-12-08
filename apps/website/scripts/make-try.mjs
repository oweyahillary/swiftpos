// The Try ZapTill demo's pictures (/try/), from the same captures as the videos: the real point of sale's states
// (tools/till-shots clip-shop/grill/fuel.cjs, with where each tap landed) and the site's own slips (tools/video/capture-site.cjs).
//   STATES=<dir> node scripts/make-try.mjs
// Writes public/try/<trade>-NN.webp (1280 x 800) for the frames the demo uses, public/try/slip-<trade>.webp, and
// src/lib/try.generated.json: every frame's tap point, in the 1280 x 800 screen. src/lib/tryDemo.ts says which frames
// the steps use and what each step does. Demo businesses are FICTIONAL.
import sharp from 'sharp';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { TRY_TRADES, framesUsed } from '../src/lib/tryDemo.ts';

const ST = process.env.STATES; if (!ST) { console.error('STATES=<dir> needed'); process.exit(1); }
const SITE = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(SITE, 'public/try');
mkdirSync(OUT, { recursive: true });

const taps = {};
let bytes = 0;
for (const t of TRY_TRADES) {
  const states = JSON.parse(readFileSync(join(ST, `${t.clip}.json`), 'utf8'));
  taps[t.id] = states.map((s) => (s.tap ? { x: Math.round(s.tap.x), y: Math.round(s.tap.y) } : null));
  for (const i of framesUsed(t)) {
    const out = join(OUT, `${t.id}-${String(i).padStart(2, '0')}.webp`);
    const info = await sharp(join(ST, states[i].file)).resize({ width: 1280 }).webp({ quality: 74, effort: 6 }).toFile(out);
    bytes += info.size;
  }
  const slip = await sharp(join(ST, t.slipCapture)).resize({ width: 560 }).webp({ quality: 82, effort: 6 }).toFile(join(OUT, `slip-${t.id}.webp`));
  bytes += slip.size;
  console.log(t.id, `${framesUsed(t).length} frames`, `slip ${slip.width} x ${slip.height}`);
}
writeFileSync(join(SITE, 'src/lib/try.generated.json'), JSON.stringify(taps, null, 1) + '\n');
console.log(`public/try: ${(bytes / 1024).toFixed(0)} KB in all`);
