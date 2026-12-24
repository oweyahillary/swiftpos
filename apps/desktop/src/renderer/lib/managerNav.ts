/**
 * managerNav.ts — A351 (2026-09-28): the manager sidebar, grouped.
 *
 * Owner, on v0.6.16: "this menu is too long can we collapse some items like settings can have printer and staff, close
 * branch and close day, orders and shift" → "go with it". Eleven sidebar items become at most seven; a group opens as
 * ONE page with tabs across the top (one tap, the sidebar never moves under the cashier's finger):
 *
 *   Overview · Sales [Orders · Item Mix · Current shift · Shift report · Monthly pack] · Expenses · Close [Close Day · Close Branch]
 *   · Menu · Settings [General · Printing · Staff] · Stock
 *
 * A600 → owner, 2026-11-09 ("move restore to tech — a manager should not handle such works, they can mess big time"):
 * Backup (and restore) left Settings entirely. It lives only in Technician mode now; the automatic backups keep running.
 *
 * Rules:
 *   - A490: every tab is gated by its own FINE key (NavAccess); a group shows only the tabs the person may open,
 *     drops its tab bar when one is left, and leaves the sidebar when none is;
 *   - a group opens on the tab last used in it (while the manager screen is open), else its first — Close opens on
 *     Close Day, the everyday one; Close Branch is a deliberate second tap;
 *   - pages reached from inside another page (Menu → Import) stay in their group.
 *
 * Pure (no React, no posApi) so the test runs the real rules.
 */

export type TabKey =
  | 'overview' | 'orders' | 'items' | 'shift' | 'zreport' | 'expenses' | 'dayclose' | 'branchclose'
  | 'menu' | 'offers' | 'prices' | 'combos' | 'import' | 'settings' | 'printers' | 'staff' | 'stock' | 'wastage' | 'transfers' | 'monthly'
  | 'credit' | 'branchstock' | 'labels' | 'attendance';

export type GroupKey = 'overview' | 'sales' | 'expenses' | 'close' | 'menu' | 'settings' | 'stock' | 'attendance';

export interface NavTab { key: TabKey; label: string }
export interface NavGroup { key: GroupKey; label: string; tabs: NavTab[] }

/**
 * A490: what the person may open — each a FINE key of the catalogue (lib/access.ts `can`), never a role's name. A person
 * with no key for a page simply does not see it; a group with no page leaves the sidebar.
 */
export interface NavAccess {
  isRestaurant: boolean;
  /** reports.overview — the Overview page. */
  canOverview: boolean;
  /** orders.view_all — Orders. */
  canOrders: boolean;
  /** reports.items — Item Mix (restaurant). */
  canItems: boolean;
  /** reports.shifts or shifts.confirm — Current shift and Shift report. */
  canShifts: boolean;
  /** A466 / A481: reports.monthly_pack or expenses.manage — the monthly pack (A455), from the cloud. */
  canMonthly?: boolean;
  /** A545: customers.credit — Credit sales (every sale on account, confirmed or disputed by a manager). */
  canCredit?: boolean;
  /** expenses.view or expenses.manage — Expenses. */
  canExpenses: boolean;
  /** shifts.close_day — Close Day (dayService mayCloseDay's rule). */
  canCloseDay: boolean;
  /** A520: shifts.close_branch — Close Branch (dayService mayCloseBranch). Absent = as close_day (an older caller). */
  canCloseBranch?: boolean;
  /** A520 (owner, 2026-10-17: "Server should not have close day, it should have close branch only, it's confusing to the
   *  manager"): this machine is the branch server (device_role node / office) — Close shows Close Branch alone; its own
   *  day (and an open drawer on it) is closed there. A plain till keeps Close Day. */
  isBranchServer?: boolean;
  /** menu.edit or menu.prices — the Menu page. */
  canMenu: boolean;
  /** menu.offers — Offers (with the online licence). */
  canOffers: boolean;
  /** settings.business or settings.payments — Settings › General (each panel by its own key). */
  canSettings: boolean;
  /** stations.manage or the receipt text (receipt.manage) (A90). */
  canPrinting: boolean;
  /** staff.view — Staff (adding and changing them is staff.edit, on the page). */
  canStaff: boolean;
  /** Web POS on, something stock-tracked (A346) and inventory.view. */
  showStock: boolean;
  /** A414: inventory.waste — record wastage on the till. */
  canWaste?: boolean;
  /** A460: the client has the online licence — offers, wastage and transfers are shown only then. */
  online?: boolean;
  /** A197: inventory.transfer — send and receive stock between branches (online licence). */
  canTransfer?: boolean;
  /** A564: inventory.view — Other branches: another branch's stock (and, with inventory.transfer, asking for it). */
  canBranchStock?: boolean;
  /** A564: requests from other branches waiting for this branch's answer — shown on the tab (none: the plain label). */
  branchRequests?: number;
  /** A571: menu.edit or inventory.view — Labels: barcode labels on any printer (online licence, as the other Stock pages). */
  canLabels?: boolean;
  /** Desktop (owner, 2026-12-16): attendance.view — the branch attendance report. Owner/partners hold it; anyone else by the key. */
  canAttendance?: boolean;
  /** The business's 'attendance' premium flag (what this POS heard on the last pull). With the online licence it shows the report. */
  attendanceEnabled?: boolean;
}

/** Pages opened from inside a group's page, not tabs of their own. */
const HIDDEN_MEMBERS: Partial<Record<TabKey, GroupKey>> = { import: 'menu', prices: 'menu', combos: 'menu' };

export function buildManagerNav(a: NavAccess): NavGroup[] {
  const groups: NavGroup[] = [
    { key: 'overview', label: 'Overview', tabs: a.canOverview ? [{ key: 'overview', label: 'Overview' }] : [] },
    { key: 'sales', label: 'Sales', tabs: [
      ...(a.canOrders ? [{ key: 'orders' as TabKey, label: 'Orders' }] : []),
      ...(a.isRestaurant && a.canItems ? [{ key: 'items' as TabKey, label: 'Item Mix' }] : []),   // restaurant only (A105)
      ...(a.canShifts ? [{ key: 'shift' as TabKey, label: 'Current shift' }, { key: 'zreport' as TabKey, label: 'Shift report' }] : []),
      ...(a.canMonthly ? [{ key: 'monthly' as TabKey, label: 'Monthly pack' }] : []),   // A466: the web's Monthly pack (A455)
      ...(a.canCredit ? [{ key: 'credit' as TabKey, label: 'Credit sales' }] : []),   // A545: a manager confirms every sale on account
    ] },
    { key: 'expenses', label: 'Expenses', tabs: a.canExpenses ? [{ key: 'expenses', label: 'Expenses' }] : [] },   // 0.6.11
    // Close Day is the escape route for the trading-day gate — shifts.close_day.
    // A520: Close Day is shifts.close_day, Close Branch shifts.close_branch; the branch server shows Close Branch alone.
    { key: 'close', label: 'Close', tabs: [
      ...(a.canCloseDay && !a.isBranchServer ? [{ key: 'dayclose' as TabKey, label: 'Close Day' }] : []),
      ...((a.canCloseBranch ?? a.canCloseDay) ? [{ key: 'branchclose' as TabKey, label: 'Close Branch' }] : []),
    ] },
    // A445: Offers beside the menu. A460: only with the online licence (a premium feature — never shown without it).
    { key: 'menu', label: 'Menu', tabs: [
      ...(a.canMenu ? [{ key: 'menu' as TabKey, label: 'Menu' }] : []),
      ...(a.online && a.canOffers ? [{ key: 'offers' as TabKey, label: 'Offers' }] : []),
    ] },
    { key: 'settings', label: 'Settings', tabs: [
      ...(a.canSettings ? [{ key: 'settings' as TabKey, label: 'General' }] : []),
      ...(a.canPrinting ? [{ key: 'printers' as TabKey, label: 'Printing' }] : []),
      ...(a.canStaff ? [{ key: 'staff' as TabKey, label: 'Staff' }] : []),
    ] },
    { key: 'stock', label: 'Stock', tabs: [
      ...(a.showStock ? [{ key: 'stock' as TabKey, label: 'Stock' }] : []),
      ...(a.online && a.canWaste ? [{ key: 'wastage' as TabKey, label: 'Wastage' }] : []),   // A414; A460: online licence
      ...(a.online && a.canTransfer ? [{ key: 'transfers' as TabKey, label: 'Transfers' }] : []),   // A197 (A460: online licence)
      // A564: another branch's stock, and requests from other branches (online licence) — the count waiting on the tab.
      ...(a.online && a.canBranchStock ? [{ key: 'branchstock' as TabKey,
        label: a.branchRequests && a.branchRequests > 0 ? `Other branches (${a.branchRequests})` : 'Other branches' }] : []),
      // A571: barcode labels — any label printer (driver, TSPL, ZPL) or the receipt printer (online licence). A shop's
      // feature only: a restaurant or café doesn't label goods, so it is hidden there (isRestaurant covers cafés too).
      ...(a.online && a.canLabels && !a.isRestaurant ? [{ key: 'labels' as TabKey, label: 'Labels' }] : []),
    ] },
    // Desktop (owner, 2026-12-16): the branch attendance report — the online licence AND the business's attendance flag AND
    // attendance.view (the owner and partners always hold it). "Not all stores": the report is this POS's branch only.
    { key: 'attendance', label: 'Attendance', tabs:
      a.online && a.attendanceEnabled && a.canAttendance ? [{ key: 'attendance' as TabKey, label: 'Attendance' }] : [] },
  ];
  return groups.filter((g) => g.tabs.length > 0);
}

/**
 * A573: the catalogue's name in the sidebar and on its tab — "Menu" at a restaurant or café, "Products" at a shop
 * (shared/businessTerms.ts `catalogue`). Only the words change; the keys (and so groupOf, openGroup) stay 'menu'.
 */
export function relabelCatalogue(nav: NavGroup[], label: string): NavGroup[] {
  return nav.map((g) => (g.key !== 'menu' ? g : {
    ...g, label, tabs: g.tabs.map((t) => (t.key === 'menu' ? { ...t, label } : t)),
  }));
}

/** The words of office.nav (@zaptill/core/words/office/nav) the sidebar and the tabs are shown in. */
export type NavWordKey =
  | 'overview' | 'sales' | 'expenses' | 'close' | 'menu' | 'settings' | 'stock' | 'attendance' | 'orders' | 'itemMix'
  | 'currentShift' | 'shiftReport' | 'monthlyPack' | 'creditSales' | 'closeDay' | 'closeBranch' | 'offers' | 'general'
  | 'printing' | 'staff' | 'wastage' | 'transfers' | 'otherBranches' | 'otherBranchesN' | 'labels';
const GROUP_WORD: Record<GroupKey, NavWordKey> = {
  overview: 'overview', sales: 'sales', expenses: 'expenses', close: 'close', menu: 'menu', settings: 'settings',
  stock: 'stock', attendance: 'attendance',
};
const TAB_WORD: Partial<Record<TabKey, NavWordKey>> = {
  overview: 'overview', orders: 'orders', items: 'itemMix', shift: 'currentShift', zreport: 'shiftReport',
  monthly: 'monthlyPack', credit: 'creditSales', expenses: 'expenses', dayclose: 'closeDay', branchclose: 'closeBranch',
  offers: 'offers', settings: 'general', printers: 'printing', staff: 'staff', stock: 'stock', wastage: 'wastage',
  transfers: 'transfers', labels: 'labels', attendance: 'attendance',
};

/**
 * Multilingual phase 4: the nav as the manager sees it — each group and tab by its KEY in the person's language (keys,
 * never labels, are the nav's identity here). `catalogue` is the Menu group's name already in that language
 * (businessTerms with the screen's words: "Menu" / "Products"); Other branches carries its waiting requests.
 */
export function localiseNav(
  nav: NavGroup[], say: (key: NavWordKey, vars?: { count: number }) => string, catalogue: string, branchRequests = 0,
): NavGroup[] {
  return nav.map((g) => ({
    ...g,
    label: g.key === 'menu' ? catalogue : say(GROUP_WORD[g.key]),
    tabs: g.tabs.map((t) => {
      if (t.key === 'menu') return { ...t, label: catalogue };
      if (t.key === 'branchstock') return { ...t, label: branchRequests > 0 ? say('otherBranchesN', { count: branchRequests }) : say('otherBranches') };
      const word = TAB_WORD[t.key];
      return word ? { ...t, label: say(word) } : t;
    }),
  }));
}

/** The group a page belongs to (its sidebar item), or null when no visible group holds it. */
export function groupOf(nav: NavGroup[], tab: TabKey): NavGroup | null {
  const owner = HIDDEN_MEMBERS[tab];
  if (owner) return nav.find((g) => g.key === owner) ?? null;
  return nav.find((g) => g.tabs.some((t) => t.key === tab)) ?? null;
}

/** Where a sidebar tap lands: the group's last-used tab if still visible, else its first. */
export function openGroup(group: NavGroup, last: Partial<Record<GroupKey, TabKey>>): TabKey {
  const remembered = last[group.key];
  return remembered && group.tabs.some((t) => t.key === remembered) ? remembered : group.tabs[0].key;
}

/** A490: the page to open first — the one asked for when the person has it, else the first page they have (null: none). */
export function firstTab(nav: NavGroup[], wanted?: TabKey | null): TabKey | null {
  if (wanted && groupOf(nav, wanted)) return wanted;
  return nav[0]?.tabs[0]?.key ?? null;
}
