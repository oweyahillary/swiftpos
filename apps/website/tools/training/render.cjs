// Renders recorded lessons (capture.cjs) into training videos with subtitles and a quiet smooth-jazz bed:
//   [SURFACE=web] BIZ=hotels|minimarts OUT=<recordings dir> node render.cjs <lesson id ...>   [--still <id> <seconds>: one frame to check a layout]
// Each video goes where catalogue.cjs places its lesson, under docs/training/<desktop|web>/<BIZ>/videos/<area>/<item>/:
// "NN <title>.mp4" (1920 x 1080, 30 fps, H.264 + AAC, subtitles burned in) and "NN <title>.srt" (the same subtitles as a
// file: a player shows it by itself, and WhatsApp/YouTube/Facebook take it as captions); the poster goes in videos/.posters.
// The left panel and the end card say where the lesson sits in the app and what comes next, from the catalogue too, so a
// lesson moved to another menu area only needs rendering again, not filming. Step timing: timeline.cjs. The music is
// original (../video/music.cjs), instruments only.
const { chromium } = require('playwright-core');
const path = require('path'); const fs = require('fs'); const { execFileSync } = require('child_process');
const exe = process.env.CHROME || path.join(process.env.LOCALAPPDATA, 'ms-playwright', 'chromium-1248', 'chrome-win64', 'chrome.exe');
const { KEY } = require('./biz.cjs');
const { fromEnv } = require('./catalogue.cjs');
const { timeline, srt } = require('./timeline.cjs');
const REC = process.env.OUT && path.join(path.resolve(process.env.OUT), KEY); if (!REC) { console.error('OUT=<recordings dir> needed'); process.exit(1); }
const LIB = fromEnv();
const FPS = 30;
// Absolute: the stage loads the screens as file:/// links, which a relative folder would break (every screen black).
const url = (f) => 'file:///' + f.replace(/\\/g, '/');

// The recorded lesson, timed, with its place in the app.
function staged(id) {
  const dir = path.join(REC, id); const L = JSON.parse(fs.readFileSync(path.join(dir, 'lesson.json'), 'utf8'));
  const P = LIB.get(id); if (!P) throw new Error(`${id} is not in catalogue.cjs for ${LIB.key}`);
  return { L, T: timeline({ ...L, title: P.title, chip: P.chip, crumb: P.crumb, next: P.nextTitle, nextChip: P.nextChip }, (s) => url(path.join(dir, s.file))), P };
}

async function open(b, T) {
  const p = await b.newPage({ viewport: { width: 1920, height: 1080 } });
  await p.goto(url(path.join(__dirname, 'stage.html')));
  await p.evaluate((x) => { window.LESSON = x; }, T);
  await p.evaluate(() => window.ready());
  return p;
}

(async () => {
  const args = process.argv.slice(2);
  const b = await chromium.launch({ executablePath: exe });
  if (args[0] === '--still') {
    const { T } = staged(args[1]); const p = await open(b, T); await p.evaluate((x) => window.render(x), Number(args[2]));
    const f = path.join(REC, `${args[1]}-still-${args[2]}.png`); await p.screenshot({ path: f }); console.log(f); return b.close();
  }
  for (const id of args) {
    const { L, T, P } = staged(id);
    fs.mkdirSync(path.dirname(P.video), { recursive: true }); fs.mkdirSync(path.dirname(LIB.poster(id)), { recursive: true });
    const p = await open(b, T);
    const frames = path.join(REC, `frames-${id}`); fs.rmSync(frames, { recursive: true, force: true }); fs.mkdirSync(frames);
    const n = Math.round(T.dur * FPS);
    // A frame depends only on its time (stage.html's render(t)), so PAGES stages draw the frames side by side, each a run
    // of its own: one stage took 6-9 minutes a lesson, screenshotting ~1,800 frames one by one.
    const PAGES = Math.max(1, Number(process.env.PAGES || 3));
    const stages = [p, ...await Promise.all(Array.from({ length: PAGES - 1 }, () => open(b, T)))];
    const per = Math.ceil(n / PAGES);
    await Promise.all(stages.map(async (sp, k) => {
      for (let i = k * per; i < Math.min(n, (k + 1) * per); i++) {
        await sp.evaluate((x) => window.render(x), i / FPS);
        await sp.screenshot({ path: path.join(frames, `f${String(i).padStart(5, '0')}.jpg`), type: 'jpeg', quality: 92 });
      }
    }));
    await Promise.all(stages.slice(1).map((sp) => sp.close()));
    await p.evaluate((x) => window.render(x), T.steps[0].t0 + 1.6);
    await p.screenshot({ path: LIB.poster(id), type: 'jpeg', quality: 88 });
    await p.close();
    fs.writeFileSync(P.video + '.srt', srt(T));
    const wav = path.join(REC, `${id}.wav`);
    execFileSync('node', [path.resolve(__dirname, '../video/music.cjs'), wav, String(T.dur.toFixed(2)), String(L.n * 11 + 3)]);
    // 2 encoder threads: x264's default (one per core) runs out of memory on a busy PC and cuts the video short (2026-12-05).
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', String(FPS), '-i', path.join(frames, 'f%05d.jpg'), '-i', wav,
      '-filter:a', 'volume=-6dB', '-c:v', 'libx264', '-preset', 'slow', '-crf', '20', '-threads', '2', '-pix_fmt', 'yuv420p', '-profile:v', 'high',
      '-c:a', 'aac', '-b:a', '160k', '-shortest', '-movflags', '+faststart', P.video + '.mp4']);
    fs.rmSync(frames, { recursive: true, force: true });
    console.log(id, `${T.dur.toFixed(1)} s`, `${Math.round(fs.statSync(P.video + '.mp4').size / 1024)} KB`);
  }
  await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
