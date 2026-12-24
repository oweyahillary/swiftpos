// Multilingual — phase 4, the back office in the user's language (docs/SCOPE-MULTILINGUAL.md §5.4).
//
// Owner, 2026-12-24: "build phase 4, translate the back office". The web dashboard (and the owner phone app, which mounts
// it) and the desktop manager screens read their words from word lists under packages/core/src/words/office/ — the
// chrome and the common words (nav.ts, common.ts), then one folder per area (daily, reports, catalogue, people,
// settings). Arabic and Kiswahili sit in messages/office/<area>.{ar,sw}.ts, typed by the area's keys.
//
// This suite pins:
//   1. every office word list is registered in its area's index, under its area's namespace, once,
//   2. the other languages carry every word: Arabic plurals have all six forms, Kiswahili one/other, and no
//      translation uses a placeholder English does not fill,
//   3. the chrome reads its words on both back offices (web sidebar, owner phone, desktop manager sidebar) and every
//      menu label has a word (nothing stays English in the menu),
//   4. the desktop nav is translated by KEY (localiseNav) — runs the real rules,
//   5. each moved screen (tests/i18n-office/<area>.mjs) reads its lists, shows no English, and a page turns the page
//      to the language (usePageLanguage) — so Arabic mirrors only translated pages.
//
//   node tests/i18n-office.test.mjs
//
// MUTATIONS TO CONFIRM BITE (by hand, 2026-12-24):
//   - OFFICE_NAV_WORDS key dropped from base.ar.ts                     → tsc refuses; "every word in every language" fails
//   - a 'label:' added to DashboardLayout NAV with no nav word         → "every menu label has a word" fails
//   - {w('help')} in DashboardLayout put back to Help                   → "the chrome shows no English" fails
//   - localiseNav's TAB_WORD entry for 'zreport' removed                → "the desktop nav is translated by key" fails
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { loadCore, loadTs } from './lib-core.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');

let pass = 0, fail = 0;
const ok = async (n, fn) => { try { await fn(); console.log(`PASS  ${n}`); pass++; } catch (e) { console.log(`FAIL  ${n}  ${e?.message ?? e}`); fail++; } };

const AREAS = ['daily', 'reports', 'catalogue', 'people', 'settings', 'setup'];
const WORDS_DIR = 'packages/core/src/words/office';
const placeholders = (entry) => {
  const forms = typeof entry === 'string' ? [entry] : Object.values(entry ?? {});
  return [...new Set(forms.flatMap((f) => [...String(f).matchAll(/\{(\w+)\}/g)].map((m) => m[1])))];
};

/** Lines of find-screen-text.cjs for these files: { file, line, text }. */
function englishLeft(files) {
  if (!files.length) return [];
  const out = execFileSync(process.execPath, [path.join(ROOT, 'scripts/i18n/find-screen-text.cjs'), ...files.map((f) => path.join(ROOT, f))],
    { encoding: 'utf8', cwd: ROOT, maxBuffer: 64 * 1024 * 1024 });
  const rows = [];
  for (const l of out.split('\n')) {
    const m = l.match(/^(.*?):(\d+)\s+\[[^\]]+\]\s+([\s\S]*)$/);
    if (m) rows.push({ file: path.relative(ROOT, m[1]).replace(/\\/g, '/'), line: Number(m[2]), text: m[3].trim() });
  }
  return rows;
}
const isClassOrCode = (t) => /^[a-z0-9:/\[\].%#()!_,+*>=&-]+( [a-z0-9:/\[\].%#()!_,+*>=&-]+)*$/.test(t)   // CSS classes, ids, keys
  || /^\s*\[data-/.test(t) || /^(rgb|var|rgba|hsl)\(/.test(t) || /^\d/.test(t) || t.includes('${') || /^[·•—–\-|/:,.()+×%]+$/.test(t);

// ── 1. Registration ────────────────────────────────────────────────────────────────────────────────────────────────
await ok('every office word list is registered in its area, under its area\'s namespace, once', async () => {
  const { OFFICE_AREAS, OFFICE_WORD_SETS } = await loadCore('words/office/index.ts');
  for (const area of AREAS) {
    const dir = path.join(ROOT, WORDS_DIR, area);
    const index = read(`${WORDS_DIR}/${area}/index.ts`);
    for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.ts') && x !== 'index.ts')) {
      const src = read(`${WORDS_DIR}/${area}/${f}`);
      for (const m of src.matchAll(/export const (\w+) = defineWords\(\s*'([\w.]+)'/g)) {
        assert.ok(m[2].startsWith(`office.${area}.`), `${area}/${f}: ${m[1]} is '${m[2]}' — an ${area} list's namespace starts 'office.${area}.'`);
        assert.ok(new RegExp(`_SETS = \\[[^\\]]*\\b${m[1]}\\b`).test(index), `${m[1]} (${area}/${f}) is not in ${area}/index.ts`);
        assert.ok(OFFICE_AREAS[area].some((s) => s.ns === m[2]), `${m[2]} missing from the built ${area} sets`);
      }
    }
  }
  const ns = OFFICE_WORD_SETS.map((s) => s.ns);
  assert.equal(new Set(ns).size, ns.length, 'two office word lists share a namespace');
  const { ALL_WORD_SETS } = await loadCore('words/index.ts');
  assert.ok(!ns.some((n) => ALL_WORD_SETS.some((s) => s.ns === n)), 'an office list reuses a POS list\'s namespace');
});

// ── 2. Every word in every language ─────────────────────────────────────────────────────────────────────────────────
await ok('every word in every language; Arabic plurals six forms, Kiswahili one/other; placeholders only English\'s', async () => {
  const { OFFICE_WORD_SETS } = await loadCore('words/office/index.ts');
  const { AR_OFFICE } = await loadCore('messages/office/ar.ts');
  const { SW_OFFICE } = await loadCore('messages/office/sw.ts');
  const keys = new Set();
  for (const set of OFFICE_WORD_SETS) {
    for (const [k, en] of Object.entries(set.en)) {
      const key = `${set.ns}.${k}`;
      keys.add(key);
      for (const [code, cat] of [['ar', AR_OFFICE], ['sw', SW_OFFICE]]) {
        const tr = cat[key];
        assert.ok(tr !== undefined, `${code} ${key}: missing`);
        const forms = typeof tr === 'string' ? [tr] : Object.values(tr);
        for (const f of forms) assert.ok(String(f).trim(), `${code} ${key}: empty`);
        const extra = placeholders(tr).filter((p) => !placeholders(en).includes(p));
        assert.deepEqual(extra, [], `${code} ${key}: placeholder(s) English does not fill: ${extra}`);
        if (typeof en !== 'string') {
          assert.ok(typeof tr === 'object', `${code} ${key}: English is plural, the translation is not`);
          const need = code === 'ar' ? ['zero', 'one', 'two', 'few', 'many', 'other'] : ['one', 'other'];
          for (const f of need) assert.ok(typeof tr[f] === 'string', `${code} ${key}: lacks '${f}'`);
        }
      }
    }
  }
  for (const [code, cat] of [['ar', AR_OFFICE], ['sw', SW_OFFICE]]) {
    const unknown = Object.keys(cat).filter((k) => !keys.has(k));
    assert.deepEqual(unknown, [], `${code}: words for no English`);
  }
});

// ── 3. The chrome ───────────────────────────────────────────────────────────────────────────────────────────────────
const LAYOUT = 'apps/dashboard/src/components/DashboardLayout.tsx';
const SHELL = 'apps/dashboard/src/components/MobileShell.tsx';
const MANAGER = 'apps/desktop/src/renderer/pages/ManagerPage.tsx';

await ok('the chrome reads its words on both back offices, and the desktop manager has its own language toggle', () => {
  for (const f of [LAYOUT, SHELL, MANAGER]) assert.match(read(f), /useWords\(OFFICE_NAV_WORDS\)/, `${f}: does not read OFFICE_NAV_WORDS`);
  const m = read(MANAGER);
  assert.match(m, /<LanguageToggle testId="manager-language-toggle"/, 'the manager sidebar has no language toggle');
  assert.match(m, /localiseNav\(relabelCatalogue\(buildManagerNav\(/, 'the desktop nav is not localised');
  for (const f of [LAYOUT, SHELL]) assert.match(read(f), /navLabel\(/, `${f}: shows menu labels untranslated`);
});

await ok('every menu label has a word (nothing in the menu stays English)', async () => {
  const { NAV_LABEL_KEYS } = await loadCore('words/office/nav.ts');
  const labels = new Set();
  const layout = read(LAYOUT);
  for (const m of layout.matchAll(/label:\s*'([^']+)'/g)) labels.add(m[1]);
  for (const m of layout.matchAll(/'\/dashboard\/[\w/-]+':\s+'([^']+)'/g)) labels.add(m[1]);   // the food relabels
  const T = await loadCore('businessTerms.ts');
  for (const type of ['restaurant', 'cafe', 'retail', 'minimart', 'petrol', 'parking', 'hotel']) {
    const w = T.businessTerms(type);
    for (const v of [w.menus, w.catalogueGroup, w.stockGroup]) labels.add(v);
  }
  const missing = [...labels].filter((l) => !NAV_LABEL_KEYS[l]);
  assert.deepEqual(missing, [], `menu labels with no office.nav word: ${missing.join(', ')}`);
});

await ok('the chrome shows no English (web sidebar, owner phone, the desktop manager\'s sidebar and top bar)', () => {
  const NOT = new Set(['Menu', 'Stock', 'ZapTill', 'ZapTill v']);
  const shellStart = read(MANAGER).split('\n').findIndex((l) => l.startsWith('export default function ManagerPage')) + 1;
  const left = englishLeft([LAYOUT, SHELL, MANAGER])
    .filter((r) => r.file !== MANAGER || r.line >= shellStart)
    .filter((r) => r.text && !NOT.has(r.text) && !isClassOrCode(r.text))
    .map((r) => `${r.file}:${r.line} ${r.text.slice(0, 80)}`);
  assert.deepEqual(left, [], `English still in the chrome:\n  ${left.join('\n  ')}`);
});

// ── 4. The desktop nav, by key ──────────────────────────────────────────────────────────────────────────────────────
await ok('the desktop nav is translated by key (localiseNav runs the real rules)', async () => {
  const N = await loadTs('apps/desktop/src/renderer/lib/managerNav.ts');
  const all = {
    isRestaurant: true, canOverview: true, canOrders: true, canItems: true, canShifts: true, canMonthly: true, canCredit: true,
    canExpenses: true, canCloseDay: true, canCloseBranch: true, canMenu: true, canOffers: true, canSettings: true,
    canPrinting: true, canStaff: true, showStock: true, canWaste: true, online: true, canTransfer: true, canBranchStock: true,
    branchRequests: 2, canLabels: true, canAttendance: true, attendanceEnabled: true,
  };
  const say = (k, v) => `«${k}${v ? `:${v.count}` : ''}»`;
  const nav = N.localiseNav(N.relabelCatalogue(N.buildManagerNav(all), 'Menu'), say, 'القائمة', 2);
  for (const g of nav) {
    if (g.key === 'menu') assert.equal(g.label, 'القائمة');
    else assert.match(g.label, /^«\w+»$/, `group ${g.key} not translated: ${g.label}`);
    for (const t of g.tabs) {
      if (t.key === 'menu') assert.equal(t.label, 'القائمة');
      else if (t.key === 'branchstock') assert.equal(t.label, '«otherBranchesN:2»');
      else assert.match(t.label, /^«\w+»$/, `tab ${t.key} not translated: ${t.label}`);
    }
  }
  assert.ok(nav.some((g) => g.tabs.some((t) => t.key === 'zreport' && t.label === '«shiftReport»')));
  // The keys are the identity: groupOf still finds a page after the labels change.
  assert.equal(N.groupOf(nav, 'zreport')?.key, 'sales');
});

// ── 5. The moved screens ────────────────────────────────────────────────────────────────────────────────────────────
const REG = {};
const NOT_WORDS = new Set(['ZapTill', 'M-Pesa', 'KES', 'KRA', 'eTIMS', 'CSV', 'PDF', 'POS', 'SMS', 'Excel', 'WhatsApp']);
for (const area of AREAS) {
  const mod = await import(`./i18n-office/${area}.mjs`);
  for (const [f, spec] of Object.entries(mod.SCREENS)) {
    assert.ok(!REG[f], `${f} is listed in two areas`);
    REG[f] = { ...spec, area };
  }
  for (const w of mod.NOT_WORDS) NOT_WORDS.add(w);
}

await ok('each moved screen reads its word lists', () => {
  for (const [f, spec] of Object.entries(REG)) {
    assert.ok(fs.existsSync(path.join(ROOT, f)), `${f}: no such file`);
    const src = read(f);
    assert.match(src, /from '@zaptill\/ui\/i18n'/, `${f}: no useWords import`);
    for (const set of spec.sets) assert.match(src, new RegExp(`useWords\\(${set}\\)`), `${f}: does not read ${set}`);
  }
});

await ok('a moved PAGE turns the page to the language (usePageLanguage) — Arabic mirrors only translated pages', () => {
  for (const [f, spec] of Object.entries(REG)) {
    if (spec.page) assert.match(read(f), /usePageLanguage\(\)/, `${f}: a translated page that does not turn the page`);
  }
});

await ok('no English left showing on a moved screen', () => {
  const left = englishLeft(Object.keys(REG))
    .filter((r) => r.text && !NOT_WORDS.has(r.text) && !isClassOrCode(r.text))
    .map((r) => `${r.file}:${r.line} ${r.text.slice(0, 80)}`);
  assert.deepEqual(left, [], `English still on screen:\n  ${left.join('\n  ')}`);
});

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
