/**
 * training-videos.test.mjs — "Training videos" in Help: the public video library on the website, opened from the desktop
 * POS's Help (system browser), the web's /help (dashboard, web POS, Android owner app) in a new tab, for the business's
 * type.
 *
 *   node test/training-videos.test.mjs
 *
 * RUNS the real packages/core/src/trainingVideos.ts (bundled with esbuild: it imports ./businessTerms without an
 * extension, which type-stripping cannot resolve); pins every Help surface to it.
 * MUTATIONS TO CONFIRM BITE: the base URL changed → "one base URL" fails; petrol mapped to restaurants or parking to a
 * series → the mapping check fails; the desktop Help linking the web series (or no link) → its pin fails; rel without
 * noopener → the web pin fails; the main process's window-open handler no longer calling shell.openExternal → its pin
 * fails; Android turning on multiple windows or allowing the website's host inside the app → the Android pin fails.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const DESKTOP = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ROOT = path.resolve(DESKTOP, '..', '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8').replace(/\r\n/g, '\n');
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) { pass++; console.log(`  ok   ${name}`); } else { fail++; console.log(`  FAIL ${name}`); } };

const out = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'zaptill-training-')), 'trainingVideos.mjs');
createRequire(import.meta.url)('esbuild').buildSync({ entryPoints: [path.join(ROOT, 'packages/core/src/trainingVideos.ts')], bundle: true,
  format: 'esm', outfile: out, logLevel: 'silent' });
const T = await import(pathToFileURL(out).href);

// ── The shared rule ──
const BASE = 'https://www.zaptill.co.ke/learn';
ok('one base URL, on the website\'s www address', T.TRAINING_VIDEOS_BASE_URL === BASE);
ok('the source says where the library is until www is live', /zaptill\.pages\.dev\/learn/.test(read('packages/core/src/trainingVideos.ts')));
ok('the words: "Training videos" and its line', T.TRAINING_VIDEOS_TITLE === 'Training videos' && T.TRAINING_VIDEOS_BLURB === 'Short videos for every task, step by step.');

const expected = {
  restaurant: 'restaurants', cafe: 'restaurants', Café: null,               // "Café" is not a known type → other → home
  retail: 'minimarts', minimart: 'minimarts', 'Petrol Station': 'minimarts', petrol_station: 'minimarts',
  parking: null, other: null, bar: null, '': null,
};
for (const [type, series] of Object.entries(expected)) {
  ok(`"${type}" → ${series ?? 'the library home'}`, T.trainingSeriesFor(type) === series);
}
ok('not known yet (null) → the library home', T.trainingSeriesFor(null) === null && T.trainingVideosUrl('web', undefined) === `${BASE}/`);
ok('the four series: desktop and web × restaurants and minimarts',
  T.trainingVideosUrl('desktop', 'restaurant') === `${BASE}/desktop/restaurants/`
  && T.trainingVideosUrl('desktop', 'minimart') === `${BASE}/desktop/minimarts/`
  && T.trainingVideosUrl('web', 'cafe') === `${BASE}/web/restaurants/`
  && T.trainingVideosUrl('web', 'retail') === `${BASE}/web/minimarts/`);
ok('a type with no series opens the whole library, for either app',
  T.trainingVideosUrl('desktop', 'parking') === `${BASE}/` && T.trainingVideosUrl('web', 'other') === `${BASE}/`);

// ── Every Help surface links to it ──
const linkTo = (src, app) => new RegExp(`href=\\{trainingVideosUrl\\('${app}', businessType\\)\\} target="_blank" rel="noopener noreferrer" data-testid="help-training-videos"`).test(src);
const usesWords = (src) => src.includes('{TRAINING_VIDEOS_TITLE}') && src.includes('{TRAINING_VIDEOS_BLURB}')
  && src.includes("from '@zaptill/core/trainingVideos'");

const desktopHelp = read('apps/desktop/src/renderer/components/HelpScreen.tsx');
// Multilingual: the desktop Help says the title and blurb from the web Help's word list too (office.setup.help, checked below).
const saysVideoWords = (src) => src.includes("{w('videosTitle')}") && src.includes("{w('videosBlurb')}");
ok('desktop POS Help (PIN pad, POS, manager screens) links the DESKTOP series for its type', linkTo(desktopHelp, 'desktop') && (usesWords(desktopHelp) || saysVideoWords(desktopHelp)));
ok('desktop POS Help: the business type comes from the POS\'s own config', /posApi\.config\.get\(\)\.then\(\(c: any\) => setBusinessType\(c\?\.business_type/.test(desktopHelp));
ok('desktop: there is ONE Help screen, opened from App', (read('apps/desktop/src/renderer/App.tsx').match(/<HelpScreen /g) || []).length === 1);
const main = read('apps/desktop/src/main/index.ts');
ok('desktop: a link opening a new window goes to the system browser (shell.openExternal), never a POS window',
  /setWindowOpenHandler\(\(\{ url \}\) => \{\s*if \(\/\^https\?:\/i\.test\(url\)\) shell\.openExternal\(url\);\s*return \{ action: 'deny' \};/.test(main));

const webHelp = read('apps/dashboard/src/pages/HelpPage.tsx');
// Multilingual phase 4: the web Help page says the title and blurb from its word list (office.setup.help), whose English is
// trainingVideos.ts's word for word.
const helpWords = read('packages/core/src/words/office/setup/help.ts');
const tvCore = read('packages/core/src/trainingVideos.ts');
const sameEnglish = (key, constName) => {
  const en = (helpWords.match(new RegExp(`^  ${key}: '([^']*)',$`, 'm')) || [])[1];
  const core = (tvCore.match(new RegExp(`export const ${constName} = '([^']*)'`)) || [])[1];
  return !!en && en === core;
};
const webUsesWords = saysVideoWords(webHelp)
  && sameEnglish('videosTitle', 'TRAINING_VIDEOS_TITLE') && sameEnglish('videosBlurb', 'TRAINING_VIDEOS_BLURB');
ok('desktop Help\'s video words are trainingVideos.ts\'s English word for word', !saysVideoWords(desktopHelp)
  || (sameEnglish('videosTitle', 'TRAINING_VIDEOS_TITLE') && sameEnglish('videosBlurb', 'TRAINING_VIDEOS_BLURB')));
ok('web Help (/help) links the WEB series for its type, in a new tab', linkTo(webHelp, 'web') && (usesWords(webHelp) || webUsesWords));
ok('the web dashboard\'s sidebar and phone menu open /help',
  read('apps/dashboard/src/components/DashboardLayout.tsx').includes('<NavLink to="/help"')
  && read('apps/dashboard/src/components/MobileShell.tsx').includes("goMore('/help')"));
const cashier = read('apps/dashboard/src/pages/pos/CashierScreen.tsx');
ok('the web POS\'s Help opens the same /help page', (cashier.match(/window\.open\('\/help', '_blank', 'noopener'\)/g) || []).length >= 2);

// ── Android: the dashboard runs inside Capacitor; a link off the app's address opens in the phone's browser ──
const cap = read('apps/android/capacitor.config.ts');
const activity = read('apps/android/android/app/src/main/java/com/zaptill/app/MainActivity.java');
ok('Android: the website is not allowed inside the app (Capacitor hands it to the browser)', !/allowNavigation/.test(cap) && !/zaptill\.co\.ke|pages\.dev/.test(cap));
ok('Android: no second WebView windows (target _blank stays a navigation Capacitor sends outside)', !/setSupportMultipleWindows\(\s*true/.test(activity));

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
