// The /learn data (src/data/learn.json, written by tools/training/export-learn.cjs): every lesson can be played, read and
// linked, the watching order holds together, and nothing in it belongs to one computer. Then, when a build is there,
// the built site passes scripts/check-dist.mjs (links, titles, headings, JSON-LD, the "till" wording rule).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const raw = readFileSync(join(ROOT, 'src', 'data', 'learn.json'), 'utf8');
const { libraries } = JSON.parse(raw);
const lessonsOf = (lib) => lib.areas.flatMap((a) => a.items.flatMap((i) => i.lessons));

test('four libraries: desktop and web, restaurants and minimarts', () => {
  assert.deepEqual(libraries.map((l) => `${l.surface}/${l.biz}`).sort(),
    ['desktop/minimarts', 'desktop/restaurants', 'web/minimarts', 'web/restaurants']);
  for (const lib of libraries) {
    assert.equal(lib.path, `/learn/${lib.surface}/${lib.biz}/`);
    assert.equal(lib.lessonCount, lessonsOf(lib).length, `${lib.key}: lessonCount`);
    assert.ok(lib.areas.length > 0 && lib.areas.every((a) => a.items.length > 0 && a.items.every((i) => i.lessons.length > 0)), `${lib.key}: no empty area or item`);
  }
});

test('every lesson has its media keys, steps and a duration', () => {
  for (const lib of libraries) for (const L of lessonsOf(lib)) {
    const where = `${lib.key} ${L.id}`;
    const pre = `training/${lib.surface}/${lib.biz}/${L.id}`;
    assert.deepEqual(L.media, { video: `${pre}.mp4`, vtt: `${pre}.vtt`, poster: `${pre}.jpg` }, where);
    assert.ok(L.title && L.slug && L.crumb, where);
    assert.ok(L.duration > 5 && L.duration < 600, `${where}: duration ${L.duration}`);
    assert.ok(L.steps.length > 0, `${where}: steps`);
    let t = 0;
    for (const s of L.steps) {
      assert.ok(s.say.trim().length > 0, `${where}: a step with no words`);
      assert.ok(s.t > t && s.t < L.duration, `${where}: step times rise within the video`);
      t = s.t;
    }
    if (L.sample) assert.match(L.sample.key, /^training\/samples\/[a-z0-9-]+\.(csv|xlsx)$/, where);
  }
});

test('slugs and paths are unique, and each path is built from them', () => {
  const paths = new Set();
  for (const lib of libraries) {
    const areaSlugs = lib.areas.map((a) => a.slug);
    assert.equal(new Set(areaSlugs).size, areaSlugs.length, `${lib.key}: area slugs`);
    for (const a of lib.areas) for (const it of a.items) for (const L of it.lessons) {
      assert.equal(L.areaSlug, a.slug);
      assert.equal(L.path, `${lib.path}${a.slug}/${L.slug}/`, `${lib.key} ${L.id}: path`);
      assert.ok(!paths.has(L.path), `two lessons at ${L.path}`);
      paths.add(L.path);
    }
    const ids = lessonsOf(lib).map((L) => L.id);
    assert.equal(new Set(ids).size, ids.length, `${lib.key}: lesson ids`);
  }
});

test('previous and next follow the watching order, both ways', () => {
  for (const lib of libraries) {
    const order = lessonsOf(lib).sort((a, b) => a.order - b.order);
    order.forEach((L, i) => {
      assert.equal(L.order, i + 1, `${lib.key}: order has no gaps`);
      const before = order[i - 1]; const after = order[i + 1];
      assert.deepEqual(L.prev && L.prev.id, before ? before.id : null, `${lib.key} ${L.id}: prev`);
      assert.deepEqual(L.next && L.next.id, after ? after.id : null, `${lib.key} ${L.id}: next`);
      if (after) assert.equal(L.next.path, after.path);
      if (before) assert.equal(L.prev.path, before.path);
    });
  }
});

// The spreadsheet lessons (Menu 4 and Products 3 on the desktop POS, the menu/product upload on the web) and only they
// offer the file they use. A lesson held back until it is filmed again (catalogue.cjs HELD) is not in the data at all,
// so the rule is checked on whichever of them are listed.
test('the spreadsheet lessons, and only they, offer their sample file', () => {
  const importing = /^(menu-4-import|products-3-import|catalogue-11-upload)$/;
  for (const lib of libraries) for (const L of lessonsOf(lib)) {
    assert.equal(Boolean(L.sample), importing.test(L.id), `${lib.key} ${L.id}: sample file`);
  }
});

test('no paths of this computer and no "till" in the data', () => {
  assert.doesNotMatch(raw, /[A-Za-z]:\\\\|\/Users\/|\\\\/, 'no absolute or Windows paths');
  assert.doesNotMatch(raw, /\btill(s|'s)?\b(?!\s+number)/i, 'the website says POS, not till');
});

test('the built site passes check-dist', { skip: !existsSync(join(ROOT, 'dist', 'learn', 'index.html')) && 'no build with /learn in dist/ (run npm run build)' }, () => {
  execFileSync(process.execPath, [join(ROOT, 'scripts', 'check-dist.mjs')], { stdio: 'pipe' });
});
