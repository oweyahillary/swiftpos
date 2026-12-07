// The pictures on the /learn library cards for the web libraries: the dashboard's Overview (Cockpit) of each demo
// business, cut from its training video (the app's screen only, without the video's side panel and subtitle), 800 x 500
// WebP in public/learn/. The desktop libraries use the site's own point of sale screenshots (public/screens/till-*.webp).
//
//   node scripts/make-learn-cards.mjs     (needs ffmpeg on PATH and the rendered training videos in docs/training)
//
// Local files on purpose: the cards then never depend on the media site, and they stay bright (a video's poster is its
// first step, dimmed around the spot it points at).
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const DOCS = join(ROOT, '..', '..', 'docs', 'training');
const OUT = join(ROOT, 'public', 'learn');
mkdirSync(OUT, { recursive: true });

// [card, video (the newest render first), the second to take the frame at]
const CARDS = [
  ['web-restaurants', ['web/hotels/videos/02 Overview/01 Read the Cockpit.mp4', 'web/hotels/videos/start-2-cockpit.mp4'], 15],
  ['web-minimarts', ['web/minimarts/videos/02 Overview/01 Read the Cockpit.mp4', 'web/minimarts/videos/start-2-cockpit.mp4'], 15],
];
for (const [name, candidates, at] of CARDS) {
  const src = candidates.map((c) => join(DOCS, c)).find(existsSync);
  if (!src) { console.error(`${name}: no video found (${candidates.join(' | ')})`); process.exitCode = 1; continue; }
  const out = join(OUT, `${name}.webp`);
  // The app's screen sits at x 410-1870 in the 1920 x 1080 frame; a 16:10 cut of it, like the other screenshots.
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-ss', String(at), '-i', src, '-frames:v', '1',
    '-vf', 'crop=1460:912:410:20,scale=800:500', '-c:v', 'libwebp', '-quality', '82', out]);
  console.log(`wrote public/learn/${name}.webp`);
}
