// Writes the website's /learn data, apps/website/src/data/learn.json, from the catalogue (catalogue.cjs: where each
// lesson sits), the recorded lessons (their steps and words) and the timeline (timeline.cjs: when each step is on screen,
// the same times the render uses). Media are referred to by key (media.cjs); the site adds the base (PUBLIC_MEDIA_BASE).
// The output holds no paths of this computer and no dates, so the same lessons always give the same file.
//
//   node export-learn.cjs           write it (fails if a lesson has no recording)
//   node export-learn.cjs --check   say whether learn.json is up to date, write nothing
//
// Run it after the lessons, their order or their words change, then rebuild the site.
const fs = require('fs'); const path = require('path');
const { libraries } = require('./media.cjs');

const OUT = path.resolve(__dirname, '../../src/data/learn.json');

// How the website names each part (the site's own words: point of sale, never "till").
const SURFACES = {
  desktop: { label: 'Desktop POS', blurb: 'The point of sale on the counter computer: selling, shifts, the manager screens and the branch server.' },
  web: { label: 'Web dashboard and web POS', blurb: 'The owner’s dashboard and the web POS, in a web browser: sales, menu or products, stock, money, customers and settings.' },
};
const BIZ = {
  restaurants: { label: 'Restaurants and cafés', demo: 'Mama Lishe Grill, a demo restaurant' },
  minimarts: { label: 'Minimarts and shops', demo: 'Kijani Basket, a demo minimart' },
};

// The website says "POS", never "till" (scripts/check-dist.mjs fails a page that does). A few recorded steps still use the
// word (demo data and one sentence); they are reworded here for the page and listed, so the lesson can be fixed at source.
const REWORD = [[/\bOffice & Till Supplies\b/g, 'Office & POS Supplies'], [/\btill rolls\b/g, 'receipt rolls'], [/\bevery till\b/g, 'every POS']];
const reworded = [];
function words(s, where) {
  let out = s; for (const [re, to] of REWORD) out = out.replace(re, to);
  if (out !== s) reworded.push(`${where}: ${s}`);
  if (/\btill(s|'s)?\b(?!\s+number)/i.test(out)) throw new Error(`${where} says "till": ${s}`);
  return out;
}

const r2 = (x) => Math.round(x * 100) / 100;

function build() {
  const missing = [];
  const libs = libraries().map(({ lib, lessons }) => {
    const [surface, biz] = lib.site;
    const base = `/learn/${surface}/${biz}/`;
    const byId = new Map();
    for (const x of lessons) {
      const P = x.P; const where = `${lib.key} ${P.id}`;
      if (P.held) continue;   // kept off the website until filmed again (catalogue.cjs HELD)
      if (!x.T) { missing.push(where); continue; }
      const area = lib.areas.find((a) => a.label === P.area);
      byId.set(P.id, {
        id: P.id,
        title: words(P.title, where),
        slug: P.slug,
        path: `${base}${area.slug}/${P.slug}/`,
        area: P.area,
        areaSlug: area.slug,
        item: P.item,
        crumb: P.crumb,
        n: P.n,
        order: P.order,
        duration: r2(x.T.dur),
        steps: x.T.steps.map((s) => ({ t: r2(s.t0), say: words(s.say, where) })),
        media: x.keys,
        sample: x.sample ? { key: x.sample.key, file: path.basename(x.sample.key) } : null,
        prev: P.prev, next: P.next,
      });
    }
    // The listed lessons only: watching order, prev/next and "lesson n in its area" skip the held ones, and an area or an
    // item left with no lesson is not shown.
    const all = [...byId.values()].sort((a, b) => a.order - b.order);
    const link = (L) => (L ? { id: L.id, title: L.title, path: L.path, crumb: L.crumb } : null);
    const inArea = new Map();
    all.forEach((L, i) => { L.order = i + 1; L.n = (inArea.get(L.area) || 0) + 1; inArea.set(L.area, L.n); });
    all.forEach((L, i) => { L.prev = link(all[i - 1]); L.next = link(all[i + 1]); });
    return {
      key: lib.key, surface, biz, path: base,
      surfaceLabel: SURFACES[surface].label, surfaceBlurb: SURFACES[surface].blurb,
      bizLabel: BIZ[biz].label, demo: BIZ[biz].demo,
      lessonCount: all.length, duration: r2(all.reduce((a, L) => a + L.duration, 0)),
      areas: lib.areas.map((a) => ({
        n: a.n, label: a.label, slug: a.slug,
        items: a.items.map((it) => ({ label: it.label, slug: it.slug, lessons: it.lessons.map((P) => byId.get(P.id)).filter(Boolean) }))
          .filter((it) => it.lessons.length),
      })).filter((a) => a.items.length).map((a, i) => ({ ...a, n: i + 1 })),
    };
  });
  if (missing.length) throw new Error(`no recording (lesson.json) for:\n  ${missing.join('\n  ')}`);
  return { libraries: libs };
}

if (require.main === module) {
  const data = build();
  const json = JSON.stringify(data, null, 1) + '\n';
  const n = data.libraries.reduce((a, l) => a + l.lessonCount, 0);
  if (reworded.length) console.log(`Reworded for the website ("till" → POS words); fix these at source:\n  ${reworded.join('\n  ')}`);
  if (process.argv.includes('--check')) {
    const same = fs.existsSync(OUT) && fs.readFileSync(OUT, 'utf8') === json;
    console.log(same ? `learn.json is up to date (${n} lessons)` : 'learn.json is out of date: run node export-learn.cjs');
    process.exit(same ? 0 : 1);
  }
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, json);
  console.log(`Wrote ${path.relative(process.cwd(), OUT)}: ${data.libraries.map((l) => `${l.key} ${l.lessonCount}`).join(' · ')} (${n} lessons, ${(json.length / 1024).toFixed(0)} KB)`);
}

module.exports = { build };
