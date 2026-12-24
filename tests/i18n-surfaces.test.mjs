// Multilingual — the POS's language never reaches the back office (docs/SCOPE-MULTILINGUAL.md §5.2).
//
// Owner, 2026-12-23: Arabic tapped on the web POS turned the owner dashboard right to left — its English words mirrored
// (".No sales yet today", "left 1-", "day trend-7", the sidebar on the right) — and the sidebar's toggle offered
// "English", i.e. the dashboard itself had gone Arabic. Two causes, both fixed at the root:
//
//   1. The one provider (packages/ui/src/i18n.tsx) set <html lang dir> for ANY surface, and never undid it: the
//      back office (not translated until phase 4) was mirrored whenever its language read Arabic, and the page stayed
//      right to left after the POS's tree went.
//   2. The POS and the dashboard kept their choices under the SAME keys (zaptill.lang.<id>): the owner selling with
//      Open POS has one id on both, so their POS tap became their dashboard's language.
//
// Now: a provider never touches the page; only a POS screen does (usePageLanguage), and it puts the page back to
// English, left to right, when it goes. Choices are kept per surface (zaptill.lang.pos.* / zaptill.lang.office.*).
//
//   node tests/i18n-surfaces.test.mjs
//
// MUTATIONS TO CONFIRM BITE (by hand, 2026-12-23):
//   - the old provider effect (root.dir = translator.dir inside I18nProvider) put back  → "the provider never touches the page" fails
//   - usePageLanguage's clean-up dropped                                              → "a POS screen puts the page back" fails
//   - languageStorageKey without the surface                                         → "the POS and the back office keep their own choices" fails
//   - DashboardLanguages calling usePageLanguage / desktop including 'manager'        → "only a translated page does" fails
//   - a dashboard page calling usePageLanguage without its tests/i18n-office entry    → "only a translated page does" fails
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');

let pass = 0, fail = 0;
const ok = (n, fn) => { try { fn(); console.log(`PASS  ${n}`); pass++; } catch (e) { console.log(`FAIL  ${n}  ${e?.message ?? e}`); fail++; } };

/** The text of `export function <name>` up to the next top-level export (one function's body, near enough). */
function fnBody(src, name) {
  const at = src.indexOf(`export function ${name}`);
  assert.ok(at >= 0, `${name} not found`);
  const next = src.indexOf('\nexport ', at + 1);
  return src.slice(at, next < 0 ? undefined : next);
}
/** Every .ts/.tsx under a folder (no node_modules). */
function sources(dir) {
  const out = [];
  const walk = (d) => {
    for (const e of fs.readdirSync(path.join(ROOT, d), { withFileTypes: true })) {
      const p = `${d}/${e.name}`;
      if (e.isDirectory()) { if (e.name !== 'node_modules') walk(p); }
      else if (/\.tsx?$/.test(e.name)) out.push(p);
    }
  };
  walk(dir);
  return out;
}

const UI = 'packages/ui/src/i18n.tsx';
const ui = read(UI);
const lp = read('apps/dashboard/src/context/LanguageProviders.tsx');

console.log('\nThe page follows a POS screen only\n');

ok('the provider never touches the page (<html lang dir>)', () => {
  const provider = fnBody(ui, 'I18nProvider');
  assert.doesNotMatch(provider, /documentElement|\.dir\s*=|\.lang\s*=/, 'I18nProvider sets <html lang dir> — every surface (the back office too) would mirror');
});

ok('a translated screen turns the page to its language and puts the page back to English, left to right, when the last one goes', () => {
  const hook = fnBody(ui, 'usePageLanguage');
  assert.match(hook, /export function usePageLanguage\(on = true\): void/);
  assert.match(hook, /if \(!on\) return;/);
  // Phase 4: a stack of claims — a translated tab inside a translated page, or a dialog over it, can go in any order.
  assert.match(hook, /pageClaims\.push\(claim\);\s*applyPage\(\);/);
  assert.match(hook, /return \(\) => \{\s*const at = pageClaims\.findIndex\(\(c\) => c\.id === claim\.id\);\s*if \(at >= 0\) pageClaims\.splice\(at, 1\);\s*applyPage\(\);\s*\};/,
    'no clean-up: the page stays right to left after the screen');
  assert.match(hook, /root\.lang = top \? top\.lang : BASE_LANGUAGE;\s*root\.dir = top \? top\.dir : 'ltr';/, 'with no translated screen left: English, left to right');
});

ok('nothing else in the apps sets the page\'s direction or language', () => {
  const offenders = [];
  for (const dir of ['packages/ui/src', 'apps/dashboard/src', 'apps/desktop/src/renderer']) {
    for (const f of sources(dir)) {
      const s = read(f);
      const body = f === UI ? s.replace(fnBody(s, 'usePageLanguage'), '') : s;
      if (/documentElement\.(dir|lang)\s*=|documentElement\.setAttribute\(\s*['"](dir|lang)['"]|\broot\.(dir|lang)\s*=/.test(body)) offenders.push(f);
    }
  }
  assert.deepEqual(offenders, [], 'only usePageLanguage may set <html lang dir>');
});

console.log('\nThe back office mirrors only where its words are moved (phase 4)\n');

// The back-office screens whose words are moved (tests/i18n-office/<area>.mjs): only these may turn the page.
const TRANSLATED_OFFICE = new Set();
for (const area of ['daily', 'reports', 'catalogue', 'people', 'settings', 'setup']) {
  const { SCREENS } = await import(`./i18n-office/${area}.mjs`);
  for (const f of Object.keys(SCREENS)) TRANSLATED_OFFICE.add(f);
}

ok('the web: every /pos screen turns the page; in the dashboard only a translated page does', () => {
  const pos = fnBody(lp, 'PosLanguages');
  assert.match(pos, /<I18nProvider surface="pos" [^>]*><PosPage>\{children\}<\/PosPage><\/I18nProvider>/);
  assert.match(lp, /function PosPage\(\{ children \}: \{ children: ReactNode \}\) \{\s*usePageLanguage\(\);/);
  const office = fnBody(lp, 'DashboardLanguages');
  assert.match(office, /<I18nProvider surface="office" /);
  assert.doesNotMatch(office, /usePageLanguage|PosPage/, 'the provider must not mirror every page — each translated page does');
  const app = read('apps/dashboard/src/App.tsx');
  assert.match(app, /<Route path="\/pos\/\*" element=\{[\s\S]*?<PosLanguages>[\s\S]*?<\/PosLanguages>/);
  for (const f of sources('apps/dashboard/src')) {
    if (f.endsWith('context/LanguageProviders.tsx') || f.startsWith('apps/dashboard/src/pages/pos/')) continue;
    if (/usePageLanguage\(/.test(read(f))) assert.ok(TRANSLATED_OFFICE.has(f), `${f}: turns the page but is not a translated screen (tests/i18n-office/)`);
  }
});

ok('the desktop: the PIN pad and the POS turn the page; a manager page only once translated; tech never', () => {
  const app = read('apps/desktop/src/renderer/App.tsx');
  assert.match(app, /usePageLanguage\(state === 'pin' \|\| state === 'pos'\);/);
  assert.doesNotMatch(app, /usePageLanguage\([^)]*(manager|tech)/);
  const tl = read('apps/desktop/src/renderer/components/TillLanguages.tsx');
  assert.match(tl, /<I18nProvider surface="pos" /);
  assert.match(tl, /export function OfficeLanguages\(/);
  assert.match(app, /<OfficeLanguages person=\{staff\.staff\?\.id \?\? null\}>\s*<ManagerPage/, 'the manager screens keep their own language');
  assert.doesNotMatch(read('apps/desktop/src/renderer/pages/TechPage.tsx'), /usePageLanguage/, 'the tech screens stay English');
  for (const f of sources('apps/desktop/src/renderer')) {
    if (f.endsWith('/App.tsx')) continue;
    if (/usePageLanguage\(/.test(read(f))) assert.ok(TRANSLATED_OFFICE.has(f), `${f}: turns the page but is not a translated screen (tests/i18n-office/)`);
  }
});

console.log('\nThe POS and the back office keep their own choices\n');

ok('the POS and the back office keep their own choices on the device (the same id signs in to both)', () => {
  assert.match(ui, /export type LanguageSurface = 'pos' \| 'office';/);
  assert.match(ui, /export function languageStorageKey\(surface: LanguageSurface, person: string \| null \| undefined\): string \{\s*return `zaptill\.lang\.\$\{surface\}\.\$\{person \? String\(person\) : 'device'\}`;/);
  const provider = fnBody(ui, 'I18nProvider');
  assert.match(provider, /surface: LanguageSurface;/, 'the surface is said, never guessed from a missing person');
  assert.match(provider, /const onPos = surface === 'pos';/);
  assert.match(provider, /readChoice\('office', who\)/);
  assert.match(provider, /if \(who\) writeChoice\(surface, who, chosen\);/);
  assert.match(provider, /if \(onPos\) writeChoice\('pos', null, chosen\);/);
  assert.match(ui, /const readPosChoice = \(person: string \| null\): string \| null => readChoice\('pos', person\);/);
  // Every provider in the apps says its surface.
  for (const f of [...sources('apps/dashboard/src'), ...sources('apps/desktop/src/renderer')]) {
    for (const m of read(f).matchAll(/<I18nProvider\b[^>]*>/g)) assert.match(m[0], /surface="(pos|office)"/, `${f}: ${m[0]}`);
  }
});

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
