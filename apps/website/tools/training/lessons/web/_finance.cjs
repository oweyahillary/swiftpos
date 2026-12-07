// The web lessons of three series, for both business types: "Getting started" (start-: signing in, the Cockpit, the
// sidebar, the branch picker, search, light and dark, Help), "Reports" (reports-: Analytics, the Watch list, every tab
// of Reports, Shift Reports, Table Turnover, Open drawers, POS & days) and "Sales and money" (money-: Orders, Expenses,
// Approvals). Each lesson file in lessons/web/<biz>/<id>.cjs is `module.exports = require('../_finance.cjs')('<biz>', '<id>')`.
//
// The names and figures the subtitles quote (a cashier, an order number, a drawer that was short) come from the demo
// business itself (../../../web-shots: the same data and routes the page is answered from), so they match the screen.
const path = require('path');
const { makeServer } = require(path.join(__dirname, '..', '..', '..', 'web-shots', 'api', 'index.cjs'));

// ── Locators ───────────────────────────────────────────────────────────────────────────────────────────────────────────
const side = (p) => p.getByTestId('dashboard-sidebar');
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const group = (p, name) => side(p).getByRole('button', { name: typeof name === 'string' ? new RegExp(`^${esc(name)}$`, 'i') : name });
const link = (p, name) => side(p).getByRole('link', { name: new RegExp('^' + esc(name) + '(\\s|$)') });
const main = (p) => p.locator('main');
// The card (a rounded box) a heading or label sits in.
const card = (p, text, exact = true) => main(p).getByText(text, { exact }).first().locator('xpath=ancestor::*[self::div or self::section][contains(@class,"rounded-xl")][1]');
const row = (p, text) => main(p).locator('tr', { hasText: text }).first();
const tab = (p, name) => main(p).getByRole('button', { name, exact: true });
const preset = (p, name) => main(p).getByRole('button', { name, exact: true }).first();
const modal = (p) => p.locator('div.fixed.inset-0').last();

// ── The business's own words and figures ─────────────────────────────────────────────────────────────────────────────────
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const kes = (n) => `KES ${Math.round(n).toLocaleString('en-KE')}`;
function facts(biz) {
  const S = makeServer(biz, { as: 'owner' }); const D = S.D;
  const today = D.ymd(D.now);
  const day = (iso) => D.ymd(new Date(iso));
  const dd = (ymd) => { const [, m, d] = ymd.split('-').map(Number); return `${d} ${MON[m - 1]}`; };
  const name = (id) => (D.users.find((u) => u.id === id) || {}).name;
  const hotel = biz === 'hotels';
  const b1 = D.branches[0]; const b2 = D.branches[1];
  const todays = D.orders.filter((o) => o.status === 'completed' && day(o.created_at) === today).sort((a, b) => b.created_at.localeCompare(a.created_at));
  const pick = todays.find((o) => o.branch_id === 'br-1' && o.items.length >= 2 && !o.refunded_at) || todays[0];
  const refundMe = todays.filter((o) => o.branch_id === 'br-1' && !o.refunded_at && o.total >= 200)[3] || todays[1];
  const short = D.shifts.find((s) => s.status === 'closed' && Math.round((s.cash_variance || 0)) < 0);
  const awaiting = D.shifts.find((s) => s.status === 'closed' && s.declared_methods && !s.confirmed_at);
  const voided = D.orders.filter((o) => o.status === 'voided' && day(o.created_at) === D.ymd(new Date(+D.now - 864e5)));
  const refunded = D.orders.filter((o) => o.refunded_at).sort((a, b) => b.refunded_at.localeCompare(a.refunded_at));
  const top = (() => { const m = {}; todays.forEach((o) => o.items.forEach((it) => { m[it.product_name] = (m[it.product_name] || 0) + it.subtotal; })); return Object.entries(m).sort((a, b) => b[1] - a[1])[0][0]; })();
  const changes = D.ext.finance.changes;
  return {
    D, hotel, today, dd, kes, b1: b1.name, b2: b2.name, owner: D.business.owner_name, email: D.business.email, biz: D.business.name,
    manager: name('u-manager'), manager2: name('u-wl-manager'), cashier: name('u-cashier'), cashier2: name('u-cashier2'), cashier3: name('u-wl-cashier'),
    menuWord: hotel ? 'menu' : 'products', itemsWord: hotel ? 'dishes' : 'products', Menu: hotel ? 'Menu' : 'Catalogue', Stock: hotel ? 'Inventory' : 'Stock',
    pick, refundMe, short, awaiting, voided, refunded, top, changes,
    yesterday: dd(D.ymd(new Date(+D.now - 864e5))),
    // The order to void: one rung at the first branch in the last 30 minutes (inside the void window).
    voidMe: todays.find((o) => o.branch_id === 'br-1' && !o.refunded_at && o !== pick && o !== refundMe && +D.now - Date.parse(o.created_at) <= 30 * 60e3) || todays[2],
    // The drawer still open on the first branch's second POS (the lesson closes it with a count).
    bar: (() => { const s = D.shifts.find((x) => x.status === 'open' && x.device_id === 'dev-br-1-2'); return s && { name: s.cashier_name, code: s.terminal_code, expected: Math.round(D.expectedCash(s)) }; })(),
    // Who voided the most paid orders yesterday, and how many (the Watch list's first alert).
    ...(() => { const n = {}; voided.forEach((o) => { n[o.cashier_name] = (n[o.cashier_name] || 0) + 1; }); const [who, k] = Object.entries(n).sort((a, b) => b[1] - a[1])[0] || [short.cashier_name, 0]; return { voidBy: who, voidCount: k }; })(),
    cats: D.ext.finance.categories.map((c) => c.name),
    statement: statementOf(D, today, day),
  };
}

// Today's M-Pesa statement of the first branch, as the M-PESA Org Portal exports it (CSV): every M-Pesa sale the POS
// recorded but the last (a sale with no money behind it), the two payments no sale used, and a transfer to the bank.
function statementOf(D, today, day) {
  const eat = (iso) => new Date(Date.parse(iso) + 3 * 3600e3).toISOString().slice(0, 19).replace('T', ' ');
  const pays = D.orders.filter((o) => o.status === 'completed' && o.branch_id === 'br-1' && day(o.created_at) === today)
    .flatMap((o) => o.payments.filter((p) => p.method === 'mpesa' && p.status === 'completed')).sort((a, b) => a.created_at.localeCompare(b.created_at));
  const rows = pays.slice(0, -1).map((p) => [p.reference, eat(p.created_at), 'Pay Merchant Charge', 'Completed', p.amount.toFixed(2), ''])
    .concat(D.ext.finance.c2b.filter((c) => c.branch_id === 'br-1').map((c) => [c.trans_id, eat(c.paid_at), `Merchant Payment from ${c.first_name}`, 'Completed', c.amount.toFixed(2), '']))
    .concat([['SLC1BANK7Q', eat(new Date(Date.parse(pays[0].created_at) + 1800e3).toISOString()), 'Funds Transfer to Bank', 'Completed', '', '20000.00']])
    .sort((a, b) => a[1].localeCompare(b[1]));
  const csv = [['Receipt No.', 'Completion Time', 'Details', 'Transaction Status', 'Paid In', 'Withdrawn']].concat(rows).map((r) => r.join(',')).join(String.fromCharCode(10));
  const last = pays[pays.length - 1]; const lastOrder = D.orders.find((o) => o.id === last.order_id);
  return { file: { name: 'mpesa-statement.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) }, matched: pays.length - 1,
    missing: { number: lastOrder.order_number, amount: last.amount, cashier: lastOrder.cashier_name } };
}

// ── The lessons ──────────────────────────────────────────────────────────────────────────────────────────────────────
const START = 'Getting started'; const REP = 'Reports'; const MONEY = 'Sales and money';
const open = (p, label) => link(p, label);
// Open a sidebar group (if shut) before its link.
const openGroup = (g) => async (p) => { const b = group(p, g).first(); if ((await b.getAttribute('aria-expanded')) !== 'true') await b.click(); await p.waitForTimeout(300); };

function lessons(F) {
  const L = {};
  const H = F.hotel;
  // ── Getting started ──
  L['start-1-sign-in'] = { series: START, title: 'Sign in to the dashboard', segments: [{ path: '/login', signedIn: false, scenario: { as: 'owner' }, steps: [
    { say: `The ZapTill dashboard runs in any web browser, on a computer, tablet or phone. This is the sign-in page.`, wait: 900 },
    { say: 'Type the e-mail address you registered your business with.', at: (p) => p.getByPlaceholder('you@business.com'), act: 'type', value: F.email },
    { say: 'Then your password. Keep it to yourself: it opens your whole business.', at: (p) => p.getByPlaceholder('••••••••'), act: 'type', value: 'Demo-pass-2026' },
    { say: 'If you forget it, “Forgot password?” sends you a link to set a new one.', at: (p) => p.getByTestId('forgot-link'), act: 'show' },
    { say: 'Press “Sign in”.', at: (p) => p.locator('button[type=submit]') },
    { say: `You are in. The dashboard opens on the Cockpit: today’s sales, live.`, at: (p) => main(p).getByText('Cockpit', { exact: true }), act: 'show', wait: 2200 },
    { say: 'When you finish, “Sign out” at the bottom of the left side closes the dashboard on this computer.', at: (p) => side(p).getByRole('button', { name: 'Sign out' }), act: 'show' },
  ] }] };
  L['start-2-cockpit'] = { series: START, title: 'Read the Cockpit', segments: [{ path: '/dashboard', scenario: { as: 'owner' }, steps: [
    { say: `The Cockpit is the first page you see. It shows today at every branch, and refreshes by itself every minute.`, at: (p) => main(p).getByText('Cockpit', { exact: true }), act: 'show', wait: 1200 },
    { say: '“Revenue today” is everything sold so far today. The small line compares it with yesterday.', at: (p) => card(p, 'Revenue today'), act: 'show' },
    { say: '“Orders today” counts the sales, and “Avg order” is what one customer spends on average.', at: (p) => card(p, 'Orders today'), act: 'show' },
    { say: '“M-Pesa” is how much came in by M-Pesa, and its share of the day.', at: (p) => card(p, 'M-Pesa'), act: 'show' },
    { say: '“Open shifts” lists the cashiers selling right now, how long they have been on and their opening float.', at: (p) => card(p, 'Open shifts'), act: 'show' },
    { say: '“Payment methods” splits today’s money by cash, M-Pesa, card and the rest.', at: (p) => card(p, 'Payment methods'), act: 'show' },
    { say: `“Top sellers today” are the ${F.itemsWord} that brought in the most. Today that is ${F.top}.`, at: (p) => card(p, 'Top sellers today'), act: 'show' },
    { say: '“7-day trend” shows the last week day by day. “full report” opens Reports.', at: (p) => card(p, '7-day trend'), act: 'show' },
    { say: '“Low stock” lists what is running out at the branch you pick. Press “Refresh” to update the page at any time.', at: (p) => main(p).getByRole('button', { name: /Refresh/ }), act: 'show' },
  ] }] };
  L['start-3-sidebar'] = { series: START, title: 'Find your way around', segments: [{ path: '/dashboard', scenario: { as: 'owner' }, steps: [
    { say: 'Everything in the dashboard is on the left side. The top shows your business and the branch you are looking at.', at: (p) => side(p).locator('xpath=.').first(), act: 'show', part: [0, 0.22], wait: 1000 },
    { say: '“Overview” is the Cockpit. “Analytics” and “Watch list” help you understand the business and spot problems.', at: (p) => link(p, 'Analytics'), act: 'show' },
    { say: '“Open POS” sells from this browser, as a cashier would at the counter.', at: (p) => link(p, 'Open POS'), act: 'show' },
    { say: '“Approvals” lists changes made on a POS that need your say. The number shows how many wait.', at: (p) => link(p, 'Approvals'), act: 'show' },
    { say: `The groups below open with a tap. “${F.Menu}” holds everything you sell.`, at: (p) => group(p, F.Menu) },
    { say: `Its pages appear underneath: ${H ? 'menus, sections, menu items, discounts and offers' : 'departments, categories, products, printed labels, discounts and offers'}. Tap the group again to close it.`, at: (p) => group(p, F.Menu), wait: 600 },
    { say: '“Finance” holds the money: orders, expenses, reports, shift reports and the open drawers.', at: (p) => group(p, 'Finance') },
    { say: 'Tap “Reports” to open it. The page you are on is lit in the list.', at: (p) => link(p, 'Reports'), wait: 600 },
    { say: '“Settings” at the bottom of the list holds your staff, devices and printers, and the business itself.', at: (p) => group(p, 'Settings'), act: 'show', wait: 1200 },
  ] }] };
  L['start-4-branch'] = { series: START, title: 'Switch branch', segments: [{ path: '/dashboard', scenario: { as: 'owner' }, steps: [
    { say: `${F.biz} has two branches: ${F.b1} and ${F.b2}. The box at the top left says which one you are looking at.`, at: (p) => p.getByTestId('branch-picker'), act: 'show', wait: 1000 },
    { say: '“All Branches” adds every branch together, as the Cockpit shows now.', at: (p) => card(p, 'Revenue today'), act: 'show' },
    { say: `Open the box and choose a branch. Here, ${F.b2}.`, at: (p) => p.getByTestId('branch-picker'), act: 'show', then: async (p) => { await p.getByTestId('branch-picker').selectOption('br-2'); await p.waitForTimeout(1500); } },
    { say: `Now every page shows ${F.b2} alone: its sales, its open shifts and its stock.`, at: (p) => card(p, 'Revenue today'), act: 'show', wait: 800 },
    { say: 'The open shifts are only that branch’s cashiers.', at: (p) => card(p, 'Open shifts'), act: 'show' },
    { say: 'The choice stays as you move between pages. Choose “All Branches” to see the whole business again.', at: (p) => p.getByTestId('branch-picker'), act: 'show', then: async (p) => { await p.getByTestId('branch-picker').selectOption('all'); await p.waitForTimeout(1500); } },
    { say: 'Back to every branch together.', at: (p) => card(p, 'Revenue today'), act: 'show', wait: 800 },
  ] }] };
  L['start-5-search'] = { series: START, title: 'Search the dashboard', segments: [{ path: '/dashboard', scenario: { as: 'owner' }, steps: [
    { say: 'To jump to any page, report or setting, use “Search” at the top left. On a keyboard, Ctrl and K opens it too.', at: (p) => p.getByTestId('nav-search'), wait: 1000 },
    { say: 'Type what you are looking for. Here, “expenses”.', at: (p) => p.getByPlaceholder('Search pages, reports and settings…'), act: 'type', value: 'expenses' },
    { say: 'The matches show as you type. The first is lit: press Enter, or tap the one you want.', at: (p) => p.getByTestId('command-palette').getByRole('listbox'), act: 'show', then: async (p) => { await p.keyboard.press('Enter'); await p.waitForTimeout(1200); } },
    { say: 'The Expenses page opens.', at: (p) => main(p).getByRole('heading', { name: 'Expenses' }), act: 'show', wait: 800 },
    { say: 'Try it with a report name, a setting such as “printer”, or a word like “void”. Press Esc to close the search without choosing.', at: (p) => p.getByTestId('nav-search'), act: 'show' },
  ] }] };
  L['start-6-light-dark'] = { series: START, title: 'Light or dark screen', segments: [{ path: '/dashboard', scenario: { as: 'owner' }, steps: [
    { say: 'The dashboard is dark by default: easy on the eyes in a dim office or at night.', act: 'show', wait: 1000 },
    { say: 'In a bright room, tap “Light mode” at the bottom of the left side.', at: (p) => side(p).getByRole('button', { name: 'Light mode' }) },
    { say: 'Every page is now light. Your choice is remembered on this computer.', at: (p) => card(p, 'Revenue today'), act: 'show', wait: 900 },
    { say: 'Tap “Dark mode” to go back.', at: (p) => side(p).getByRole('button', { name: 'Dark mode' }) },
    { say: 'Dark again. Pick whichever you find easier to read.', act: 'show', wait: 900 },
  ] }] };
  L['start-7-help'] = { series: START, title: 'Get help', segments: [{ path: '/dashboard', scenario: { as: 'owner' }, steps: [
    { say: 'When something goes wrong at the counter, open “Help” at the bottom of the left side.', at: (p) => p.getByTestId('nav-help'), wait: 1000 },
    { say: 'Help shows, step by step, how to open and close a shift, confirm one and close the day.', at: (p) => p.getByText(/how to — step by step/i).first(), act: 'show', wait: 900 },
    { say: 'Below, what to do when something goes wrong: the internet is down, M-Pesa is not confirming, the printer will not print.', at: (p) => p.getByTestId('help-topic-internet'), act: 'show' },
    { say: 'Tap a case to open its steps. Here, “Cash is short or over”.', at: (p) => p.getByTestId('help-topic-cash') },
    { say: 'The steps show underneath, in order. Follow them one by one.', at: (p) => p.getByTestId('help-topic-cash').locator('xpath=..'), act: 'show', wait: 700 },
    { say: '“Print A4 card” prints every case on one page, to pin up next to the POS.', at: (p) => p.getByTestId('help-print'), act: 'show' },
    { say: '“Call for help” at the top gives the support numbers, to call or WhatsApp when you still need help. “Back” returns to the dashboard.', at: (p) => p.getByText(/call for help/i).first().locator('xpath=..'), act: 'show' },
  ] }] };

  // ── Reports ──
  const week = { say: 'Tap “This week” to see the days since Monday.', at: (p) => preset(p, 'This week'), wait: 900 };
  const reportsTab = (name, say) => ({ say, at: (p) => tab(p, name), wait: 1000 });
  const ownerSeg = (path, steps) => [{ path, scenario: { as: 'owner' }, steps }];
  const finance = (say) => ({ say, at: (p) => group(p, 'Finance'), then: async (p) => { await p.waitForTimeout(400); } });
  const box = (p, text) => main(p).locator('.rounded-xl').filter({ hasText: text }).last();

  L['reports-1-analytics'] = { series: REP, title: 'Read Analytics', segments: ownerSeg('/dashboard', [
    { say: '“Analytics” on the left reads your sales for you and says what to do next.', at: (p) => link(p, 'Analytics'), wait: 1500 },
    { say: 'Choose the period at the top. Tap “7 days” for the last week.', at: (p) => preset(p, '7 days'), wait: 1800 },
    { say: '“How was this period?” sums it up: what you sold against the 7 days before, and the money lost to voids, refunds, discounts and wastage.', at: (p) => p.getByTestId('analytics-summary'), act: 'show' },
    { say: '“Do this next” turns the figures into things to do. Each card says what it found, and what it could be worth a month.', at: (p) => p.getByTestId('analytics-recommendations'), act: 'show' },
    { say: 'The dots show how strong the evidence is. “See why” opens the figures behind the card.', at: (p) => p.getByTestId('analytics-recommendations').locator('li').first(), act: 'show' },
    { say: 'Below, the numbers for the period, each compared with the one before.', at: (p) => p.getByTestId('analytics-kpis'), act: 'show' },
    { say: `“What sells when” shows the top sellers in each part of the day, so you know what to ${H ? 'prepare' : 'stock up'} before it gets busy.`, at: (p) => p.getByTestId('analytics-dayparts'), act: 'show' },
    { say: '“Your week at a glance” gives the top three on each day of the week.', at: (p) => p.getByTestId('analytics-week'), act: 'show' },
    { say: '“What sells together” lists what customers buy in the same order: ideas for a combo, or for what to put side by side.', at: (p) => main(p).getByText('What sells together', { exact: true }), act: 'show' },
    { say: '“Daily sales” draws each day against the 7 days before, and “Payment mix” shows how it was paid.', at: (p) => card(p, 'Daily sales'), act: 'show' },
    { say: 'To look at one branch alone, choose it in “Branch” at the top. “Print” prints the whole page.', at: (p) => p.getByTestId('analytics-branch'), act: 'show' },
  ]) };
  L['reports-2-analytics-areas'] = { series: REP, title: 'Dig into Analytics', segments: ownerSeg('/dashboard/analytics', [
    { say: 'Further down Analytics, “Dig into the details” has one tile for each area. First tap “7 days”.', at: (p) => preset(p, '7 days'), wait: 1800 },
    { say: 'Each tile gives one line about its area. “To do” marks the ones with something to act on.', at: (p) => p.getByTestId('analytics-tiles'), act: 'show' },
    { say: `“${H ? 'Menu engineering' : 'Product performance'}” sorts your ${F.itemsWord} by how much they sell and how much they earn.`, at: (p) => p.getByTestId('analytics-tiles').getByRole('tab').first(), wait: 1200 },
    { say: 'Stars sell well and earn well: keep them. Plowhorses sell but earn little: check the cost or the price. Puzzles earn but sell slowly. Dogs do neither.', at: (p) => p.getByTestId('analytics-tab-tells').locator('xpath=following-sibling::*[1]'), act: 'show' },
    { say: 'The table gives each item’s sales, unit cost and margin, and its class.', at: (p) => p.getByTestId('analytics-menu-table'), act: 'show' },
    { say: 'Tap “Busy times”.', at: (p) => p.getByTestId('analytics-tiles').getByRole('tab', { name: /Busy times/ }), wait: 1200 },
    { say: 'The darker the square, the more you sold in that hour on that day. Put more staff on the dark ones; try offers in the pale ones.', at: (p) => card(p, 'Sales by day and hour'), act: 'show' },
    { say: 'Tap “Money leaks”.', at: (p) => p.getByTestId('analytics-tiles').getByRole('tab', { name: /Money leaks/ }), wait: 1200 },
    { say: 'Money leaks adds up the voids, refunds, discounts and wastage, cashier by cashier. Anyone well above the rest is flagged, to talk to first.', at: (p) => p.getByTestId('analytics-leak-cashiers'), act: 'show' },
  ]) };
  L['reports-3-watch-list'] = { series: REP, title: 'Check the Watch list', segments: ownerSeg('/dashboard', [
    { say: '“Watch list” on the left collects the unusual things from the last 7 days.', at: (p) => link(p, 'Watch list'), wait: 1200 },
    { say: 'The most important comes first. Each is a reason to take a look, not proof that anything is wrong.', at: (p) => main(p).getByText(/Unusual patterns from the last 7 days/), act: 'show' },
    { say: `Here, ${F.voidBy} voided ${F.voidCount} paid ${H ? 'orders' : 'sales'} yesterday at ${F.b1}, more than anyone else.`, at: (p) => main(p).locator('.rounded-xl').filter({ hasText: /voided after payment/ }).filter({ hasText: F.b1 }).last(), act: 'show' },
    { say: `And ${F.short.cashier_name}’s drawer was counted ${kes(-F.short.cash_variance)} short.`, at: (p) => box(p, 'Cash short or over'), act: 'show' },
    { say: '“See the list” opens the orders or shifts behind it, so you can check each one.', at: (p) => main(p).getByText(/See the list/).first(), act: 'show' },
    { say: 'Once you have asked and are happy with the answer, tap “Looked into”.', at: (p) => main(p).getByText('Looked into', { exact: true }).first(), wait: 1200 },
    { say: 'It leaves the list. What is left still needs a look.', at: (p) => box(p, 'Cash short or over'), act: 'show' },
    { say: 'Which patterns are watched, and the amounts, are set in Settings, under Business, “Loss prevention”. Only the owner and managers see this page.', at: (p) => main(p).getByText(/Loss prevention/).first(), act: 'show' },
  ]) };
  L['reports-4-dsr'] = { series: REP, title: 'The daily sales report', segments: ownerSeg('/dashboard', [
    finance('Reports are under “Finance” on the left. Tap it to open.'),
    { say: 'Tap “Reports”.', at: (p) => link(p, 'Reports'), wait: 1500 },
    { say: 'Choose the days at the top: today, yesterday, this week, this month, or your own dates.', at: (p) => preset(p, 'Today').locator('xpath=..'), act: 'show' },
    { say: 'And a branch here, or all of them together.', at: (p) => main(p).locator('select').first(), act: 'show' },
    { say: 'Each tab along here is one report. “Master / DSR” is the daily sales report.', at: (p) => tab(p, 'Master / DSR'), act: 'show' },
    { say: '“Total collected” is all the money taken, VAT included. Next to it, the tax in it, and the net sales after tax.', at: (p) => card(p, 'Total Collected (incl. VAT)'), act: 'show' },
    { say: '“Voided bills” counts the sales cancelled. “Net profit” is the net sales less the expenses of those days.', at: (p) => card(p, 'Net Profit'), act: 'show' },
    { say: '“Payment methods” splits the money by cash, M-Pesa, card and the rest. Check it against your cash and your M-Pesa statement.', at: (p) => card(p, 'Payment Methods'), act: 'show' },
    week,
    { say: 'Every figure now covers the week.', at: (p) => card(p, 'Total Collected (incl. VAT)'), act: 'show' },
    { say: '“Download Excel” saves the report as a file, to keep or to send to your accountant.', at: (p) => main(p).getByRole('button', { name: /Download Excel/ }).first(), act: 'show' },
  ]) };
  L['reports-5-monthly-pack'] = { series: REP, title: 'The monthly pack', segments: ownerSeg('/dashboard/reports', [
    reportsTab('Monthly pack', '“Monthly pack” puts a whole month of one branch on one page, as the books are kept.'),
    { say: 'The month is this month. Pick the branch.', at: (p) => p.getByTestId('pack-branch'), act: 'show', then: async (p) => { await p.getByTestId('pack-branch').selectOption('br-1'); await p.waitForTimeout(1800); } },
    { say: `One line a day for ${F.b1}: the money by payment method, the cash expected and counted, and who was on.`, at: (p) => p.getByTestId('pack-summary'), act: 'show' },
    { say: `The difference shows in red, with the reason the manager wrote: here, ${F.short.cashier_name} was ${kes(-F.short.cash_variance)} short.`, at: (p) => p.getByTestId('pack-summary').locator('tr', { hasText: kes(-F.short.cash_variance).replace('KES ', '-') + '.00' }).first(), act: 'show' },
    { say: 'Tap “Expenses” for the month’s expenses by category.', at: (p) => main(p).getByRole('button', { name: /^Expenses/ }), wait: 1200 },
    { say: 'Every expense of the month, added up by category.', at: (p) => p.getByTestId('pack-expenses'), act: 'show' },
    { say: 'Tap “Cash & M-Pesa books”.', at: (p) => main(p).getByRole('button', { name: 'Cash & M-Pesa books' }), wait: 1200 },
    { say: 'A book for each way you are paid, cash, M-Pesa and the rest, day by day from the opening balance to the closing one.', at: (p) => p.getByTestId('pack-books'), act: 'show' },
    { say: '“Download Excel” saves the whole pack as one file for your accountant.', at: (p) => p.getByTestId('pack-download'), act: 'show' },
  ]) };
  L['reports-6-item-mix'] = { series: REP, title: 'See what sells', segments: ownerSeg('/dashboard/reports', [
    reportsTab('Item Mix', `“Item Mix” lists every ${H ? 'dish and drink' : 'product'} you sold.`),
    week,
    { say: 'Best sellers first: how many sold, the money they brought in, their share, their cost and their margin.', at: (p) => main(p).locator('table').first(), act: 'show', part: [0, 0.45] },
    { say: 'The margin is green when it is healthy, and orange when an item earns less.', at: (p) => main(p).locator('table').first().locator('tbody tr').first(), act: 'show' },
    { say: 'Tap “Qty” to sort by how many sold instead.', at: (p) => main(p).getByRole('button', { name: /^qty$/i }), wait: 900 },
    { say: 'Now the items that move the most are on top.', at: (p) => main(p).locator('table').first(), act: 'show', part: [0, 0.45] },
    { say: 'To find one item, type part of its name here.', at: (p) => p.getByPlaceholder('Search items…'), act: 'type', value: H ? 'chicken' : 'milk' },
    { say: 'Only the matching items are left.', at: (p) => main(p).locator('table').first(), act: 'show', wait: 800 },
    { say: '“Download Excel” saves the list.', at: (p) => main(p).getByRole('button', { name: /Download Excel/ }).first(), act: 'show' },
  ]) };
  L['reports-7-menu-matrix'] = { series: REP, title: H ? 'The menu matrix' : 'The product matrix', segments: ownerSeg('/dashboard/reports', [
    reportsTab('Menu Matrix', `“Menu Matrix” sorts your ${F.itemsWord} into four groups by how much they sell and how much each one earns.`),
    week,
    { say: 'Stars are popular and earn well. Keep them, and put them where customers see them.', at: (p) => box(p, 'Stars'), act: 'show' },
    { say: 'Puzzles earn well but sell slowly. Have staff suggest them.', at: (p) => box(p, 'Puzzles'), act: 'show' },
    { say: 'Plowhorses sell a lot but earn little. Look at the price or the cost.', at: (p) => box(p, 'Plowhorses'), act: 'show' },
    { say: 'Dogs sell little and earn little. Rework them, or stop selling them.', at: (p) => box(p, 'Dogs'), act: 'show' },
    { say: 'The lines are drawn here: how many must sell to be popular, and the margin that counts as high.', at: (p) => main(p).getByText(/Popular ≥/), act: 'show' },
  ]) };
  if (H) L['reports-8-food-cost'] = { series: REP, title: 'Food cost', segments: ownerSeg('/dashboard/reports', [
    reportsTab('Food Cost', '“Food Cost” compares what your dishes should have used with what the kitchen really used.'),
    { say: '“Ideal food cost” is what today’s dishes cost by their recipes.', at: (p) => card(p, 'Ideal food cost'), act: 'show' },
    { say: '“Actual food cost” is what the kitchen really used. The gap is waste, big portions, or stock gone missing.', at: (p) => card(p, 'Actual food cost'), act: 'show' },
    { say: '“Food cost %” is the cost as a share of sales. The gauge shows whether it is within your target.', at: (p) => card(p, 'Food cost %'), act: 'show' },
    { say: '“Ingredient Variance” lists each ingredient: what the recipes needed, what was used, and the difference.', at: (p) => main(p).locator('table').first(), act: 'show', part: [0, 0.5] },
    { say: 'Tap “Cost Per Dish”.', at: (p) => main(p).getByRole('button', { name: 'Cost Per Dish' }), wait: 1000 },
    { say: 'Each dish: how many sold, what its ingredients cost, and the margin left.', at: (p) => main(p).locator('table').first(), act: 'show', part: [0, 0.5] },
  ]) };
  L['reports-9-voids-refunds'] = { series: REP, title: 'Voids and refunds', segments: ownerSeg('/dashboard/reports', [
    reportsTab('Voids & Exceptions', '“Voids & Exceptions” lists every sale that was cancelled.'),
    week,
    { say: 'How many were voided, their value, and how many staff.', at: (p) => card(p, 'Total Voids'), act: 'show' },
    { say: 'Then by cashier. One name far above the others is worth a quiet word.', at: (p) => card(p, 'Voids by Cashier'), act: 'show' },
    { say: 'The log gives each void: the order, who voided it, who approved it, the reason and the time.', at: (p) => card(p, 'Void Log'), act: 'show', part: [0, 0.6] },
    reportsTab('Refunds', 'Tap “Refunds”.'),
    { say: 'Refunds work the same way: the total, by cashier, then each refund with its reason.', at: (p) => card(p, 'Refund Log'), act: 'show' },
    { say: '“Download Excel” saves either list.', at: (p) => main(p).getByRole('button', { name: /Download Excel/ }).first(), act: 'show' },
  ]) };
  L['reports-10-mpesa'] = { series: REP, title: 'Check M-Pesa', segments: ownerSeg('/dashboard/reports', [
    reportsTab('M-Pesa unmatched', '“M-Pesa unmatched” lists M-Pesa payments to your Till number or Paybill that no sale used.'),
    { say: `Today ${F.D.ext.finance.c2b.length} are waiting. A customer paid, but no cashier put the payment on a bill.`, at: (p) => main(p).getByText(/unmatched ·/), act: 'show' },
    { say: 'Each shows when it came, the amount, the name and number of who paid, and the M-Pesa code. Ask the cashier which bill it belongs to.', at: (p) => main(p).locator('table tbody tr').first(), act: 'show' },
    reportsTab('M-Pesa statement', 'Tap “M-Pesa statement”.'),
    { say: 'Here you check your M-Pesa statement against the sales the POS recorded as M-Pesa.', at: (p) => main(p).getByText(/Upload your M-Pesa statement/), act: 'show' },
    { say: `Each Till number or Paybill has its own statement, so first choose its branch at the top: ${F.b1}.`, at: (p) => main(p).locator('select').first(), act: 'show',
      then: async (p) => { await main(p).locator('select').first().selectOption('br-1'); await p.waitForTimeout(800); } },
    { say: 'Tap “Choose the statement file” and pick today’s statement, the Excel, CSV or PDF you downloaded from M-Pesa.', at: (p) => main(p).getByText('Choose the statement file'), act: 'show',
      then: async (p) => { await p.getByTestId('statement-file').setInputFiles(F.statement.file); await p.waitForTimeout(2000); } },
    { say: `It is read on this computer and checked line by line. ${F.statement.matched} sales are “Matched”: their M-Pesa code is on the statement, for the same amount.`, at: (p) => main(p).getByText('Matched', { exact: true }).first().locator('xpath=..'), act: 'show' },
    { say: `“Sales with no money” is the one to chase: ${F.statement.missing.number}, ${kes(F.statement.missing.amount)} by ${F.statement.missing.cashier}. Its code is not on the statement, so check it with the cashier.`, at: (p) => main(p).getByText('Sales with no money', { exact: true }).first().locator('xpath=..'), act: 'show' },
    { say: '“Money in with no sale” is money that came in with no sale behind it: here the two payments no cashier used.', at: (p) => main(p).getByText('Money in with no sale', { exact: true }).first().locator('xpath=..'), act: 'show' },
  ]) };
  L['reports-11-tax'] = { series: REP, title: 'The tax report', segments: ownerSeg('/dashboard/reports', [
    reportsTab('Tax Report', '“Tax Report” shows the tax inside your sales, ready for your returns.'),
    week,
    { say: `“Gross sales” is with tax; then the VAT${H ? ' and the catering levy' : ''} in it; “Net sales” is what is left.`, at: (p) => card(p, 'Gross Sales'), act: 'show' },
    { say: '“By branch” splits the same figures for each branch.', at: (p) => card(p, 'By Branch'), act: 'show' },
    { say: '“By category” splits them by category.', at: (p) => card(p, 'By Category'), act: 'show' },
    { say: '“Download Excel” saves it for your accountant.', at: (p) => main(p).getByRole('button', { name: /Download Excel/ }).first(), act: 'show' },
  ]) };
  L['reports-12-staff'] = { series: REP, title: 'Staff performance', segments: ownerSeg('/dashboard/reports', [
    reportsTab('Staff Performance', '“Staff Performance” compares your cashiers.'),
    week,
    { say: 'Each cashier’s orders, sales, average order and share of the total.', at: (p) => main(p).locator('table').first(), act: 'show' },
    { say: '“Payment methods” beside a name shows how that cashier’s sales were paid.', at: (p) => main(p).getByRole('button', { name: 'Payment methods', exact: true }).first(), wait: 900 },
    reportsTab('SPLH & Labour', 'Tap “SPLH & Labour”.'),
    { say: '“SPLH” is sales per labour hour: what each hour of staff time brought in.', at: (p) => card(p, 'SPLH'), act: 'show' },
    { say: '“Labour cost” comes from each person’s hourly rate, and its share of sales.', at: (p) => card(p, 'Labour cost'), act: 'show' },
    { say: 'And person by person: shifts, hours, sales and SPLH.', at: (p) => main(p).locator('table').first(), act: 'show' },
  ]) };
  L['reports-13-stock-exports'] = { series: REP, title: 'Stock movement and exports', segments: ownerSeg('/dashboard/reports', [
    reportsTab('Inventory', `“Inventory” shows how your ${F.itemsWord} moved.`),
    week,
    { say: 'How many sold, how much they brought in, and what was restocked or written off.', at: (p) => card(p, 'Stock Movement'), act: 'show', part: [0, 0.5] },
    reportsTab('Exports', 'Tap “Exports”.'),
    { say: 'Every report as an Excel file, for the dates and branch at the top.', at: (p) => main(p).getByText(/Download any report as an Excel file/), act: 'show' },
    { say: 'For example “Profit & Loss”: sales against the cost of goods and the expenses.', at: (p) => box(p, 'Profit & Loss'), act: 'show' },
    { say: '“Email schedule” at the top right sends reports to you by e-mail, on the days you choose.', at: (p) => main(p).getByRole('button', { name: 'Email schedule' }), act: 'show' },
  ]) };
  L['reports-14-shift-reports'] = { series: REP, title: 'Shift reports', segments: ownerSeg('/dashboard', [
    finance('Open “Finance” on the left.'),
    { say: 'Tap “Shift Reports”.', at: (p) => link(p, 'Shift Reports'), wait: 1500 },
    { say: 'Every cashier’s shift: the POS, the hours, whether it is running, waiting for a manager’s check or confirmed, and what was over or short.', at: (p) => main(p).locator('table').first(), act: 'show', part: [0, 0.4] },
    { say: 'The filters at the top pick out shifts still running, waiting for a check, or with a problem.', at: (p) => main(p).getByRole('button', { name: /^Problems/ }).locator('xpath=..'), act: 'show' },
    { say: 'Tap “Problems”.', at: (p) => main(p).getByRole('button', { name: /^Problems/ }), wait: 900 },
    { say: `${F.short.cashier_name} was ${kes(-F.short.cash_variance)} short on ${F.short.terminal_code}. Tap “View”.`, at: (p) => row(p, F.short.cashier_name).getByRole('button', { name: 'View' }), wait: 1200 },
    { say: 'For each payment method: what the cashier said, what the manager counted, what the POS recorded, and the difference.', at: (p) => modal(p).locator('table').first(), act: 'show' },
    { say: '“How expected cash is made up”: the float, plus cash sales and cash in, less cash out and cash expenses.', at: (p) => modal(p).getByText('How expected cash is made up').locator('xpath=..'), act: 'show' },
    { say: 'The manager’s note says why. “Print report” prints this shift.', at: (p) => modal(p).getByRole('button', { name: 'Print report' }), act: 'show' },
    { say: 'Close it. “Export CSV” at the top saves the whole list.', at: (p) => modal(p).getByRole('button', { name: 'Close', exact: true }), wait: 800 },
  ]) };
  if (H) L['reports-15-table-turnover'] = { series: REP, title: 'Table turnover', segments: ownerSeg('/dashboard', [
    finance('Open “Finance” on the left.'),
    { say: 'Tap “Table Turnover”.', at: (p) => link(p, 'Table Turnover'), wait: 1200 },
    { say: 'Table turnover works one branch at a time. Choose the branch at the top left.', at: (p) => p.getByTestId('branch-picker'), act: 'show', then: async (p) => { await p.getByTestId('branch-picker').selectOption('br-1'); await p.waitForTimeout(1800); } },
    { say: `“Live tables” shows the tables seated now at ${F.b1}, how long they have sat and how many guests.`, at: (p) => main(p).getByText(/Tables seated longer than/).locator('xpath=following-sibling::*[1]'), act: 'show' },
    { say: 'A table seated longer than 90 minutes is flagged in red: time to check on it, or bring the bill.', at: (p) => card(p, /^\W*Over$/), act: 'show' },
    { say: 'Tap “Turnover report”.', at: (p) => main(p).getByRole('button', { name: 'Turnover report' }), wait: 1500 },
    { say: 'For each table, the guests it served and how long a sitting lasts on average. Shorter sittings at busy times mean more guests served.', at: (p) => main(p).locator('table').first(), act: 'show' },
  ]) };
  L['reports-16-open-drawers'] = { series: REP, title: 'Open drawers and confirming shifts', segments: ownerSeg('/dashboard', [
    finance('Open “Finance” on the left.'),
    { say: 'Tap “Open Drawers”.', at: (p) => link(p, 'Open Drawers'), wait: 1500 },
    { say: 'Every drawer open right now: the cashier, the POS, when it opened, the float, and the cash it should hold.', at: (p) => main(p).locator('table').first(), act: 'show' },
    { say: '“Close with count” closes a drawer from here when the POS cannot. “Force close” is only for a POS that is broken: nothing is counted.', at: (p) => main(p).getByRole('button', { name: 'Close with count' }).first(), act: 'show' },
    { say: `Below, “Shift confirmations”. ${F.awaiting.cashier_name}’s shift has closed and waits for a manager’s count. Tap “Confirm”.`, at: (p) => main(p).getByRole('button', { name: 'Confirm', exact: true }), wait: 1000 },
    { say: 'Count each payment method yourself, and type what you find beside the cashier’s figure.', at: (p) => p.getByTestId('confirm-table'), act: 'show' },
    { say: `Cash: ${kes(F.awaiting.declared_methods.cash)}, the same as the cashier said.`, at: (p) => p.getByTestId('confirm-input-cash'), act: 'type', value: String(F.awaiting.declared_methods.cash) },
    { say: 'And the rest, from the card slips and the M-Pesa messages. Where your count differs, a box asks why.', at: (p) => p.getByTestId('confirm-table'), act: 'show',
      then: async (p) => { for (const [m, v] of Object.entries(F.awaiting.declared_methods)) if (m !== 'cash') await p.getByTestId(`confirm-input-${m}`).fill(String(v)); await p.waitForTimeout(400); } },
    { say: 'Tap “Confirm shift”.', at: (p) => p.getByRole('button', { name: 'Confirm shift' }), wait: 1500 },
    { say: `${F.awaiting.cashier_name}’s shift is now confirmed under your name, and nothing waits for a check.`, at: (p) => main(p).getByText('Shift confirmations', { exact: true }).locator('xpath=..'), act: 'show' },
  ]) };
  L['reports-17-pos-days'] = { series: REP, title: 'POS and trading days', segments: ownerSeg('/dashboard', [
    finance('Open “Finance” on the left.'),
    { say: 'Tap “POS & Days”.', at: (p) => link(p, 'POS & Days'), wait: 1500 },
    { say: 'Every POS in each branch, its trading day, and the drawer open on it.', at: (p) => main(p).getByText(/Every POS, its open trading day/), act: 'show' },
    { say: `Say the ${F.bar.code} POS has broken down and ${F.bar.name} has gone home. Their drawer is still open, expecting ${kes(F.bar.expected)}.`, at: (p) => box(p, F.bar.code + ' —'), act: 'show' },
    { say: 'Count the drawer, then tap “Close with count”.', at: (p) => box(p, F.bar.code + ' —').getByRole('button', { name: 'Close with count' }), wait: 900 },
    { say: 'Type the cash you counted.', at: (p) => modal(p).locator('input').first(), act: 'type', value: String(F.bar.expected) },
    { say: 'Say why. It is recorded with your name.', at: (p) => modal(p).locator('textarea'), act: 'type', value: `POS broke down, ${F.bar.name} gone home` },
    { say: 'Tap “Close with this count”.', at: (p) => modal(p).getByRole('button', { name: 'Close with this count' }), wait: 1500 },
    { say: 'The drawer is closed with your count, and the POS takes the change when it next connects. Like any closed shift, it now waits for a manager’s check under “Open Drawers”.', at: (p) => box(p, F.bar.code + ' —'), act: 'show' },
    { say: '“Close day” closes the trading day of a POS the same way, with a reason.', at: (p) => box(p, F.bar.code + ' —').getByRole('button', { name: 'Close day' }), act: 'show' },
  ]) };

  // ── Sales and money ──
  const ordersOpen = [finance('Orders are under “Finance” on the left. Tap it to open.'), { say: 'Tap “Orders”.', at: (p) => link(p, 'Orders'), wait: 1500 }];
  const findOrder = (o, say) => [
    { say, at: (p) => p.getByPlaceholder('Search order number…'), act: 'type', value: o.order_number },
    { say: 'Tap “Search”. It looks across every date.', at: (p) => main(p).getByRole('button', { name: 'Search', exact: true }), wait: 1200 },
  ];
  L['money-1-orders'] = { series: MONEY, title: 'Find an order', segments: ownerSeg('/dashboard', [
    ...ordersOpen,
    { say: 'Today’s orders, newest first: the number, the type, the status, the total and the time.', at: (p) => main(p).locator('table').first(), act: 'show', part: [0, 0.4] },
    { say: 'Choose other days here: yesterday, this week, last month, or your own dates.', at: (p) => p.getByTestId('orders-dates'), act: 'show' },
    ...findOrder(F.pick, `A customer brings back a receipt? Type its number: ${F.pick.order_number}.`),
    { say: 'Tap the order to open it.', at: (p) => row(p, F.pick.order_number), wait: 1200 },
    { say: 'You see each item, the total, and how it was paid.', at: (p) => main(p).locator('tr', { hasText: 'Subtotal' }).first(), act: 'show' },
    { say: '“Reprint receipt” prints a copy on a receipt printer set up on this computer.', at: (p) => main(p).getByRole('button', { name: 'Reprint receipt' }), act: 'show' },
    { say: '“Void” and “Refund” are here too. The next lessons show them.', at: (p) => row(p, F.pick.order_number).getByRole('button', { name: 'Refund' }).locator('xpath=..'), act: 'show' },
  ]) };
  L['money-2-refund'] = { series: MONEY, title: 'Refund an order', segments: ownerSeg('/dashboard', [
    ...ordersOpen,
    ...findOrder(F.refundMe, `Find the order to refund. Type its number: ${F.refundMe.order_number}.`),
    { say: `Here it is: ${kes(F.refundMe.total)}. Tap “Refund”.`, at: (p) => row(p, F.refundMe.order_number).getByRole('button', { name: 'Refund' }), wait: 900 },
    { say: 'A refund gives the money back. The sale stays in the books, with the refund recorded against it.', at: (p) => modal(p).locator('h2'), act: 'show' },
    { say: 'Write the reason. It is recorded with your name.', at: (p) => modal(p).locator('textarea'), act: 'type', value: H ? 'Dish sent back: it was cold' : 'Customer returned it: past its date' },
    { say: 'Tap “Refund order”.', at: (p) => modal(p).getByRole('button', { name: 'Refund order' }), wait: 1500 },
    { say: 'The order is marked “Refunded”. It shows in Reports, under “Refunds”.', at: (p) => row(p, F.refundMe.order_number), act: 'show' },
  ]) };
  L['money-3-void'] = { series: MONEY, title: 'Void an order', segments: ownerSeg('/dashboard', [
    ...ordersOpen,
    ...findOrder(F.voidMe, `A sale rung by mistake is voided. Type its number: ${F.voidMe.order_number}.`),
    { say: 'Tap “Void”.', at: (p) => row(p, F.voidMe.order_number).getByRole('button', { name: 'Void' }), wait: 900 },
    { say: 'Voiding removes the sale completely, as if it was never rung. Use it straight after a mistake; for an older sale, a refund is safer.', at: (p) => modal(p).locator('h2').locator('xpath=..'), act: 'show' },
    { say: 'Write the reason.', at: (p) => modal(p).locator('textarea'), act: 'type', value: 'Rung twice by mistake' },
    { say: 'A manager also types their own PIN here. As the owner, you do not need one. Tap “Void order”.', at: (p) => modal(p).getByRole('button', { name: 'Void order' }), wait: 1500 },
    { say: 'The order now shows “Voided”. It is listed in Reports, under “Voids & Exceptions”.', at: (p) => row(p, F.voidMe.order_number), act: 'show' },
  ]) };
  const exp = H ? { what: 'Gas refill (13 kg)', amount: 3400, cat: 'Supplies' } : { what: 'Paper bags', amount: 1200, cat: 'Supplies' };
  L['money-4-expenses'] = { series: MONEY, title: 'Record an expense', segments: ownerSeg('/dashboard', [
    finance('Expenses are under “Finance” on the left. Tap it to open.'),
    { say: 'Tap “Expenses”.', at: (p) => link(p, 'Expenses'), wait: 1500 },
    { say: 'This month’s expenses: the date, what it was, the category, the branch, how it was paid and who recorded it.', at: (p) => main(p).locator('table').first(), act: 'show', part: [0, 0.6] },
    { say: 'The total for the dates you chose is at the top right.', at: (p) => main(p).getByText('Total Expenses').locator('xpath=..'), act: 'show' },
    { say: 'Tap “+ Add Expense”.', at: (p) => main(p).getByRole('button', { name: '+ Add Expense' }), wait: 900 },
    { say: `Choose the branch: ${F.b1}.`, at: (p) => modal(p).locator('select').first(), act: 'show', then: async (p) => { await modal(p).locator('select').first().selectOption('br-1'); } },
    { say: `And the category: “${exp.cat}”.`, at: (p) => modal(p).locator('select').nth(1), act: 'show', then: async (p) => { await modal(p).locator('select').nth(1).selectOption({ label: exp.cat }); } },
    { say: 'Say what it was.', at: (p) => p.getByPlaceholder('e.g. Electricity bill – March'), act: 'type', value: exp.what },
    { say: `The amount: ${kes(exp.amount)}.`, at: (p) => modal(p).getByPlaceholder('0.00'), act: 'type', value: String(exp.amount) },
    { say: `“Paid with” cash, and “Paid by” ${F.manager}. Cash paid out of a drawer counts against that drawer’s cash.`, at: (p) => p.getByTestId('expense-method').locator('xpath=ancestor::div[1]/..'), act: 'show',
      then: async (p) => { await p.getByTestId('expense-method').selectOption('cash'); await modal(p).locator('select').nth(3).selectOption({ label: F.manager }); } },
    { say: 'Tap “Save Expense”.', at: (p) => modal(p).getByRole('button', { name: 'Save Expense' }), wait: 1500 },
    { say: 'It is on the list, and in the total. Reports take it off your profit.', at: (p) => row(p, exp.what), act: 'show' },
  ]) };
  L['money-5-approvals'] = { series: MONEY, title: 'Approve changes from a POS', segments: ownerSeg('/dashboard', [
    { say: 'The number beside “Approvals” on the left counts the changes waiting for you. Tap it.', at: (p) => link(p, 'Approvals'), wait: 1500 },
    { say: 'When someone changes a price or a name on a POS, and it differs from the dashboard, the change waits here. The POS keeps its own until you decide.', at: (p) => main(p).getByText(/Changes made on a POS/), act: 'show' },
    { say: `${F.changes[0].made_by_name} changed the price of ${F.changes[0].proposed.name} on a POS to ${kes(F.changes[0].proposed.base_price)}. The dashboard has ${kes(F.changes[0].cloud_value.base_price)}.`, at: (p) => box(p, 'Change product'), act: 'show' },
    { say: '“Take the POS’s” makes the new price the price everywhere. “Keep the cloud’s” keeps the dashboard’s, and the POS goes back to it.', at: (p) => box(p, 'Change product').getByRole('button', { name: 'Keep the cloud' }).locator('xpath=..'), act: 'show' },
    { say: 'The price was not agreed, so tap “Keep the cloud’s”.', at: (p) => box(p, 'Change product').getByRole('button', { name: 'Keep the cloud' }), wait: 1500 },
    { say: `Next, ${F.changes[1].made_by_name} renamed the category “${F.changes[1].cloud_value.name}” to “${F.changes[1].proposed.name}”.`, at: (p) => box(p, 'Change category'), act: 'show' },
    { say: 'That name is better, so tap “Take the POS’s”.', at: (p) => box(p, 'Change category').getByRole('button', { name: 'Take the POS' }), wait: 1500 },
    { say: 'Each decision shows at the top. Nothing is left to decide, and the number beside “Approvals” clears within a minute.', at: (p) => main(p).getByText('Nothing waits for your approval.'), act: 'show' },
  ]) };
  return L;
}

const ORDER = ['start-1-sign-in', 'start-2-cockpit', 'start-3-sidebar', 'start-4-branch', 'start-5-search', 'start-6-light-dark', 'start-7-help',
  'reports-1-analytics', 'reports-2-analytics-areas', 'reports-3-watch-list', 'reports-4-dsr', 'reports-5-monthly-pack', 'reports-6-item-mix',
  'reports-7-menu-matrix', 'reports-8-food-cost', 'reports-9-voids-refunds', 'reports-10-mpesa', 'reports-11-tax', 'reports-12-staff',
  'reports-13-stock-exports', 'reports-14-shift-reports', 'reports-15-table-turnover', 'reports-16-open-drawers', 'reports-17-pos-days',
  'money-1-orders', 'money-2-refund', 'money-3-void', 'money-4-expenses', 'money-5-approvals'];
const cache = {};
module.exports = (biz, id) => {
  const F = cache[biz] ||= facts(biz);
  const all = lessons(F);
  const ids = ORDER.filter((k) => all[k]);
  const L = all[id]; if (!L) throw new Error(`no lesson ${id} for ${biz}`);
  const same = ids.filter((k) => all[k].series === L.series);
  const i = same.indexOf(id);
  return { id, series: L.series, n: i + 1, title: L.title, ...(same[i + 1] ? { next: all[same[i + 1]].title } : {}), segments: L.segments };
};
module.exports.ORDER = ORDER;
module.exports.facts = (biz) => facts(biz);
