// Renders recorded lessons (capture.cjs) into training videos with subtitles and a quiet smooth-jazz bed:
//   BIZ=hotels|minimarts OUT=<recordings dir> node render.cjs <lesson id ...>   [--still <id> <seconds>: one frame to check a layout]
// Writes into docs/training/<BIZ>/videos/: <id>.mp4 (1920 x 1080, 30 fps, H.264 + AAC, subtitles burned in), <id>.srt (the same
// subtitles as a file, for WhatsApp/YouTube/Facebook captions) and <id>-poster.jpg.
// Each step stays up long enough to read its subtitle (about 2.8 words a second, at least 3.2 s); a tap lands near the end
// of its step, then the next screen comes in. The music is original (../video/music.cjs), instruments only.
const { chromium } = require('playwright-core');
const path = require('path'); const fs = require('fs'); const { execFileSync } = require('child_process');
const exe = process.env.CHROME || path.join(process.env.LOCALAPPDATA, 'ms-playwright', 'chromium-1248', 'chrome-win64', 'chrome.exe');
// Absolute: the stage loads the screens as file:/// links, which a relative folder would break (every screen black).
const { BIZ } = require('./biz.cjs');
const REC = process.env.OUT && path.join(path.resolve(process.env.OUT), BIZ); if (!REC) { console.error('OUT=<recordings dir> needed'); process.exit(1); }
const DOCS = path.resolve(__dirname, '../../../../docs/training', BIZ, 'videos');
const FPS = 30, OPEN = 3.5, END = 3.5;
const url = (f) => 'file:///' + f.replace(/\\/g, '/');

function timeline(L, dir) {
  let t = OPEN;
  const steps = L.steps.map((s) => {
    const words = s.say.split(/\s+/).length;
    const dur = Math.min(8.5, Math.max(3.2, 1.4 + words / 2.8)) + (s.act === 'show' ? 0 : 0.6) + (s.hold || 0);
    const st = { ...s, src: url(path.join(dir, s.file)), t0: t, t1: t + dur, tap: t + dur - 0.7 };
    t += dur; return st;
  });
  return { ...L, steps, open: [0, OPEN], end: [t, t + END], dur: t + END };
}
const stamp = (x) => { const ms = Math.round(x * 1000); const h = Math.floor(ms / 3600000), m = Math.floor(ms / 60000) % 60, s = Math.floor(ms / 1000) % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')},${String(ms % 1000).padStart(3, '0')}`; };
function srt(T) {
  const cues = [[0.3, OPEN - 0.2, `${T.series} training ${T.n}: ${T.title}`], ...T.steps.map((s) => [s.t0, s.t1 - 0.05, s.say])];
  if (T.next) cues.push([T.end[0] + 0.3, T.dur - 0.2, `Next: ${T.next}`]);
  return cues.map(([a, b, x], i) => `${i + 1}\n${stamp(a)} --> ${stamp(b)}\n${x}\n`).join('\n');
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
  fs.mkdirSync(DOCS, { recursive: true });
  const b = await chromium.launch({ executablePath: exe });
  if (args[0] === '--still') {
    const dir = path.join(REC, args[1]); const T = timeline(JSON.parse(fs.readFileSync(path.join(dir, 'lesson.json'), 'utf8')), dir);
    const p = await open(b, T); await p.evaluate((x) => window.render(x), Number(args[2]));
    const f = path.join(REC, `${args[1]}-still.png`); await p.screenshot({ path: f }); console.log(f); return b.close();
  }
  for (const id of args) {
    const dir = path.join(REC, id); const L = JSON.parse(fs.readFileSync(path.join(dir, 'lesson.json'), 'utf8'));
    const T = timeline(L, dir); const p = await open(b, T);
    const frames = path.join(REC, `frames-${id}`); fs.rmSync(frames, { recursive: true, force: true }); fs.mkdirSync(frames);
    const n = Math.round(T.dur * FPS);
    for (let i = 0; i < n; i++) {
      await p.evaluate((x) => window.render(x), i / FPS);
      await p.screenshot({ path: path.join(frames, `f${String(i).padStart(5, '0')}.jpg`), type: 'jpeg', quality: 92 });
    }
    await p.evaluate((x) => window.render(x), T.steps[0].t0 + 1.6);
    await p.screenshot({ path: path.join(DOCS, `${id}-poster.jpg`), type: 'jpeg', quality: 88 });
    await p.close();
    fs.writeFileSync(path.join(DOCS, `${id}.srt`), srt(T));
    const wav = path.join(REC, `${id}.wav`);
    execFileSync('node', [path.resolve(__dirname, '../video/music.cjs'), wav, String(T.dur.toFixed(2)), String(L.n * 11 + 3)]);
    // 2 encoder threads: x264's default (one per core) runs out of memory on a busy PC and cuts the video short (2026-12-05).
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', String(FPS), '-i', path.join(frames, 'f%05d.jpg'), '-i', wav,
      '-filter:a', 'volume=-6dB', '-c:v', 'libx264', '-preset', 'slow', '-crf', '20', '-threads', '2', '-pix_fmt', 'yuv420p', '-profile:v', 'high',
      '-c:a', 'aac', '-b:a', '160k', '-shortest', '-movflags', '+faststart', path.join(DOCS, `${id}.mp4`)]);
    fs.rmSync(frames, { recursive: true, force: true });
    console.log(id, `${T.dur.toFixed(1)} s`, `${Math.round(fs.statSync(path.join(DOCS, id + '.mp4')).size / 1024)} KB`);
  }
  await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
