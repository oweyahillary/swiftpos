/**
 * CategoryPanel — A537: the POS's categories in a collapsible left panel, with the business's menus as tabs on top; and
 * the pieces around it on the sale screen (the ☰ toggle, the "Burgers ✕" chip, A566's menu bar, A580's Later button).
 * Used by the web POS (apps/dashboard/src/pages/pos/cashier/CategoryPanel.tsx) and the desktop POS
 * (apps/desktop/src/renderer/components/CategoryPanel.tsx).
 *
 * Owner, 2026-10-20: "the menu categories at the top, can we add them to the left like a hamburger, which can collapse,
 * and it should start collapsed by default? … some restaurants have different menus — food menu, non-alcoholic drinks
 * menu, alcoholic drinks menu, tea menu etc, can we include such?" What the panel lists and which products a menu shows
 * is @zaptill/core/menuFilter.
 *
 *   ☰ at the left of the search opens it; it starts COLLAPSED. Picking a category closes it (unless pinned) and the
 *   chosen category shows by the search as "Burgers ✕". The pin keeps it open (and pushes the grid aside; on a narrow
 *   screen it lies over the grid). The chosen menu is remembered on this device (localStorage, every access in
 *   try/catch). A554: the pin is this session's only — the panel starts collapsed at every start and sign-in.
 *   Touch first: big tap targets, nothing on hover only.
 *
 *   A566 (owner, 2026-10-22: "if a client has larger categories eg drinks, fast foods etc they should appear the way
 *   categories used to appear so that cashiers can easily pick the menu"): with menus, MenuBar puts them across the top
 *   of the grid as big tabs (as the categories were before A537) and the panel lists only the chosen menu's categories
 *   (`menuBar` — its own tabs drop out). No menus: no bar, the panel alone as before.
 *
 *   8n (owner, 2026-11-05: "initially we used to have a horizontal navbar for categories then we introduced the current
 *   vertical one can we have the option for both which can be toggled per branch by the manager?"): the branch's choice
 *   (@zaptill/core/categoryLayout) is given to useCategoryPanel. 'panel' — exactly the above. 'top' — CategoryBar puts the
 *   categories across the top of the grid as pills (under A566's menu bar), and the ☰ toggle, the chip and the panel draw
 *   nothing. Both list the same categories (the menu chosen, the menus open now — the screens pass what they pass the panel).
 *
 * Shared components batch G (docs/SHARED-COMPONENTS-PLAN.md section 8g): one structure and one behaviour for both POS.
 * Each app keeps its own look — how every element is painted — in its own CategoryPanel.tsx: the desktop's Tailwind
 * class names (where its Tailwind build finds them; this file holds none, so neither stylesheet changes), the web's
 * inline styles on its theme tokens (--act-strong, --pos-*). A look entry that depends on the state (a tab chosen, a
 * menu greyed, the pin on) is a function of it.
 */
import { useCallback, useEffect, useMemo, useRef, useState, type ReactElement, type ReactNode } from 'react';
import {
  ALL_CATEGORIES, ALL_MENUS, PANEL_PREFS_KEY, categoryGroups, menuBarEdges, menuBarLabel, menuTabs, parsePanelPrefs,
  panelPrefsText, panelStartsOpen, panelOpenAfterPick, productCounts, resolveMenu,
  type CategoryLike, type MenuLike, type MenuTab, type PanelPrefs, type ProductLike,
} from '@zaptill/core/menuFilter';
import { DEFAULT_CATEGORY_LAYOUT, type CategoryLayout } from '@zaptill/core/categoryLayout';
import { CATEGORY_WORDS } from '@zaptill/core/words/categories';
import type { Say } from '@zaptill/core/words/define';
import { useItemName, useWords } from './i18n';
import { painted, type Paint } from './paint';

function readPrefs(): PanelPrefs {
  try { return parsePanelPrefs(window.localStorage.getItem(PANEL_PREFS_KEY)); } catch { return parsePanelPrefs(null); }
}
function writePrefs(p: PanelPrefs): void {
  try { window.localStorage.setItem(PANEL_PREFS_KEY, panelPrefsText(p)); } catch { /* not remembered — still applied */ }
}

/**
 * The panel's state: open (collapsed at every start — A554), the pin (this session) and the chosen menu (remembered).
 * `layout` is the branch's choice (8n): with 'top' the ☰ toggle, the chip and the panel draw nothing and CategoryBar shows.
 */
export function useCategoryPanel(layout: CategoryLayout = DEFAULT_CATEGORY_LAYOUT, pinnable = true) {
  const [prefs, setPrefs] = useState<PanelPrefs>(() => readPrefs());
  const [open, setOpen] = useState<boolean>(() => panelStartsOpen());   // A554: collapsed at every start and sign-in
  const save = useCallback((next: PanelPrefs) => { setPrefs(next); writePrefs(next); }, []);
  const setPinned = useCallback((pinned: boolean) => { save({ ...prefs, pinned }); if (pinned) setOpen(true); }, [prefs, save]);
  const setMenu = useCallback((menu: string) => save({ ...prefs, menu }), [prefs, save]);
  /** After a category is picked: an unpinned panel closes. The Android Shop POS has no pin (pinnable=false), so it always
   *  closes after a pick — a small counter screen is never left with a panel stuck open by a past session's pin. */
  const picked = useCallback(() => setOpen(pinnable ? panelOpenAfterPick(prefs) : false), [prefs, pinnable]);
  // With pinning off, the panel is never pinned, whatever a past session saved (the pin button is hidden too).
  const prefsSeen = pinnable ? prefs : { ...prefs, pinned: false };
  return { prefs: prefsSeen, open, setOpen, setPinned, setMenu, picked, layout, pinnable };
}
export type CategoryPanelState = ReturnType<typeof useCategoryPanel>;

/** How one element is painted: class names (a string — the desktop), or an inline style and / or class names (the web's
 *  styles; the desktop's colour dot, whose colour is the category's) — ./paint.ts, shared with the other pieces. */
export type { Paint };

/** One of this file's pieces with an app's look: what the app's own CategoryPanel.tsx exports in its place, so the
 *  screens that use it pass no look. */
export function withLook<P>(Piece: (props: P & { look: CategoryPanelLook }) => ReactElement | null, look: CategoryPanelLook): (props: P) => ReactElement | null {
  // Called as a function, not drawn as an element: the app's export IS the piece (the same tree as before the move).
  return (props) => Piece({ ...props, look });
}

/** How one app paints the panel and its pieces, element by element. */
export interface CategoryPanelLook {
  /** ☰ */
  toggle: (open: boolean) => Paint;
  /** "Burgers ✕": the chip, its text, its ✕. */
  chip: Paint;
  chipText: Paint;
  chipClear: Paint;
  /** The menu bar: the whole bar, the scrolling part (holds the arrows), the row of tabs, a tab, its icon, its hint
   *  ("until 11:00"), the ‹ › arrows, and the part at the row's end (Later, the manager's Show all). */
  bar: Paint;
  barScroller: Paint;
  barRow: Paint;
  barTab: (on: boolean, later: boolean) => Paint;
  barTabIcon: Paint;
  barHint: (on: boolean, later: boolean) => Paint;
  barArrow: (side: 'left' | 'right') => Paint;
  barTrailing: Paint;
  /** A580's Later button and its 🕒. */
  later: (on: boolean) => Paint;
  laterIcon: Paint;
  /** The panel: itself (over the grid or beside it), its header (title, pin, close), its own menu tabs, the list. */
  panel: (overlay: boolean) => Paint;
  header: Paint;
  title: Paint;
  pin: (pinned: boolean) => Paint;
  close: Paint;
  tabs: Paint;
  tab: (on: boolean) => Paint;
  tabIcon: Paint;
  list: Paint;
  /** A category row ("All" too), its label, a menu's heading in the list, the colour dot, the name, the count. */
  row: (on: boolean) => Paint;
  rowLabel: Paint;
  heading: Paint;
  dot: (colour: string | null | undefined) => Paint;
  name: Paint;
  count: (on: boolean) => Paint;
  /** Behind a panel that lies over the grid: a tap closes it. */
  backdrop: Paint;
  /** 8n: the category bar across the top — the whole bar, the row of pills, a pill (chosen: the category's own colour, or
   *  the app's accent for "All" and a category with none), its icon. Its scrolling part and ‹ › arrows are the menu bar's
   *  (barScroller, barArrow). */
  catBar: Paint;
  catRow: Paint;
  catPill: (on: boolean, colour: string | null | undefined) => Paint;
  catPillIcon: Paint;
}

export interface PanelToggleProps { panel: CategoryPanelState }

/** The ☰ button at the left of the search. */
export function PanelToggle({ panel, look }: PanelToggleProps & { look: CategoryPanelLook }) {
  const w = useWords(CATEGORY_WORDS);
  if (panel.layout === 'top') return null;   // 8n: the categories are across the top — nothing to open
  return (
    <button type="button" data-testid="category-panel-toggle" aria-label={panel.open ? w('closePanel') : w('openPanel')}
      aria-expanded={panel.open} onClick={() => panel.setOpen(!panel.open)} {...painted(look.toggle(panel.open))}>☰</button>
  );
}

export interface CategoryChipProps {
  label: string | null;
  onClear: () => void;
  /** 8n: the panel's state — with the top bar the chosen pill already shows the category, so no chip. */
  panel?: CategoryPanelState;
}

/** "Burgers ✕" by the search — the chosen category (or menu), one tap back to everything. */
export function CategoryChip({ label, onClear, panel, look }: CategoryChipProps & { look: CategoryPanelLook }) {
  const w = useWords(CATEGORY_WORDS);
  if (!label || panel?.layout === 'top') return null;
  return (
    <button type="button" data-testid="category-chip" onClick={onClear} aria-label={w('showEvery', { label })} {...painted(look.chip)}>
      <span {...painted(look.chipText)}>{label}</span><span aria-hidden {...painted(look.chipClear)}>✕</span>
    </button>
  );
}

export interface MenuBarProps {
  tabs: MenuTab[];
  active: string;
  onPick: (id: string) => void;
  /** A573: the business's word for the menus — "Menus", "Departments", "Groups" (@zaptill/core/businessTerms). */
  label?: string;
  /** A578: a tab's small "until 11:00" (a menu with hours). */
  hints?: Record<string, string>;
  /** A578: the manager's "Show all" at the row's end (shown even when every menu is asleep, so it can bring them back). */
  trailing?: ReactNode;
  /** A580: the closed menus "Later" shows: greyed and dashed, still tappable (to LOOK at their items, nothing sold). */
  greyed?: ReadonlySet<string>;
}

/**
 * A row that scrolls sideways (A566's menu bar, 8n's category bar): which ends hide more (an arrow and a fade show there —
 * menuBarEdges), measured on scroll, on resize and when the row's items change; a nudge for the ‹ › arrows; and the chosen
 * item kept in view (a remembered one far along the row). One copy, so both bars scroll the same way.
 */
function useSideScroll(items: unknown, chosen: string) {
  const rowRef = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState({ left: false, right: false });
  const measure = useCallback(() => {
    const el = rowRef.current;
    if (!el) return;
    // Right to left (Arabic) the row starts at its right end and scrollLeft runs from 0 down to −(scrollWidth − clientWidth):
    // measured from the left as in English, the arrows stay on the side that hides more.
    const rtl = getComputedStyle(el).direction === 'rtl';
    const fromLeft = rtl ? el.scrollWidth - el.clientWidth + el.scrollLeft : el.scrollLeft;
    const next = menuBarEdges(fromLeft, el.scrollWidth, el.clientWidth);
    setEdges((cur) => (cur.left === next.left && cur.right === next.right ? cur : next));
  }, []);
  useEffect(() => {
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [measure, items]);
  useEffect(() => {
    try { (rowRef.current?.querySelector('[aria-selected="true"]') as HTMLElement | null)?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' }); } catch { /* fine */ }
  }, [chosen]);
  const nudge = (dir: 1 | -1) => {
    const el = rowRef.current;
    if (el) el.scrollBy({ left: dir * Math.max(160, el.clientWidth * 0.6), behavior: 'smooth' });
  };
  return { rowRef, edges, measure, nudge };
}

/**
 * A566: the menus across the top of the grid — "All", "Food", "Drinks" … — big tabs as the categories were before A537.
 * Many menus: the row scrolls sideways (a swipe, the wheel, or the ‹ › arrows that show, with a fade, on the side that
 * hides more); the chosen tab is kept in view. Nothing when the business has no menus.
 */
export function MenuBar({ tabs, active, onPick, label = 'Menus', hints, trailing, greyed, look }: MenuBarProps & { look: CategoryPanelLook }) {
  const w = useWords(CATEGORY_WORDS);
  const nameOf = useItemName();   // multilingual round 2: a menu's second-language name
  const shown = resolveMenu(active, tabs);
  const { rowRef, edges, measure, nudge } = useSideScroll(tabs, shown);
  if (tabs.length === 0 && !trailing) return null;
  const word = label.toLowerCase();
  return (
    <div data-testid="menu-bar" {...painted(look.bar)}>
      <div {...painted(look.barScroller)}>
        <div ref={rowRef} role="tablist" aria-label={label} onScroll={measure} {...painted(look.barRow)}>
          {tabs.map((t) => {
            const on = t.id === shown;
            const later = !!greyed?.has(t.id);   // A580: a closed menu shown by "Later" — greyed, dashed
            return (
              <button key={t.id} type="button" role="tab" aria-selected={on} data-testid={later ? 'menu-bar-tab-later' : 'menu-bar-tab'} onClick={() => onPick(t.id)}
                data-later={later ? 'true' : undefined} {...painted(look.barTab(on, later))}>
                {t.icon && <span aria-hidden {...painted(look.barTabIcon)}>{t.icon}</span>}{menuBarLabel(t, { all: w('all'), other: w('other'), nameOf })}
                {hints?.[t.id] && <span data-testid="menu-bar-hint" {...painted(look.barHint(on, later))}>{hints[t.id]}</span>}
              </button>
            );
          })}
        </div>
        {edges.left && <button type="button" data-testid="menu-bar-left" aria-label={w('moreLeft', { what: word })} onClick={() => nudge(-1)} {...painted(look.barArrow('left'))}>‹</button>}
        {edges.right && <button type="button" data-testid="menu-bar-right" aria-label={w('moreRight', { what: word })} onClick={() => nudge(1)} {...painted(look.barArrow('right'))}>›</button>}
      </div>
      {trailing && <div {...painted(look.barTrailing)}>{trailing}</div>}
    </div>
  );
}

export interface LaterButtonProps { on: boolean; onToggle: () => void; label?: string }

/**
 * A580 (owner, 2026-10-23: "add a 'Later' button to the menu list to show closed menus in greyed-out form"): at the end of
 * the menu bar, for EVERY staff member, only while a menu is closed now. Tap: the closed menus join the bar greyed with
 * when they open; tap again: hidden. View only — nothing in them is sold (A578's refusal). Session only, never stored.
 * Not the manager's "Show all" (menu.edit, "sell"), which lets them be sold.
 */
export function LaterButton({ on, onToggle, label = 'Menus', look }: LaterButtonProps & { look: CategoryPanelLook }) {
  const w = useWords(CATEGORY_WORDS);
  return (
    <button type="button" data-testid="menu-later" aria-pressed={on} onClick={onToggle}
      title={on ? w('hideClosed', { what: label.toLowerCase() }) : w('seeLater', { what: label.toLowerCase() })}
      {...painted(look.later(on))}>
      <span aria-hidden {...painted(look.laterIcon)}>🕒</span>{on ? w('laterOn') : w('later')}
    </button>
  );
}

/** A category as the panel shows it. */
export interface PanelCategory extends CategoryLike { name: string; color?: string | null; icon?: string | null }

/** The "All" row / pill: "All" for every menu, else "All Food" (the menu chosen) — the panel and the bar say the same. */
function allLabel(tabs: readonly MenuTab[], shownMenu: string, w: Say<typeof CATEGORY_WORDS.en>, nameOf: (t: MenuTab) => string): string {
  const tab = tabs.find((t) => t.id === shownMenu);
  return shownMenu !== ALL_MENUS ? w('allOf', { menu: tab ? menuBarLabel(tab, { other: w('other'), nameOf }) : '' }) : w('all');
}

export interface CategoryBarProps {
  panel: CategoryPanelState;
  categories: readonly PanelCategory[];
  menus: readonly MenuLike[];
  activeMenu: string;
  activeCategory: string;
  onCategory: (id: string) => void;
  /** A573: the business's word for categories (@zaptill/core/businessTerms) — the row's name and its arrows' words. */
  label?: string;
}

/**
 * 8n: the categories across the top of the grid — "All" and each category as a pill, the category's own colour when
 * chosen (as the row before A537), touch-sized, scrolling sideways with the menu bar's ‹ › arrows. Only with the branch's
 * 'top' layout. It lists what the panel would (categoryGroups: the menu chosen, in the owner's order, the menus open now
 * as the screen passes them) in one row with no headings; the grid's own rules (search, sold out, hidden, Later) are the
 * screen's, unchanged.
 */
export function CategoryBar({ panel, categories, menus, activeMenu, activeCategory, onCategory, label = 'Categories', look }: CategoryBarProps & { look: CategoryPanelLook }) {
  const w = useWords(CATEGORY_WORDS);
  const nameOf = useItemName();   // multilingual phase 3: the category's second-language name
  const tabs = useMemo(() => menuTabs(menus, categories), [menus, categories]);
  const shownMenu = resolveMenu(activeMenu, tabs);
  const list = useMemo(() => categoryGroups(categories, menus, shownMenu).flatMap((g) => g.categories), [categories, menus, shownMenu]);
  const { rowRef, edges, measure, nudge } = useSideScroll(list, activeCategory);
  if (panel.layout !== 'top') return null;
  const word = label.toLowerCase();
  const pill = (id: string, text: string, colour: string | null | undefined, icon?: string | null) => (
    <button key={id} type="button" role="tab" aria-selected={activeCategory === id} data-testid={id === ALL_CATEGORIES ? 'category-bar-all' : 'category-bar-pill'}
      onClick={() => onCategory(id)} {...painted(look.catPill(activeCategory === id, colour))}>
      {icon && <span aria-hidden {...painted(look.catPillIcon)}>{icon}</span>}{text}
    </button>
  );
  return (
    <div data-testid="category-bar" {...painted(look.catBar)}>
      <div {...painted(look.barScroller)}>
        <div ref={rowRef} role="tablist" aria-label={label} onScroll={measure} {...painted(look.catRow)}>
          {pill(ALL_CATEGORIES, allLabel(tabs, shownMenu, w, nameOf), null)}
          {list.map((c) => pill(c.id, nameOf(c), c.color, c.icon))}
        </div>
        {edges.left && <button type="button" data-testid="category-bar-left" aria-label={w('moreLeft', { what: word })} onClick={() => nudge(-1)} {...painted(look.barArrow('left'))}>‹</button>}
        {edges.right && <button type="button" data-testid="category-bar-right" aria-label={w('moreRight', { what: word })} onClick={() => nudge(1)} {...painted(look.barArrow('right'))}>›</button>}
      </div>
    </div>
  );
}

export interface CategoryPanelProps {
  panel: CategoryPanelState;
  categories: readonly PanelCategory[];
  menus: readonly MenuLike[];
  products: readonly (ProductLike & { status?: string | null })[];
  activeMenu: string;
  activeCategory: string;
  onMenu: (id: string) => void;
  onCategory: (id: string) => void;
  /** Lies over the grid (a narrow screen) instead of pushing it aside. */
  overlay: boolean;
  /** A566: the menus are across the top of the grid (MenuBar) — the panel lists the chosen menu's categories, no tabs of its own. */
  menuBar?: boolean;
  /** A573: the business's words — "Menus" / "All menus", "Departments" / "All departments", "Groups" / "All groups". */
  menusLabel?: string;
  allMenusLabel?: string;
}

export default function CategoryPanel({ panel, categories, menus, products, activeMenu, activeCategory, onMenu, onCategory, overlay, menuBar = false,
  menusLabel = 'Menus', allMenusLabel = 'All menus', look }: CategoryPanelProps & { look: CategoryPanelLook }) {
  const w = useWords(CATEGORY_WORDS);
  const nameOf = useItemName();
  const tabs = useMemo(() => menuTabs(menus, categories), [menus, categories]);
  const groups = useMemo(() => categoryGroups(categories, menus, activeMenu), [categories, menus, activeMenu]);
  const counts = useMemo(() => productCounts(products.filter((p) => p.status === 'active')), [products]);
  if (!panel.open || panel.layout === 'top') return null;   // 8n: with the top bar the panel never shows

  const pick = (id: string) => { onCategory(id); panel.picked(); };
  const shownMenu = tabs.some((t) => t.id === activeMenu) ? activeMenu : ALL_MENUS;

  const body = (
    <aside data-testid="category-panel" aria-label={w('categories')} {...painted(look.panel(overlay))}>
      <div {...painted(look.header)}>
        <span {...painted(look.title)}>{w('categories')}</span>
        {panel.pinnable && (
          <button type="button" data-testid="category-panel-pin" aria-pressed={panel.prefs.pinned}
            onClick={() => panel.setPinned(!panel.prefs.pinned)}
            title={panel.prefs.pinned ? w('pinned') : w('pin')}
            {...painted(look.pin(panel.prefs.pinned))}>📌</button>
        )}
        <button type="button" data-testid="category-panel-close" aria-label={w('closePanel')} onClick={() => panel.setOpen(false)}
          {...painted(look.close)}>✕</button>
      </div>

      {tabs.length > 0 && !menuBar && (
        <div data-testid="menu-tabs" role="tablist" aria-label={menusLabel} {...painted(look.tabs)}>
          {tabs.map((t) => (
            <button key={t.id} type="button" role="tab" aria-selected={t.id === shownMenu} onClick={() => onMenu(t.id)} {...painted(look.tab(t.id === shownMenu))}>
              {t.icon && <span {...painted(look.tabIcon)}>{t.icon}</span>}{t.id === ALL_MENUS ? allMenusLabel : menuBarLabel(t, { other: w('other'), nameOf })}
            </button>
          ))}
        </div>
      )}

      <div {...painted(look.list)}>
        <button type="button" data-testid="category-all" onClick={() => pick(ALL_CATEGORIES)} {...painted(look.row(activeCategory === ALL_CATEGORIES))}>
          <span {...painted(look.rowLabel)}>{allLabel(tabs, shownMenu, w, nameOf)}</span>
        </button>
        {groups.map((g) => (
          <div key={g.menu?.id ?? 'plain'}>
            {g.menu && groups.length > 1 && <div {...painted(look.heading)}>{menuBarLabel(g.menu, { other: w('other'), nameOf })}</div>}
            {g.categories.map((c) => (
              <button key={c.id} type="button" data-testid="category-row" onClick={() => pick(c.id)} {...painted(look.row(activeCategory === c.id))}>
                <span aria-hidden {...painted(look.dot(c.color))} />
                {c.icon && <span aria-hidden>{c.icon}</span>}
                <span {...painted(look.name)}>{nameOf(c)}</span>
                {(counts.get(c.id) ?? 0) > 0 && <span {...painted(look.count(activeCategory === c.id))}>{counts.get(c.id)}</span>}
              </button>
            ))}
          </div>
        ))}
      </div>
    </aside>
  );

  if (!overlay) return body;
  return (
    <>
      {/* A tap outside closes an unpinned panel that lies over the grid. */}
      {!panel.prefs.pinned && <div aria-hidden onClick={() => panel.setOpen(false)} {...painted(look.backdrop)} />}
      {body}
    </>
  );
}
