/**
 * permissionText.ts — the words the owner reads for each permission key on Settings › Roles and permissions: its label
 * and what it lets the person see or do, in the owner's words.
 *
 * The keys and the rules are in permissions.ts (@zaptill/core/permissions). The words are kept here, apart, because the
 * POS checks keys from its first screen and these words would only weigh down its start-up (2026-12-27: the desktop
 * POS's start-up chunk went over its 460 kB budget; this file is ~20 kB of it). Only the screens that SHOW the catalogue
 * (the Roles screen, the web POS drawer's "you may not" notes, the cloud's catalogue rows and route) import it.
 *
 * Here the catalogue is the same as permissions.ts — every export of that module — except that PERMISSIONS and
 * permissionsForType give each key WITH its words. A new key goes in both files; test-permission-catalogue fails CI on
 * a key without words or words without a key.
 */
import { PERMISSIONS as KEYS, permissionsForType as keysForBusiness, type PermissionDef } from './permissions';

export * from './permissions';

export interface PermissionWords {
  label: string;
  /** What it lets the person see or do, in the owner's words. */
  description: string;
}

/** A catalogue key with the words the owner reads. */
export interface PermissionEntry extends PermissionDef, PermissionWords {}

/** Every fine key's words, in catalogue order. */
export const PERMISSION_TEXT: Readonly<Record<string, PermissionWords>> = {
  'orders.create': { label: 'Sell', description: 'Ring up sales, hold and recall bills, send orders to the kitchen and take payment' },
  'sales.discount': { label: 'Give discounts', description: 'Give a discount on a sale, up to the business\'s discount limit' },
  'sales.discount_preset': { label: 'Apply set-up discounts and promo codes', description: 'Apply a discount or a promo code the business has set up (typing an amount needs Give discounts)' },
  'sales.void': { label: 'Void sales', description: 'Void a sale within the void window (with a reason)' },
  'sales.refund': { label: 'Refund sales', description: 'Refund a completed sale (with a reason)' },
  'sales.reprint': { label: 'Reprint receipts', description: 'Reprint a receipt from the sales history' },
  'sales.history_all': { label: 'See every cashier\'s sales', description: 'The sales history shows every cashier\'s sales, not only their own' },
  'sales.history_total': { label: 'See a running total in History', description: 'In History, see the number of orders and the sales of whatever the filters show (not only the page on screen).' },
  'sales.history_all_payments': { label: 'See all payments in History', description: 'In History, see sales paid by every method. Without this, a cashier sees only cash sales (a split sale shows only its cash part).' },
  'sales.approve_kitchen_void': { label: 'Approve removing items sent to the kitchen', description: 'Approve with their PIN taking an item off an order after it was sent to the kitchen or bar' },
  'invoice.create': { label: 'Raise invoices', description: 'Raise an invoice for an order or a customer' },
  'shifts.cash_movements': { label: 'Record cash in', description: 'Put cash into their drawer, with a reason, with nobody approving it (without this, a manager approves each cash in with their PIN)' },
  'shifts.cash_out': { label: 'Record cash out / pay-outs', description: 'Take cash out of their drawer, with a reason - a manager approves every one with their PIN' },
  'expenses.record': { label: 'Record expenses', description: 'Record an expense paid from their drawer - a manager approves every one with their PIN' },
  'shifts.confirm': { label: 'Approve with their PIN', description: 'Approve cash out, expenses and removing items sent to the kitchen, confirm cashiers\' drawers and see the expected cash' },
  'shifts.approve_payout': { label: 'Approve cash out and drawer expenses with their PIN', description: 'Approve with their PIN a cash out, a pay-out or an expense paid from a drawer, and a cash in by someone without Record cash in' },
  'shifts.force_close': { label: 'Force-close a drawer', description: 'Close another person\'s drawer without a cash count (it shows as unreconciled)' },
  'shifts.close_day': { label: 'Close the day', description: 'Close the trading day on a till (Close Day) - the way out of the day lock' },
  'shifts.close_branch': { label: 'Close the branch', description: 'Close Branch on the branch server: confirm the day totals of every till and close every till day' },
  'shifts.see_shift_sales': { label: 'See own shift sales at close', description: 'When closing a shift, see the sales total and number of orders for the shift. The count stays blind — never the expected cash or the difference (a drawer confirmation shows those).' },
  'reports.overview': { label: 'Overview', description: 'The Overview page: today\'s sales, orders and open drawers' },
  'reports.sales': { label: 'Sales reports', description: 'Master / DSR, daily and hourly sales, payment methods and order channels' },
  'reports.analytics': { label: 'Analytics', description: 'The Analytics pages: trends, menu engineering, branch comparisons and recommendations (money leaks also need Voids, refunds and exceptions)' },
  'reports.items': { label: 'Item mix and menu matrix', description: 'What sold, by product and category' },
  'reports.staff': { label: 'Staff performance', description: 'Sales, voids and refunds by cashier' },
  'reports.shifts': { label: 'Shift reports and Z-reports', description: 'Each drawer\'s report: expected cash, counted cash and the difference' },
  'reports.voids': { label: 'Voids, refunds and exceptions', description: 'Voids and refunds, price differences on offline sales and other exceptions' },
  'reports.audit': { label: 'Audit trail', description: 'Download the audit trail of voids, refunds, discounts and other changes, with who made them' },
  'reports.inventory': { label: 'Inventory report', description: 'Stock movement and value over a period' },
  'reports.fuel': { label: 'Fuel reports', description: 'Fuel sales, wet stock and the pump monitor' },
  'reports.tax': { label: 'Tax report', description: 'VAT and levy by branch and category, and eTIMS invoices' },
  'reports.costs': { label: 'Costs, margins and profit', description: 'Food cost, cost prices, margins, net profit and profit and loss' },
  'reports.labour': { label: 'Labour cost', description: 'Sales per labour hour and labour cost' },
  'reports.monthly_pack': { label: 'Monthly pack', description: 'The monthly books: daily sales, expenses, cash and M-Pesa books' },
  'reports.payments': { label: 'Payment exceptions', description: 'M-Pesa payments that did not match a sale' },
  'reports.export': { label: 'Download reports', description: 'Download Excel and the exports (sales, items, shifts, profit and loss, expenses, audit)' },
  'orders.view_all': { label: 'Orders, shifts and turnover pages', description: 'See every order of the branch, its shifts and table turnover' },
  'products.view': { label: 'See the menu', description: 'Read the menu and its prices' },
  'menu.edit': { label: 'Edit the menu', description: 'Add and change products, categories, variants, choices, extras and combos' },
  'menu.delete': { label: 'Delete products, categories and menus', description: 'Delete products, categories, menus, variants, choices, extras and combos' },
  'menu.bulk': { label: 'Bulk changes to the menu', description: 'Import products from a spreadsheet, change the tax or stock tracking of many items at once and generate barcodes' },
  'menu.prices': { label: 'Change prices', description: 'Change selling prices, branch prices and bulk prices' },
  'menu.offers': { label: 'Discounts and offers', description: 'Set up discounts, promotions and offers' },
  'menu.promotions': { label: 'Promotions', description: 'Create, change and delete promotions, which run at every branch' },
  'menu.recipes': { label: 'Recipes and packaging', description: 'What each product uses from stock' },
  'menu.costs': { label: 'See cost prices', description: 'Cost prices and margins wherever they appear (menu, deliveries, stock)' },
  'menu.costs_edit': { label: 'Change cost prices', description: 'Change the cost price of products, one at a time or many at once' },
  'inventory.view': { label: 'See stock levels', description: 'Stock levels of the branch' },
  'inventory.receive': { label: 'Receive deliveries', description: 'Suppliers, purchase orders and receiving deliveries' },
  'suppliers.manage': { label: 'Add, change and remove suppliers', description: 'Supplier records: names, contacts and payment details (seeing the suppliers comes with Receive deliveries)' },
  'inventory.order': { label: 'Purchase orders', description: 'Raise, change and cancel purchase orders to suppliers' },
  'inventory.reorder': { label: 'Reorder levels', description: 'Set the low-stock level of products and ingredients' },
  'inventory.transfer': { label: 'Transfer stock', description: 'Send stock to another branch and receive transfers' },
  'inventory.count': { label: 'Count stock', description: 'Take part in a stock count (they never see the expected figure)' },
  'inventory.waste': { label: 'Record wastage', description: 'Write off spoiled, expired or damaged stock, with a reason' },
  'inventory.count_freeze': { label: 'Stock count freeze', description: 'Choose whether a stock count stops sales of the items being counted' },
  'inventory.adjust': { label: 'Adjust stock', description: 'Change a stock figure by hand, review counts and close batches' },
  'inventory.count_review': { label: 'Review and post stock counts', description: 'See the expected figures of a stock count, ask for a recount and post the count to stock' },
  'ingredients.manage': { label: 'Ingredient list', description: 'Add and change ingredients' },
  'payables.manage': { label: 'Supplier bills and payments', description: 'What is owed to suppliers, their bills and paying them' },
  'payables.pay': { label: 'Pay suppliers', description: 'Record a payment to a supplier and void one' },
  'payables.view': { label: 'See supplier bills', description: 'See supplier bills, payments and returns, without recording or paying them' },
  'customers.view': { label: 'See customers', description: 'Customer records, points and credit balances' },
  'customers.contacts': { label: 'See customer phone numbers and e-mails', description: 'Full phone numbers and e-mail addresses wherever customers appear: lists, credit, orders, M-Pesa payers and Analytics (without it they are masked - finding a customer by typing their number still works)' },
  'customers.history': { label: 'See what a customer bought', description: 'A customer purchases, visits and insights' },
  'customers.edit': { label: 'Add and edit customers', description: 'Add customers and change their details' },
  'customers.delete': { label: 'Remove customers', description: 'Remove a customer record (also how a request to erase the data of a customer is honoured)' },
  'customers.credit': { label: 'Customer credit', description: 'Approve sales on account with their PIN, set credit limits, record repayments and adjust balances' },
  'customers.credit_payment': { label: 'Record credit repayments', description: 'Record a payment a customer makes towards what they owe on account' },
  'customers.credit_adjust': { label: 'Adjust or write off credit balances', description: 'Correct the balance of a customer on account or write it off, with a reason' },
  'customers.credit_limit': { label: 'Set credit limits', description: 'Give, change or remove the credit limit of a customer on account' },
  'expenses.view': { label: 'See expenses', description: 'The expenses list and its totals' },
  'expenses.manage': { label: 'Record expenses', description: 'Record, change and remove expenses and expense types, and record entries in the monthly pack' },
  'expenses.edit': { label: 'Change or remove recorded expenses', description: 'Change or remove an expense that was already recorded' },
  'expenses.types': { label: 'Expense types', description: 'Add, rename and remove expense types' },
  'expenses.monthly': { label: 'Monthly pack entries', description: 'Record and remove entries in the cash and M-Pesa books of the monthly pack' },
  'staff.view': { label: 'See staff', description: 'The staff list of their branch' },
  'staff.contacts': { label: 'See staff phone numbers and e-mails', description: 'Phone numbers and e-mail addresses on the staff list (without it they are hidden)' },
  'staff.edit': { label: 'Add and edit staff', description: 'Add staff, set PINs and branches, and deactivate staff — never with more rights than they hold themselves' },
  'staff.pins': { label: 'Set and reset PINs and sign-in codes', description: 'Set the PIN and the approval PIN of staff and reset their sign-in codes' },
  'staff.access': { label: 'Give a person their own rights', description: 'Give or take away rights for one person beyond their role - never more than they hold themselves' },
  'staff.pay': { label: 'Set staff pay rates', description: 'The hourly pay rate of each person' },
  'staff.roles': { label: 'Roles and permissions', description: 'Change what each role may see and do — never beyond what they hold themselves' },
  'attendance.view': { label: 'See attendance', description: 'The Attendance report: who came in and when, hours worked, missed punch-outs and corrections (pay figures also need Set staff pay rates)' },
  'attendance.edit': { label: 'Correct attendance', description: 'Add or fix a punch with a reason (the original is kept) and link punches nobody was matched to' },
  'attendance.devices': { label: 'Attendance devices', description: 'Add and remove attendance devices, give people their device numbers and match the users found on a device' },
  'reservations.manage': { label: 'Reservations and waitlist', description: 'Take and change reservations and the waitlist' },
  'parking.manage': { label: 'Parking', description: 'Open, close and void parking tickets' },
  'parking.void': { label: 'Void parking tickets', description: 'Void a parking ticket, with a reason' },
  'fuel.manage': { label: 'Fuel pumps and tanks', description: 'Set pumps active or idle, record tank deliveries and set up pumps and tanks' },
  'fuel.deliveries': { label: 'Record fuel deliveries', description: 'Record a delivery of fuel into a tank' },
  'fuel.setup': { label: 'Set up pumps and tanks', description: 'Add, change and remove pumps and tanks' },
  'settings.business': { label: 'Business settings', description: 'Business profile, receipt and history rules, opening hours and tax rates' },
  'settings.tax': { label: 'Tax rates', description: 'The VAT and levy rates' },
  'settings.sales_rules': { label: 'Discount limit and selling rules', description: 'The discount limit, continuous operation and how the sales history is shown to cashiers' },
  'settings.branches': { label: 'Branches', description: 'Branch details and each branch\'s own settings' },
  'settings.pos_layout': { label: 'POS layout', description: 'How the POS screen is laid out at a branch (the categories in a side panel or across the top, for now)' },
  'settings.payments': { label: 'Payment methods', description: 'Which payment methods each branch takes, and the business\'s own methods' },
  'settings.mpesa': { label: 'M-Pesa number', description: 'Set the branch M-Pesa number customers pay to (Buy Goods till number, or Paybill and account number), set on the till, and the owner is told of every change' },
  'settings.reversals': { label: 'Void and refund rules', description: 'Who may void and refund, for how long after a sale, and what a till may do offline' },
  'settings.integrations': { label: 'Integrations', description: 'Webhooks, QR ordering and scheduled report emails' },
  'settings.webhooks': { label: 'Webhooks (send sales to another system)', description: 'Send every sale, with customer details, to another system at an address they choose' },
  'settings.report_emails': { label: 'Scheduled report e-mails', description: 'E-mail reports on a schedule to any address' },
  'settings.pos': { label: 'POS options', description: 'How the tills work: delivery fee and rider, pay later, pay before kitchen, sign-in codes and loyalty' },
  'receipt.manage': { label: 'Receipt text', description: 'The receipt\'s header and footer lines' },
  'stations.manage': { label: 'Printers and print stations', description: 'Printers, kitchen and bar stations and what prints where' },
  'tables.manage': { label: 'Tables and zones', description: 'The dining tables and floor zones' },
  'devices.approve': { label: 'Tills and devices', description: 'Approve, rename, retire and remove tills' },
  'devices.view': { label: 'See the POS devices', description: 'The list of POS devices, their state and the fleet' },
  'devices.retire': { label: 'Retire, remove or hand over POS devices', description: 'Retire a POS device, bring one back, remove one or authorise a hand-over to new hardware' },
  'etims.manage': { label: 'eTIMS / KRA', description: 'eTIMS set-up and KRA device registration' },
  'changes.approve': { label: 'Approve till changes', description: 'Approve or refuse menu and staff changes made on a till' },
  'changes.approve_staff': { label: 'Approve staff changes made on a POS', description: 'Approve or refuse new staff and PIN changes made on a POS' },
};

const withWords = (p: PermissionDef): PermissionEntry => ({ ...p, ...PERMISSION_TEXT[p.key] });

/** Every fine key with its words, in catalogue order. */
export const PERMISSIONS: PermissionEntry[] = KEYS.map(withWords);

/** The keys a business of this type is offered (A627), with their words. */
export function permissionsForType(businessType: string | null | undefined): PermissionEntry[] {
  return keysForBusiness(businessType).map(withWords);
}
