/**
 * mobile-swipe-tabs.test.mjs — the owner/manager phone can swipe left/right between the three primary tabs.
 *
 * Owner, 2026-12-18: "when i swipe left [or] right can the application navigate through the menu items?" — option 1:
 * swipe flips Home → Reports → Menu (and back). An enhancement; the bottom tabs still tap. "More" is a sheet, not a page,
 * so it is NOT in the pager. Must not fight native scrolling: swipe stands down when the gesture starts in a sideways
 * scroller (report tables, the analytics chart, the category chips), and never preventDefault's (vertical scroll intact).
 *
 * Pure source assertions (no render harness), like android-owner-phone-boot / session-durable-24h.
 *
 * MUTATION CHECK (by hand 2026-12-18): drop the onTouchEnd navigate → "navigates on a horizontal flick" fails; remove the
 * scroller guard → "stands down inside a horizontal scroller" fails; remove the clamp → "clamps at the ends" fails.
 */
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const shell = fs.readFileSync(path.join(ROOT, 'apps/dashboard/src/components/MobileShell.tsx'), 'utf8');

let pass = 0, fail = 0;
function check(name, fn) {
  try { fn(); console.log(`PASS  ${name}`); pass++; }
  catch (e) { console.log(`FAIL  ${name}\n      ${e.message}`); fail++; }
}

check('the pager is the three primary tabs, in order (More is excluded)', () => {
  assert.match(shell, /const TAB_PATHS = \['\/dashboard', '\/dashboard\/reports', '\/dashboard\/products'\] as const;/,
    'TAB_PATHS must be Home, Reports, Menu in that order');
});

check('the page area wires touch handlers for the swipe', () => {
  assert.match(shell, /<main[^>]*onTouchStart=\{onTouchStart\}[^>]*onTouchEnd=\{onTouchEnd\}/s,
    'the <main> content area must carry onTouchStart + onTouchEnd');
});

check('a horizontal flick navigates to the adjacent tab', () => {
  assert.match(shell, /const next = tabIndex \+ \(dx < 0 \? 1 : -1\);/, 'swipe left → next tab, right → previous');
  assert.match(shell, /navigate\(TAB_PATHS\[next\]\);/, 'it must navigate to the adjacent tab path');
});

check('it only fires on a real horizontal flick (far, sideways, quick)', () => {
  assert.match(shell, /Math\.abs\(dx\) < 60/, 'needs a minimum horizontal distance');
  assert.match(shell, /Math\.abs\(dx\) < Math\.abs\(dy\) \* 1\.5/, 'must be dominantly horizontal, not a vertical scroll');
  assert.match(shell, /Date\.now\(\) - s\.t > 700/, 'must be a flick, not a slow drag');
});

check('it stands down inside a horizontal scroller (no fighting tables/charts/chips)', () => {
  assert.match(shell, /function startsInHorizontalScroller\(/, 'the scroller guard must exist');
  assert.match(shell, /ox === 'auto' \|\| ox === 'scroll'/, 'it must check overflow-x is scrollable');
  assert.match(shell, /if \(!s \|\| s\.skip \|\| tabIndex < 0\) return;/, 'onTouchEnd must bail when the gesture started in a scroller');
});

check('it clamps at the ends (no wrap) and is inert on non-tab pages', () => {
  assert.match(shell, /if \(next < 0 \|\| next >= TAB_PATHS\.length\) return;/, 'must clamp at both ends');
  assert.match(shell, /const tabIndex = onHome \? 0 : onReports \? 1 : onMenu \? 2 : -1;/, 'off-tab pages are tabIndex -1 (inert)');
});

check('it never preventDefaults (native scroll stays intact)', () => {
  assert.doesNotMatch(shell, /preventDefault\(\)/, 'the swipe must not call preventDefault anywhere');
});

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
