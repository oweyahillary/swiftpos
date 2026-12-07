// Where every training lesson lives: the menu area and item it teaches, in the order a person meets them. One table for
// each library (a surface and a business type), and the single source for the render (the chip and "Next lesson" burned
// in), the guide's sections, the video folders a person browses, the upload to R2 and the website's /learn pages.
//
// Areas follow the app the lesson is about:
// - web: the dashboard's left-hand menu, in its order and with its words (apps/dashboard DashboardLayout.tsx), the web POS
//   ("Open POS") as one area; "Getting started" first.
// - desktop: the POS's own screens: the selling screen, the table map, then the manager screen's left-hand menu.
// An item is null when an area has one place only: its lessons sit in the area itself.
//
//   node catalogue.cjs            check every library: each lesson file is placed exactly once, and nothing else
//   node catalogue.cjs --print    the libraries as a tree
//   node catalogue.cjs --ids <key> one library's lesson ids in watching order (queue.sh)
const fs = require('fs'); const path = require('path');

const DOCS = path.resolve(__dirname, '../../../../docs/training');

const TABLES = {
  'web/hotels': [
    ['Getting started', [[null, ['start-1-sign-in', 'start-3-sidebar', 'start-4-branch', 'start-5-search', 'start-6-light-dark', 'start-7-help']]]],
    ['Overview', [[null, ['start-2-cockpit']]]],
    ['Analytics', [[null, ['reports-1-analytics', 'reports-2-analytics-areas']]]],
    ['Watch list', [[null, ['reports-3-watch-list']]]],
    ['Attendance', [[null, ['staff-5-attendance', 'staff-6-fix-punch']]]],
    ['Web POS', [
      ['Your shift', ['pos-1-open-shift', 'pos-11-close-shift', 'pos-12-confirm-z']],
      ['Selling', ['pos-2-dine-in', 'pos-3-takeaway', 'pos-4-kitchen', 'pos-7-customer-discount']],
      ['Payments', ['pos-5-mpesa', 'pos-6-split']],
      ['Order history', ['pos-8-history']],
      ['Cash in the drawer', ['pos-9-cash-out', 'pos-10-expense']]]],
    ['Approvals', [[null, ['money-5-approvals']]]],
    ['Reservations', [[null, ['customers-7-reservation', 'customers-8-waitlist']]]],
    ['Menu', [
      ['Menus', ['catalogue-1-menus', 'catalogue-2-menu-hours']],
      ['Menu Sections', ['catalogue-3-sections']],
      ['Menu Items', ['catalogue-4-add-item', 'catalogue-5-price', 'catalogue-6-bulk-price', 'catalogue-7-photo', 'catalogue-8-extras',
        'catalogue-9-sizes', 'catalogue-10-branches', 'catalogue-11-upload']],
      ['Discounts', ['offers-1-discount', 'offers-2-promo-code']],
      ['Offers', ['offers-3-offer']],
      ['Set Meals', ['offers-4-set-meal']]]],
    ['Inventory', [
      ['Bar & Packaged Stock', ['stock-1-levels', 'stock-2-restock', 'stock-3-correct', 'stock-4-threshold', 'stock-5-history']],
      ['Ingredients', ['stock-6-ingredients', 'stock-7-add-ingredient', 'stock-8-adjust-ingredient']],
      ['Suppliers', ['stock-9-supplier', 'stock-10-bill', 'stock-11-pay']],
      ['Purchase Orders', ['stock-12-po', 'stock-13-receive']],
      ['Transfers', ['stock-14-transfer', 'stock-15-receive-transfer']],
      ['Other branches', ['stock-16-ask', 'stock-17-answer']],
      ['Stock Counts', ['stock-18-count', 'stock-19-post-count']],
      ['Wastage', ['stock-20-wastage']],
      ['Expiry', ['stock-21-expiry', 'stock-22-batch']]]],
    ['Finance', [
      ['Orders', ['money-1-orders', 'money-2-refund', 'money-3-void']],
      ['Expenses', ['money-4-expenses']],
      ['Reports', ['reports-4-dsr', 'reports-5-monthly-pack', 'reports-6-item-mix', 'reports-7-menu-matrix', 'reports-8-food-cost',
        'reports-9-voids-refunds', 'reports-10-mpesa', 'reports-11-tax', 'reports-12-staff', 'reports-13-stock-exports']],
      ['Shift Reports', ['reports-14-shift-reports']],
      ['Table Turnover', ['reports-15-table-turnover']],
      ['Open Drawers', ['reports-16-open-drawers']],
      ['POS & Days', ['reports-17-pos-days']]]],
    ['Customers', [
      ['Customers', ['customers-1-list', 'customers-2-new']],
      ['Credit Accounts', ['customers-3-credit', 'customers-4-give-credit', 'customers-5-repayment', 'customers-6-confirm']]]],
    ['Settings', [
      ['Users and access', ['staff-1-add', 'staff-2-roles', 'staff-3-new-role', 'staff-4-sign-in']],
      ['Devices and printers', ['devices-1-terminals', 'devices-2-approve', 'devices-3-printers', 'devices-4-stations', 'devices-5-kds']],
      ['Business', ['settings-1-profile', 'settings-2-branding', 'settings-3-branches', 'settings-4-payments', 'settings-5-voids',
        'settings-6-pos-options', 'settings-7-loss', 'settings-8-credit', 'settings-9-tables', 'settings-10-mpesa', 'settings-11-kra',
        'settings-12-webhooks']]]],
  ],

  'web/minimarts': [
    ['Getting started', [[null, ['start-1-sign-in', 'start-3-sidebar', 'start-4-branch', 'start-5-search', 'start-6-light-dark', 'start-7-help']]]],
    ['Overview', [[null, ['start-2-cockpit']]]],
    ['Analytics', [[null, ['reports-1-analytics', 'reports-2-analytics-areas']]]],
    ['Watch list', [[null, ['reports-3-watch-list']]]],
    ['Attendance', [[null, ['staff-5-attendance', 'staff-6-fix-punch']]]],
    ['Web POS', [
      ['Your shift', ['pos-1-open-shift', 'pos-11-close-shift', 'pos-12-confirm-z']],
      ['Selling', ['pos-2-scan-sale', 'pos-3-weighed', 'pos-4-hold', 'pos-7-customer-discount']],
      ['Payments', ['pos-5-mpesa', 'pos-6-split']],
      ['Order history', ['pos-8-history']],
      ['Cash in the drawer', ['pos-9-cash-out', 'pos-10-expense']]]],
    ['Approvals', [[null, ['money-5-approvals']]]],
    ['Catalogue', [
      ['Departments', ['catalogue-1-departments']],
      ['Categories', ['catalogue-2-categories']],
      ['Products', ['catalogue-3-add-product', 'catalogue-4-price', 'catalogue-5-bulk-price', 'catalogue-6-photo', 'catalogue-7-weight',
        'catalogue-8-barcodes', 'catalogue-10-branches', 'catalogue-11-upload']],
      ['Print labels', ['catalogue-9-labels']],
      ['Discounts', ['offers-1-discount', 'offers-2-promo-code']],
      ['Offers', ['offers-3-offer']]]],
    ['Stock', [
      ['Inventory', ['stock-1-levels', 'stock-2-restock', 'stock-3-correct', 'stock-4-threshold', 'stock-5-history']],
      ['Suppliers', ['stock-6-supplier', 'stock-7-bill', 'stock-8-pay']],
      ['Purchase Orders', ['stock-9-po', 'stock-10-receive']],
      ['Transfers', ['stock-11-transfer', 'stock-12-receive-transfer']],
      ['Other branches', ['stock-13-ask', 'stock-14-answer']],
      ['Stock Counts', ['stock-15-count', 'stock-16-post-count']],
      ['Wastage', ['stock-17-wastage']],
      ['Expiry', ['stock-18-expiry', 'stock-19-batch']]]],
    ['Finance', [
      ['Orders', ['money-1-orders', 'money-2-refund', 'money-3-void']],
      ['Expenses', ['money-4-expenses']],
      ['Reports', ['reports-4-dsr', 'reports-5-monthly-pack', 'reports-6-item-mix', 'reports-7-menu-matrix', 'reports-9-voids-refunds',
        'reports-10-mpesa', 'reports-11-tax', 'reports-12-staff', 'reports-13-stock-exports']],
      ['Shift Reports', ['reports-14-shift-reports']],
      ['Open Drawers', ['reports-16-open-drawers']],
      ['POS & Days', ['reports-17-pos-days']]]],
    ['Customers', [
      ['Customers', ['customers-1-list', 'customers-2-new']],
      ['Credit Accounts', ['customers-3-credit', 'customers-4-give-credit', 'customers-5-repayment', 'customers-6-confirm']]]],
    ['Settings', [
      ['Users and access', ['staff-1-add', 'staff-2-roles', 'staff-3-new-role', 'staff-4-sign-in']],
      ['Devices and printers', ['devices-1-terminals', 'devices-2-approve', 'devices-3-printers', 'devices-4-stations']],
      ['Business', ['settings-1-profile', 'settings-2-branding', 'settings-3-branches', 'settings-4-payments', 'settings-5-voids',
        'settings-6-pos-options', 'settings-7-loss', 'settings-8-credit', 'settings-9-scanner', 'settings-10-mpesa', 'settings-11-kra',
        'settings-12-webhooks', 'settings-13-scale']]]],
  ],

  'desktop/hotels': [
    ['Selling', [
      ['Your shift', ['cashier-1-open-shift', 'cashier-4-close-shift']],
      ['Making a sale', ['cashier-2-cash-sale', 'cashier-6-search', 'cashier-5-customer']],
      ['Payments', ['cashier-3-mpesa-split']],
      ['History', ['manager-2-void-refund', 'manager-5-reprint']],
      ['Discounts', ['manager-6-discount']]]],
    ['Tables', [[null, ['tables-1-send-kitchen', 'tables-2-hold-resume', 'tables-3-notes-courses', 'tables-4-bill-split', 'tables-5-transfer',
      'tables-6-delivery']]]],
    ['Overview', [[null, ['manager-7-overview', 'manager-1-confirm-shift']]]],
    ['Sales', [
      ['Orders', ['manager-8-orders']],
      ['Current shift', ['manager-9-current-shift']],
      ['Shift report', ['manager-4-shift-report']],
      ['Item Mix', ['manager-10-item-mix']],
      ['Monthly pack', ['manager-11-monthly-pack']],
      ['Credit sales', ['manager-12-credit-sales']]]],
    ['Expenses', [[null, ['manager-13-expense']]]],
    ['Stock', [['Wastage', ['manager-14-wastage']]]],
    ['Menu', [
      ['Items', ['menu-1-price', 'menu-2-details', 'menu-3-choices']],
      ['Import / export', ['menu-4-import']],
      ['Offers', ['manager-15-offers']]]],
    ['Close', [[null, ['manager-3-close-day']]]],
    ['Settings', [[null, ['manager-16-settings']]]],
    ['Branch server', [[null, ['server-1-join', 'server-2-every-pos', 'server-3-confirm', 'server-4-cash-out', 'server-5-close-branch']]]],
  ],

  'desktop/minimarts': [
    ['Selling', [
      ['Your shift', ['cashier-1-open-shift', 'cashier-4-close-shift']],
      ['Making a sale', ['cashier-2-scan-sale', 'cashier-6-search', 'cashier-5-customer']],
      ['Payments', ['cashier-3-mpesa-split']],
      ['History', ['manager-2-void-refund', 'manager-5-reprint']],
      ['Discounts', ['manager-6-discount']]]],
    ['Overview', [[null, ['manager-7-overview', 'manager-1-confirm-shift']]]],
    ['Sales', [
      ['Orders', ['manager-8-orders']],
      ['Current shift', ['manager-9-current-shift']],
      ['Shift report', ['manager-4-shift-report']],
      ['Monthly pack', ['manager-10-monthly-pack']],
      ['Credit sales', ['manager-11-credit-sales']]]],
    ['Expenses', [[null, ['manager-12-expense']]]],
    ['Stock', [
      ['Stock levels', ['manager-13-stock-levels']],
      ['Wastage', ['manager-14-wastage']],
      ['Transfers', ['manager-15-transfers']],
      ['Labels', ['manager-16-labels']]]],
    ['Products', [
      ['Products', ['products-1-price', 'products-2-details']],
      ['Import / export', ['products-3-import']],
      ['Offers', ['manager-17-offers']]]],
    ['Close', [[null, ['manager-3-close-day']]]],
    ['Settings', [[null, ['manager-18-settings']]]],
    ['Branch server', [[null, ['server-1-join', 'server-2-every-pos', 'server-3-confirm', 'server-4-cash-out', 'server-5-close-branch']]]],
  ],
};

// Lessons kept off the website (not uploaded, not listed) until they are filmed again; empty this when they are done.
// 2026-12-07: the spreadsheet lessons gain a look inside the file; the minimart web lessons below lose the word "till"
// from the demo data and captions (Office & POS Supplies, receipt rolls, "every POS", "Runs the counters").
const HELD = {
  'desktop/hotels': ['menu-4-import'],
  'desktop/minimarts': ['products-3-import'],
  'web/hotels': ['catalogue-11-upload'],
  'web/minimarts': ['catalogue-11-upload', 'settings-9-scanner', 'staff-3-new-role',
    'stock-1-levels', 'stock-2-restock', 'stock-3-correct', 'stock-4-threshold', 'stock-5-history', 'stock-6-supplier', 'stock-7-bill',
    'stock-8-pay', 'stock-9-po', 'stock-10-receive', 'stock-11-transfer', 'stock-12-receive-transfer', 'stock-13-ask', 'stock-14-answer',
    'stock-15-count', 'stock-16-post-count', 'stock-17-wastage', 'stock-18-expiry', 'stock-19-batch'],
};

// The libraries, in the order the website lists them. lessons: the folder under ./lessons; site: the URL words.
const LIBRARIES = [
  { key: 'desktop/hotels', surface: 'desktop', biz: 'hotels', lessons: 'hotels', site: ['desktop', 'restaurants'] },
  { key: 'desktop/minimarts', surface: 'desktop', biz: 'minimarts', lessons: 'minimarts', site: ['desktop', 'minimarts'] },
  { key: 'web/hotels', surface: 'web', biz: 'hotels', lessons: 'web/hotels', site: ['web', 'restaurants'] },
  { key: 'web/minimarts', surface: 'web', biz: 'minimarts', lessons: 'web/minimarts', site: ['web', 'minimarts'] },
];

const slug = (s) => s.toLowerCase().replace(/&/g, 'and').replace(/[’']/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
// A folder or file name Windows takes, read as it is in the app: "Split a payment: cash" → "Split a payment - cash",
// "Import / export" → "Import and export".
const fsName = (s) => s.replace(/\s*\/\s*/g, ' and ').replace(/\s*:\s*/g, ' - ').replace(/[\\/*?"<>|]/g, '').replace(/\s+/g, ' ').trim();
const nn = (n) => String(n).padStart(2, '0');

// A lesson reads its business from the environment when it loads (biz.cjs, the demo data), so each library loads with its
// own BIZ and SURFACE, and from fresh modules: otherwise the second library would get the first one's business.
const TOOLS = path.resolve(__dirname, '..');
let loaded = null;
function load(lib, id) {
  if (loaded !== lib.key) {
    for (const k of Object.keys(require.cache)) if (k.startsWith(TOOLS) && !k.endsWith('catalogue.cjs')) delete require.cache[k];
    process.env.BIZ = lib.biz; if (lib.surface === 'web') process.env.SURFACE = 'web'; else delete process.env.SURFACE;
    loaded = lib.key;
  }
  return require(path.join(__dirname, 'lessons', lib.lessons, id + '.cjs'));
}

// One library, placed: areas → items → lessons, and the lessons in watching order with where each one is.
function library(key) {
  const lib = LIBRARIES.find((l) => l.key === key); if (!lib) throw new Error('no library ' + key);
  const docs = path.join(DOCS, key); const flat = [];
  const areas = TABLES[key].map(([label, items], ai) => {
    const area = { n: ai + 1, label, slug: slug(label), dir: `${nn(ai + 1)} ${fsName(label)}` };
    let inArea = 0;
    area.items = items.map(([ilabel, ids], ii) => {
      const item = { n: ii + 1, label: ilabel, slug: ilabel ? slug(ilabel) : null, dir: ilabel ? `${nn(ii + 1)} ${fsName(ilabel)}` : null };
      item.lessons = ids.map((id, k) => {
        const L = load(lib, id); inArea += 1;
        const folder = path.join(docs, 'videos', area.dir, ...(item.dir ? [item.dir] : []));
        const lesson = { id, title: L.title, slug: slug(L.title), n: inArea, area: label, item: ilabel,
          crumb: ilabel && ilabel !== label ? `${label} › ${ilabel}` : label,
          video: path.join(folder, `${nn(k + 1)} ${fsName(L.title)}`) };   // + .mp4 / .srt; the poster sits in videos/.posters
        flat.push(lesson); return lesson;
      });
      return item;
    });
    return area;
  });
  // chip: what the video's left panel shows ("Inventory · 12"); the next lesson in watching order, across areas too.
  flat.forEach((L, i) => { L.chip = `${L.area} · ${L.n}`; });
  flat.forEach((L, i) => { const N = flat[i + 1]; L.order = i + 1; L.prev = flat[i - 1]?.id || null; L.next = N?.id || null;
    L.nextTitle = N?.title || null; L.nextChip = N?.chip || null; });
  const held = new Set(HELD[key] || []); flat.forEach((L) => { L.held = held.has(L.id); });
  return { ...lib, docs, poster: (id) => path.join(docs, 'videos', '.posters', `${id}.jpg`), areas, lessons: flat,
    get: (id) => flat.find((L) => L.id === id) };
}

function check() {
  const problems = [];
  for (const lib of LIBRARIES) {
    const dir = path.join(__dirname, 'lessons', lib.lessons);
    const files = fs.readdirSync(dir).filter((f) => /^[a-z]+-\d+-.*\.cjs$/.test(f)).map((f) => f.slice(0, -4));
    const placed = TABLES[lib.key].flatMap(([, items]) => items.flatMap(([, ids]) => ids));
    const twice = placed.filter((id, i) => placed.indexOf(id) !== i);
    for (const id of twice) problems.push(`${lib.key}: ${id} placed twice`);
    for (const id of files.filter((f) => !placed.includes(f))) problems.push(`${lib.key}: ${id} is not placed`);
    for (const id of placed.filter((p) => !files.includes(p))) problems.push(`${lib.key}: ${id} has no lesson file`);
    for (const id of (HELD[lib.key] || []).filter((h) => !placed.includes(h))) problems.push(`${lib.key}: held ${id} is not placed`);
    const L = library(lib.key); const names = L.lessons.map((x) => x.video.toLowerCase());
    names.forEach((v, i) => { if (names.indexOf(v) !== i) problems.push(`${lib.key}: two videos at ${v}`); });
  }
  return problems;
}

// The library the tools are run for: [SURFACE=web] BIZ=hotels|minimarts.
const fromEnv = () => library(`${process.env.SURFACE === 'web' ? 'web' : 'desktop'}/${process.env.BIZ}`);

module.exports = { LIBRARIES, library, fromEnv, check, slug };

if (require.main === module) {
  const at = process.argv.indexOf('--ids');
  if (at > 0) { console.log(library(process.argv[at + 1]).lessons.map((x) => x.id).join(' ')); process.exit(0); }
  const bad = check();
  if (process.argv.includes('--print')) for (const lib of LIBRARIES) {
    const L = library(lib.key); console.log(`\n${lib.key} (${L.lessons.length})`);
    for (const a of L.areas) { console.log(`  ${a.dir}`); for (const it of a.items) { if (it.dir) console.log(`    ${it.dir}`);
      for (const x of it.lessons) console.log(`${it.dir ? '      ' : '    '}${path.basename(x.video)}`); } }
  }
  if (bad.length) { console.error(bad.join('\n')); process.exit(1); }
  console.log(LIBRARIES.map((l) => `${l.key}: ${library(l.key).lessons.length}`).join(' · '), '— every lesson placed once');
}
