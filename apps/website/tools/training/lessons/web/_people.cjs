// The web lessons of four series, for both business types: "Customers" (customers-: the customer list, a new customer,
// credit accounts; at a restaurant reservations too), "Staff and access" (staff-: staff, roles, sign-in, attendance),
// "Devices and printers" (devices-: terminals, devices, printers, print stations; at a restaurant the kitchen display)
// and "Business settings" (settings-: every tab of Settings › Business). Each lesson file in lessons/web/<biz>/<id>.cjs is
// `module.exports = require('../_people.cjs')('<biz>', '<id>')`.
//
// The names and figures the subtitles quote come from the demo business itself (../../../web-shots: the same data and
// routes the page is answered from — api/people.cjs and api/settings.cjs), so they match the screen.
const path = require('path');
const { makeServer } = require(path.join(__dirname, '..', '..', '..', 'web-shots', 'api', 'index.cjs'));

// ── Locators ───────────────────────────────────────────────────────────────────────────────────────────────────────────
const side = (p) => p.getByTestId('dashboard-sidebar');
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const group = (p, name) => side(p).getByRole('button', { name: new RegExp(`^${esc(name)}$`, 'i') });
const link = (p, name) => side(p).getByRole('link', { name: new RegExp('^' + esc(name) + '(\\s|$)') });
const main = (p) => p.locator('main');
const btn = (p, name, exact = true) => main(p).getByRole('button', { name, exact });
const modal = (p) => p.locator('div.fixed.inset-0').last();
// The settings page's left menu (Settings › Business) and its tabs (Users and access, Devices and printers).
const sub = (p, name) => main(p).getByRole('link', { name, exact: true });
const box = (p, text) => main(p).getByText(text, { exact: true }).first().locator('xpath=ancestor::div[contains(@class,"rounded-xl")][1]');

const kes = (n) => `KES ${Math.round(n).toLocaleString('en-KE')}`;
function facts(biz) {
  const S = makeServer(biz, { as: 'owner' }); const D = S.D; const X = D.ext.people;
  const hotel = biz === 'hotels';
  const name = (id) => (D.users.find((u) => u.id === id) || {}).name;
  const cust = (id) => D.customers.find((c) => c.id === id);
  const credit = D.customers.filter((c) => Number(c.credit_limit) > 0).sort((a, b) => b.credit_balance - a.credit_balance);
  const awaiting = X.sales.filter((s) => s.state === 'awaiting').sort((a, b) => b.sold_at.localeCompare(a.sold_at))
    .map((s) => ({ ...s, customer_name: cust(s.customer_id).name, cashier_name: name(s.cashier_id), branch_name: D.branches.find((b) => b.id === s.branch_id).name }));
  return {
    D, X, hotel, kes, biz: D.business.name, b1: D.branches[0].name, b2: D.branches[1].name, owner: D.business.owner_name,
    manager: name('u-manager'), manager2: name('u-wl-manager'), cashier: name('u-cashier'), cashier2: name('u-cashier2'),
    att: (() => { const A = D.ext.people.att; const pm = A.people[4]; const off = 4 % 7;
      const day = [3, 2, 4, 1].find((d) => D.at(d, 12, 0).getDay() !== off); return { missed: pm.name, missedDate: D.ymd(D.at(day, 12, 0)), people: A.people.length }; })(),
    staffCount: D.users.filter((u) => u.status === 'active').length,
    regular: cust('cu6'), fresh: cust('cu12'), credit, top: credit[0], noCredit: hotel ? cust('cu11') : cust('cu9'), awaiting,
  };
}

// ── The lessons ──────────────────────────────────────────────────────────────────────────────────────────────────────────
const L = {};
const at = (path, steps, scenario = { as: 'owner' }) => ({ path, scenario, steps });
const openCustomers = (f, item = 'Customers') => [
  { say: 'Open “Customers” on the left.', at: (p) => group(p, 'Customers'), wait: 900 },
  { say: `Tap “${item}”.`, at: (p) => link(p, item) },
];

L['customers-1-list'] = (f) => ({ title: 'Your customers', segments: [at('/dashboard', [
  ...openCustomers(f),
  { say: `Every customer your POS has served by name, from all branches together: ${f.D.customers.length} at ${f.biz}. Each has a tier, points, total spent and visits.`, at: (p) => main(p).getByText('Total Spent', { exact: true }).locator('..'), act: 'show', wait: 900 },
  { say: 'These buttons sort them into groups: loyal, new, at risk, lost and occasional.', at: (p) => btn(p, /^Loyal \(/, false).locator('..'), act: 'show' },
  { say: '“At Risk” are regulars you have not seen lately. A call or an offer may bring them back.', at: (p) => btn(p, /^At Risk \(/, false) },
  { say: 'Only they are listed now. Tap “All” to see everyone again.', at: (p) => btn(p, /^All \(/, false), wait: 700 },
  { say: `Search by name or phone. Type “${f.regular.name.split(' ')[0]}”.`, at: (p) => main(p).getByPlaceholder('Search by name or phone…'), act: 'type', value: f.regular.name.split(' ')[0] },
  { say: `Tap ${f.regular.name} to open the customer's profile.`, at: (p) => main(p).getByRole('button', { name: new RegExp('^' + esc(f.regular.name)) }), wait: 900 },
  { say: `${f.regular.name}: ${f.regular.loyalty_points.toLocaleString('en-KE')} points, ${kes(f.regular.total_spent)} spent over ${f.regular.visit_count} visits.`, at: (p) => modal(p).getByText('Total Spent', { exact: true }).locator('xpath=ancestor::div[contains(@class,"grid")][1]'), act: 'show', wait: 900 },
  { say: f.regular.loyalty_points < 5000 ? `${(5000 - f.regular.loyalty_points).toLocaleString('en-KE')} more points and they reach Gold.` : 'They have reached the top tier, Gold.', at: (p) => modal(p).getByText('Tier progress', { exact: true }).locator('xpath=ancestor::div[contains(@class,"px-5")][1]'), act: 'show' },
  { say: 'Their orders, the average order, their last visit, and what they buy most.', at: (p) => modal(p).getByText('Purchase insights', { exact: true }).locator('..'), act: 'show', part: [0, 0.62] },
])] });

L['customers-2-new'] = (f) => {
  const n = f.hotel ? { name: 'Beatrice Wanjala', phone: '0722 418 337', email: 'beatrice.w@gmail.com' } : { name: 'Mwangi Bakers', phone: '0722 418 337', email: 'orders@mwangibakers.co.ke' };
  return { title: 'Add a customer', segments: [at('/dashboard', [
    ...openCustomers(f),
    { say: 'Tap “New Customer”.', at: (p) => btn(p, /New Customer/, false), wait: 900 },
    { say: 'Type their name.', at: (p) => modal(p).getByPlaceholder('Full name'), act: 'type', value: n.name },
    { say: 'Their phone number. The cashier finds them on the POS by this number.', at: (p) => modal(p).getByPlaceholder('07xx xxx xxx'), act: 'type', value: n.phone },
    { say: 'An email is optional.', at: (p) => modal(p).getByPlaceholder('Optional').first(), act: 'type', value: n.email },
    { say: 'So is a KRA PIN, for customers who need it on their receipt.', at: (p) => modal(p).getByPlaceholder(/^Optional, e\.g\./), act: 'show' },
    { say: 'A credit limit lets them buy on account. Leave it empty for now: you can give credit later.', at: (p) => modal(p).getByTestId('new-customer-credit-limit'), act: 'show' },
    { say: 'Tap “Create customer”.', at: (p) => modal(p).getByRole('button', { name: 'Create customer' }), wait: 300 },
    { say: `${n.name} is a customer now, and their profile opens: Bronze, with no points yet.`, at: (p) => modal(p).getByText(n.name, { exact: true }).locator('xpath=ancestor::div[contains(@class,"justify-between")][1]'), act: 'show', wait: 1200 },
    { say: 'Every sale the POS puts on their name, found by their phone, adds to their points and visits.', at: (p) => modal(p).getByText('Total Spent', { exact: true }).locator('xpath=ancestor::div[contains(@class,"grid")][1]'), act: 'show' },
  ])] };
};

L['customers-3-credit'] = (f) => ({ title: 'Credit accounts', segments: [at('/dashboard', [
  ...openCustomers(f, 'Credit Accounts'),
  { say: 'Customers who buy on account and pay later. The ones who owe the most come first.', at: (p) => main(p).getByRole('heading', { name: 'Credit Accounts' }), act: 'show', wait: 1000 },
  { say: `Altogether they owe ${kes(f.credit.reduce((a, c) => a + c.credit_balance, 0))}.`, at: (p) => main(p).getByText(/^Total outstanding/).first(), act: 'show' },
  { say: 'Each customer has a limit, what they owe, and what they can still buy on account.', at: (p) => main(p).locator('thead').last(), act: 'show' },
  { say: `${f.top.name} owes ${kes(f.top.credit_balance)} of a ${kes(f.top.credit_limit)} limit. Tap “Manage”.`, at: (p) => main(p).locator('tr', { hasText: f.top.name }).getByRole('button', { name: /Manage/ }), wait: 900 },
  { say: 'The limit, what is owed and what is still available.', at: (p) => modal(p).getByText('Available', { exact: true }).locator('xpath=ancestor::div[contains(@class,"grid")][1]'), act: 'show', wait: 900 },
  { say: 'The statement: every sale on account and every payment, with the balance after each.', at: (p) => modal(p).locator('table').last(), act: 'show' },
  { say: 'To raise or lower the limit, type the new one here and tap “Save”.', at: (p) => modal(p).getByText('Credit limit', { exact: true }).locator('xpath=ancestor::div[contains(@class,"items-end")][1]'), act: 'show' },
])] });

L['customers-4-give-credit'] = (f) => ({ title: 'Give a customer credit', segments: [at('/dashboard', [
  ...openCustomers(f, 'Credit Accounts'),
  { say: 'Tap “+ Give credit”.', at: (p) => main(p).getByTestId('give-credit'), wait: 1000 },
  { say: 'Search for the customer. They must already be in your customer list.', at: (p) => modal(p).getByPlaceholder('Search by name or phone…'), act: 'type', value: f.noCredit.name.split(' ')[0] },
  { say: `Tap ${f.noCredit.name}.`, at: (p) => modal(p).getByRole('button', { name: new RegExp('^' + esc(f.noCredit.name)) }), wait: 900 },
  { say: 'Type the most they may owe at any time. Here, KES 10,000.', at: (p) => modal(p).getByPlaceholder('e.g. 5000'), act: 'type', value: '10000' },
  { say: 'Tap “Confirm credit limit”.', at: (p) => modal(p).getByRole('button', { name: 'Confirm credit limit' }) },
  { say: `${f.noCredit.name} can now buy on account, up to KES 10,000. The cashier picks them at payment on the POS.`, at: (p) => main(p).locator('tr', { hasText: f.noCredit.name }), act: 'show', wait: 1200 },
])] });

L['customers-5-repayment'] = (f) => ({ title: 'Record a repayment', segments: [at('/dashboard', [
  ...openCustomers(f, 'Credit Accounts'),
  { say: `${f.top.name} has paid part of what they owe. Tap “Manage”.`, at: (p) => main(p).locator('tr', { hasText: f.top.name }).getByRole('button', { name: /Manage/ }), wait: 1000 },
  { say: `They owe ${kes(f.top.credit_balance)}.`, at: (p) => modal(p).getByText('Owed', { exact: true }).locator('..'), act: 'show', wait: 900 },
  { say: 'Under “Record repayment”, type the amount paid: KES 5,000.', at: (p) => modal(p).getByPlaceholder('Amount'), act: 'type', value: '5000' },
  { say: 'Choose how they paid. Here, M-Pesa.', at: (p) => modal(p).getByText('Record repayment', { exact: true }).locator('..').locator('select'), act: 'show', then: (p) => modal(p).getByText('Record repayment', { exact: true }).locator('..').locator('select').selectOption('mpesa') },
  { say: 'Type the M-Pesa code as the reference.', at: (p) => modal(p).getByPlaceholder('Ref (optional)'), act: 'type', value: 'SLK4H7Q2XP' },
  { say: 'Tap “Record payment”.', at: (p) => modal(p).getByRole('button', { name: 'Record payment' }) },
  { say: `“Payment recorded”. Now they owe ${kes(f.top.credit_balance - 5000)}, and the payment is on their statement.`, at: (p) => modal(p).getByText('Owed', { exact: true }).locator('..'), act: 'show', wait: 1200 },
  { say: 'A mistake on the balance? “Manual adjustment” corrects it, with a reason, and shows on the statement too.', at: (p) => modal(p).getByText('Manual adjustment', { exact: true }).locator('..'), act: 'show' },
])] });

L['customers-6-confirm'] = (f) => {
  const s = f.awaiting[0];
  return { title: 'Confirm a sale on account', segments: [at('/dashboard', [
    ...openCustomers(f, 'Credit Accounts'),
    { say: 'When a cashier sells on account, a manager or the owner confirms the sale here.', at: (p) => main(p).getByTestId('credit-sales-to-confirm'), act: 'show', wait: 1000 },
    { say: `${s.customer_name}: ${kes(s.amount)}, sold by ${s.cashier_name} at ${s.branch_name}.`, at: (p) => main(p).getByTestId('credit-sales-to-confirm').locator('tr', { hasText: s.order_number.slice(-4) }).first(), act: 'show' },
    { say: 'The customer agrees they took it? Tap “Confirm”.', at: (p) => main(p).getByTestId('credit-sales-to-confirm').locator('tr', { hasText: s.order_number.slice(-4) }).first().getByRole('button', { name: 'Confirm' }) },
    { say: `“Confirmed.” The sale stays on their account, and ${['no sales are', 'one sale is', 'two sales are', 'three sales are'][f.awaiting.length - 1] || (f.awaiting.length - 1) + ' sales are'} left to confirm.`, at: (p) => main(p).getByTestId('credit-sales-to-confirm').getByRole('heading'), act: 'show', wait: 900 },
    { say: 'If a sale is wrong, tap “Dispute” and say why. It stays owed until the sale is voided or refunded.', at: (p) => main(p).getByTestId('credit-sales-to-confirm').getByRole('button', { name: 'Dispute' }).first(), act: 'show' },
  ])] };
};

L['customers-7-reservation'] = (f) => {
  const R = f.X.res.list.filter((r) => r.branch_id === 'br-1' && r.reserved_date === f.D.ymd(f.D.now));
  const conf = R.find((r) => r.status === 'confirmed'); const seated = R.find((r) => r.status === 'seated');
  const card = (p, n) => main(p).getByText(n, { exact: true }).first().locator('xpath=ancestor::div[contains(@class,"rounded-xl")][1]');
  return { title: 'Book a table', segments: [at('/dashboard', [
    { say: 'Tap “Reservations” on the left.', at: (p) => link(p, 'Reservations'), wait: 900 },
    { say: `Today's bookings at ${f.b1}, by time: ${R.length} of them. Each shows the time, the guests, the table and a phone number.`, at: (p) => card(p, R[0].guest_name).locator('..'), act: 'show', wait: 1000, part: [0, 0.5] },
    { say: `${seated.guest_name}'s party is at their table now. When they leave, tap “Complete”.`, at: (p) => card(p, seated.guest_name), act: 'show' },
    { say: `${conf.guest_name} is booked for later. When they arrive, tap “Seat”; if they never come, “No-show”.`, at: (p) => card(p, conf.guest_name), act: 'show' },
    { say: 'A new booking? Tap “+ Reservation”.', at: (p) => btn(p, '+ Reservation') },
    { say: 'Type the guest\'s name.', at: (p) => modal(p).getByPlaceholder('Full name'), act: 'type', value: 'Kevin Mwangi' },
    { say: 'Their phone number, to call if anything changes.', at: (p) => modal(p).getByPlaceholder('+254...'), act: 'type', value: '0722 581 904' },
    { say: 'How many guests: 6.', at: (p) => modal(p).locator('input[type=number]'), act: 'type', value: '6', then: (p) => modal(p).locator('input[type="number"]').first().fill('6') },
    { say: 'The time: 7:30 in the evening. The date is today unless you change it.', at: (p) => modal(p).locator('input[type=time]'), act: 'show', then: (p) => modal(p).locator('input[type=time]').fill('19:30') },
    { say: 'Choose a table big enough. Here, T8 on the terrace, for eight.', at: (p) => modal(p).locator('select'), act: 'show', then: (p) => modal(p).locator('select').selectOption({ label: 'T8 (cap. 8)' }) },
    { say: 'Tap “Book table”.', at: (p) => modal(p).getByRole('button', { name: 'Book table' }) },
    { say: 'Kevin Mwangi is on today\'s list: 7:30 PM, 6 guests, table T8.', at: (p) => card(p, 'Kevin Mwangi'), act: 'show', wait: 1200 },
  ], { as: 'owner', branch: 'br-1' })] };
};

L['customers-8-waitlist'] = (f) => {
  const W = f.X.res.wait.filter((w) => w.branch_id === 'br-1' && w.status === 'waiting');
  const card = (p, n) => main(p).getByText(n, { exact: true }).first().locator('xpath=ancestor::div[contains(@class,"rounded-xl")][1]');
  return { title: 'The waitlist', segments: [at('/dashboard', [
    { say: 'Tap “Reservations” on the left.', at: (p) => link(p, 'Reservations'), wait: 900 },
    { say: `The waitlist is on the right: guests who walked in while every table was full. ${W.length} are waiting.`, at: (p) => main(p).getByText('Waitlist', { exact: true }).locator('xpath=ancestor::div[contains(@class,"flex-col")][1]'), act: 'show', wait: 1000 },
    { say: `${W[0].guest_name} came first, so is number 1. It shows how long they have waited.`, at: (p) => card(p, W[0].guest_name), act: 'show' },
    { say: 'Someone else walks in. Tap “+ Waitlist”.', at: (p) => btn(p, '+ Waitlist') },
    { say: 'Their name.', at: (p) => modal(p).getByPlaceholder('Full name'), act: 'type', value: 'Joyce Akinyi' },
    { say: 'How many they are: 4.', at: (p) => modal(p).locator('input[type=number]').first(), act: 'type', value: '4' },
    { say: 'About how long they will wait, in minutes: 20.', at: (p) => modal(p).getByPlaceholder('15'), act: 'type', value: '20' },
    { say: 'Tap “Add to waitlist”.', at: (p) => modal(p).getByRole('button', { name: 'Add to waitlist' }) },
    { say: `Joyce Akinyi is number ${W.length + 1} on the list.`, at: (p) => card(p, 'Joyce Akinyi'), act: 'show', wait: 1000 },
    { say: `A table is free. Tap “Seat” for ${W[0].guest_name}.`, at: (p) => card(p, W[0].guest_name).getByRole('button', { name: 'Seat' }) },
    { say: `${W[0].guest_name} is seated and off the list. Everyone else moves up one.`, at: (p) => main(p).getByText('Waitlist', { exact: true }).locator('xpath=ancestor::div[contains(@class,"flex-col")][1]'), act: 'show', wait: 900 },
  ], { as: 'owner', branch: 'br-1' })] };
};

const openUsers = () => [
  { say: 'Open “Settings” on the left.', at: (p) => group(p, 'Settings'), wait: 900 },
  { say: 'Tap “Users and access”.', at: (p) => link(p, 'Users and access') },
];
const staffCard = (p, n) => main(p).getByText(n, { exact: true }).first().locator('xpath=ancestor::div[contains(@class,"rounded-xl")][1]');

L['staff-1-add'] = (f) => {
  const who = f.hotel ? 'Faith Wambui' : 'Brian Kiprop';
  const sm = (p) => p.getByRole('heading', { name: 'Add Staff Member' }).locator('..');
  const trigger = (p) => sm(p).getByText('Branch access', { exact: true }).locator('..').getByRole('button').first();
  return { title: 'Add a staff member', segments: [at('/dashboard', [
    ...openUsers(),
    { say: `Everyone who works at ${f.biz}: their role, their phone and their branch.`, at: (p) => main(p).getByRole('heading', { name: 'Staff Members' }).locator('xpath=ancestor::div[contains(@class,"space-y-4")][1]'), act: 'show', wait: 1000, part: [0, 0.6] },
    { say: 'Tap “+ Add Staff”.', at: (p) => btn(p, '+ Add Staff') },
    { say: 'Type their full name.', at: (p) => sm(p).getByText('Full name', { exact: true }).locator('..').locator('input'), act: 'type', value: who },
    { say: 'Choose their role. The role decides what they may do. Here, “Cashier”.', at: (p) => sm(p).getByTestId('staff-role'), act: 'show', then: (p) => sm(p).getByTestId('staff-role').selectOption({ label: 'Cashier' }) },
    { say: 'Give them a PIN of 4 to 6 digits. They type it to sign in on the POS, so tell it to them only.', at: (p) => sm(p).getByTestId('staff-pin').locator('input[type=password]'), act: 'type', value: '4821' },
    { say: `The branch they work at: ${f.b1} is already chosen. Tap the list to choose another.`, at: trigger, act: 'show' },
    { say: 'If you pay by the hour, type the rate: KES 250. Attendance uses it to estimate pay.', at: (p) => sm(p).getByPlaceholder('e.g. 250'), act: 'type', value: '250' },
    { say: 'Their permissions come from the role. Tick or untick one here to change it for this person only.', at: (p) => sm(p).getByTestId('staff-rights'), act: 'show', part: [0, 0.5] },
    { say: 'Tap “Add Staff”.', at: (p) => sm(p).getByRole('button', { name: 'Add Staff', exact: true }) },
    { say: `${who} is on the list, a cashier at ${f.b1}. They can sign in on the POS with their PIN now.`, at: (p) => staffCard(p, who), act: 'show', wait: 1200 },
  ])] };
};

L['staff-2-roles'] = (f) => ({ title: 'Change what a role may do', segments: [at('/dashboard', [
  ...openUsers(),
  { say: 'Tap “Roles and permissions”.', at: (p) => sub(p, 'Roles and permissions'), wait: 900 },
  { say: 'Each role, how many people have it, and how many permissions it holds.', at: (p) => main(p).getByTestId('role-role-cashier'), act: 'show', wait: 900 },
  { say: 'Say cashiers should reprint receipts. On “Cashier”, tap “Edit permissions”.', at: (p) => main(p).getByTestId('edit-role-role-cashier') },
  { say: 'The permissions come in groups. Tap “Selling” to open it.', at: (p) => main(p).getByTestId('role-role-cashier-group-selling').getByRole('button').first() },
  { say: 'Ticked: what cashiers may do now. Selling, and applying the discounts you set up.', at: (p) => main(p).getByTestId('role-role-cashier-group-selling'), act: 'show', part: [0, 0.7] },
  { say: 'Tick “Reprint receipts”.', at: (p) => main(p).getByTestId('role-role-cashier-group-selling').getByText('Reprint receipts', { exact: true }) },
  { say: 'Tap “Save”.', at: (p) => main(p).getByTestId('save-role') },
  { say: 'Saved. Every cashier gets it the next time they sign in or their POS refreshes.', at: (p) => main(p).getByText(/^Saved — it applies/), act: 'show', wait: 900 },
])] });

L['staff-3-new-role'] = (f) => {
  const name = f.hotel ? 'Head Waiter' : 'Head Cashier'; const from = f.hotel ? 'Waiter' : 'Cashier';
  return { title: 'Make a new role', segments: [at('/dashboard', [
    ...openUsers(),
    { say: 'Tap “Roles and permissions”.', at: (p) => sub(p, 'Roles and permissions'), wait: 900 },
    { say: 'Tap “+ New role”.', at: (p) => main(p).getByTestId('new-role') },
    { say: `Name it. Here, “${name}”.`, at: (p) => main(p).getByPlaceholder('e.g. Supervisor'), act: 'type', value: name },
    { say: 'A short note on what the role does.', at: (p) => main(p).getByPlaceholder('What this role does'), act: 'type', value: f.hotel ? 'Runs the floor on a shift' : 'Runs the counters on a shift' },
    { say: `Start from a copy of “${from}”, so it can already do what a ${from.toLowerCase()} does.`, at: (p) => main(p).getByTestId('new-role-copy'), act: 'show', then: (p) => main(p).getByTestId('new-role-copy').selectOption({ label: `A copy of ${from}` }) },
    { say: 'Tap “Create and set permissions”.', at: (p) => btn(p, 'Create and set permissions') },
    { say: 'Open “Selling”.', at: (p) => main(p).getByTestId(`role-role-${name.toLowerCase().replace(/ /g, '-')}-group-selling`).getByRole('button').first(), wait: 900 },
    { say: `Tick “Void sales”: a ${name.toLowerCase()} may void a sale.`, at: (p) => main(p).getByTestId(`role-role-${name.toLowerCase().replace(/ /g, '-')}-group-selling`).getByText('Void sales', { exact: true }) },
    { say: 'Tap “Save”.', at: (p) => main(p).getByTestId('save-role') },
    { say: `Saved. The new role is ready: on a staff member's card, choose “${name}” as their role.`, at: (p) => main(p).getByText(/^Saved — it applies/), act: 'show', wait: 900 },
  ])] };
};

L['staff-4-sign-in'] = (f) => ({ title: 'Your sign-in and email alerts', segments: [at('/dashboard', [
  ...openUsers(),
  { say: 'Tap “My sign-in”.', at: (p) => sub(p, 'My sign-in'), wait: 900 },
  { say: 'Sign-in codes: a 6-digit code after your password, for extra safety. They are turned on in Business, “POS options”.', at: (p) => main(p).getByTestId('signin-security').locator('div').first(), act: 'show', wait: 900 },
  { say: 'Choose how you would get your code: by email, or from an authenticator app on your phone.', at: (p) => main(p).getByTestId('signin-security').getByText('Email', { exact: true }).locator('xpath=ancestor::div[contains(@class,"rounded-xl")][1]/..'), act: 'show' },
  { say: 'To change your password, type the current one.', at: (p) => main(p).getByPlaceholder('Current password'), act: 'type', value: 'OldPass#2025' },
  { say: 'Then the new one, at least 8 characters, twice.', at: (p) => main(p).getByPlaceholder('New password (8+)'), act: 'type', value: 'Basket#2026', then: (p) => main(p).getByPlaceholder('New password again').fill('Basket#2026') },
  { say: 'Tap “Change password”.', at: (p) => btn(p, 'Change password') },
  { say: 'Changed. Any other browser signed in to your account is signed out.', at: (p) => main(p).getByText(/^Password changed/), act: 'show', wait: 900 },
  { say: 'Last, your email alerts. Turn off the ones you do not want. Here, the low-stock emails.', at: (p) => main(p).getByTestId('email-alert-low_stock') },
  { say: 'Off. This changes only your own mail, nobody else\'s.', at: (p) => main(p).getByTestId('email-alerts'), act: 'show', wait: 700 },
])] });

L['staff-5-attendance'] = (f) => ({ title: 'Attendance', segments: [at('/dashboard', [
  { say: 'Tap “Attendance” on the left.', at: (p) => link(p, 'Attendance'), wait: 900 },
  { say: 'Hours from the attendance device at each branch: first punch in, last punch out, for everyone.', at: (p) => main(p).getByRole('heading', { name: 'Attendance' }).locator('..'), act: 'show', wait: 1200 },
  { say: 'Choose the period. “This week” is open now.', at: (p) => main(p).getByTestId('attendance-presets'), act: 'show' },
  { say: 'The team\'s hours, who worked, missed punch-outs, late arrivals and the estimated pay.', at: (p) => main(p).getByTestId('att-team-hours').locator('..'), act: 'show' },
  { say: 'Hours by person. Tap a bar to open that person.', at: (p) => main(p).getByText('Hours by person', { exact: true }).locator('..'), act: 'show' },
  { say: 'The week grid: a grey day is a day off, a red outline a missing punch-out, a bar underneath a late arrival.', at: (p) => main(p).getByTestId('att-week-grid'), act: 'show' },
  { say: `Choose one person in this list. Here, ${f.att.missed}.`, at: (p) => main(p).getByLabel('Who'), act: 'show', then: (p) => main(p).getByLabel('Who').selectOption({ label: f.att.missed }) },
  { say: `${f.att.missed}'s hours, days worked, average day, and anything to check.`, at: (p) => main(p).getByTestId('att-hours').locator('..'), act: 'show', wait: 1000 },
  { say: 'Day by day: first in, last out and the hours. A missing punch-out is marked in red.', at: (p) => main(p).getByTestId('att-day-list'), act: 'show' },
  { say: '“Download Excel” saves the report, to work out pay.', at: (p) => main(p).getByTestId('attendance-export'), act: 'show' },
])] });

L['staff-6-fix-punch'] = (f) => {
  const row = (p) => main(p).getByTestId('att-day-list').locator('tr', { hasText: f.att.missedDate });
  return { title: 'Fix a missed punch-out', segments: [at('/dashboard', [
    { say: 'Tap “Attendance” on the left.', at: (p) => link(p, 'Attendance'), wait: 900 },
    { say: `This week there is one missing punch-out. Choose ${f.att.missed} in the list.`, at: (p) => main(p).getByLabel('Who'), act: 'show', wait: 1000, then: (p) => main(p).getByLabel('Who').selectOption({ label: f.att.missed }) },
    { say: `${f.att.missed} punched in but never out on this day, so its hours do not count yet.`, at: row, act: 'show', wait: 1000 },
    { say: 'Tap “Fix”.', at: (p) => row(p).getByRole('button', { name: 'Fix' }) },
    { say: 'The punches that day: only the one in, from the device.', at: (p) => p.getByRole('dialog').locator('ul'), act: 'show', wait: 900 },
    { say: 'Type the time they left: 4:05 in the afternoon.', at: (p) => p.getByRole('dialog').locator('input[type=time]'), act: 'show', then: (p) => p.getByRole('dialog').locator('input[type=time]').fill('16:05') },
    { say: 'Say why. A reason is required.', at: (p) => p.getByRole('dialog').getByPlaceholder('Why (required)'), act: 'type', value: 'Forgot to punch out, confirmed by the manager' },
    { say: 'Tap “Add punch”.', at: (p) => p.getByRole('dialog').getByRole('button', { name: 'Add punch' }) },
    { say: 'Added. The device\'s own punches are always kept; your change is shown beside them.', at: (p) => p.getByRole('dialog').locator('ul'), act: 'show', wait: 900 },
    { say: 'Tap “Close”.', at: (p) => p.getByRole('dialog').getByRole('button', { name: 'Close' }) },
    { say: 'The day counts now, and the report says who added the punch, when and why.', at: row, act: 'show', wait: 900 },
  ])] };
};

const openDevices = () => [
  { say: 'Open “Settings” on the left.', at: (p) => group(p, 'Settings'), wait: 900 },
  { say: 'Tap “Devices and printers”.', at: (p) => link(p, 'Devices and printers') },
];
const fleet = (f) => f.D.devices.filter((d) => d.branch_id);

L['devices-1-terminals'] = (f) => {
  const t = f.D.ext.config.devices.filter((d) => d.status === 'approved' && !d.retired_at);
  return { title: 'Your points of sale', segments: [at('/dashboard', [
    ...openDevices(),
    { say: '“Terminals” lists every desktop POS: its name and code, its branch, and who is on shift on it now.', at: (p) => main(p).locator('table').first().locator('thead'), act: 'show', wait: 1200 },
    { say: `Here, three: two at ${f.b1} and one at ${f.b2}.`, at: (p) => main(p).locator('table').first().locator('tbody'), act: 'show' },
    { say: 'The app version and when it last sent its sales. Green “just now” means it is up to date.', at: (p) => main(p).locator('table').first().locator('tbody tr').first(), act: 'show' },
    { say: 'Amber after 4 hours without a sync, red after 12: check that POS is on and online.', at: (p) => main(p).getByText(/^Last sync is when/), act: 'show' },
    { say: 'A POS you no longer use? “Retire” takes it off this list. Tap “Retired” to see those.', at: (p) => btn(p, 'Retired') },
    { say: 'An old counter PC, retired: it no longer syncs, so it shows in red. “Restore” brings one back if it is used again.', at: (p) => main(p).locator('table').first().locator('tbody tr').first(), act: 'show', wait: 1000 },
  ])] };
};

L['devices-2-approve'] = (f) => {
  const who = (f.D.users.find((u) => u.id === 'u-wl-cashier') || {}).name;
  return { title: 'Approve a new device', segments: [at('/dashboard', [
    ...openDevices(),
    { say: 'Tap “Devices”.', at: (p) => sub(p, 'Devices'), wait: 900 },
    { say: 'With this switch on, a cashier signing in from a new phone or computer waits until you approve it.', at: (p) => main(p).getByText('Require device registration', { exact: true }).locator('xpath=ancestor::div[contains(@class,"rounded-xl")][1]'), act: 'show', wait: 900 },
    { say: `One device is waiting: ${who}'s phone. ${who} is a cashier at ${f.b2}.`, at: (p) => main(p).getByText(/waiting for approval$/).locator('xpath=ancestor::div[contains(@class,"rounded-xl")][1]'), act: 'show' },
    { say: 'Below, every device that has asked, with its branch, address and last use.', at: (p) => main(p).getByRole('button', { name: /^approved/i }).locator('..'), act: 'show' },
    { say: `It is the phone ${who} uses for the POS. Tap “Approve”.`, at: (p) => main(p).getByText(/waiting for approval$/).locator('xpath=ancestor::div[contains(@class,"rounded-xl")][1]').getByRole('button', { name: 'Approve' }) },
    { say: `Approved. ${who} can sign in from that phone now.`, at: (p) => main(p).getByText(`Approved ${who}`).first(), act: 'show', wait: 600 },
    { say: 'A device you do not know? “Reject” it. “Revoke” takes away one you approved before. Managers and the owner are never held back.', at: (p) => main(p).getByRole('button', { name: 'Revoke' }).first(), act: 'show', wait: 600 },
  ])] };
};

L['devices-3-printers'] = (f) => ({ title: 'Set up a receipt printer', segments: [at('/dashboard', [
  ...openDevices(),
  { say: 'Tap “Printers”.', at: (p) => sub(p, 'Printers'), wait: 900 },
  { say: `Printers are set up for each branch. This is ${f.b1}, the branch chosen at the top left.`, at: (p) => main(p).getByRole('heading', { name: 'Printers', exact: true }).locator('..'), act: 'show', wait: 900 },
  { say: '“Full order printers” print every item: the receipt, a full kitchen copy, a dispatch copy.', at: (p) => main(p).getByRole('heading', { name: 'Full order printers' }).locator('xpath=../..'), act: 'show' },
  { say: 'Tap “Customer Receipt” to set it up.', at: (p) => main(p).getByText('Customer Receipt', { exact: true }) },
  { say: 'The paper width: most receipt printers take 80 mm.', at: (p) => modal(p).getByRole('button', { name: '80mm' }) },
  { say: '“Browser dialog” prints through the computer\'s print window. The Print Server prints silently, once installed.', at: (p) => modal(p).getByRole('button', { name: /Browser dialog/ }) },
  { say: 'The printer\'s name exactly as the computer lists it.', at: (p) => modal(p).getByPlaceholder('e.g. EPSON TM-T20III'), act: 'type', value: 'EPSON TM-T20III' },
  { say: 'Tap “Add printer”.', at: (p) => modal(p).getByRole('button', { name: 'Add printer' }) },
  { say: `The receipt printer is set up for ${f.b1}: EPSON TM-T20III, 80 mm, through the browser.`, at: (p) => main(p).getByText('Customer Receipt', { exact: true }).locator('xpath=ancestor::div[contains(@class,"rounded-xl")][1]'), act: 'show', wait: 1000 },
  { say: '“Station printers” below print only some categories, a kitchen ticket for example.', at: (p) => main(p).getByRole('heading', { name: 'Station printers' }).locator('xpath=../..'), act: 'show' },
], { as: 'owner', branch: 'br-1' })] });

L['devices-4-stations'] = (f) => {
  const st = f.hotel ? { name: 'Grill', cat: 'Grill' } : { name: 'Bakery counter', cat: 'Bakery' };
  const card = (p, n) => main(p).locator(`input[value="${n}"]`).locator('xpath=ancestor::div[contains(@class,"rounded-xl")][1]');
  const first = f.D.ext.config.stations[0];
  return { title: 'Print stations', segments: [at('/dashboard', [
    ...openDevices(),
    { say: 'Tap “Print stations”.', at: (p) => sub(p, 'Print stations'), wait: 900 },
    { say: 'A station is one job: a kitchen, a bar, a packing bench. Each POS then sends its tickets to the right printer.', at: (p) => main(p).getByRole('heading', { name: 'Print stations', exact: true }).locator('..'), act: 'show', wait: 900 },
    { say: `${first.name}: the categories in dark print there.`, at: (p) => card(p, first.name), act: 'show' },
    { say: `Add a new one. Type its name: “${st.name}”.`, at: (p) => main(p).getByPlaceholder('Barista'), act: 'type', value: st.name },
    { say: '“Kitchen” type prints only what is made, with no prices.', at: (p) => main(p).locator('select').first(), act: 'show' },
    { say: 'Tap “Add”.', at: (p) => btn(p, 'Add') },
    { say: `Now tap the category that goes there: “${st.cat}”.`, at: (p) => card(p, st.name).getByRole('button', { name: st.cat, exact: true }), wait: 900 },
    { say: `${st.cat} items now print at the ${st.name} station.`, at: (p) => card(p, st.name), act: 'show', wait: 700 },
    { say: 'On each POS, under Manager and Printers, choose which printer serves this station.', at: (p) => main(p).getByRole('heading', { name: 'Print stations', exact: true }).locator('..'), act: 'show' },
  ])] };
};

L['devices-5-kds'] = (f) => {
  const b = f.D.branches[0];
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64').replace(/=+$/, '');
  const token = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ businessId: f.D.BIZ, branchId: b.id, isOwner: false, surface: 'kds', permissionKeys: [], kdsVersion: 3 })}.kdsdemo${b.code}`;
  const newT = f.D.ext.people.kds.filter((t) => t.branch_id === b.id && t.status === 'new').sort((x, y) => x.created_at.localeCompare(y.created_at))[0];
  const tcard = (p, n) => p.getByText(n, { exact: true }).locator('xpath=ancestor::div[contains(@class,"rounded-2xl")][1]');
  return { title: 'Set up a kitchen display', segments: [
    at('/dashboard', [
      ...openDevices(),
      { say: 'Tap “Kitchen display”.', at: (p) => sub(p, 'Kitchen display'), wait: 900 },
      { say: 'A kitchen display is a screen in the kitchen that shows the orders to cook. It needs a token, made here.', at: (p) => main(p).getByRole('heading', { name: 'Kitchen display (KDS)' }).locator('..'), act: 'show', wait: 900 },
      { say: `Choose the branch: ${b.name}.`, at: (p) => main(p).locator('select').first(), act: 'show', then: (p) => main(p).locator('select').first().selectOption({ label: b.name }) },
      { say: 'Tap “Generate token”.', at: (p) => btn(p, 'Generate token') },
      { say: 'Copy the token and keep it for the kitchen screen. It works for one year, for this branch only.', at: (p) => main(p).locator('textarea'), act: 'show', wait: 900 },
    ]),
    { path: '/kds', scenario: { as: 'owner' }, steps: [
      { say: 'On the kitchen screen, open your ZapTill web address with /kds at the end. Paste the token.', at: (p) => p.getByPlaceholder('Paste KDS token…'), act: 'show', wait: 1200, then: (p) => p.getByPlaceholder('Paste KDS token…').fill(token) },
      { say: 'Tap “Save & start”.', at: (p) => p.getByRole('button', { name: 'Save & start' }) },
      { say: `The kitchen display for ${b.name}: each order as it comes from the POS, with how long it has waited.`, at: (p) => p.getByText('Kitchen Display', { exact: true }).locator('xpath=../..'), act: 'show', wait: 2000 },
      { say: `A new order, ${newT.orders.order_number}. When the cook starts it, tap “Start →”.`, at: (p) => tcard(p, newT.orders.order_number).getByRole('button', { name: /Start/ }) },
      { say: 'It is in progress. When the food is ready, tap “Ready →”; when it is picked up, “Picked Up”.', at: (p) => tcard(p, newT.orders.order_number), act: 'show', wait: 900 },
    ] },
  ] };
};

// ── Business settings ────────────────────────────────────────────────────────────────────────────────────────────────
const openBusiness = (tab) => [
  { say: 'Open “Settings” on the left.', at: (p) => group(p, 'Settings'), wait: 900 },
  { say: 'Tap “Business”.', at: (p) => link(p, 'Business'), wait: 900 },
  ...(tab ? [{ say: `Tap “${tab}”.`, at: (p) => sub(p, tab), wait: 900 }] : []),
];
const label = (p, text) => main(p).getByText(text, { exact: true }).locator('xpath=following-sibling::*[1]');
const heading = (p, name) => main(p).getByRole('heading', { name, exact: true });

L['settings-1-profile'] = (f) => {
  const b = f.D.business; const S = f.D.ext.settings;
  return { title: 'Your business details', segments: [at('/dashboard', [
    ...openBusiness(),
    { say: `“Profile” opens first: ${f.biz}'s name, address, phone and KRA PIN, as they print on receipts and reports.`, at: (p) => heading(p, 'Business details').locator('..'), act: 'show', part: [0, 0.5] },
    { say: 'Change what is out of date. A new phone number, for example.', at: (p) => label(p, 'Phone'), act: 'type', value: '0722 555 010' },
    { say: `VAT is ${b.vat_rate}%.${Number(b.ctl_rate) > 0 ? ` The Catering Levy, ${b.ctl_rate}%, is charged on top and shows on receipts.` : ' The Catering Levy is 0: it does not apply to a shop.'}`, at: (p) => label(p, 'VAT rate (%)').locator('..'), act: 'show' },
    { say: 'Tap “Save business details”.', at: (p) => btn(p, 'Save business details') },
    { say: 'Saved.', at: (p) => p.getByText('Business profile saved'), act: 'show', wait: 300 },
    { say: `“Receipt text” prints at the top and bottom of every receipt. The top now reads: “${S.receipt_header}”.`, at: (p) => heading(p, 'Receipt text').locator('..'), act: 'show' },
    { say: 'Change the line at the bottom.', at: (p) => label(p, 'Footer (bottom of receipt)'), act: 'type', value: `Thank you for ${f.hotel ? 'dining' : 'shopping'} with us! Karibu tena.` },
    { say: 'Tap anywhere outside the box: it saves by itself.', at: (p) => heading(p, 'Receipt text') },
    { say: 'Saved. Every POS prints the new line from its next update.', at: (p) => p.getByText('Saved', { exact: true }), act: 'show', wait: 300 },
    { say: '“Business day ends at”: a bar open past midnight sets it later, so late sales count to the night before.', at: (p) => main(p).getByTestId('business-day-cutoff').locator('..'), act: 'show' },
  ])] };
};

L['settings-2-branding'] = (f) => ({ title: 'Your logo and colours', segments: [at('/dashboard', [
  ...openBusiness('Branding'),
  { say: `${f.biz}'s logo: on the dashboard menu, the POS lock screen and, when ticked, on customer receipts.`, at: (p) => heading(p, 'Logo').locator('..'), act: 'show', wait: 900 },
  { say: '“Brand colours”: the primary colour is on buttons, the menu and the pay button.', at: (p) => p.getByTestId('brand-colours'), act: 'show', part: [0, 0.55] },
  { say: 'Pick a second colour from your logo. Tap “Set secondary”.', at: (p) => p.getByTestId('logo-colours').getByRole('radio', { name: 'Set secondary' }) },
  { say: 'Tap your logo\'s other colour.', at: (p) => p.getByTestId('logo-colour').filter({ hasNotText: 'primary' }).first() },
  { say: 'The preview shows the dashboard and the POS with both colours before you save.', at: (p) => p.getByTestId('brand-colours-preview'), act: 'show', wait: 600 },
  { say: 'Tap “Save” at the bottom.', at: (p) => p.getByTestId('branding-save-bar').getByRole('button', { name: 'Save', exact: true }) },
  { say: 'Saved. Each POS takes the new colours within about 20 seconds, with no restart.', at: (p) => p.getByTestId('branding-save-bar'), act: 'show', wait: 900 },
])] });

L['settings-3-branches'] = (f) => {
  const card = (p, n) => main(p).getByText(n, { exact: true }).first().locator('xpath=ancestor::div[contains(@class,"rounded-xl")][1]');
  return { title: 'Your branches', segments: [at('/dashboard', [
    ...openBusiness('Branches'),
    { say: `Your branches: ${f.b1}, the main one, and ${f.b2}. ZapTill adds a new branch for you: tap “Contact ZapTill to add a branch”.`, at: (p) => card(p, f.b1).locator('..'), act: 'show', wait: 900 },
    { say: '“Edit” changes a branch\'s name, address and phone. “Set as Main” makes it the main branch.', at: (p) => card(p, f.b2), act: 'show' },
    { say: `Tap “View Detail” on ${f.b2}.`, at: (p) => card(p, f.b2).getByRole('link', { name: /View Detail/ }), wait: 1200 },
    { say: `${f.b2} at a glance: its staff, its products, and how many run low.`, at: (p) => main(p).getByText('Low Stock', { exact: true }).locator('xpath=ancestor::div[contains(@class,"grid")][1]'), act: 'show' },
    { say: 'A branch follows the business\'s receipt text and hours, unless you override them here.', at: (p) => main(p).getByRole('heading', { name: /^Receipt & hours/ }).locator('..'), act: 'show' },
    { say: 'Give this branch its own receipt footer. Tick “Override for this branch” beside “Receipt footer”.', at: (p) => main(p).getByText('Override for this branch').nth(1), wait: 600 },
    { say: 'Type its own line.', at: (p) => main(p).locator('textarea').first(), act: 'type', value: `Thank you for visiting us in ${f.b2}!` },
    { say: 'Tap anywhere outside the box: it saves by itself.', at: (p) => main(p).getByRole('heading', { name: /^Receipt & hours/ }) },
    { say: `Saved. ${f.b2}'s receipts print their own footer; ${f.b1} keeps the business's.`, at: (p) => main(p).locator('textarea').first(), act: 'show', wait: 600 },
  ])] };
};

L['settings-4-payments'] = (f) => {
  const pay = (p) => p.getByTestId('business-payment-methods');
  return { title: 'Ways to pay', segments: [at('/dashboard', [
    ...openBusiness('Payments'),
    { say: 'The ways to pay that every POS offers. Switched on: cash, M-Pesa, card, on account and Glovo.', at: (p) => pay(p), act: 'show', wait: 900 },
    { say: `${f.hotel ? 'Guests' : 'Customers'} pay by Airtel Money too? Switch it on.`, at: (p) => pay(p).getByRole('switch', { name: /Airtel Money/ }) },
    { say: 'On. Each POS offers it from its next update. A branch can choose its own list, in Branches.', at: (p) => pay(p).getByRole('switch', { name: /Airtel Money/ }), act: 'show', wait: 600 },
    { say: 'Another way you take money? Type it under “Your own payment methods”.', at: (p) => main(p).getByPlaceholder('e.g. Coop Card'), act: 'type', value: 'Coop Card' },
    { say: 'Tap “Add”.', at: (p) => btn(p, 'Add') },
    { say: 'Coop Card is added: at the POS and in your payment reports. “Active” turns one off for a while.', at: (p) => main(p).getByRole('button', { name: 'Coop Card', exact: true }).locator('..'), act: 'show', wait: 900 },
    { say: '“Delivery platforms” sets how much more an item costs on Glovo, Uber Eats and Bolt Food.', at: (p) => heading(p, /Delivery platforms/).locator('xpath=ancestor::section[1]'), act: 'show' },
  ])] };
};

L['settings-5-voids'] = (f) => ({ title: 'Voids and refunds', segments: [at('/dashboard', [
  ...openBusiness('Voids, refunds & delivery'),
  { say: 'Voids and refunds are done by managers and by you, never by cashiers. These are your rules for them.', at: (p) => main(p).getByText(/^Voids and refunds are done by managers/), act: 'show', wait: 900 },
  { say: 'How long after a sale a manager may still void it: 30 minutes. Make it 15.', at: (p) => main(p).getByTestId('void-window-minutes'), act: 'type', value: '15' },
  { say: 'With no internet, a POS refunds only in the ways ticked here. Tick “M-Pesa”.', at: (p) => main(p).getByTestId('offline-method-mpesa') },
  { say: 'Both are saved. After 15 minutes a sale can only be refunded, not voided.', at: (p) => heading(p, 'Refunds while a POS is offline').locator('..'), act: 'show', wait: 600 },
  { say: '“Allow free delivery” lets the POS waive the delivery fee. You can also make delivery free above a bill amount.', at: (p) => main(p).getByTestId('free-delivery').locator('xpath=../..'), act: 'show' },
])] });

L['settings-6-pos-options'] = (f) => {
  const key = f.hotel ? 'pay_before_kitchen' : 'delivery_fee';
  const row = (p, k) => main(p).getByTestId(`pos-option-${k}`).locator('xpath=..');
  return { title: 'POS options', segments: [at('/dashboard', [
    ...openBusiness('POS options'),
    { say: 'How the POS works across the business. Each switch says what it does; each desktop POS follows on its next sync.', at: (p) => main(p).getByTestId('pos-options'), act: 'show', wait: 900, part: [0, 0.5] },
    { say: '“Online (web) POS” lets staff sell on the web too, from “Open POS” on the dashboard.', at: (p) => main(p).getByText('Online (web) POS', { exact: true }).locator('xpath=../..'), act: 'show' },
    { say: '“Sign-in codes”: the owner and managers type a 6-digit code after their password.', at: (p) => row(p, 'login_codes'), act: 'show' },
    f.hotel
      ? { say: '“Pay before kitchen”: takeaway and delivery orders reach the kitchen only once paid. Switch it on.', at: (p) => main(p).getByTestId(`pos-option-${key}`) }
      : { say: 'Do you deliver? “Delivery fee and rider” asks for the rider\'s name and a delivery fee. Switch it on.', at: (p) => main(p).getByTestId(`pos-option-${key}`) },
    { say: 'On, straight away: no save button.', at: (p) => row(p, key), act: 'show', wait: 600 },
    { say: '“Open POS on the phone app”: who may sell from the owner and manager phone app.', at: (p) => main(p).getByText('Open POS on the phone app', { exact: true }).locator('xpath=ancestor::div[contains(@class,"rounded-xl")][1]'), act: 'show', part: [0, 0.6] },
  ])] };
};

L['settings-7-loss'] = (f) => ({ title: 'Loss prevention', segments: [at('/dashboard', [
  ...openBusiness('Loss prevention'),
  { say: 'ZapTill watches for unusual patterns and lists the ones worth a look on the “Watch list”. A warning to look into, never an accusation.', at: (p) => main(p).getByTestId('loss-enabled').locator('..'), act: 'show', wait: 900 },
  { say: `“${f.hotel ? 'Orders' : 'Sales'} voided after payment”: flagged from 2 in a day.`, at: (p) => main(p).getByTestId('loss-kind-paid_voids'), act: 'show' },
  { say: '“Big discounts” are flagged above 20% of the bill. Make it 15.', at: (p) => main(p).getByTestId('loss-discount_percent'), act: 'type', value: '15', then: (p) => main(p).getByTestId('loss-discount_percent').fill('15') },
  { say: 'Who is told: you, partners and managers, in the bell at the top. Nobody is told about themselves.', at: (p) => main(p).getByTestId('loss-recipients'), act: 'show' },
  { say: 'Tap “Save”.', at: (p) => btn(p, 'Save') },
  { say: 'Saved. The Watch list uses 15% from its next hourly check.', at: (p) => main(p).getByText('✓ Saved'), act: 'show', wait: 300 },
])] });

L['settings-8-credit'] = (f) => ({ title: 'Who approves credit sales', segments: [at('/dashboard', [
  ...openBusiness('Credit approvals'),
  { say: 'Off: anyone allowed to sell on account approves a sale, within the customer\'s credit limit.', at: (p) => main(p).getByTestId('credit-approvers').locator('div.rounded-xl').first(), act: 'show', wait: 900 },
  { say: 'Switch it on to choose who approves, branch by branch.', at: (p) => main(p).getByTestId('credit-approval-switch') },
  { say: `Tick who approves at ${f.b1}. With nobody ticked, only you do.`, at: (p) => main(p).getByTestId('approvers-br-1'), act: 'show', wait: 600 },
  { say: `Tick ${f.manager}, the manager.`, at: (p) => main(p).getByTestId('approvers-br-1').getByText(f.manager, { exact: true }) },
  { say: `At ${f.b2}, tick ${f.manager2}.`, at: (p) => main(p).getByTestId('approvers-br-2').getByText(f.manager2, { exact: true }) },
  { say: 'Tap “Save”.', at: (p) => main(p).getByTestId('credit-approvers-save') },
  { say: 'Saved. Each POS asks them to approve a sale on account from its next customer list.', at: (p) => main(p).getByText(/^Saved\. The points of sale/), act: 'show', wait: 300 },
])] });

L['settings-9-tables'] = (f) => {
  const t = f.D.tables.filter((x) => x.branch_id === 'br-1');
  const zones = [...new Set(t.map((x) => x.zone))];
  return { title: 'Tables', segments: [at('/dashboard', [
    ...openBusiness('Restaurant setup'),
    { say: `${f.b1}'s tables: ${t.length}, with ${t.reduce((s, x) => s + x.capacity, 0)} seats, in ${zones.length} sections.`, at: (p) => main(p).getByText('Total tables', { exact: true }).locator('xpath=ancestor::div[contains(@class,"grid")][1]'), act: 'show', wait: 900 },
    { say: 'Tap “Add Table”.', at: (p) => btn(p, /Add Table$/, false), wait: 600 },
    { say: 'Its name or number, as the waiters call it.', at: (p) => modal(p).getByPlaceholder('e.g. T1, Table 12, Booth A'), act: 'type', value: 'T9' },
    { say: 'How many it seats.', at: (p) => modal(p).locator('input[type="number"]').first(), act: 'type', value: '6' },
    { say: 'Its section.', at: (p) => modal(p).getByPlaceholder('e.g. Main Hall, Terrace'), act: 'type', value: 'Terrace' },
    { say: 'Its shape on the POS floor plan: round.', at: (p) => modal(p).getByRole('button', { name: 'Round' }) },
    { say: 'Tap “Create table”.', at: (p) => modal(p).getByRole('button', { name: 'Create table' }) },
    { say: 'T9 is on the Terrace. The POS shows it with its next update.', at: (p) => main(p).getByText(/^Terrace$/i).locator('xpath=../..'), act: 'show', wait: 900 },
    { say: '“Floor Plan” sets where each table sits on the POS screen.', at: (p) => btn(p, /Floor Plan/, false), act: 'show' },
  ])] };
};

L['settings-9-scanner'] = (f) => {
  const row = (p, text) => main(p).getByText(text, { exact: true }).locator('xpath=../..');
  return { title: 'Scanner and barcodes', segments: [at('/dashboard', [
    ...openBusiness('Minimart setup'),
    { say: 'How the scanner behaves at every POS.', at: (p) => heading(p, 'Scanner behaviour').locator('..'), act: 'show', wait: 900 },
    { say: 'Should a cashier need a manager to hold a sale? Switch on “Hold order requires manager PIN”.', at: (p) => row(p, 'Hold order requires manager PIN').getByRole('switch') },
    { say: 'On, and saved.', at: (p) => row(p, 'Hold order requires manager PIN'), act: 'show', wait: 600 },
    { say: 'Tap “Products & Barcodes”.', at: (p) => btn(p, /Products & Barcodes/, false), wait: 900 },
    { say: 'Every product with its barcode and PLU code. Search for one.', at: (p) => main(p).getByPlaceholder('Search by name, barcode or PLU…'), act: 'type', value: 'Beef' },
    { say: 'Beef is sold by weight, with PLU 101. “Edit” sets a product\'s barcode, PLU and how it is sold.', at: (p) => main(p).locator('table tbody tr').first(), act: 'show', wait: 600 },
  ])] };
};

L['settings-10-mpesa'] = (f) => {
  const def = f.D.ext.config.mpesa.default;
  const paysTo = def.type === 'CustomerPayBillOnline' ? `Paybill ${def.shortcode}` : `Buy Goods ${def.tillNumber}`;
  const branch = (p, n) => main(p).getByTestId('mpesa-branch').filter({ hasText: n });
  const c2b = (p, n) => main(p).getByTestId('c2b-branch').filter({ hasText: n });
  return { title: 'M-Pesa payments', segments: [at('/dashboard', [
    ...openBusiness('M-Pesa (STK push)'),
    { say: `The M-Pesa prompt on the customer's phone is paid to ${paysTo}, the business default.`, at: (p) => main(p).getByText('Business default', { exact: true }).locator('xpath=ancestor::div[contains(@class,"p-4")][1]'), act: 'show', wait: 900 },
    { say: 'Tap “Test connection”. Nobody is charged.', at: (p) => main(p).getByText('Business default', { exact: true }).locator('xpath=ancestor::div[contains(@class,"p-4")][1]').getByRole('button', { name: 'Test connection' }) },
    { say: 'Safaricom accepted the details.', at: (p) => main(p).getByText(/^Connected/).first(), act: 'show', wait: 600 },
    { say: `${f.b1} and ${f.b2} use the default. A branch paid to another number gets its own: “Give it its own”.`, at: (p) => branch(p, f.b2).getByRole('button', { name: 'Give it its own' }), wait: 600 },
    { say: 'Its own shortcode, then the key, secret and passkey from the Safaricom Daraja portal. Once saved, a secret is never shown again.', at: (p) => main(p).getByTestId('mpesa-form'), act: 'show' },
    { say: '“Payment notifications”: when a customer pays your number from their own phone, the POS lists the payment for the cashier.', at: (p) => main(p).getByTestId('mpesa-c2b-settings'), act: 'show', part: [0, 0.6] },
    { say: `Tick “Payment notifications” for ${f.b1}.`, at: (p) => c2b(p, f.b1).getByText('Payment notifications', { exact: true }) },
    { say: 'Then tap “Register with Safaricom”. Read the warning first: a number reports its payments to one place only.', at: (p) => c2b(p, f.b1), act: 'show', wait: 600 },
  ])] };
};

L['settings-11-kra'] = (f) => ({ title: 'KRA eTIMS', segments: [at('/dashboard', [
  ...openBusiness('KRA eTIMS'),
  { say: `eTIMS is set up for each branch. This is ${f.b1}, the branch chosen at the top left.`, at: (p) => heading(p, 'KRA eTIMS').locator('..'), act: 'show', wait: 900 },
  { say: `Your KRA PIN is ${f.D.business.tax_pin}. Switch fiscalisation on once KRA has given this branch its details.`, at: (p) => main(p).getByText('Enable eTIMS fiscalisation', { exact: true }).locator('xpath=ancestor::div[contains(@class,"rounded-xl")][1]'), act: 'show' },
  { say: 'Start on “Sandbox”, KRA\'s test system, and move to live when it works.', at: (p) => main(p).locator('select', { has: p.locator('option', { hasText: 'Sandbox' }) }), act: 'show' },
  { say: 'Type the branch ID KRA gave this branch.', at: (p) => main(p).getByPlaceholder('00'), act: 'type', value: '00' },
  { say: 'Tap “Save settings”.', at: (p) => btn(p, 'Save settings') },
  { say: 'Then “Register control unit” registers the branch with KRA.', at: (p) => btn(p, 'Register control unit'), act: 'show', wait: 600 },
  { say: '“Fiscalisation health” counts the receipts signed, waiting and failed.', at: (p) => main(p).getByText('Fiscalisation health', { exact: true }).locator('xpath=ancestor::div[contains(@class,"rounded-xl")][1]'), act: 'show' },
], { as: 'owner', branch: 'br-1' })] });

L['settings-12-webhooks'] = (f) => {
  const h = f.D.ext.config.hooks[0];
  const card = (p) => main(p).getByText(h.url, { exact: true }).locator('xpath=ancestor::div[contains(@class,"rounded-xl")][1]');
  return { title: 'Webhooks', segments: [at('/dashboard', [
    ...openBusiness('Webhooks'),
    { say: 'A webhook sends each finished order to another system, your accounting for example, the moment it happens.', at: (p) => card(p), act: 'show', wait: 900 },
    { say: 'Tap “Send test”.', at: (p) => card(p).getByRole('button', { name: 'Send test' }) },
    { say: 'The other system answered.', at: (p) => card(p).getByText(/^✓/), act: 'show', wait: 600 },
    { say: 'Tap “Deliveries”.', at: (p) => card(p).getByRole('button', { name: 'Deliveries' }), wait: 900 },
    { say: 'Each order sent: when, which event, and the answer. 200 means it arrived.', at: (p) => card(p).locator('table'), act: 'show' },
    { say: '“Add endpoint” sends to another address too.', at: (p) => btn(p, /Add endpoint/, false), act: 'show' },
  ])] };
};

L['settings-13-scale'] = (f) => {
  const beef = f.D.products.find((x) => x.plu_code === '101');
  return { title: 'Scale labels', segments: [at('/dashboard', [
    ...openBusiness('Scale labels'),
    { say: 'Items sold by weight are weighed on a label scale. The label\'s barcode carries the item\'s scale code and its price.', at: (p) => heading(p, 'Scale labels').locator('..'), act: 'show', wait: 900 },
    { say: 'Your scale: “Standard — price on the label”. Choose your scale\'s make if it is listed.', at: (p) => main(p).getByTestId('scale-preset'), act: 'show' },
    { say: 'Check it with one label. Scan it here, or type its 13 digits.', at: (p) => main(p).getByTestId('scale-test-input'), act: 'type', value: '2100101005206' },
    { say: `It reads: ${beef.name}, 0.8 kg at KES ${beef.base_price} a kg, KES 520. The POS rings it up the same way.`, at: (p) => main(p).getByTestId('scale-test-result'), act: 'show', wait: 600 },
    { say: 'A product\'s scale code is set on the product: Products, “Sold by weight”, “Scale code”.', at: (p) => main(p).getByText(/items? sold by weight/), act: 'show' },
  ])] };
};

// ── The order of each series, per business ───────────────────────────────────────────────────────────────────────────
const ORDER = {
  Customers: { hotels: ['customers-1-list', 'customers-2-new', 'customers-3-credit', 'customers-4-give-credit', 'customers-5-repayment', 'customers-6-confirm', 'customers-7-reservation', 'customers-8-waitlist'],
    minimarts: ['customers-1-list', 'customers-2-new', 'customers-3-credit', 'customers-4-give-credit', 'customers-5-repayment', 'customers-6-confirm'] },
};
for (const biz of ['hotels', 'minimarts']) (ORDER['Staff and access'] ||= {})[biz] = ['staff-1-add', 'staff-2-roles', 'staff-3-new-role', 'staff-4-sign-in', 'staff-5-attendance', 'staff-6-fix-punch'];
ORDER['Devices and printers'] = { hotels: ['devices-1-terminals', 'devices-2-approve', 'devices-3-printers', 'devices-4-stations', 'devices-5-kds'],
  minimarts: ['devices-1-terminals', 'devices-2-approve', 'devices-3-printers', 'devices-4-stations'] };
ORDER['Business settings'] = { hotels: ['settings-1-profile', 'settings-2-branding', 'settings-3-branches', 'settings-4-payments', 'settings-5-voids', 'settings-6-pos-options', 'settings-7-loss', 'settings-8-credit', 'settings-9-tables', 'settings-10-mpesa', 'settings-11-kra', 'settings-12-webhooks'],
  minimarts: ['settings-1-profile', 'settings-2-branding', 'settings-3-branches', 'settings-4-payments', 'settings-5-voids', 'settings-6-pos-options', 'settings-7-loss', 'settings-8-credit', 'settings-9-scanner', 'settings-10-mpesa', 'settings-11-kra', 'settings-12-webhooks', 'settings-13-scale'] };
const cache = {};
module.exports = (biz, id) => {
  const f = cache[biz] ||= facts(biz);
  const [series, by] = Object.entries(ORDER).find(([, o]) => o[biz].includes(id));
  const list = by[biz]; const i = list.indexOf(id);
  const lesson = L[id](f);
  const nextId = list[i + 1];
  return { id, series, n: i + 1, title: lesson.title, ...(nextId ? { next: L[nextId](f).title } : {}), segments: lesson.segments };
};
