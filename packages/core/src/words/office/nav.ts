/**
 * office.nav — the back office's chrome (multilingual phase 4, docs/SCOPE-MULTILINGUAL.md §5.4): the web dashboard's
 * sidebar and the owner phone's tab bar and More sheet (DashboardLayout, MobileShell), and the desktop manager screens'
 * sidebar and top bar (ManagerPage, lib/managerNav.ts).
 *
 * A menu entry keeps its English label as its identity (the open group is remembered by it, the business-type relabels
 * compare it); only what is SHOWN goes through these words — navLabel() below maps an English label to its word.
 *
 * English here; Arabic and Kiswahili in messages/office/base.{ar,sw}.ts under 'office.nav.<key>' (words/define.ts).
 */
import { defineWords } from '../define';

export const OFFICE_NAV_WORDS = defineWords('office.nav', {
  // ── Web dashboard: menu entries (DashboardLayout NAV, the food relabels, businessTerms' group names) ──
  overview: 'Overview',
  analytics: 'Analytics',
  watchList: 'Watch list',
  attendance: 'Attendance',
  openPos: 'Open POS',
  kds: 'KDS',
  inventory: 'Inventory',
  approvals: 'Approvals',
  reservations: 'Reservations',
  menu: 'Menu',
  menus: 'Menus',
  departments: 'Departments',
  groups: 'Groups',
  catalogue: 'Catalogue',
  categories: 'Categories',
  products: 'Products',
  printLabels: 'Print labels',
  discounts: 'Discounts',
  offers: 'Offers',
  comboMeals: 'Combo Meals',
  stock: 'Stock',
  ingredients: 'Ingredients',
  purchaseOrders: 'Purchase Orders',
  suppliers: 'Suppliers',
  transfers: 'Transfers',
  otherBranches: 'Other branches',
  otherBranchesN: 'Other branches ({count})',
  stockCounts: 'Stock Counts',
  wastage: 'Wastage',
  expiry: 'Expiry',
  finance: 'Finance',
  orders: 'Orders',
  expenses: 'Expenses',
  reports: 'Reports',
  shiftReports: 'Shift Reports',
  tableTurnover: 'Table Turnover',
  openDrawers: 'Open Drawers',
  posAndDays: 'POS & Days',
  customers: 'Customers',
  creditAccounts: 'Credit Accounts',
  settings: 'Settings',
  usersAndAccess: 'Users and access',
  devicesAndPrinters: 'Devices and printers',
  business: 'Business',
  menuItems: 'Menu Items',
  menuSections: 'Menu Sections',
  specials: 'Specials',
  setMeals: 'Set Meals',
  barPackagedStock: 'Bar & Packaged Stock',
  // ── Web dashboard: the hover hints and the short sub-labels under a menu entry ──
  hintProducts: 'The items you sell',
  hintMenus: '{examples} — each holds some of your categories',
  hintCategoriesFood: 'Groups menu items into sections',
  hintCategoriesShop: 'Groups products into categories',
  hintIngredients: 'Raw materials that deplete automatically when a dish is sold',
  hintCounts: 'Count the shelf (blind); differences are reviewed before stock changes',
  hintWastage: 'What spoiled, expired or was damaged — the reason and what it cost',
  hintExpiry: 'Batches and expiry dates — what expires soon, what has expired',
  hintOtherBranches: 'How much another branch holds of an item, and asking it for some',
  hintInventoryFood: 'Countable packaged goods sold as-is (bottled drinks, snacks)',
  hintInventoryShop: 'Stock on hand for each product',
  subWhatYouSell: 'What you sell',
  subRawMaterials: 'Raw materials',
  subPackagedGoods: 'Packaged goods',
  // ── Web dashboard: the sidebar's own controls, the notifications, the phone's top bar ──
  lightMode: 'Light mode',
  darkMode: 'Dark mode',
  help: 'Help',
  signOut: 'Sign out',
  poweredBy: 'Powered by ZapTill',
  search: 'Search',
  searchDots: 'Search…',
  openMenu: 'Open the menu',
  notifications: 'Notifications',
  markAllRead: 'Mark all read',
  closeNotifications: 'Close notifications',
  noNotifications: 'No notifications yet',
  refresh: 'Refresh',
  // ── Owner phone: the bottom tabs and the More sheet ──
  home: 'Home',
  more: 'More',
  // ── Desktop manager screens: the sidebar groups and the tabs across the top (lib/managerNav.ts) ──
  sales: 'Sales',
  close: 'Close',
  itemMix: 'Item Mix',
  currentShift: 'Current shift',
  shiftReport: 'Shift report',
  monthlyPack: 'Monthly pack',
  creditSales: 'Credit sales',
  closeDay: 'Close Day',
  closeBranch: 'Close Branch',
  general: 'General',
  printing: 'Printing',
  staff: 'Staff',
  labels: 'Labels',
  // ── Desktop manager screens: the sidebar's foot and the top bar ──
  lockPos: 'Lock POS',
  lastSynced: 'Last synced: {when}',
  roleAtBranch: '{role} · {branch}',
  managerFallback: 'Manager',
  branchFallback: 'Branch',
  nothingForRole: 'Nothing here is open to your role. Use Open POS, or ask the owner (Settings › Roles and permissions).',
  toggleSidebar: 'Show or hide the menu',
  syncedNever: 'never',
  syncedToday: 'today {time}',
  syncedYesterday: 'yesterday {time}',
  sellRefusal: 'Your role can’t sell on this POS — ask a manager to add ‘Sell’ to your role in Settings › Roles.',
});

/** The word for a menu entry's English label, or null when the label has none (a page not in this list). */
export const NAV_LABEL_KEYS: Readonly<Record<string, keyof typeof OFFICE_NAV_WORDS.en>> = (() => {
  const out: Record<string, keyof typeof OFFICE_NAV_WORDS.en> = {};
  const labels: Array<keyof typeof OFFICE_NAV_WORDS.en> = [
    'overview', 'analytics', 'watchList', 'attendance', 'openPos', 'kds', 'inventory', 'approvals', 'reservations', 'menu',
    'menus', 'departments', 'groups', 'catalogue', 'categories', 'products', 'printLabels', 'discounts', 'offers',
    'comboMeals', 'stock', 'ingredients', 'purchaseOrders', 'suppliers', 'transfers', 'otherBranches', 'stockCounts',
    'wastage', 'expiry', 'finance', 'orders', 'expenses', 'reports', 'shiftReports', 'tableTurnover', 'openDrawers',
    'posAndDays', 'customers', 'creditAccounts', 'settings', 'usersAndAccess', 'devicesAndPrinters', 'business', 'menuItems',
    'menuSections', 'specials', 'setMeals', 'barPackagedStock', 'sales', 'close', 'itemMix', 'currentShift', 'shiftReport',
    'monthlyPack', 'creditSales', 'closeDay', 'closeBranch', 'general', 'printing', 'staff', 'labels', 'home', 'more',
    'subWhatYouSell', 'subRawMaterials', 'subPackagedGoods',
  ];
  for (const k of labels) out[OFFICE_NAV_WORDS.en[k] as string] = k;
  return out;
})();

/** A menu entry's label as the screen shows it: its word when the English label has one, else the label as it is. */
export function navLabel(label: string, say: (key: keyof typeof OFFICE_NAV_WORDS.en) => string): string {
  const key = NAV_LABEL_KEYS[label];
  return key ? say(key) : label;
}
