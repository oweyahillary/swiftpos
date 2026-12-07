// Writes the training guide that goes with the videos: docs/training/<BIZ>/TRAINING-VIDEOS.md (then the manual builder makes the
// .docx and the self-contained .html from it). Each lesson: a thumbnail, its video and subtitle files, its length, and
// the full transcript (every subtitle, numbered), so a cashier can read along or revise without the video.
//   [SURFACE=web] BIZ=hotels|minimarts OUT=<recordings dir> node make-guide.cjs <lesson id ...>      (after render.cjs; needs ffprobe and sharp)
const path = require('path'); const fs = require('fs'); const { execFileSync } = require('child_process');
const sharp = require('sharp');
const { KEY, B } = require('./biz.cjs');
const REC = process.env.OUT && path.join(path.resolve(process.env.OUT), KEY); if (!REC) { console.error('OUT=<recordings dir> needed'); process.exit(1); }
const DOCS = path.resolve(__dirname, '../../../../docs/training', KEY);
const VID = path.join(DOCS, 'videos'), THUMBS = path.join(DOCS, 'thumbs');

const length = (f) => {
  const s = Number(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', f]).toString().trim());
  return `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;
};

(async () => {
  fs.mkdirSync(THUMBS, { recursive: true });
  const lessons = process.argv.slice(2).map((id) => JSON.parse(fs.readFileSync(path.join(REC, id, 'lesson.json'), 'utf8')));
  for (const L of lessons) await sharp(path.join(VID, `${L.id}-poster.jpg`)).resize(640, 360).png().toFile(path.join(THUMBS, `${L.id}.png`));
  const series = [...new Set(lessons.map((L) => L.series))];
  const out = [];
  out.push(`# ${B.title}`, '');
  out.push(B.intro, '');
  out.push('> Each video has a matching `.srt` subtitle file with the same words, for players and apps that show captions. The words of every video are also written out below.', '');
  out.push('## The lessons', '');
  out.push('| Series | # | Lesson | Length | Video file |', '| --- | --- | --- | --- | --- |');
  for (const L of lessons) out.push(`| ${L.series} | ${L.n} | ${L.title} | ${length(path.join(VID, `${L.id}.mp4`))} | \`videos/${L.id}.mp4\` |`);
  out.push('');
  out.push(B.who, '');
  for (const s of series) {
    out.push(`## ${s} lessons`, '');
    for (const L of lessons.filter((x) => x.series === s)) {
      out.push(`### ${s} ${L.n}: ${L.title}`, '');
      out.push(`![${L.title}](thumbs/${L.id}.png)`, '');
      out.push(`Video: \`videos/${L.id}.mp4\` · Subtitles: \`videos/${L.id}.srt\` · Length: ${length(path.join(VID, `${L.id}.mp4`))}`, '');
      L.steps.forEach((st, i) => out.push(`${i + 1}. ${st.say}`));
      out.push('');
      if (L.next) out.push(`Next: **${L.next}**.`, '');
    }
  }
  out.push('## Notes for whoever shares these', '');
  out.push('- The videos are 1920 × 1080 (landscape) with the subtitles burned in, so they read the same on WhatsApp, YouTube and Facebook.');
  out.push('- The music is original, made for these videos: it is safe to post anywhere.');
  out.push(`- ${B.demo}`, '');
  fs.writeFileSync(path.join(DOCS, 'TRAINING-VIDEOS.md'), out.join('\n'));
  console.log('wrote', path.join(DOCS, 'TRAINING-VIDEOS.md'));
})().catch((e) => { console.error(e); process.exit(1); });
