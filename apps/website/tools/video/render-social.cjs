// Renders the Instagram Reels (9:16, 1080 x 1920, 30 fps) on stage-vertical.html from the same scenes as the website clips
// (specs.cjs), with a hook line held over the whole clip and a closing card. Writes, per clip, into docs/marketing/instagram:
//   <file>.mp4         H.264 High, yuv420p, faststart, a silent AAC track (Instagram re-encodes; this is a clean master)
//   <file>-cover.jpg   the cover frame (1080 x 1920; its middle 1080 x 1350 is what the profile grid shows)
//   STATES=<dir> node render-social.cjs [reel|shop|grill|fuel|owner ...]
//   STATES=<dir> node render-social.cjs --still <name> <t>     one frame to <name>-still.png, to check a layout
// Needs playwright-core on NODE_PATH, Chromium (CHROME), sharp (apps/website) and ffmpeg on PATH.
// Every claim on screen must hold for the real product; no prices (marketing rule); say "point of sale", never "till"
// (owner's wording rule, as on the website). Demo businesses are FICTIONAL.
const { chromium } = require('playwright-core');
const path = require('path'); const fs = require('fs'); const { execFileSync } = require('child_process');
const { specs, url, SITE } = require('./specs.cjs');
const exe = process.env.CHROME || path.join(process.env.LOCALAPPDATA, 'ms-playwright', 'chromium-1248', 'chrome-win64', 'chrome.exe');
const ST = process.env.STATES; if (!ST) { console.error('STATES=<dir> needed'); process.exit(1); }
const OUT = path.resolve(SITE, '../../docs/marketing/instagram');
const FPS = 30, END = 3.2;   // the closing card's length, after the last scene

// The hook over each clip (<b> is the accent colour). Short: it is read in the first second, often muted.
const HOOKS = {
  shop: 'Scan. Weigh. <b>M-Pesa.</b> Done.',
  grill: 'From the table <b>to the kitchen</b> in one tap',
  fuel: 'Fuel and the shop <b>on one receipt</b>',
  owner: 'Your business, <b>on your phone</b>',
  reel: 'One point of sale for <b>every kind of business</b>',
};
// The file names, by business type (the scene names are the demo businesses: grill = Mama Lishe Grill, a restaurant).
const FILE = { reel: 'overview', shop: 'shop', grill: 'restaurant', fuel: 'petrol-station', owner: 'owner-phone' };
const CARD = {
  line: 'The point of sale for shops, restaurants, bars and petrol stations in Kenya.',
  cta: 'WhatsApp 0717 675 635',
  url: 'www.zaptill.co.ke',
};

async function open(b, spec, name) {
  const p = await b.newPage({ viewport: { width: 1080, height: 1920 }, deviceScaleFactor: 1 });
  await p.goto(url(path.join(__dirname, 'stage-vertical.html')));
  await p.evaluate((s) => { window.SPEC = s; }, { ...spec, hook: HOOKS[name], end: { at: spec.dur, ...CARD } });
  await p.evaluate(() => window.ready());
  return p;
}

(async () => {
  const args = process.argv.slice(2);
  const all = await specs(ST, { slipW: 580, slipRoom: 700 });
  fs.mkdirSync(OUT, { recursive: true });
  const b = await chromium.launch({ executablePath: exe });
  if (args[0] === '--still') {
    const [, name, t] = args; const p = await open(b, all[name], name);
    await p.evaluate((x) => window.render(x), Number(t));
    const f = path.join(OUT, `${name}-still.png`); await p.screenshot({ path: f }); console.log(f);
    return b.close();
  }
  for (const name of args.length ? args : Object.keys(all)) {
    const spec = all[name]; const p = await open(b, spec, name);
    const frames = path.join(ST, 'frames-ig-' + name); fs.rmSync(frames, { recursive: true, force: true }); fs.mkdirSync(frames, { recursive: true });
    const n = Math.round((spec.dur + END) * FPS);
    for (let i = 0; i < n; i++) {
      await p.evaluate((t) => window.render(t), i / FPS);
      await p.screenshot({ path: path.join(frames, `f${String(i).padStart(5, '0')}.jpg`), type: 'jpeg', quality: 94 });
    }
    await p.evaluate((t) => window.render(t), spec.poster);
    await p.screenshot({ path: path.join(OUT, `${FILE[name]}-cover.jpg`), type: 'jpeg', quality: 92 });
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', String(FPS), '-i', path.join(frames, 'f%05d.jpg'),
      '-f', 'lavfi', '-i', 'anullsrc=channel_layout=stereo:sample_rate=44100',
      '-vf', 'format=yuv420p', '-c:v', 'libx264', '-preset', 'slow', '-crf', process.env.CRF || '18', '-profile:v', 'high', '-r', String(FPS),
      '-c:a', 'aac', '-b:a', '128k', '-shortest', '-movflags', '+faststart', path.join(OUT, `${FILE[name]}.mp4`)]);
    fs.rmSync(frames, { recursive: true, force: true });
    await p.close();
    console.log(name, `${(n / FPS).toFixed(1)} s`, `${Math.round(fs.statSync(path.join(OUT, FILE[name] + ".mp4")).size / 1024)} KB`);
  }
  await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
