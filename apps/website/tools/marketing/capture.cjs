// Records extra footage for the marketing videos on the REAL desktop POS (demo data, ../till-shots), the same way the
// training lessons are recorded (../training/capture.cjs): per step, the screen as it stands, the box round what the step
// points at, and the words; then it does the step. Used for the business types the training library does not cover yet
// (the petrol station: EXTRA petrol.js, "Kifaru Fuel & Mart").
//   node capture.cjs <set> <lesson id ...>     lessons in ./lessons/<set>/<id>.cjs; needs ../till-shots/serve.cjs on :5180
// Writes ../video/states/marketing/src/<set>/<id>/NN.png (1280 x 800 at DPR 2) and lesson.json, where render.cjs finds it
// as the recording "<set>/<id>".
const { chromium } = require('playwright-core');
const path = require('path'); const fs = require('fs');
const openTill = require('../till-shots/open.cjs');
const exe = process.env.CHROME || path.join(process.env.LOCALAPPDATA, 'ms-playwright', 'chromium-1248', 'chrome-win64', 'chrome.exe');
const OUT = path.resolve(__dirname, '../video/states/marketing/src');

async function record(b, set, lesson) {
  const dir = path.join(OUT, set, lesson.id); fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true });
  const steps = []; const errors = [];
  for (const seg of lesson.segments) {
    const p = await openTill(b, { scenario: seg.scenario || {}, extra: seg.extra ?? lesson.extra, at: seg.at || null, dpr: 2, errors });
    if (seg.setup) await seg.setup(p);
    for (const s of seg.steps) {
      await p.waitForTimeout(s.wait ?? 450);
      const loc = s.at ? s.at(p).first() : null;
      if (loc) {
        try { await loc.waitFor({ state: 'visible', timeout: 8000 }); }
        catch (e) { await p.screenshot({ path: path.join(dir, '_failed.png') }); throw new Error(`step ${steps.length + 1} ("${s.say.slice(0, 50)}…"): its target never showed; see _failed.png`); }
        await loc.scrollIntoViewIfNeeded(); await p.waitForTimeout(250);
      }
      const bb = loc ? await loc.boundingBox() : null;
      const file = `${String(steps.length).padStart(2, '0')}.png`;
      await p.screenshot({ path: path.join(dir, file) });
      const act = s.act || (loc ? 'tap' : 'show');
      steps.push({ file, say: s.say, act, value: s.value ?? null, hold: null,
        box: bb ? { x: Math.round(bb.x), y: Math.round(bb.y), w: Math.round(bb.width), h: Math.round(bb.height) } : null });
      if (act === 'tap') await loc.click();
      if (act === 'type') { await loc.click(); await loc.fill(''); await loc.pressSequentially(String(s.value), { delay: 20 }); }
      if (s.then) await s.then(p);
    }
    await p.close();
  }
  const { segments, ...meta } = lesson;
  fs.writeFileSync(path.join(dir, 'lesson.json'), JSON.stringify({ ...meta, steps }, null, 1));
  return { steps: steps.length, errors: errors.filter((e) => !/404|ERR_NAME_NOT_RESOLVED|ERR_CONNECTION_REFUSED|WebSocket/.test(e)) };
}

(async () => {
  const [set, ...ids] = process.argv.slice(2);
  const b = await chromium.launch({ executablePath: exe });
  for (const id of ids) {
    const lesson = require(path.join(__dirname, 'lessons', set, id + '.cjs'));
    try { const r = await record(b, set, lesson); console.log(id, `${r.steps} steps`, r.errors.length ? r.errors.slice(0, 3).join(' | ') : ''); }
    catch (e) { console.log(id, 'FAILED', e.message.split('\n')[0]); }
  }
  await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
