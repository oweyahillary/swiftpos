/**
 * POSDrawer — the web POS's "Menu": the back-office screens a person may open from the till.
 *
 * A490: built from the permission catalogue's FINE keys (lib/permissions.ts) — one rule with the rest of the web
 * (hasPermission on the session's expanded map). Only screens that exist are listed; a key without a screen here
 * (e.g. menu.edit, staff.roles) is used where it applies, never as a "not built yet" placeholder. Each screen's words
 * come from the catalogue (PERMISSIONS label / description), not a private list.
 *
 *   Reports    → POSReportsTab       (the reports it shows: POS_REPORT_KEYS — each report by its own key)
 *   History    → POSOrderHistoryTab  (anyone who sells — own sales only; orders.view_all widens it to the branch)
 *   Stock      → POSInventoryTab     (inventory.view)
 *   Customers  → POSCustomersTab     (customers.view)
 */

import { useEffect, useState, useCallback } from 'react';
import { usePOSAuth } from '../../context/POSAuthContext';
import ReleaseBadge from '../../components/ReleaseBadge';
import { useWords } from '@zaptill/ui/i18n';
import { MPESA_WORDS } from '@zaptill/core/words/mpesa';
import POSReportsTab, { POS_REPORT_KEYS } from './POSReportsTab';
import POSOrderHistoryTab  from './POSOrderHistoryTab';
import POSInventoryTab     from './POSInventoryTab';
import POSCustomersTab     from './POSCustomersTab';
import { PERMISSIONS, PERMISSION_GROUPS, hasAnyPermission } from '@zaptill/core/permissionText';

// ── Props ─────────────────────────────────────────────────────────────────────

interface Props {
  isOpen: boolean;
  onClose: () => void;
  currency: string;
  // Owner, 2026-11-09 ("the web POS header has too much — drop it"): the quiet actions that used to crowd the header now
  // live here, off the counter. Optional so other callers of the drawer are unchanged.
  posTheme?: 'light' | 'dark';
  onToggleTheme?: () => void;
  onCustomerScreen?: () => void;   // the second window for the customer's monitor — desktop/web only (hidden on a phone)
  onHelp?: () => void;
  isPhone?: boolean;
}

// ── The screens ───────────────────────────────────────────────────────────────

type ScreenProps = { currency: string };

/** Each screen, keyed by the permission that opens it ('reports' = any of the reports it shows). */
const SCREENS: Record<string, React.ComponentType<ScreenProps>> = {
  'reports':         ({ currency }) => <POSReportsTab currency={currency} />,
  'orders.view_all': ({ currency }) => <POSOrderHistoryTab currency={currency} />,
  'inventory.view':  ()             => <POSInventoryTab />,
  'customers.view':  ({ currency }) => <POSCustomersTab currency={currency} />,
};

/** Rail order, icon and the short rail word; the heading and its line come from the catalogue. */
const SCREEN_ORDER: Array<{ id: keyof typeof SCREENS & string; icon: string; rail: string; keys: readonly string[] }> = [
  { id: 'reports',         icon: '📊', rail: 'Reports',   keys: POS_REPORT_KEYS },
  // One POS design: History is for everyone (desktop A358). The tab is shown to anyone who can sell; the cloud scopes
  // what it returns — a cashier's OWN sales, cash only, until the owner grants sales.history_all / history_all_payments
  // (routes/orders.ts). orders.view_all is listed so a view-all manager opened from the dashboard also reaches it.
  { id: 'orders.view_all', icon: '🧾', rail: 'History',   keys: ['orders.create', 'orders.view_all'] },
  { id: 'inventory.view',  icon: '📦', rail: 'Stock',     keys: ['inventory.view'] },
  { id: 'customers.view',  icon: '👥', rail: 'Customers', keys: ['customers.view'] },
];

const catalogueLabel = (key: string) => PERMISSIONS.find((p) => p.key === key);
const reportsGroup = PERMISSION_GROUPS.find((g) => g.id === 'reports');

/** The heading and line shown above a screen — the catalogue's own words. */
function screenWords(id: string): { title: string; line: string } {
  if (id === 'reports') return { title: reportsGroup?.label ?? 'Reports', line: reportsGroup?.description ?? '' };
  // Not the catalogue's manager wording ("every order of the branch…"): a seller sees their OWN sales here. The in-tab
  // "Your sales only" badge marks the scope; the heading stays true for both a cashier and a manager.
  if (id === 'orders.view_all') return { title: 'Order history', line: "Today's orders." };
  const p = catalogueLabel(id);
  return { title: p?.label ?? id, line: p?.description ?? '' };
}

/** The screens this person may open, in rail order. */
export function drawerScreens(held: ReadonlySet<string>): string[] {
  return SCREEN_ORDER.filter((sc) => hasAnyPermission(held, sc.keys)).map((sc) => sc.id);
}

// ── Component ─────────────────────────────────────────────────────────────────

export default function POSDrawer({ isOpen, onClose, currency, posTheme, onToggleTheme, onCustomerScreen, onHelp, isPhone }: Props) {
  const w = useWords(MPESA_WORDS);
  const { session, posApi, held } = usePOSAuth();

  const screens = drawerScreens(held);
  const [active, setActive] = useState<string | null>(screens[0] ?? null);

  // Re-sync on session change (a refreshed permission map, re-login)
  useEffect(() => {
    const list = drawerScreens(held);
    setActive((cur) => (cur && list.includes(cur) ? cur : list[0] ?? null));
  }, [held]);

  // Keyboard close
  const handleKeyDown = useCallback((e: KeyboardEvent) => {
    if (e.key === 'Escape' && isOpen) onClose();
  }, [isOpen, onClose]);

  useEffect(() => {
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [handleKeyDown]);

  // Scroll lock
  useEffect(() => {
    document.body.style.overflow = isOpen ? 'hidden' : '';
    return () => { document.body.style.overflow = ''; };
  }, [isOpen]);

  return (
    <>
      {/* Backdrop */}
      <div
        style={{ ...s.backdrop, opacity: isOpen ? 1 : 0, pointerEvents: isOpen ? 'auto' : 'none' }}
        onClick={onClose}
      />

      {/* Drawer */}
      <div style={{ ...s.drawer, transform: isOpen ? 'translateX(0)' : 'translateX(100%)' }}>

        {/* Header */}
        <div style={s.header}>
          <div style={s.headerLeft}>
            <span style={s.headerIcon}>⚡</span>
            <div>
              <p style={s.headerTitle}>{w('menuTitle')}</p>
              <p style={s.headerSub}>{session?.staffName} · {session?.role}</p>
            </div>
          </div>
          <button style={s.closeBtn} onClick={onClose} aria-label={w('close')}>✕</button>
        </div>

        {/* Empty state */}
        {screens.length === 0 && (
          <div style={s.empty}>
            <p style={{ fontSize: 36, margin: '0 0 12px' }}>🔒</p>
            <p style={s.emptyText}>{w('nothingForRole')}</p>
          </div>
        )}

        {/* Two-column layout */}
        {screens.length > 0 && (
          <div style={s.body}>

            {/* Left rail — one tab per screen */}
            <nav style={s.rail}>
              {SCREEN_ORDER.filter(sc => screens.includes(sc.id)).map(sc => (
                <button
                  key={sc.id}
                  data-testid={`drawer-${sc.id}`}
                  style={{ ...s.railTab, ...(active === sc.id ? s.railTabActive : {}) }}
                  onClick={() => setActive(sc.id)}
                  title={screenWords(sc.id).title}
                >
                  <span style={s.railIcon}>{sc.icon}</span>
                  <span style={s.railLabel}>{sc.rail}</span>
                </button>
              ))}
            </nav>

            {/* Right area */}
            <div style={s.main}>
              {active && (
                <div style={s.subHead}>
                  <p style={s.subTitle}>{screenWords(active).title}</p>
                  {screenWords(active).line && <p style={s.subLine}>{screenWords(active).line}</p>}
                </div>
              )}
              <div style={s.content}>
                {active && (() => {
                  const Screen = SCREENS[active];
                  return Screen ? <Screen currency={currency} /> : null;
                })()}
              </div>
            </div>

          </div>
        )}
        {/* Quick actions moved off the header (owner, 2026-11-09): theme, the customer screen, help. Always shown, so a
            cashier with no back-office screens still has them. */}
        {(onToggleTheme || onCustomerScreen || onHelp) && (
          <div style={s.quickRow}>
            {onToggleTheme && (
              <button style={s.quickBtn} onClick={onToggleTheme}
                title={posTheme === 'light' ? w('toDark') : w('toLight')} data-testid="drawer-theme">
                <span style={{ fontSize: 18 }}>{posTheme === 'light' ? '🌙' : '☀️'}</span>
                <span>{posTheme === 'light' ? w('darkMode') : w('lightMode')}</span>
              </button>
            )}
            {onCustomerScreen && !isPhone && (
              <button style={s.quickBtn} onClick={() => { onClose(); onCustomerScreen(); }}
                title={w('customerScreenTitle')} data-testid="drawer-customer-screen">
                <span style={{ fontSize: 18 }}>🖥</span><span>{w('customerScreen')}</span>
              </button>
            )}
            {onHelp && (
              <button style={s.quickBtn} onClick={() => { onClose(); onHelp(); }} title={w('helpTitle')} data-testid="drawer-help">
                <span style={{ fontSize: 18 }}>❔</span><span>{w('help')}</span>
              </button>
            )}
          </div>
        )}
        {/* 0.6.28: which release this website and the cloud run */}
        <div style={{ padding: '8px 16px', borderTop: '1px solid #334155', flexShrink: 0 }}>
          <ReleaseBadge getCloud={() => posApi.get('/api/version')} />
        </div>
      </div>
    </>
  );
}

// ── Styles ────────────────────────────────────────────────────────────────────

const s: Record<string, React.CSSProperties> = {
  backdrop: {
    position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.6)',
    zIndex: 70, transition: 'opacity 0.25s ease',
  },
  drawer: {
    position: 'fixed', top: 0, right: 0, bottom: 0,
    width: 460, maxWidth: '96vw',
    background: '#1e293b', borderLeft: '1px solid #334155',
    zIndex: 71, display: 'flex', flexDirection: 'column',
    transition: 'transform 0.28s cubic-bezier(0.4,0,0.2,1)',
    boxShadow: '-8px 0 40px rgba(0,0,0,0.5)',
  },
  header: {
    display: 'flex', alignItems: 'center', justifyContent: 'space-between',
    padding: '14px 16px', borderBottom: '1px solid #334155', flexShrink: 0,
  },
  headerLeft:  { display: 'flex', alignItems: 'center', gap: 10 },
  headerIcon:  { fontSize: 20 },
  headerTitle: { margin: 0, fontSize: 14, fontWeight: 700, color: '#f1f5f9' },
  headerSub:   { margin: 0, fontSize: 11, color: '#64748b' },
  closeBtn: {
    background: '#334155', border: 'none', borderRadius: 8, color: '#94a3b8',
    fontSize: 14, width: 30, height: 30, display: 'flex', alignItems: 'center',
    justifyContent: 'center', cursor: 'pointer', flexShrink: 0,
  },
  empty: {
    flex: 1, display: 'flex', flexDirection: 'column',
    alignItems: 'center', justifyContent: 'center', padding: 32,
  },
  emptyText: { fontSize: 13, color: '#475569', textAlign: 'center' as const, lineHeight: 1.6, maxWidth: 220 },
  body:   { flex: 1, display: 'flex', overflow: 'hidden' },

  // Left rail
  rail: {
    width: 80, flexShrink: 0, background: '#0f172a', borderRight: '1px solid #1e293b',
    display: 'flex', flexDirection: 'column', padding: '6px 0',
    gap: 2, overflowY: 'auto' as const,
  },
  railTab: {
    display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4,
    padding: '10px 4px', background: 'transparent', border: 'none',
    borderLeft: '3px solid transparent', color: '#475569', cursor: 'pointer',
    fontSize: 9, fontWeight: 600, textTransform: 'uppercase' as const,
    letterSpacing: '0.4px', textAlign: 'center' as const, transition: 'all 0.15s ease',
  },
  // A609: the active marker in the owner's SECONDARY colour when one is chosen (index.css --act-accent), else as before.
  railTabActive: {
    color: '#93c5fd', borderLeftColor: 'rgb(var(--act-accent, var(--act-fill, 59 130 246)))', background: 'rgb(var(--act-fill, 59 130 246) / 0.08)',
  },
  railIcon:  { fontSize: 20 },
  railLabel: { lineHeight: 1.2, width: 68, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' as const },

  // Right main
  main: { flex: 1, display: 'flex', flexDirection: 'column', overflow: 'hidden' },

  // The screen's heading (the catalogue's words)
  subHead:  { padding: '10px 16px 8px', borderBottom: '1px solid #334155', flexShrink: 0 },
  subTitle: { margin: 0, fontSize: 13, fontWeight: 700, color: '#f1f5f9' },
  subLine:  { margin: '2px 0 0', fontSize: 11, color: '#64748b', lineHeight: 1.5 },

  // Content
  content: { flex: 1, overflowY: 'auto' as const, padding: '14px 16px 24px' },

  // Quick actions row (theme / customer screen / help), off the header
  quickRow: { display: 'flex', gap: 8, padding: '10px 16px', borderTop: '1px solid #334155', flexShrink: 0, flexWrap: 'wrap' as const },
  quickBtn: {
    display: 'flex', alignItems: 'center', gap: 8, padding: '8px 12px', borderRadius: 8,
    background: '#0f172a', border: '1px solid #334155', color: '#cbd5e1', fontSize: 12, fontWeight: 600,
    cursor: 'pointer',
  },
};
