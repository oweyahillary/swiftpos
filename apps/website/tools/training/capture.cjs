// Records a training lesson on the real till (demo data): for each step, the screen as it stands, the box around what the
// step points at, and the subtitle; then it does the step (a tap, or typing into a field) and moves on.
//   [SURFACE=web] BIZ=hotels|minimarts OUT=<dir> node capture.cjs <lesson id ...>   (lessons in ./lessons/<KEY>/<id>.cjs; the till
//   needs ../till-shots/serve.cjs, the web app ../web-shots/README.md)
// Each business type has its own lessons, recordings and videos (biz.cjs). Writes <OUT>/<BIZ>/<id>/NN.png (1280 x 800 at
// DPR 2) and <OUT>/<BIZ>/<id>/lesson.json:
//   { id, series, n, title, next, steps: [{ file, say, box: {x,y,w,h} | null, act: 'tap'|'type'|'show', value? }] }
// A lesson is { id, series, n, title, next?, segments: [{ scenario, extra?, setup?(p), steps: [Step] }] } where a Step is
//   { say, at?(p) -> Locator, act?: 'tap'|'type'|'show' (default tap when at is given, else show), value?, then?(p), hold?,
//     part?: [top, bottom] (fractions of the target's height: the spotlight on one section of it) }.
// A segment starts a fresh till with its own scenario (mock.js), so a lesson can move from one state to another
// (a shift open, then closed and awaiting the manager). A segment with { sheet: <file> } shows that spreadsheet instead, as
// it looks open in a spreadsheet program (spreadsheet.cjs): an import lesson walks through the file's columns before it
// uploads it.
const { chromium } = require('playwright-core');
const path = require('path'); const fs = require('fs');
const openTill = require('../till-shots/open.cjs');
const openWeb = require('../web-shots/open-web.cjs');
const { openSheet } = require('./spreadsheet.cjs');
const exe = process.env.CHROME || path.join(process.env.LOCALAPPDATA, 'ms-playwright', 'chromium-1248', 'chrome-win64', 'chrome.exe');
const { BIZ, B, SURFACE, KEY } = require('./biz.cjs');
const OUT = process.env.OUT && path.join(path.resolve(process.env.OUT), KEY); if (!OUT) { console.error('OUT=<dir> needed'); process.exit(1); }

async function record(b, lesson) {
  const dir = path.join(OUT, lesson.id); fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true });
  const steps = []; const errors = [];
  for (const seg of lesson.segments) {
    // SURFACE=web: the web app at seg.path (default the dashboard), signed in unless seg.signedIn === false.
    const unknown = new Set();
    const p = seg.sheet ? await openSheet(b, seg.sheet, { dpr: 2 })
      : SURFACE === 'web'
      ? await openWeb(b, { biz: BIZ, path: seg.path || '/dashboard', signedIn: seg.signedIn !== false, scenario: seg.scenario || {}, dpr: 2, errors, unknown })
      : await openTill(b, { scenario: seg.scenario || {}, extra: seg.extra ?? B.extra, at: seg.at || null, dpr: 2, errors });   // seg.at: the till's clock, fixed
    if (seg.setup) await seg.setup(p);
    for (const s of seg.steps) {
      await p.waitForTimeout(s.wait ?? 450);
      const loc = s.at ? s.at(p).first() : null;
      if (loc) {
        try { await loc.waitFor({ state: 'visible', timeout: 8000 }); }
        catch (e) {   // say which step, and keep what the screen showed, so the lesson can be fixed
          await p.screenshot({ path: path.join(dir, '_failed.png') });
          throw new Error(`step ${steps.length + 1} ("${s.say.slice(0, 50)}…"): its target never showed; see _failed.png`);
        }
      }
      if (loc) { await loc.scrollIntoViewIfNeeded(); await p.waitForTimeout(250); }   // a target below the fold: bring it up first
      let bb = loc ? await loc.boundingBox() : null;
      // part: [top, bottom] as fractions of the target's height, to light one section of a slip drawn as one block.
      if (bb && s.part) bb = { x: bb.x, y: bb.y + bb.height * s.part[0], width: bb.width, height: bb.height * (s.part[1] - s.part[0]) };
      const file = `${String(steps.length).padStart(2, '0')}.png`;
      await p.screenshot({ path: path.join(dir, file) });
      const act = s.act || (loc ? 'tap' : 'show');
      steps.push({ file, say: s.say, act, value: s.value ?? null, hold: s.hold ?? null,
        box: bb ? { x: Math.round(bb.x), y: Math.round(bb.y), w: Math.round(bb.width), h: Math.round(bb.height) } : null });
      if (act === 'tap') await loc.click();
      if (act === 'type') { await loc.click(); await loc.fill(''); await loc.pressSequentially(String(s.value), { delay: 20 }); }
      if (s.then) await s.then(p);
    }
    if (unknown.size) errors.push('no demo route: ' + [...unknown].join(', '));
    await (seg.sheet || SURFACE === 'web' ? p.context().close() : p.close());
  }
  const { segments, ...meta } = lesson;
  fs.writeFileSync(path.join(dir, 'lesson.json'), JSON.stringify({ ...meta, steps }, null, 1));
  return { steps: steps.length, errors: errors.filter((e) => !/404|ERR_NAME_NOT_RESOLVED|ERR_CONNECTION_REFUSED|WebSocket/.test(e)) };
}

(async () => {
  const ids = process.argv.slice(2);
  const b = await chromium.launch({ executablePath: exe });
  for (const id of ids) {
    const lesson = require(path.join(__dirname, 'lessons', KEY, id + '.cjs'));
    try { const r = await record(b, lesson); console.log(id, `${r.steps} steps`, r.errors.length ? r.errors.slice(0, 3).join(' | ') : ''); }
    catch (e) { console.log(id, 'FAILED', e.message.split('\n')[0]); }
  }
  await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
