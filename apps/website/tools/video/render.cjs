// Renders the product videos frame by frame on stage.html and encodes them (ffmpeg on PATH: H.264 MP4 + VP9 WebM, and a
// WebP poster) for the website (16:9). The scenes are in specs.cjs (shared with render-social.cjs, the Instagram reels);
// STATES holds the till states (tools/till-shots clip-*.cjs) and the site captures (capture-site.cjs).
// Demo businesses are FICTIONAL (public/demo-brands).
//   STATES=<dir> node render.cjs [reel|shop|grill|fuel|owner ...]
// Needs playwright-core on NODE_PATH and Chromium (CHROME or Playwright's default path), and sharp (apps/website).
const { chromium } = require('playwright-core');
const path = require('path'); const fs = require('fs'); const { execFileSync } = require('child_process');
const { specs, url, SITE } = require('./specs.cjs');
const sharp = require(path.resolve(__dirname, '../../node_modules/sharp'));
const exe = process.env.CHROME || path.join(process.env.LOCALAPPDATA, 'ms-playwright', 'chromium-1248', 'chrome-win64', 'chrome.exe');
const ST = process.env.STATES; if (!ST) { console.error('STATES=<dir> needed'); process.exit(1); }
const OUT = path.join(SITE, 'public/video');
const FPS = 30;

(async () => {
  const want = process.argv.slice(2); const all = await specs(ST, { slipW: 400, slipRoom: 640 });
  const names = want.length ? want : Object.keys(all);
  fs.mkdirSync(OUT, { recursive: true });
  const b = await chromium.launch({ executablePath: exe });
  const p = await b.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1.5 });
  for (const name of names) {
    const spec = all[name];
    const frames = path.join(ST, 'frames-' + name); fs.rmSync(frames, { recursive: true, force: true }); fs.mkdirSync(frames, { recursive: true });
    await p.goto(url(path.join(__dirname, 'stage.html')));
    await p.evaluate((s) => { window.SPEC = s; }, spec);
    await p.evaluate(() => window.ready());
    const n = Math.round(spec.dur * FPS);
    for (let i = 0; i < n; i++) {
      await p.evaluate((t) => window.render(t), i / FPS);
      await p.screenshot({ path: path.join(frames, `f${String(i).padStart(5, '0')}.jpg`), type: 'jpeg', quality: 92 });
    }
    // The poster: one frame, as a WebP.
    await p.evaluate((t) => window.render(t), spec.poster);
    const posterPng = path.join(frames, 'poster.png'); await p.screenshot({ path: posterPng });
    await sharp(posterPng).resize({ width: 1280 }).webp({ quality: 74, effort: 6 }).toFile(path.join(OUT, `${name}-poster.webp`));
    const inp = ['-y', '-loglevel', 'error', '-framerate', String(FPS), '-i', path.join(frames, 'f%05d.jpg'), '-vf', 'scale=1280:720:flags=lanczos:out_range=tv,format=yuv420p', '-an'];
    execFileSync('ffmpeg', [...inp, '-c:v', 'libx264', '-preset', 'slow', '-crf', process.env.CRF || (name === 'reel' ? '30' : '27'), '-pix_fmt', 'yuv420p', '-profile:v', 'high', '-movflags', '+faststart', path.join(OUT, `${name}.mp4`)]);
    execFileSync('ffmpeg', [...inp, '-c:v', 'libvpx-vp9', '-crf', process.env.VP9CRF || (name === 'reel' ? '44' : '40'), '-b:v', '0', '-row-mt', '1', '-deadline', 'good', '-cpu-used', '2', '-pix_fmt', 'yuv420p', path.join(OUT, `${name}.webm`)]);
    const kb = (f) => Math.round(fs.statSync(path.join(OUT, f)).size / 1024);
    console.log(name, `${n} frames`, `mp4 ${kb(name + '.mp4')} KB`, `webm ${kb(name + '.webm')} KB`, `poster ${kb(name + '-poster.webp')} KB`);
  }
  await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
