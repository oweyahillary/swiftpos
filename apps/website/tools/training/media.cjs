// The training media the website plays, by key: one flat, stable key per lesson and kind, so moving a lesson to another
// area or item never breaks a URL. The website (/learn) asks for these keys; R2 stores them (upload-r2.cjs); the
// media site (apps/website/media: https://media.zaptill.co.ke/<key>) serves them from R2; serve-media.cjs serves them locally.
//
//   training/<surface>/<biz>/<lesson id>.mp4    the video                        surface: desktop | web
//   training/<surface>/<biz>/<lesson id>.vtt    its subtitles (WebVTT)           biz: restaurants | minimarts (the site's words)
//   training/<surface>/<biz>/<lesson id>.jpg    its poster
//   training/samples/<file>                     the spreadsheet an import lesson uses
//
// The video and poster come from the render: the catalogue's place for them (catalogue.cjs: video + '.mp4', poster(id))
// and, until a lesson is re-rendered there, the older flat files (docs/training/<rec>/videos/<id>.mp4, <id>-poster.jpg).
// The subtitles are made here from the lesson's timeline (timeline.cjs), the same one the render burns in, so the
// website's step times and the subtitle track always agree.
//
//   node media.cjs [--only web/hotels]    list the keys, the file each one comes from, and what is missing
const fs = require('fs'); const path = require('path');
const { LIBRARIES, library } = require('./catalogue.cjs');
const { timeline, vtt } = require('./timeline.cjs');

const ROOT = path.resolve(__dirname, '../../../..');
const STATES = path.join(ROOT, 'apps/website/tools/video/states/training');
const OLD = path.join(ROOT, 'docs/training');

// Where a library's recordings live: desktop has no "desktop/" folder there (hotels, minimarts, web/hotels, web/minimarts).
const recKey = (lib) => (lib.surface === 'web' ? lib.key : lib.biz);
const prefix = (lib) => `training/${lib.site[0]}/${lib.site[1]}`;

// The spreadsheet each import lesson starts from, offered on its page as a download.
const SAMPLES = {
  'desktop/hotels': { 'menu-4-import': 'hotels/new-menu-items.csv' },
  'desktop/minimarts': { 'products-3-import': 'minimarts/new-products.csv' },
  'web/hotels': { 'catalogue-11-upload': 'web/hotels/new-menu-items.xlsx' },
  'web/minimarts': { 'catalogue-11-upload': 'web/minimarts/new-products.xlsx' },
};

const TYPES = {
  '.mp4': 'video/mp4',
  '.vtt': 'text/vtt; charset=utf-8',
  '.jpg': 'image/jpeg',
  '.csv': 'text/csv; charset=utf-8',
  '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
};
const typeOf = (key) => TYPES[path.extname(key).toLowerCase()] || 'application/octet-stream';

const first = (...files) => files.find((f) => fs.existsSync(f)) || null;

// The lesson as the render times it: its recorded steps (lesson.json) with its place from the catalogue.
function timelineOf(lib, P) {
  const file = path.join(STATES, recKey(lib), P.id, 'lesson.json');
  if (!fs.existsSync(file)) return null;
  const J = JSON.parse(fs.readFileSync(file, 'utf8'));
  return timeline({ ...J, title: P.title, chip: P.chip, crumb: P.crumb, next: P.nextTitle, nextChip: P.nextChip });
}

// Every library (or one: --only <key>), placed, with each lesson's keys and where its files are. File paths are looked up
// when asked (file()), so a long-running server picks up a lesson the moment the re-render writes it.
function libraries(only) {
  const keys = only ? [only] : LIBRARIES.map((l) => l.key);
  for (const k of keys) if (!LIBRARIES.some((l) => l.key === k)) throw new Error(`no library ${k} (${LIBRARIES.map((l) => l.key).join(', ')})`);
  return keys.map((k) => {
    const lib = library(k); const pre = prefix(lib); const old = path.join(OLD, recKey(lib), 'videos');
    const lessons = lib.lessons.map((P) => {
      const T = timelineOf(lib, P);
      const sample = SAMPLES[k][P.id] ? { file: path.join(__dirname, 'lessons', SAMPLES[k][P.id]), key: `training/samples/${path.basename(SAMPLES[k][P.id])}` } : null;
      return {
        P, T, sample,
        keys: { video: `${pre}/${P.id}.mp4`, vtt: `${pre}/${P.id}.vtt`, poster: `${pre}/${P.id}.jpg` },
        files: {
          video: () => first(P.video + '.mp4', path.join(old, `${P.id}.mp4`)),
          poster: () => first(lib.poster(P.id), path.join(old, `${P.id}-poster.jpg`)),
        },
      };
    });
    return { lib, prefix: pre, lessons };
  });
}

// Every object to store, by key: { key, type, file() → a path or null } or { key, type, body() → a Buffer }.
function objects(only) {
  const out = new Map();
  for (const { lessons } of libraries(only)) for (const x of lessons) {
    if (x.P.held) continue;   // kept off the website until filmed again (catalogue.cjs HELD)
    out.set(x.keys.video, { key: x.keys.video, type: typeOf(x.keys.video), file: x.files.video });
    out.set(x.keys.poster, { key: x.keys.poster, type: typeOf(x.keys.poster), file: x.files.poster });
    if (x.T) { const T = x.T; out.set(x.keys.vtt, { key: x.keys.vtt, type: typeOf(x.keys.vtt), body: () => Buffer.from(vtt(T), 'utf8') }); }
    else out.set(x.keys.vtt, { key: x.keys.vtt, type: typeOf(x.keys.vtt), body: () => null });
    if (x.sample) { const f = x.sample.file; out.set(x.sample.key, { key: x.sample.key, type: typeOf(x.sample.key), file: () => (fs.existsSync(f) ? f : null) }); }
  }
  return [...out.values()].sort((a, b) => a.key.localeCompare(b.key));
}

module.exports = { libraries, objects, typeOf, timelineOf, prefix, recKey, SAMPLES };

if (require.main === module) {
  const i = process.argv.indexOf('--only'); const only = i > 0 ? process.argv[i + 1] : undefined;
  const all = objects(only); let missing = 0;
  for (const o of all) {
    const src = o.file ? o.file() : (o.body() ? '(made from the timeline)' : null);
    if (!src) missing++;
    console.log(`${o.key.padEnd(58)} ${src ? (o.file ? path.relative(ROOT, src) : src) : 'MISSING'}`);
  }
  console.log(`${all.length} objects, ${missing} missing`);
  if (missing) process.exit(1);
}
