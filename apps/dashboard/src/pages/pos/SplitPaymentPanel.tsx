/**
 * SplitPaymentPanel.tsx
 * ─────────────────────────────────────────────────────────────────────────────
 * Split payment UI for SwiftPOS PaymentModal.
 * Inspired by: Square POS, Lightspeed, Toast, Stripe Terminal.
 *
 * FEATURES
 * ────────
 *  • Add up to 4 payment legs (Cash / M-Pesa / Card / Credit)
 *  • Live remainder tracker — shows exactly how much is still owed
 *  • Per-leg amount entry with quick-fill (exact, half, remainder)
 *  • M-Pesa reference field appears when M-Pesa leg is added
 *  • Validation: sum of all legs must equal order total before charge
 *  • Animated remainder bar
 *  • Fully keyboard-navigable
 *
 * USAGE INSIDE PaymentModal.tsx
 * ──────────────────────────────
 * Add a "Split" tab to the existing Cash / M-Pesa / Card tabs:
 *
 *   import SplitPaymentPanel from './SplitPaymentPanel';
 *
 *   {activeTab === 'split' && (
 *     <SplitPaymentPanel
 *       total={total}
 *       currency={currency}
 *       onConfirm={(legs) => handleSplitPayment(legs)}
 *     />
 *   )}
 *
 * The `legs` array passed to onConfirm matches the payments table shape:
 *   [{ method: 'cash'|'mpesa'|'card'|'credit', amount: number, reference?: string }]
 */

import { useState, useCallback, useRef, useEffect } from 'react';
import MpesaStkPanel from './MpesaStkPanel';
import { PAY_WORDS } from '@zaptill/core/words/payment';
import { useWords } from '@zaptill/ui/i18n';
import { useMethodWords } from '@zaptill/ui/methodWords';

// ── Types ─────────────────────────────────────────────────────────────────────

export type PaymentMethod = 'cash' | 'mpesa' | 'card' | 'credit';

export interface PaymentLeg {
  id: string;
  method: PaymentMethod;
  amount: number;
  reference?: string;
  /** 2026-11-04 (as the desktop POS): the customer paid this part's M-Pesa prompt — the leg is recorded as paid. */
  prompted?: boolean;
}

interface Props {
  total: number;
  currency: string;
  onConfirm: (legs: PaymentLeg[]) => void;
  onCancel?: () => void;
  /** If false, hides M-Pesa option (e.g. no Daraja keys configured) */
  mpesaEnabled?: boolean;
  /** A429: the methods the branch takes (of the four a split knows); absent = all four. */
  enabledMethods?: string[];
}

// ── Constants ─────────────────────────────────────────────────────────────────

const METHOD_META: Record<PaymentMethod, { label: string; icon: string; colour: string }> = {
  cash:   { label: 'Cash',    icon: '💵', colour: '#22c55e' },
  mpesa:  { label: 'M-Pesa',  icon: '📱', colour: '#16a34a' },
  card:   { label: 'Card',    icon: '💳', colour: '#3b82f6' },
  credit: { label: 'Credit',  icon: '🗒', colour: '#f59e0b' },
};

const ALL_METHODS: PaymentMethod[] = ['cash', 'mpesa', 'card', 'credit'];

function uid() {
  return Math.random().toString(36).slice(2, 8);
}

function fmt(amount: number, currency: string) {
  return `${currency} ${amount.toLocaleString('en-KE', {
    minimumFractionDigits: 2, maximumFractionDigits: 2,
  })}`;
}

// ── Component ─────────────────────────────────────────────────────────────────

export default function SplitPaymentPanel({
  total, currency, onConfirm, onCancel, mpesaEnabled = true, enabledMethods,
}: Props) {
  const w = useWords(PAY_WORDS);
  const mw = useMethodWords();

  const [legs, setLegs] = useState<PaymentLeg[]>([
    { id: uid(), method: ((enabledMethods?.[0] ?? 'cash') as PaymentMethod), amount: 0 },   // A429: the branch's first method
  ]);

  const lastInputRef = useRef<HTMLInputElement>(null);
  // 2026-11-04 (owner: the M-Pesa prompt inside a split payment, as the desktop POS): the leg whose prompt is open.
  const [promptingId, setPromptingId] = useState<string | null>(null);

  const allocated = legs.reduce((s, l) => s + l.amount, 0);
  const remainder = Math.max(0, total - allocated);
  const overage   = allocated > total ? allocated - total : 0;
  const pct       = Math.min(100, (allocated / total) * 100);
  const canCharge = Math.abs(allocated - total) < 0.01 && legs.every(l => l.amount > 0);

  // Auto-focus last added leg's amount input
  useEffect(() => {
    lastInputRef.current?.focus();
  }, [legs.length]);

  // ── Helpers ────────────────────────────────────────────────────────────────

  const updateLeg = useCallback((id: string, patch: Partial<PaymentLeg>) => {
    setLegs(prev => prev.map(l => l.id === id ? { ...l, ...patch } : l));
  }, []);

  const removeLeg = useCallback((id: string) => {
    setLegs(prev => prev.filter(l => l.id !== id));
  }, []);

  function addLeg(method: PaymentMethod) {
    // Default amount = remainder
    setLegs(prev => [...prev, {
      id: uid(),
      method,
      amount: Math.max(0, total - prev.reduce((s, l) => s + l.amount, 0)),
    }]);
  }

  function quickFill(id: string, mode: 'exact' | 'half' | 'remainder') {
    const others = legs.filter(l => l.id !== id).reduce((s, l) => s + l.amount, 0);
    let amount = 0;
    if (mode === 'exact')     amount = total;
    if (mode === 'half')      amount = Math.ceil(total / 2);
    if (mode === 'remainder') amount = Math.max(0, total - others);
    updateLeg(id, { amount: parseFloat(amount.toFixed(2)) });
  }

  const usedMethods = new Set(legs.map(l => l.method));
  const availableMethods = ALL_METHODS.filter(m => {
    if (m === 'mpesa' && !mpesaEnabled) return false;
    if (enabledMethods && !enabledMethods.includes(m)) return false;   // A429: only what the branch takes
    return !usedMethods.has(m);
  });

  // ── Render ─────────────────────────────────────────────────────────────────

  return (
    <div style={s.root}>

      {/* ── Order total ───────────────────────────────────────────────────── */}
      <div style={s.totalRow}>
        <span style={s.totalLabel}>{w('orderTotal')}</span>
        <span style={s.totalValue}>{fmt(total, currency)}</span>
      </div>

      {/* ── Allocation progress bar ───────────────────────────────────────── */}
      <div style={s.progressWrap}>
        <div style={s.progressTrack}>
          <div style={{
            ...s.progressFill,
            width: `${pct}%`,
            background: canCharge ? '#22c55e' : overage > 0 ? '#ef4444' : '#3b82f6',
          }} />
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 6 }}>
          <span style={{ fontSize: 12, color: '#64748b' }}>
            {w('allocated')} {fmt(allocated, currency)}
          </span>
          {remainder > 0.01 && (
            <span style={{ fontSize: 12, color: '#f59e0b', fontWeight: 600 }}>
              {w('stillOwed')} {fmt(remainder, currency)}
            </span>
          )}
          {overage > 0.01 && (
            <span style={{ fontSize: 12, color: '#ef4444', fontWeight: 600 }}>
              {w('overBy')} {fmt(overage, currency)}
            </span>
          )}
          {canCharge && (
            <span style={{ fontSize: 12, color: '#22c55e', fontWeight: 600 }}>
              {w('balanced')}
            </span>
          )}
        </div>
      </div>

      {/* ── Payment legs ─────────────────────────────────────────────────── */}
      <div style={s.legs}>
        {legs.map((leg, idx) => {
          const meta = METHOD_META[leg.method];
          const isLast = idx === legs.length - 1;
          return (
            <div key={leg.id} style={s.legCard}>
              {/* Leg header */}
              <div style={s.legHeader}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span style={{ fontSize: 18 }}>{meta.icon}</span>
                  <div>
                    <div style={{ fontSize: 14, fontWeight: 700, color: '#f1f5f9' }}>
                      {mw.name(leg.method, meta.label)}
                    </div>
                    <div style={{ fontSize: 11, color: '#64748b' }}>
                      {w('legN', { n: idx + 1 })}
                    </div>
                  </div>
                </div>
                {legs.length > 1 && (
                  <button style={s.removeLeg} onClick={() => removeLeg(leg.id)} title={w('remove')}>
                    <svg width="13" height="13" viewBox="0 0 24 24" fill="none"
                      stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>
                    </svg>
                  </button>
                )}
              </div>

              {/* Amount row */}
              <div style={s.amountRow}>
                <div style={s.currencyPrefix}>{currency}</div>
                <input
                  ref={isLast ? lastInputRef : undefined}
                  style={s.amountInput}
                  type="number"
                  min="0"
                  step="0.5"
                  placeholder="0.00"
                  value={leg.amount || ''}
                  onChange={e => updateLeg(leg.id, { amount: parseFloat(e.target.value) || 0 })}
                />
              </div>

              {/* Quick-fill chips */}
              <div style={s.quickFill}>
                <button style={s.qfChip} onClick={() => quickFill(leg.id, 'remainder')}>
                  {w('remainder', { amount: fmt(Math.max(0, total - legs.filter(l => l.id !== leg.id).reduce((s, l) => s + l.amount, 0)), currency) })}
                </button>
                <button style={s.qfChip} onClick={() => quickFill(leg.id, 'half')}>
                  {w('half')}
                </button>
                <button style={s.qfChip} onClick={() => quickFill(leg.id, 'exact')}>
                  {w('fullTotal')}
                </button>
              </div>

              {/* M-Pesa: the code, or the M-Pesa prompt for this part (its amount) */}
              {leg.method === 'mpesa' && promptingId === leg.id && (
                <div style={s.referenceWrap}>
                  <MpesaStkPanel total={leg.amount} currency={currency}
                    onSuccess={(ref, prompted) => { updateLeg(leg.id, { reference: ref, prompted }); setPromptingId(null); }}
                    onCancel={() => setPromptingId(null)} />
                </div>
              )}
              {leg.method === 'mpesa' && promptingId !== leg.id && (
                <div style={s.referenceWrap}>
                  <label style={s.refLabel}>{w('mpesaRef')}</label>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <input
                      style={s.refInput}
                      placeholder={w('mpesaRefEg')}
                      value={leg.reference ?? ''}
                      onChange={e => updateLeg(leg.id, { reference: e.target.value.toUpperCase(), prompted: false })}
                      maxLength={12}
                    />
                    {!leg.prompted && leg.amount > 0 && (
                      <button style={s.qfChip} data-testid="split-stk" onClick={() => setPromptingId(leg.id)}>{w('sendPrompt')}</button>
                    )}
                  </div>
                </div>
              )}

              {/* Card reference */}
              {leg.method === 'card' && (
                <div style={s.referenceWrap}>
                  <label style={s.refLabel}>{w('cardCode')}</label>
                  <input
                    style={s.refInput}
                    placeholder={w('cardCodeEg')}
                    value={leg.reference ?? ''}
                    onChange={e => updateLeg(leg.id, { reference: e.target.value })}
                  />
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* ── Add another payment method ───────────────────────────────────── */}
      {availableMethods.length > 0 && legs.length < 4 && (
        <div style={s.addMethodRow}>
          <span style={s.addMethodLabel}>{w('addMethod')}</span>
          <div style={s.addMethodBtns}>
            {availableMethods.map(m => (
              <button
                key={m}
                style={s.addMethodBtn}
                onClick={() => addLeg(m)}
              >
                {METHOD_META[m].icon} {mw.name(m, METHOD_META[m].label)}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* ── Actions ──────────────────────────────────────────────────────── */}
      <div style={s.actions}>
        {onCancel && (
          <button style={s.btnCancel} onClick={onCancel}>{w('cancel')}</button>
        )}
        <button
          style={{
            ...s.btnCharge,
            opacity: canCharge ? 1 : 0.4,
            cursor: canCharge ? 'pointer' : 'not-allowed',
          }}
          disabled={!canCharge || promptingId !== null}
          onClick={() => onConfirm(legs)}
        >
          {canCharge
            ? w('charge', { amount: fmt(total, currency) })
            : remainder > 0.01
              ? w('stillOwedAmount', { amount: fmt(remainder, currency) })
              : w('overByAmount', { amount: fmt(overage, currency) })
          }
        </button>
      </div>
    </div>
  );
}

// ── Styles ─────────────────────────────────────────────────────────────────────

const s: Record<string, React.CSSProperties> = {
  root: {
    display: 'flex', flexDirection: 'column', gap: 16,
    color: '#f1f5f9',
  },

  totalRow: {
    display: 'flex', justifyContent: 'space-between', alignItems: 'center',
    padding: '12px 16px', background: '#0f172a', border: '1px solid #334155',
    borderRadius: 10,
  },
  totalLabel: { fontSize: 13, color: '#64748b' },
  totalValue: { fontSize: 20, fontWeight: 700, color: '#f1f5f9', fontVariantNumeric: 'tabular-nums' },

  progressWrap: { padding: '0 2px' },
  progressTrack: { height: 6, background: '#1e293b', borderRadius: 3, overflow: 'hidden' },
  progressFill: { height: '100%', borderRadius: 3, transition: 'width 0.3s ease, background 0.2s' },

  legs: { display: 'flex', flexDirection: 'column', gap: 10 },

  legCard: {
    background: '#1e293b', border: '1px solid #334155', borderRadius: 12, padding: '14px',
  },
  legHeader: {
    display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 12,
  },
  removeLeg: {
    background: '#0f172a', border: '1px solid #334155', borderRadius: 6,
    color: '#64748b', cursor: 'pointer', padding: '5px',
    display: 'flex', alignItems: 'center',
  },

  amountRow: {
    display: 'flex', alignItems: 'center', gap: 0,
    background: '#0f172a', border: '1px solid #334155', borderRadius: 8, overflow: 'hidden',
    marginBottom: 10,
  },
  currencyPrefix: {
    padding: '10px 12px', fontSize: 13, color: '#64748b',
    background: '#0f172a', borderRight: '1px solid #334155', flexShrink: 0,
  },
  amountInput: {
    flex: 1, background: 'transparent', border: 'none', outline: 'none',
    padding: '10px 14px', color: '#f1f5f9', fontSize: 18, fontWeight: 700,
    fontVariantNumeric: 'tabular-nums',
  },

  quickFill: { display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 4 },
  qfChip: {
    padding: '4px 10px', background: '#0f172a', border: '1px solid #334155',
    borderRadius: 20, color: '#64748b', fontSize: 11, cursor: 'pointer',
  },

  referenceWrap: { marginTop: 10 },
  refLabel: { display: 'block', fontSize: 11, color: '#64748b', fontWeight: 600, marginBottom: 6, textTransform: 'uppercase', letterSpacing: '0.04em' },
  refInput: {
    width: '100%', background: '#0f172a', border: '1px solid #334155',
    borderRadius: 8, padding: '9px 12px', color: '#f1f5f9', fontSize: 14,
    outline: 'none', boxSizing: 'border-box', letterSpacing: '0.08em',
  },

  addMethodRow: {
    padding: '12px', background: 'rgb(var(--act-fill, 59 130 246) / 0.04)',
    border: '1px dashed rgb(var(--act-fill, 59 130 246) / 0.2)', borderRadius: 10,
  },
  addMethodLabel: { fontSize: 11, color: '#64748b', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.05em' },
  addMethodBtns: { display: 'flex', gap: 8, marginTop: 10, flexWrap: 'wrap' },
  addMethodBtn: {
    padding: '7px 14px', background: '#1e293b', border: '1px solid #334155',
    borderRadius: 8, color: '#94a3b8', fontSize: 13, cursor: 'pointer',
  },

  actions: { display: 'flex', gap: 10 },
  btnCancel: {
    flex: 1, padding: '13px', background: 'transparent',
    border: '1px solid #334155', borderRadius: 10, color: '#94a3b8',
    fontSize: 14, cursor: 'pointer',
  },
  btnCharge: {
    flex: 2, padding: '13px',
    background: 'linear-gradient(135deg,rgb(var(--act-strong, 29 78 216)),rgb(var(--act-strong, 37 99 235)))',
    border: 'none', borderRadius: 10, color: 'rgb(var(--act-on, 255 255 255))',
    fontSize: 14, fontWeight: 700,
    transition: 'opacity 0.2s',
  },
};
