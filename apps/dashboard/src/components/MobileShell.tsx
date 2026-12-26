/**
 * MobileShell — the owner / manager PHONE chrome (the Android owner-phone app only; DashboardLayout branches to this when
 * isNativeApp()). A native-feeling frame around the SAME routed pages: a slim app bar, a bottom tab bar (Home · Reports ·
 * Menu · More), and a "More" sheet that holds the rest of the menu. The web and desktop dashboards never render this — they
 * keep the sidebar in DashboardLayout untouched.
 *
 * Why a shell, not a second app: it renders the same <Outlet/>, so every route and page is exactly the one the web uses
 * (one dashboard — pos-one-design). Each screen is then reflowed for the phone in its own pass; this is the frame they sit in.
 *
 * Hardware back: apps/android App.tsx dispatches a cancelable `zaptill:back` on the Android back button. The More sheet (and
 * the notifications sheet) consume it to close WITHOUT a page jump — the "it behaves like a webpage" fix.
 */
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { createPortal } from 'react-dom';
import { useTheme } from '../context/ThemeContext';
import { useBackDismiss } from '../hooks/useBackDismiss';
import BranchSelector from './BranchSelector';
import CloudTrialNotice from './CloudTrialNotice';
import { NavIcon, isGroup, type NavEntry } from './navShared';

interface Business { id?: string; name?: string | null; type?: string | null }
/** Only the brand fields the shell reads (ThemeLayer's BrandLook is structurally compatible). */
interface Look { logo?: string | null }

interface MobileShellProps {
  business:   Business | null;
  look:       Look | null;
  band:       string | null;
  logoChip:   string;
  nav:        NavEntry[];
  badges:     Record<string, number>;
  signOut:    () => void;
  unreadCount: number;
  bellOpen:   boolean;
  setBellOpen: (open: boolean) => void;
  bellPanel:  ReactNode;
}

// The three primary tabs. Everything else lives in the More sheet (the full nav).
const MENU_PREFIXES = ['/dashboard/products', '/dashboard/menus', '/dashboard/categories', '/dashboard/combos', '/dashboard/offers', '/dashboard/discounts'];

// The primary tabs left→right, for swipe-to-change-tab (owner, 2026-12-18). "More" is a sheet, not a page, so it is not in
// the pager. Swiping left advances Home→Reports→Menu; swiping right goes back. Clamped — no wrap at the ends.
const TAB_PATHS = ['/dashboard', '/dashboard/reports', '/dashboard/products'] as const;

/**
 * True when the touch began inside something that scrolls sideways (a report table, the analytics chart, the category
 * chips). Those own their horizontal scroll — the page-swipe stands down so it never fights them. Walks from the touch
 * target up to, but not past, the page container.
 */
function startsInHorizontalScroller(target: EventTarget | null, boundary: Element): boolean {
  let el = target as HTMLElement | null;
  while (el && el !== boundary) {
    if (el.scrollWidth - el.clientWidth > 4) {
      const ox = getComputedStyle(el).overflowX;
      if (ox === 'auto' || ox === 'scroll') return true;
    }
    el = el.parentElement;
  }
  return false;
}

/**
 * The active tab's pill — a sunken well (darker than the bar, inset shadow + hairline ring). It is mounted only while its
 * tab is selected, so on selection it plays the `zt-pill-grow` keyframe: the pill scales up FROM the icon out to full size,
 * reading as the pill "opening" from the tapped item (owner, 2026-12-14). Sits behind the icon/label (-z-10 under isolate).
 */
function GrowPill() {
  return <span aria-hidden className="zt-pill absolute inset-0 -z-10 rounded-xl bg-gray-950 ring-1 ring-white/5 shadow-[inset_0_2px_5px_rgba(0,0,0,0.7)]" />;
}

export default function MobileShell(props: MobileShellProps) {
  const { business, look, band, logoChip, nav, badges, signOut, unreadCount, bellOpen, setBellOpen, bellPanel } = props;
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const { theme, toggleTheme } = useTheme();
  const [moreOpen, setMoreOpen] = useState(false);

  // Close the sheet whenever the route changes (a tap inside it navigated).
  useEffect(() => { setMoreOpen(false); }, [pathname]);

  // Hardware back closes an open sheet first, through the SAME LIFO stack the page overlays use
  // (hooks/useBackDismiss): the topmost open overlay — a page modal, the bell, or this sheet —
  // closes and the press is consumed (preventDefault), so App.tsx only steps back a screen when
  // nothing is open. No router navigation when a sheet closes — the "it behaves like a webpage" fix.
  useBackDismiss(() => setMoreOpen(false), moreOpen);
  useBackDismiss(() => setBellOpen(false), bellOpen);

  const onHome    = pathname === '/dashboard';
  const onReports = pathname.startsWith('/dashboard/reports');
  const onMenu    = MENU_PREFIXES.some(p => pathname === p || pathname.startsWith(p + '/'));

  // ── Swipe left/right to move between the primary tabs (owner, 2026-12-18) ──────────────────────────────────────────
  // An enhancement — the tabs still tap. Active only on the three tab pages; on a More-sheet page (tabIndex -1) a swipe
  // does nothing (nothing sensible to page to). No preventDefault anywhere, so native vertical/horizontal scroll is intact.
  const tabIndex = onHome ? 0 : onReports ? 1 : onMenu ? 2 : -1;
  const swipe = useRef<{ x: number; y: number; t: number; skip: boolean } | null>(null);

  const onTouchStart = (e: React.TouchEvent) => {
    if (moreOpen || bellOpen || e.touches.length !== 1) { swipe.current = null; return; }   // ignore while a sheet is open, or a pinch
    const t = e.touches[0];
    swipe.current = { x: t.clientX, y: t.clientY, t: Date.now(), skip: startsInHorizontalScroller(e.target, e.currentTarget as Element) };
  };
  const onTouchEnd = (e: React.TouchEvent) => {
    const s = swipe.current; swipe.current = null;
    if (!s || s.skip || tabIndex < 0) return;
    const t = e.changedTouches[0];
    const dx = t.clientX - s.x, dy = t.clientY - s.y;
    // A real horizontal flick: far enough, clearly sideways (not a vertical scroll), and quick (not a slow drag).
    if (Math.abs(dx) < 60 || Math.abs(dx) < Math.abs(dy) * 1.5 || Date.now() - s.t > 700) return;
    const next = tabIndex + (dx < 0 ? 1 : -1);   // swipe left → next tab; swipe right → previous
    if (next < 0 || next >= TAB_PATHS.length) return;   // clamp — no wrap
    navigate(TAB_PATHS[next]);
  };

  // The selected tab is a rounded pill (the sunken well, via GrowPill) that GROWS OPEN from the tapped icon — see GrowPill.
  // The tab is `relative isolate` so the pill (-z-10) sits behind the icon/label; inactive tabs are a plain muted icon.
  // Uniform 8px bar spacing (px = py = gap).
  const tabClass = (active: boolean) =>
    `relative isolate flex-1 flex flex-col items-center justify-center gap-0.5 py-1.5 rounded-xl text-[11px] font-semibold transition-colors ${
      active ? 'text-action-400' : 'text-gray-500 active:bg-white/5'}`;

  const goMore = (to: string) => { setMoreOpen(false); navigate(to); };

  return (
    <div className="flex flex-col h-[100dvh] bg-gray-950 text-white overflow-hidden">

      {/* ── App bar ──────────────────────────────────────────────────────────── */}
      {/* The native shell OWNS the safe-area insets: MainActivity pads the whole WebView below the status bar (and above the
          nav bar), one place for every screen. So the bar adds only its OWN padding here — NOT env(safe-area-inset-*) on top,
          which would inset a second time and leave a big empty margin above the logo (owner, 2026-12-08). */}
      {band && <div aria-hidden className="h-1 flex-shrink-0" style={{ background: band }} data-testid="dashboard-brand-band" />}
      <header className="flex-shrink-0 flex items-center gap-3 px-4 pt-2.5 pb-3 bg-gray-900 border-b border-gray-800">
        {look?.logo ? (
          <img src={look.logo} alt="" data-testid="dashboard-brand-logo" className={`h-9 w-9 flex-shrink-0 object-contain rounded-xl p-0.5 ${logoChip}`} />
        ) : (
          <span aria-hidden data-testid="dashboard-brand-initial" className="h-9 w-9 flex-shrink-0 rounded-xl bg-action-500/15 text-action-400 font-bold flex items-center justify-center">
            {(business?.name ?? '').trim().charAt(0).toUpperCase() || '·'}
          </span>
        )}
        <div className="flex-1 min-w-0">
          <p className="text-white font-bold text-[17px] leading-tight truncate" title={business?.name ?? ''}>{business?.name ?? '…'}</p>
          <div className="mt-0.5"><BranchSelector /></div>
        </div>
        <button data-testid="nav-search-mobile" onClick={() => window.dispatchEvent(new Event('zaptill:open-search'))}
          aria-label="Search" className="h-10 w-10 flex-shrink-0 grid place-items-center rounded-xl bg-gray-800 text-gray-300 active:bg-gray-700">
          <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="11" cy="11" r="7" /><path d="M21 21l-4.35-4.35" /></svg>
        </button>
        <button onClick={() => setBellOpen(!bellOpen)} aria-label="Notifications"
          className="relative h-10 w-10 flex-shrink-0 grid place-items-center rounded-xl bg-gray-800 text-gray-300 active:bg-gray-700">
          <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" /><path d="M13.73 21a2 2 0 0 1-3.46 0" /></svg>
          {unreadCount > 0 && (
            <span className="absolute -top-0.5 -right-0.5 bg-red-500 text-white text-[9px] font-bold min-w-[16px] h-4 rounded-full flex items-center justify-center px-0.5">{unreadCount > 99 ? '99+' : unreadCount}</span>
          )}
        </button>
      </header>

      {/* ── Page ─────────────────────────────────────────────────────────────── */}
      <main className="relative flex-1 min-w-0 overflow-y-auto flex flex-col" data-testid="dashboard-main"
        onTouchStart={onTouchStart} onTouchEnd={onTouchEnd}>
        <CloudTrialNotice />
        <Outlet />
      </main>

      {bellOpen && createPortal(bellPanel, document.body)}

      {/* ── Bottom tabs ──────────────────────────────────────────────────────── */}
      {/* No env(safe-area-inset-bottom) here: MainActivity already pads the WebView above the nav/gesture bar, so re-adding it
          would leave a big empty margin under the tabs. Each tab's own py-1.5 is the only padding it needs. */}
      <style>{`@keyframes zt-pill-grow{0%{transform:scale(.35);opacity:0}55%{opacity:1}100%{transform:scale(1);opacity:1}}.zt-pill{animation:zt-pill-grow .26s cubic-bezier(.2,.8,.3,1);transform-origin:50% 38%}@media (prefers-reduced-motion:reduce){.zt-pill{animation-duration:.01ms}}`}</style>
      <nav className="flex-shrink-0 flex items-stretch gap-2 px-2 py-2 bg-gray-900/95 backdrop-blur border-t border-gray-700 shadow-[0_-2px_10px_rgba(0,0,0,0.35)]" data-testid="mobile-tabbar">
        <NavLink to="/dashboard" end className={tabClass(onHome)} aria-label="Home">
          {onHome && <GrowPill />}<NavIcon name="overview" size={23} /><span>Home</span>
        </NavLink>
        <NavLink to="/dashboard/reports" className={tabClass(onReports)} aria-label="Reports">
          {onReports && <GrowPill />}<NavIcon name="reports" size={23} /><span>Reports</span>
        </NavLink>
        <NavLink to="/dashboard/products" className={tabClass(onMenu)} aria-label="Menu">
          {onMenu && <GrowPill />}<NavIcon name="menu" size={23} /><span>Menu</span>
        </NavLink>
        <button onClick={() => setMoreOpen(true)} className={tabClass(moreOpen)} aria-label="More" data-testid="mobile-more">
          {moreOpen && <GrowPill />}
          <svg width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="5" cy="12" r="1.6" /><circle cx="12" cy="12" r="1.6" /><circle cx="19" cy="12" r="1.6" /></svg>
          <span>More</span>
        </button>
      </nav>

      {/* ── More sheet (the full menu) ───────────────────────────────────────── */}
      <div aria-hidden={!moreOpen} className={`fixed inset-0 z-40 bg-black/60 transition-opacity duration-200 ${moreOpen ? 'opacity-100' : 'opacity-0 pointer-events-none'}`} onClick={() => setMoreOpen(false)} />
      <div role="dialog" aria-label="More" data-testid="mobile-more-sheet"
        className={`fixed inset-x-0 bottom-0 z-50 max-h-[82dvh] flex flex-col bg-gray-900 border-t border-gray-800 rounded-t-3xl transition-transform duration-300 ${moreOpen ? 'translate-y-0' : 'translate-y-full'}`}>
        <div className="flex-shrink-0 pt-2.5 pb-1"><div className="mx-auto w-9 h-1 rounded-full bg-gray-700" /></div>
        <div className="flex-1 overflow-y-auto px-3 pb-4">
          {nav.map((entry) => isGroup(entry) ? (
            <div key={entry.label} className="mt-3 first:mt-1">
              <p className="px-3 py-1.5 text-[11px] font-bold uppercase tracking-wider text-gray-500">{entry.label}</p>
              {entry.items.map(item => (
                <button key={item.to} onClick={() => goMore(item.to)}
                  className="w-full flex items-center gap-3 px-3 py-3 rounded-xl text-[15px] text-gray-200 active:bg-gray-800">
                  <NavIcon name={item.icon} className="flex-shrink-0 text-gray-400" />
                  <span className="flex-1 text-left truncate">{item.label}</span>
                  {item.badgeKey && (badges[item.badgeKey] ?? 0) > 0 && (
                    <span className="min-w-[1.25rem] px-1.5 py-0.5 rounded-full bg-amber-500 text-black text-[10px] font-bold text-center">{badges[item.badgeKey] > 99 ? '99+' : badges[item.badgeKey]}</span>
                  )}
                </button>
              ))}
            </div>
          ) : (
            <button key={entry.to} onClick={() => goMore(entry.to)}
              className="w-full flex items-center gap-3 px-3 py-3 rounded-xl text-[15px] text-gray-200 active:bg-gray-800 mt-0.5">
              <NavIcon name={entry.icon} className="flex-shrink-0 text-gray-400" />
              <span className="flex-1 text-left truncate">{entry.label}</span>
              {entry.badgeKey && (badges[entry.badgeKey] ?? 0) > 0 && (
                <span className="min-w-[1.25rem] px-1.5 py-0.5 rounded-full bg-amber-500 text-black text-[10px] font-bold text-center">{badges[entry.badgeKey] > 99 ? '99+' : badges[entry.badgeKey]}</span>
              )}
            </button>
          ))}

          <div className="mt-4 pt-3 border-t border-gray-800">
            <button onClick={toggleTheme} className="w-full flex items-center gap-3 px-3 py-3 rounded-xl text-[15px] text-gray-300 active:bg-gray-800">
              <NavIcon name={theme === 'dark' ? 'sun' : 'moon'} className="flex-shrink-0 text-gray-400" />
              <span>{theme === 'dark' ? 'Light mode' : 'Dark mode'}</span>
            </button>
            <button onClick={() => goMore('/help')} className="w-full flex items-center gap-3 px-3 py-3 rounded-xl text-[15px] text-gray-300 active:bg-gray-800">
              <NavIcon name="dot" className="flex-shrink-0 text-gray-400" /><span>Help</span>
            </button>
            <button onClick={() => { setMoreOpen(false); signOut(); }} className="w-full flex items-center gap-3 px-3 py-3 rounded-xl text-[15px] text-red-400 active:bg-gray-800">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9" /></svg>
              <span>Sign out</span>
            </button>
            <p className="px-3 pt-2 text-[10px] text-gray-600 select-none">Powered by ZapTill</p>
          </div>
        </div>
      </div>
    </div>
  );
}
