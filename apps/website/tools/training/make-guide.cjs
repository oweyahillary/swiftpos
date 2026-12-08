// Writes the training guide that goes with a library's videos: docs/training/<surface>/<biz>/TRAINING-VIDEOS.md (then the
// manual builder makes the .docx and the self-contained .html from it). It follows the catalogue (catalogue.cjs): the
// menu areas and items in the app's order, with the same names as the website's /learn pages and the video folders.
// Each lesson: a thumbnail, its video and subtitle files, its length, and every subtitle, numbered, so a cashier can read
// along or revise without the video.
//   node make-guide.cjs <library key ...>      e.g. desktop/hotels web/minimarts; none: every library
//   [SURFACE=web] BIZ=hotels|minimarts node make-guide.cjs --env      the library of the environment (queue.sh)
// After render.cjs: needs every lesson's video in its catalogue place, ffprobe and sharp.
const path = require('path'); const fs = require('fs'); const { execFileSync } = require('child_process');
const sharp = require(path.resolve(__dirname, '../../node_modules/sharp'));
const { LIBRARIES, library } = require('./catalogue.cjs');
const { recKey } = require('./media.cjs');

const STATES = path.resolve(__dirname, '../video/states/training');
const seconds = (f) => Number(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', f]).toString().trim());
const clock = (s) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;
const rel = (from, f) => path.relative(from, f).split(path.sep).join('/');

// The business type's words (biz.cjs), read with the library's own environment.
function words(lib) {
  const keep = { BIZ: process.env.BIZ, SURFACE: process.env.SURFACE };
  process.env.BIZ = lib.biz; if (lib.surface === 'web') process.env.SURFACE = 'web'; else delete process.env.SURFACE;
  delete require.cache[require.resolve('./biz.cjs')];
  const { B } = require('./biz.cjs');
  for (const [k, v] of Object.entries(keep)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
  delete require.cache[require.resolve('./biz.cjs')];
  return B;
}

async function guide(key) {
  const lib = library(key); const B = words(lib);
  const DOCS = lib.docs, THUMBS = path.join(DOCS, 'thumbs');
  fs.mkdirSync(THUMBS, { recursive: true });
  const missing = lib.lessons.filter((P) => !fs.existsSync(P.video + '.mp4') || !fs.existsSync(lib.poster(P.id)));
  if (missing.length) throw new Error(`${key}: not rendered in its catalogue place yet: ${missing.map((P) => P.id).join(', ')}`);
  const steps = (P) => JSON.parse(fs.readFileSync(path.join(STATES, recKey(lib), P.id, 'lesson.json'), 'utf8')).steps;
  const len = new Map(lib.lessons.map((P) => [P.id, clock(seconds(P.video + '.mp4'))]));
  for (const P of lib.lessons) await sharp(lib.poster(P.id)).resize(640, 360).png().toFile(path.join(THUMBS, `${P.id}.png`));
  // Thumbnails of lessons no longer in the library go.
  const ids = new Set(lib.lessons.map((P) => P.id));
  for (const f of fs.readdirSync(THUMBS)) if (f.endsWith('.png') && !ids.has(f.slice(0, -4))) fs.rmSync(path.join(THUMBS, f));

  const out = [];
  out.push(`# ${B.title}`, '', B.intro, '');
  out.push('> The videos are in `videos/`, in one folder for each part of the app, in the order you meet them. Each video has a matching `.srt` subtitle file with the same words, for players and apps that show captions. The words of every video are also written out below.', '');
  out.push('## The lessons', '');
  out.push('| Where in the app | # | Lesson | Length |', '| --- | --- | --- | --- |');
  for (const P of lib.lessons) out.push(`| ${P.crumb} | ${P.n} | ${P.title} | ${len.get(P.id)} |`);
  out.push('', B.who, '');
  for (const A of lib.areas) {
    out.push(`## ${A.label}`, '');
    for (const I of A.items) {
      if (I.label && I.label !== A.label) out.push(`### ${A.label} › ${I.label}`, '');
      for (const P of I.lessons) {
        out.push(`#### ${A.label} ${P.n}: ${P.title}`, '');
        out.push(`![${P.title}](thumbs/${P.id}.png)`, '');
        out.push(`Video: \`${rel(DOCS, P.video)}.mp4\` · Subtitles: \`.srt\` beside it · Length: ${len.get(P.id)}`, '');
        steps(P).forEach((st, i) => out.push(`${i + 1}. ${st.say}`));
        out.push('');
        if (P.nextTitle) out.push(`Next: **${P.nextTitle}** (${P.nextChip}).`, '');
      }
    }
  }
  out.push('## Notes for whoever shares these', '');
  out.push('- The videos are 1920 × 1080 (landscape) with the subtitles burned in, so they read the same on WhatsApp, YouTube and Facebook.');
  out.push('- The music is original, made for these videos: it is safe to post anywhere.');
  out.push(`- ${B.demo}`, '');
  const md = path.join(DOCS, 'TRAINING-VIDEOS.md');
  fs.writeFileSync(md, out.join('\n'));
  console.log(`${key}: ${lib.lessons.length} lessons → ${md}`);
  return md;
}

module.exports = { guide };

if (require.main === module) {
  const args = process.argv.slice(2);
  const keys = args.includes('--env') ? [`${process.env.SURFACE === 'web' ? 'web' : 'desktop'}/${process.env.BIZ}`]
    : args.length ? args : LIBRARIES.map((l) => l.key);
  (async () => { for (const k of keys) await guide(k); })().catch((e) => { console.error(e.message); process.exit(1); });
}
