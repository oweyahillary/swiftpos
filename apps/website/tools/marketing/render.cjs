// Renders the ZapTill MARKETING videos: real recorded ZapTill screens (the training recordings, ../training/capture.cjs)
// re-cut into chapters with new, benefit-led captions, on stage.html (1920 x 1080, 30 fps, H.264 + AAC, captions burned
// in, plus an .srt). Each video is one spec in ./specs (<NN-slug>.cjs).
//
//   node render.cjs check  <spec ...>   copy the frames, time the video, check every caption, write the storyboard
//                                        (docs/marketing/videos/scripts/<slug>.md); nothing is rendered
//   node render.cjs sheets <spec ...>   + stills: one 2 x 2 contact sheet per chapter (states/marketing/sheets/<slug>/)
//   node render.cjs video  <spec ...>   + the video: docs/marketing/videos/<slug>.mp4, .srt and .jpg (poster)
//
// The screens come from apps/website/tools/video/states/training/<lib>/<lesson>/ (git-ignored); the frames a video uses are
// copied first to states/marketing/src/ and read from there, so a lesson filmed again later does not change a finished
// video (delete the copy to take the new one). Music: ../video/music.cjs (original, instruments only). One Chromium,
// PAGES pages (default 3), ffmpeg on 2 threads: the PC is shared.
const { chromium } = require('playwright-core');
const path = require('path'); const fs = require('fs'); const { execFileSync } = require('child_process');
const exe = process.env.CHROME || path.join(process.env.LOCALAPPDATA, 'ms-playwright', 'chromium-1248', 'chrome-win64', 'chrome.exe');
const STATES = path.resolve(__dirname, '../video/states');
const SRC = path.join(STATES, 'training'), COPY = path.join(STATES, 'marketing', 'src');
const OUT = path.resolve(__dirname, '../../../../docs/marketing/videos');
const FPS = 30;
const url = (f) => 'file:///' + f.replace(/\\/g, '/');

const SITE = { phone: '0717 675 635', web: 'zaptill.co.ke' };
const PROMISE = 'The POS that keeps selling, even when the internet doesn’t.';

// A lesson's recording, from the copy (made on first use).
const lessons = new Map();
function lesson(ref) {
  if (lessons.has(ref)) return lessons.get(ref);
  const from = path.join(SRC, ref), to = path.join(COPY, ref);
  if (!fs.existsSync(path.join(to, 'lesson.json'))) {
    if (!fs.existsSync(path.join(from, 'lesson.json'))) throw new Error(`no recording for ${ref}`);
    fs.mkdirSync(to, { recursive: true });
    for (const f of fs.readdirSync(from)) if (/^\d\d\.png$|^lesson\.json$/.test(f)) fs.copyFileSync(path.join(from, f), path.join(to, f));
  }
  const L = JSON.parse(fs.readFileSync(path.join(to, 'lesson.json'), 'utf8')); L.dir = to; lessons.set(ref, L); return L;
}

// Which app a screen is from.
function appOf(ref) {
  const id = ref.split('/').pop();
  if (ref.startsWith('web/')) return id.startsWith('pos-') ? 'Web POS (in a browser)' : 'Web dashboard';
  if (id.startsWith('server-')) return 'Branch server';
  return 'Desktop POS';
}

// Words that must never appear in what we write: "till" (we say POS), except M-Pesa's "Till number".
const BANNED = [[/\btill\b(?!\s+numbers?)/i, '"till" (say POS)'], [/\bswiftpos\b/i, 'old name']];
function vet(text, where, errs) { for (const [re, why] of BANNED) if (re.test(text)) errs.push(`${where}: ${why}: ${text}`); }

const words = (s) => s.split(/\s+/).filter(Boolean).length;
const OPEN = 5.5, CARD = 4.4, END = 8;

// The spec, timed: every item with its t0/t1.
function build(spec) {
  const errs = []; const items = []; let t = 0;
  items.push({ kind: 'open', t0: 0, t1: OPEN }); t = OPEN;
  [spec.title, spec.subtitle, spec.series].forEach((x) => vet(x, 'title', errs));
  spec.chapters.forEach((c, ci) => {
    vet(c.title + ' ' + c.line, `chapter ${ci + 1}`, errs);
    items.push({ kind: 'chapter', c: ci, t0: t, t1: t + CARD }); t += CARD;
    c.steps.forEach(([ref, i, say, o = {}], si) => {
      const L = lesson(ref); const s = L.steps[i];
      if (!s) throw new Error(`${ref} has no step ${i}`);
      vet(say, `${ref}#${i}`, errs);
      if (say.length > 125) errs.push(`${ref}#${i}: caption ${say.length} chars (max 125): ${say}`);
      const act = o.act || s.act; const box = o.box === null ? null : (o.box || s.box);
      const dur = Math.min(9, Math.max(3.4, 1.5 + words(say) / 2.7)) + (act !== 'show' && box ? 0.5 : 0) + (si === 0 ? 0.9 : 0) + (o.hold || 0);
      const tag = o.tag !== undefined ? o.tag : o.premium || ref.startsWith('web/') ? 'Needs the online licence' : null;
      items.push({ kind: 'step', c: ci, ref, i, src: url(path.join(L.dir, s.file)), file: path.join(L.dir, s.file), say, orig: s.say, act, box,
        zoom: o.zoom || null, app: o.app || appOf(ref), tag, t0: t, t1: t + dur, tap: t + dur - 0.75, last: si === c.steps.length - 1 });
      t += dur;
    });
  });
  const recapDur = 3.2 + spec.recap.items.length * 1.25;
  spec.recap.items.forEach((x) => vet(x, 'recap', errs));
  items.push({ kind: 'recap', t0: t, t1: t + recapDur }); t += recapDur;
  items.push({ kind: 'end', t0: t, t1: t + END }); t += END;
  const end = { title: spec.end?.title || 'See ZapTill in your business', line: spec.end?.line || 'Ask for a demo: we set it up for the way you sell.', ...SITE };
  vet(end.title + ' ' + end.line, 'end', errs);
  return { V: { series: spec.series, title: spec.title, subtitle: spec.subtitle, promise: PROMISE, demo: spec.demo, end, recap: spec.recap,
    chapters: spec.chapters.map(({ title, line }) => ({ title, line })), items, dur: t }, errs };
}

const stamp = (x) => { const ms = Math.round(x * 1000); const h = Math.floor(ms / 3600000), m = Math.floor(ms / 60000) % 60, s = Math.floor(ms / 1000) % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')},${String(ms % 1000).padStart(3, '0')}`; };
function srt(V) {
  const cues = [];
  for (const it of V.items) {
    if (it.kind === 'open') cues.push([0.3, it.t1 - 0.2, `${V.title}\n${V.subtitle}`]);
    if (it.kind === 'chapter') cues.push([it.t0 + 0.3, it.t1 - 0.2, `Chapter ${it.c + 1}: ${V.chapters[it.c].title}\n${V.chapters[it.c].line}`]);
    if (it.kind === 'step') cues.push([it.t0, it.t1 - 0.05, it.say]);
    if (it.kind === 'recap') cues.push([it.t0 + 0.3, it.t1 - 0.2, `${V.recap.title}\n` + V.recap.items.map((x) => '- ' + x).join('\n')]);
    if (it.kind === 'end') cues.push([it.t0 + 0.3, it.t1 - 0.2, `${V.end.title}\nWhatsApp or call ${V.end.phone} · ${V.end.web}`]);
  }
  return cues.map(([a, b, x], i) => `${i + 1}\n${stamp(a)} --> ${stamp(b)}\n${x}\n`).join('\n');
}
const mmss = (x) => `${Math.floor(x / 60)}:${String(Math.round(x % 60)).padStart(2, '0')}`;

// The storyboard: every caption beside the screen it sits on and the training caption that proves what the screen shows.
function storyboard(spec, V) {
  const out = [`# ${V.title}`, '', `**${V.series}** · ${mmss(V.dur)} · ${spec.slug}.mp4`, '', `${V.subtitle}`, '',
    `**Who it is for:** ${spec.audience}`, '', `**Demo data:** ${V.demo}`, ''];
  if (spec.notes) out.push(`**Claims left out:** ${spec.notes}`, '');
  const steps = V.items.filter((x) => x.kind === 'step');
  V.chapters.forEach((c, ci) => {
    const cs = steps.filter((s) => s.c === ci); const ch = V.items.find((x) => x.kind === 'chapter' && x.c === ci);
    out.push(`## ${ci + 1}. ${c.title} (${mmss(ch.t0)})`, '', `_${c.line}_`, '', '| # | Caption | Screen | What the recorded screen shows (training caption) |', '|---|---|---|---|');
    cs.forEach((s, k) => out.push(`| ${k + 1} | ${s.say.replace(/\|/g, '/')}${s.tag ? ` _(${s.tag})_` : ''} | ${s.app}: \`${s.ref}\` step ${s.i} | ${s.orig.replace(/\|/g, '/')} |`));
    out.push('');
  });
  out.push(`## Recap: ${V.recap.title}`, '', ...V.recap.items.map((x) => `- ${x}`), '', `## Close`, '', `${V.end.title}. ${V.end.line} WhatsApp or call ${V.end.phone} · ${V.end.web}. _${V.promise}_`, '');
  return out.join('\n');
}

async function stage(b, V) {
  const p = await b.newPage({ viewport: { width: 1920, height: 1080 } });
  await p.goto(url(path.join(__dirname, 'stage.html')));
  await p.evaluate((x) => { window.VIDEO = x; }, V);
  await p.evaluate(() => window.ready());
  return p;
}

// Layout checks a still cannot be trusted to show at a glance: captions over two lines, titles that wrap too far.
async function layout(p, V) {
  const errs = [];
  for (const it of V.items.filter((x) => x.kind === 'step' || x.kind === 'chapter')) {
    await p.evaluate((x) => window.render(x), it.t0 + 1.2);
    const m = await p.evaluate(() => ({ sub: document.getElementById('sub').getBoundingClientRect().height, ct: document.getElementById('ct').getBoundingClientRect().height,
      chapT: document.getElementById('chapT').getBoundingClientRect().height, rail: document.querySelector('.chapters').getBoundingClientRect().top,
      badges: document.querySelector('.badges').getBoundingClientRect().bottom }));
    if (it.kind === 'step' && m.sub > 112) errs.push(`caption over 2 lines: ${it.say}`);
    if (m.ct > 140) errs.push(`rail chapter title over 3 lines: ${V.chapters[it.c].title}`);
    if (m.badges > m.rail - 16) errs.push(`rail crowded (badges reach the chapter list) at chapter ${it.c + 1}`);
    if (it.kind === 'chapter' && m.chapT > 210) errs.push(`chapter card title over 2 lines: ${V.chapters[it.c].title}`);
  }
  return errs;
}

async function sheets(b, spec, V) {
  const dir = path.join(STATES, 'marketing', 'sheets', spec.slug); fs.rmSync(dir, { recursive: true, force: true, maxRetries: 8, retryDelay: 400 }); fs.mkdirSync(dir, { recursive: true });
  const p = await stage(b, V);
  const groups = [];
  const open = V.items[0], recap = V.items.find((x) => x.kind === 'recap'), end = V.items.find((x) => x.kind === 'end');
  V.chapters.forEach((c, ci) => {
    const ch = V.items.find((x) => x.kind === 'chapter' && x.c === ci); const cs = V.items.filter((x) => x.kind === 'step' && x.c === ci);
    const pick = [cs[0], cs[Math.floor(cs.length / 2)], cs[cs.length - 1]];
    groups.push([ch.t0 + 2, ...pick.map((s) => s.t1 - 0.8)]);
  });
  groups.push([open.t0 + 3, recap.t1 - 1, end.t0 + 3, V.items.find((x) => x.kind === 'step').t0 + 2.5]);
  for (const [g, ts] of groups.entries()) {
    const files = [];
    for (const [j, t] of ts.entries()) { await p.evaluate((x) => window.render(x), t); const f = path.join(dir, `s${g}-${j}.png`); await p.screenshot({ path: f }); files.push(f); }
    const sheet = path.join(dir, `sheet-${String(g + 1).padStart(2, '0')}.jpg`);
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', ...files.flatMap((f) => ['-i', f]), '-filter_complex',
      '[0]scale=960:540[a];[1]scale=960:540[b];[2]scale=960:540[c];[3]scale=960:540[d];[a][b][c][d]xstack=inputs=4:layout=0_0|w0_0|0_h0|w0_h0', '-q:v', '3', sheet]);
    files.forEach((f) => fs.rmSync(f));
  }
  await p.close();
  console.log(spec.slug, 'sheets in', dir);
}

// Every step on one still (at its end, the spotlight on), nine to a sheet: to read every screen a video uses.
async function audit(b, spec, V) {
  const dir = path.join(STATES, 'marketing', 'audit', spec.slug); fs.rmSync(dir, { recursive: true, force: true, maxRetries: 8, retryDelay: 400 }); fs.mkdirSync(dir, { recursive: true });
  const p = await stage(b, V); const steps = V.items.filter((x) => x.kind === 'step');
  for (let g = 0; g * 9 < steps.length; g++) {
    const files = [];
    for (const [j, s] of steps.slice(g * 9, g * 9 + 9).entries()) { await p.evaluate((x) => window.render(x), s.t1 - 0.6); const f = path.join(dir, `a${j}.png`); await p.screenshot({ path: f }); files.push(f); }
    while (files.length < 9) files.push(files[files.length - 1]);
    const ins = files.map((_, i) => `[${i}]scale=640:360[v${i}]`).join(';');
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', ...files.flatMap((f) => ['-i', f]), '-filter_complex',
      `${ins};${files.map((_, i) => `[v${i}]`).join('')}xstack=inputs=9:layout=0_0|w0_0|w0+w1_0|0_h0|w0_h0|w0+w1_h0|0_h0+h1|w0_h0+h1|w0+w1_h0+h1`, '-q:v', '3',
      path.join(dir, `audit-${g + 1}.jpg`)]);
    [...new Set(files)].forEach((f) => fs.rmSync(f));
  }
  await p.close(); console.log(spec.slug, 'audit in', dir);
}

async function video(b, spec, V) {
  fs.mkdirSync(OUT, { recursive: true });
  const frames = path.join(STATES, 'marketing', `frames-${spec.slug}`); fs.rmSync(frames, { recursive: true, force: true, maxRetries: 8, retryDelay: 400 }); fs.mkdirSync(frames, { recursive: true });
  const n = Math.round(V.dur * FPS);
  const PAGES = Math.max(1, Number(process.env.PAGES || 3));
  const stages = await Promise.all(Array.from({ length: PAGES }, () => stage(b, V)));
  const per = Math.ceil(n / PAGES); const t0 = Date.now(); let done = 0;
  await Promise.all(stages.map(async (sp, k) => {
    for (let i = k * per; i < Math.min(n, (k + 1) * per); i++) {
      await sp.evaluate((x) => window.render(x), i / FPS);
      await sp.screenshot({ path: path.join(frames, `f${String(i).padStart(5, '0')}.jpg`), type: 'jpeg', quality: 92 });
      if (++done % 1500 === 0) console.log(`  ${spec.slug}: ${done}/${n} frames, ${Math.round((Date.now() - t0) / 1000)} s`);
    }
  }));
  await stages[0].evaluate((x) => window.render(x), 3.2);
  await stages[0].screenshot({ path: path.join(OUT, spec.slug + '.jpg'), type: 'jpeg', quality: 90 });
  await Promise.all(stages.map((sp) => sp.close()));
  fs.writeFileSync(path.join(OUT, spec.slug + '.srt'), srt(V));
  const wav = path.join(STATES, 'marketing', `${spec.slug}.wav`);
  execFileSync('node', [path.resolve(__dirname, '../video/music.cjs'), wav, V.dur.toFixed(2), String(spec.seed || 11)]);
  // Music: fade in over 2 s and out over the last 4 s.
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', String(FPS), '-i', path.join(frames, 'f%05d.jpg'), '-i', wav,
    '-filter:a', `volume=-6dB,afade=t=in:d=2,afade=t=out:st=${(V.dur - 4).toFixed(2)}:d=4`, '-c:v', 'libx264', '-preset', 'medium', '-crf', '20', '-threads', '2',
    '-pix_fmt', 'yuv420p', '-profile:v', 'high', '-c:a', 'aac', '-b:a', '160k', '-shortest', '-movflags', '+faststart', path.join(OUT, spec.slug + '.mp4')]);
  fs.rmSync(frames, { recursive: true, force: true, maxRetries: 8, retryDelay: 400 }); fs.rmSync(wav, { force: true });
  console.log(spec.slug, `${V.dur.toFixed(1)} s`, `${Math.round(fs.statSync(path.join(OUT, spec.slug + '.mp4')).size / 1048576)} MB`, `${Math.round((Date.now() - t0) / 60000)} min`);
}

// docs/marketing/videos/README.md: every spec, grouped by business type, with its length (the rendered file's, else the plan's).
const GROUPS = [['0', 'Every business'], ['1', 'Restaurants, cafés and bars'], ['2', 'Shops, minimarts and retail'], ['3', 'Fuel stations']];
function readme() {
  const specs = fs.readdirSync(path.join(__dirname, 'specs')).filter((f) => f.endsWith('.cjs')).sort().map((f) => require(path.join(__dirname, 'specs', f)));
  const out = ['# ZapTill marketing videos', '',
    'Informational videos for prospective clients: real ZapTill screens (the recordings made for the training videos, on demo',
    'data) re-cut into short chapters with new captions burned in, a recap and a closing call to action (WhatsApp or call',
    `${SITE.phone}, ${SITE.web}). No voice, only original background music (apps/website/tools/video/music.cjs). No prices.`,
    'Features that need the online licence carry a “Needs the online licence” badge on screen; Analytics is marked as an add-on.', '',
    'Each video: `<slug>.mp4` (1920 x 1080, 30 fps, H.264 + AAC), `<slug>.srt` (the captions, for YouTube/Facebook/WhatsApp),',
    '`<slug>.jpg` (the poster) and `scripts/<slug>.md` (the storyboard: every caption beside the recorded screen and the',
    'training caption that shows what that screen proves). The .mp4 files are git-ignored: render them again from the specs.', ''];
  for (const [k, name] of GROUPS) {
    const g = specs.filter((s) => s.slug[0] === k); if (!g.length) continue;
    out.push(`## ${name}`, '');
    for (const s of g) {
      const { V } = build(s); const mp4 = path.join(OUT, s.slug + '.mp4');
      let len = mmss(V.dur);
      if (fs.existsSync(mp4)) { try { len = mmss(Number(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', mp4]).toString())); } catch { /* the plan's */ } }
      const libs = [...new Set(V.items.filter((x) => x.kind === 'step').map((x) => x.ref.split('/').slice(0, -1).join('/')))];
      out.push(`### ${s.title} (${len})`, '', `\`${s.slug}.mp4\` · ${fs.existsSync(mp4) ? 'rendered' : 'not rendered yet'}`, '', s.subtitle, '',
        `- **For:** ${s.audience}`, `- **Chapters:** ${V.chapters.map((c, i) => `${i + 1}. ${c.title}`).join(' · ')}`,
        `- **Footage:** ${libs.map((l) => '`' + l + '`').join(', ')} (${s.demo.replace(/^Real ZapTill screens on demo data: /, '')})`,
        ...(s.notes ? [`- **Left out on purpose:** ${s.notes}`] : []), '');
    }
  }
  out.push('## Render them again', '', '```', 'cd apps/website/tools/marketing',
    'node render.cjs check  <spec ...>   # time it, check every caption, write scripts/<slug>.md',
    'node render.cjs sheets <spec ...>   # + one 2x2 contact sheet per chapter (../video/states/marketing/sheets/<slug>/)',
    'node render.cjs video  <spec ...>   # + the .mp4, .srt and .jpg here (about 10 minutes a video)',
    'node render.cjs readme              # this file',
    'node capture.cjs petrol pump-sale litres-cash close-shift   # the fuel-station footage (needs ../till-shots/serve.cjs)', '```', '',
    'Specs: `apps/website/tools/marketing/specs/<slug>.cjs` (chapters of `[recording, step, caption, options]`). The frames a',
    'video uses are copied to `apps/website/tools/video/states/marketing/src/` (git-ignored) on first use, so a lesson filmed',
    'again later does not change a finished video; delete the copy to take the new filming. Captions are checked for the word',
    '“till” (we say POS; M-Pesa’s “Till number” is allowed), for length, and for fitting on two lines.', '');
  fs.writeFileSync(path.join(OUT, 'README.md'), out.join('\n'));
  console.log('wrote', path.join(OUT, 'README.md'));
}

(async () => {
  const [mode, ...names] = process.argv.slice(2);
  if (mode === 'readme') return readme();
  if (!['check', 'sheets', 'audit', 'video'].includes(mode) || !names.length) { console.error('node render.cjs check|sheets|video <spec ...>'); process.exit(1); }
  const b = mode === 'check' ? null : await chromium.launch({ executablePath: exe });
  let bad = 0;
  for (const name of names) {
    const spec = require(path.resolve(__dirname, 'specs', name.replace(/\.cjs$/, '') + '.cjs'));
    const { V, errs } = build(spec);
    fs.mkdirSync(path.join(OUT, 'scripts'), { recursive: true });
    fs.writeFileSync(path.join(OUT, 'scripts', spec.slug + '.md'), storyboard(spec, V));
    const nSteps = V.items.filter((x) => x.kind === 'step').length;
    console.log(`${spec.slug}: ${mmss(V.dur)} (${V.dur.toFixed(1)} s), ${V.chapters.length} chapters, ${nSteps} screens`);
    V.chapters.forEach((c, ci) => { const cs = V.items.filter((x) => x.c === ci); console.log(`  ${ci + 1}. ${c.title}: ${(cs[cs.length - 1].t1 - cs[0].t0).toFixed(0)} s`); });
    if (b) { const p = await stage(b, V); errs.push(...await layout(p, V)); await p.close(); }
    if (errs.length) { bad++; console.log('  PROBLEMS:\n  - ' + errs.join('\n  - ')); continue; }
    if (mode === 'sheets') await sheets(b, spec, V);
    if (mode === 'audit') await audit(b, spec, V);
    if (mode === 'video') { await sheets(b, spec, V); await video(b, spec, V); }
  }
  if (b) await b.close();
  process.exit(bad ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
