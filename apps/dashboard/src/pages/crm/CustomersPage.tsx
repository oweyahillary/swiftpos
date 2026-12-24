import { useEffect, useState, useRef, useCallback, type ReactNode } from 'react';
import { api } from '../../lib/api';
import { useRowMore, ViewMore } from '../../components/RowMore';
import { money, num, dateShort } from '../../lib/format';
import { usePermissions } from '../../context/PermissionsContext';
import CreditLimitEditor from '../../components/CreditLimitEditor';   // A567
import CreditHistoryPanel from '../../components/CreditHistoryPanel';   // A585
import { useSetsLimits } from '../../hooks/useSetsLimits';   // A587
import { limitFromInput, limitOnCreate, limitRequest } from '../../lib/creditLimit';   // A567
import { useWords, usePageLanguage } from '@zaptill/ui/i18n';
import { OFFICE_COMMON_WORDS } from '@zaptill/core/words/office/common';
import { PEOPLE_CUSTOMERS_WORDS } from '@zaptill/core/words/office/people/customers';
import { PEOPLE_CREDIT_WORDS } from '@zaptill/core/words/office/people/credit';
import { sayLimitError } from '@zaptill/core/words/office/people/creditSay';
import type { WordOf } from '@zaptill/core/words/define';

type CustomersWord = WordOf<typeof PEOPLE_CUSTOMERS_WORDS>;

// ── Types ─────────────────────────────────────────────────────
interface Customer {
  id: string;
  name: string;
  phone: string;
  email: string | null;
  /** A595 D1: the customer's KRA PIN (A123456789Z) — masked unless the viewer holds customers.contacts. */
  kra_pin?: string | null;
  loyalty_points: number;
  total_spent: number;
  visit_count: number;
  notes: string | null;
  status: 'active' | 'inactive';
  created_at: string;
  updated_at?: string;
}

interface Tier {
  name: string;
  multiplier: number;
  next: number | null;
}

interface CustomerWithTier extends Customer {
  tier: Tier;
}

interface Transaction {
  id: string;
  type: 'earn' | 'redeem' | 'adjust';
  points: number;
  notes: string | null;
  created_at: string;
  order_id: string | null;
}

interface Insights {
  summary: { orders: number; totalSpent: number; avgOrder: number; firstOrder: string | null; lastOrder: string | null; daysSinceLast: number | null };
  topItems: { name: string; qty: number; spent: number }[];
  monthly: { month: string; spent: number; orders: number }[];
}

interface Props {
  currency: string;
}

// ── Constants ─────────────────────────────────────────────────
const TIER_COLORS: Record<string, string> = {
  Bronze: 'text-amber-500',
  Silver: 'text-gray-400',
  Gold:   'text-yellow-400',
};

const TIER_BG: Record<string, string> = {
  Bronze: 'bg-amber-500/10 border-amber-500/20',
  Silver: 'bg-gray-400/10 border-gray-500/20',
  Gold:   'bg-yellow-400/10 border-yellow-500/20',
};

const TIER_BAR: Record<string, string> = {
  Bronze: 'bg-amber-500',
  Silver: 'bg-gray-400',
  Gold:   'bg-yellow-400',
};


// ── RFM Segmentation ─────────────────────────────────────────────────────────
// Recency  = days since updated_at (proxy for last order — updated on every loyalty earn)
// Frequency = visit_count
// Monetary  = total_spent

type Segment = 'loyal' | 'new' | 'at_risk' | 'lost' | 'occasional';

interface SegmentConfig {
  label: CustomersWord;
  color: string;
  bg: string;
  desc: CustomersWord;
}

const SEGMENTS: Record<Segment, SegmentConfig> = {
  loyal:      { label: 'segLoyal',      color: '#16a34a', bg: '#EAF3DE', desc: 'segLoyalDesc' },
  new:        { label: 'segNew',        color: '#2563eb', bg: '#E6F1FB', desc: 'segNewDesc' },
  at_risk:    { label: 'segAtRisk',     color: '#d97706', bg: '#FAEEDA', desc: 'segAtRiskDesc' },
  lost:       { label: 'segLost',       color: '#dc2626', bg: '#FCEBEB', desc: 'segLostDesc' },
  occasional: { label: 'segOccasional', color: '#7c3aed', bg: '#EEEDFE', desc: 'segOccasionalDesc' },
};

function getSegment(customer: Customer): Segment {
  const daysSinceActivity = (Date.now() - new Date(customer.updated_at ?? customer.created_at).getTime()) / 86_400_000;
  const freq  = customer.visit_count;
  const spend = customer.total_spent;

  if (freq <= 1) return 'new';
  if (daysSinceActivity > 60 && freq >= 3) return 'lost';
  if (daysSinceActivity > 30 && freq >= 3) return 'at_risk';
  if (freq >= 5 && spend > 0 && daysSinceActivity <= 30) return 'loyal';
  return 'occasional';
}

/** The tier's stored name (the cloud's: Bronze / Silver / Gold) → its word. */
const TIER_WORD: Record<string, CustomersWord> = { Bronze: 'tierBronze', Silver: 'tierSilver', Gold: 'tierGold' };

function SegmentBadge({ segment }: { segment: Segment }) {
  const w = useWords(PEOPLE_CUSTOMERS_WORDS);
  const cfg = SEGMENTS[segment];
  return (
    <span className="inline-flex items-center text-[10px] font-semibold px-2 py-0.5 rounded-full"
      style={{ color: cfg.color, background: cfg.bg }}>
      {w(cfg.label)}
    </span>
  );
}

function tierProgress(points: number, tier: Tier): number {
  if (!tier.next) return 100;
  const start = tier.name === 'Bronze' ? 0 : tier.name === 'Silver' ? 1000 : 5000;
  return Math.min(100, Math.round(((points - start) / (tier.next - start)) * 100));
}


// ── Sub-components ────────────────────────────────────────────

function TierBadge({ tier }: { tier: Tier }) {
  const w = useWords(PEOPLE_CUSTOMERS_WORDS);
  return (
    <span className={`inline-flex items-center gap-1 text-xs font-semibold px-2 py-0.5 rounded-full border ${TIER_BG[tier.name]} ${TIER_COLORS[tier.name]}`}>
      {tier.name === 'Gold' ? '★' : tier.name === 'Silver' ? '◆' : '●'} {TIER_WORD[tier.name] ? w(TIER_WORD[tier.name]) : tier.name}
    </span>
  );
}

function StatusBadge({ status }: { status: 'active' | 'inactive' }) {
  const w = useWords(PEOPLE_CUSTOMERS_WORDS);
  return (
    <span className={`inline-flex items-center text-xs font-medium px-2 py-0.5 rounded-full ${
      status === 'active'
        ? 'bg-green-500/10 text-green-400 border border-green-500/20'
        : 'bg-gray-700/40 text-gray-500 border border-gray-700'
    }`}>
      {status === 'active' ? w('statusActive') : w('statusInactive')}
    </span>
  );
}

// ── Profile Drawer ────────────────────────────────────────────
interface DrawerProps {
  customer: CustomerWithTier;
  currency: string;
  onClose: () => void;
  onUpdated: (c: CustomerWithTier) => void;
  onDeactivated: (id: string) => void;
}

function CustomerDrawer({ customer, currency, onClose, onUpdated, onDeactivated }: DrawerProps) {
  const w = useWords(PEOPLE_CUSTOMERS_WORDS);
  const c = useWords(OFFICE_COMMON_WORDS);
  const [editing, setEditing]       = useState(false);
  const [saving, setSaving]         = useState(false);
  const [deactivating, setDeact]    = useState(false);
  const [confirmDeact, setConfirm]  = useState(false);
  const [error, setError]           = useState('');
  const [txns, setTxns]             = useState<Transaction[]>([]);
  const [txnsLoading, setTxnsLoad]  = useState(true);
  const [insights, setInsights]     = useState<Insights | null>(null);
  const [insightsLoading, setInsLoad] = useState(true);

  const [form, setForm] = useState({
    name:  customer.name,
    phone: customer.phone,
    email: customer.email ?? '',
    notes: customer.notes ?? '',
    kra_pin: customer.kra_pin ?? '',   // A595 D1
  });

  // Load transactions
  useEffect(() => {
    setTxnsLoad(true);
    api.get<{ transactions: Transaction[] }>(`/api/loyalty/customer/${customer.id}/transactions`)
      .then(r => setTxns(r.transactions))
      .catch(() => setTxns([]))
      .finally(() => setTxnsLoad(false));
    setInsLoad(true);
    api.get<Insights>(`/api/loyalty/customer/${customer.id}/insights`)
      .then(setInsights)
      .catch(() => setInsights(null))
      .finally(() => setInsLoad(false));
  }, [customer.id]);

  const handleSave = async () => {
    setSaving(true);
    setError('');
    try {
      const { customer: updated, tier } = await api.patch<{ customer: Customer; tier: Tier }>(
        `/api/loyalty/customer/${customer.id}`,
        {
          name:  form.name.trim(),
          phone: form.phone.trim(),
          email: form.email.trim() || null,
          notes: form.notes.trim() || null,
          // A595 D1: never a masked value (the cloud keeps the real one)
          ...(form.kra_pin.includes('•') ? {} : { kra_pin: form.kra_pin.trim().toUpperCase() || null }),
        }
      );
      onUpdated({ ...updated, tier });
      setEditing(false);
    } catch (e: any) {
      setError(e.message ?? w('failedToSave'));
    } finally {
      setSaving(false);
    }
  };

  const handleDeactivate = async () => {
    setDeact(true);
    try {
      await api.delete(`/api/loyalty/customer/${customer.id}`);
      onDeactivated(customer.id);
      onClose();
    } catch (e: any) {
      setError(e.message ?? w('failedToDeactivate'));
      setDeact(false);
      setConfirm(false);
    }
  };

  const progress = tierProgress(customer.loyalty_points, customer.tier);

  return (
    <div className="fixed inset-0 z-50 flex">
      {/* Backdrop */}
      <div className="flex-1 bg-black/60 backdrop-blur-sm" onClick={onClose} />

      {/* Panel */}
      <div className="w-full max-w-md bg-gray-950 border-s border-gray-800 flex flex-col h-full overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-gray-800 flex-shrink-0">
          <h2 className="text-white font-semibold text-base">{w('profile')}</h2>
          <div className="flex items-center gap-3">
            {!editing && (
              <button
                onClick={() => setEditing(true)}
                className="text-xs text-gray-400 hover:text-white transition-colors border border-gray-700 hover:border-gray-500 px-3 py-1.5 rounded-lg"
              >
                {c('edit')}
              </button>
            )}
            <button onClick={onClose} aria-label={c('close')} className="text-gray-500 hover:text-white transition-colors text-lg leading-none">✕</button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto">
          {/* Identity block */}
          <div className="px-5 py-4 border-b border-gray-800/60 space-y-4">
            {editing ? (
              <div className="space-y-3">
                {[
                  { label: c('name'), key: 'name', type: 'text', placeholder: w('fullName') },
                  { label: c('phone'), key: 'phone', type: 'tel', placeholder: '07xx xxx xxx' },
                  { label: c('email'), key: 'email', type: 'email', placeholder: w('optional') },
                  { label: w('kraPin'), key: 'kra_pin', type: 'text', placeholder: w('kraPinHint') },   // A595 D1
                  { label: c('notes'), key: 'notes', type: 'text', placeholder: w('notesHint') },
                ].map(f => (
                  <div key={f.key}>
                    <label className="block text-xs text-gray-500 mb-1">{f.label}</label>
                    <input
                      type={f.type}
                      value={form[f.key as keyof typeof form]}
                      onChange={e => setForm(prev => ({ ...prev, [f.key]: e.target.value }))}
                      placeholder={f.placeholder}
                      className="w-full bg-gray-900 border border-gray-700 rounded-lg px-3 py-2 text-white text-sm placeholder-gray-600 focus:outline-none focus:border-swift transition-colors"
                    />
                  </div>
                ))}
                {error && <p className="text-red-400 text-xs">{error}</p>}
                <div className="flex gap-2 pt-1">
                  <button
                    onClick={handleSave}
                    disabled={saving || !form.name.trim() || !form.phone.trim()}
                    className="flex-1 py-2 bg-swift hover:bg-swift-light disabled:opacity-40 text-gray-950 text-sm font-bold rounded-lg transition-colors"
                  >
                    {saving ? c('saving') : c('saveChanges')}
                  </button>
                  <button
                    onClick={() => { setEditing(false); setError(''); }}
                    className="px-4 py-2 border border-gray-700 text-gray-400 hover:text-white text-sm rounded-lg transition-colors"
                  >
                    {c('cancel')}
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-1">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-white text-lg font-semibold">{customer.name}</p>
                    <p className="text-gray-400 text-sm" dir="ltr">{customer.phone}</p>
                    {customer.email && <p className="text-gray-500 text-sm">{customer.email}</p>}
                    {customer.kra_pin && <p className="text-gray-500 text-sm">{w('kraPinValue', { pin: customer.kra_pin })}</p>}
                  </div>
                  <div className="flex flex-col items-end gap-1.5 flex-shrink-0">
                    <TierBadge tier={customer.tier} />
                    <StatusBadge status={customer.status} />
                  </div>
                </div>
                {customer.notes && (
                  <p className="text-gray-500 text-xs mt-2 bg-gray-900/60 rounded-lg px-3 py-2 italic">
                    {customer.notes}
                  </p>
                )}
                <p className="text-gray-600 text-xs pt-1">{w('memberSince', { date: dateShort(customer.created_at) })}</p>
              </div>
            )}
          </div>

          {/* A567: give or change this customer's credit limit (customers.credit) */}
          <CreditLimitEditor customerId={customer.id} currency={currency} />
          <CreditHistoryPanel customerId={customer.id} currency={currency} />

          {/* Stats row */}
          <div className="px-5 py-4 border-b border-gray-800/60">
            <div className="grid grid-cols-3 gap-3">
              {[
                { label: w('points'), value: num(customer.loyalty_points), color: TIER_COLORS[customer.tier.name] },
                { label: w('totalSpent'), value: money(customer.total_spent, currency), color: 'text-white' },
                { label: w('visits'), value: customer.visit_count.toString(), color: 'text-white' },
              ].map(s => (
                <div key={s.label} className="bg-gray-900/60 rounded-xl px-3 py-3 text-center">
                  <p className={`text-base font-bold ${s.color}`} dir="ltr">{s.value}</p>
                  <p className="text-gray-500 text-xs mt-0.5">{s.label}</p>
                </div>
              ))}
            </div>
          </div>

          {/* Tier progress */}
          <div className="px-5 py-4 border-b border-gray-800/60">
            <div className="flex items-center justify-between mb-2">
              <p className="text-xs text-gray-400 font-medium">{w('tierProgress')}</p>
              {customer.tier.next ? (
                <p className="text-xs text-gray-500">
                  {w('ptsTo', { points: num(customer.tier.next - customer.loyalty_points), tier: w(customer.tier.name === 'Bronze' ? 'tierSilver' : 'tierGold') })}
                </p>
              ) : (
                <p className={`text-xs font-semibold ${TIER_COLORS.Gold}`}>{w('maxTier')}</p>
              )}
            </div>
            <div className="h-2 bg-gray-800 rounded-full overflow-hidden">
              <div
                className={`h-full rounded-full transition-all duration-500 ${TIER_BAR[customer.tier.name]}`}
                style={{ width: `${progress}%` }}
              />
            </div>
            <div className="flex justify-between mt-1">
              <span className="text-gray-600 text-xs">{TIER_WORD[customer.tier.name] ? w(TIER_WORD[customer.tier.name]) : customer.tier.name}</span>
              {customer.tier.next && (
                <span className="text-gray-600 text-xs">{w(customer.tier.name === 'Bronze' ? 'tierSilver' : 'tierGold')}</span>
              )}
            </div>
          </div>

          {/* Purchase insights */}
          <div className="px-5 py-4 border-b border-gray-800/60">
            <p className="text-xs text-gray-400 font-medium mb-3">{w('insights')}</p>
            {insightsLoading ? (
              <div className="h-24 bg-gray-900/40 rounded-xl animate-pulse" />
            ) : !insights || insights.summary.orders === 0 ? (
              <p className="text-gray-600 text-sm">{w('noPurchases')}</p>
            ) : (
              <>
                <div className="grid grid-cols-3 gap-3 mb-4">
                  {[
                    { label: c('orders'),    value: insights.summary.orders.toString() },
                    { label: w('avgOrder'), value: money(insights.summary.avgOrder, currency) },
                    { label: w('lastVisit'), value: insights.summary.daysSinceLast == null ? '\u2014' : insights.summary.daysSinceLast === 0 ? c('today') : w('daysAgo', { days: insights.summary.daysSinceLast }) },
                  ].map(st => (
                    <div key={st.label} className="bg-gray-900/60 rounded-xl px-2 py-2.5 text-center">
                      <p className="text-sm font-bold text-white">{st.value}</p>
                      <p className="text-gray-500 text-[11px] mt-0.5">{st.label}</p>
                    </div>
                  ))}
                </div>

                {insights.topItems.length > 0 && (
                  <div className="mb-4">
                    <p className="text-[11px] text-gray-500 uppercase tracking-wide mb-2">{w('mostBought')}</p>
                    <div className="space-y-1.5">
                      {insights.topItems.map(it => {
                        const max = insights.topItems[0].qty || 1;
                        return (
                          <div key={it.name}>
                            <div className="flex justify-between mb-0.5">
                              <span className="text-gray-300 text-xs truncate">{it.name}</span>
                              <span className="text-gray-500 text-xs shrink-0 ms-2" dir="ltr">×{it.qty} · {money(it.spent, currency)}</span>
                            </div>
                            <div className="h-1.5 bg-gray-800 rounded-full overflow-hidden">
                              <div className="h-full bg-green-500/70 rounded-full" style={{ width: `${(it.qty / max) * 100}%` }} />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {insights.monthly.length > 0 && (
                  <div>
                    <p className="text-[11px] text-gray-500 uppercase tracking-wide mb-2">{w('spendLast', { count: insights.monthly.length })}</p>
                    <div className="flex items-end gap-1.5 h-20">
                      {insights.monthly.map(m => {
                        const max = Math.max(...insights.monthly.map(x => x.spent)) || 1;
                        const pct = (m.spent / max) * 100;
                        return (
                          <div key={m.month} className="flex-1 flex flex-col items-center gap-1">
                            <div className="w-full flex-1 flex items-end">
                              <div className="w-full bg-blue-500/60 rounded-t" style={{ height: `${Math.max(pct, 3)}%` }} title={w('spendTip', { amount: money(m.spent, currency), count: m.orders })} />
                            </div>
                            <span className="text-gray-600 text-[10px]">{m.month.slice(5)}</span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </>
            )}
          </div>

          {/* Transaction history */}
          <div className="px-5 py-4">
            <p className="text-xs text-gray-400 font-medium mb-3">{w('recentTxns')}</p>
            {txnsLoading ? (
              <div className="space-y-2">
                {[1, 2, 3].map(i => (
                  <div key={i} className="h-10 bg-gray-800/40 rounded-lg animate-pulse" />
                ))}
              </div>
            ) : txns.length === 0 ? (
              <p className="text-gray-600 text-sm text-center py-6">{w('noTxns')}</p>
            ) : (
              <div className="space-y-2">
                {txns.map(t => (
                  <div key={t.id} className="flex items-center justify-between bg-gray-900/50 rounded-lg px-3 py-2.5">
                    <div>
                      <p className="text-white text-xs font-medium">{t.type === 'earn' ? w('txEarn') : t.type === 'redeem' ? w('txRedeem') : t.type === 'adjust' ? w('txAdjust') : t.type}</p>
                      {t.notes && <p className="text-gray-500 text-xs">{t.notes}</p>}
                      <p className="text-gray-600 text-xs">{dateShort(t.created_at)}</p>
                    </div>
                    <span className={`text-sm font-bold ${t.points > 0 ? 'text-green-400' : 'text-red-400'}`}>
                      {w('pts', { points: `${t.points > 0 ? '+' : ''}${t.points}` })}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Footer — deactivate */}
        {customer.status === 'active' && (
          <div className="px-5 py-4 border-t border-gray-800 flex-shrink-0">
            {confirmDeact ? (
              <div className="space-y-2">
                <p className="text-sm text-gray-300">{w('deactivateQ', { name: customer.name })}</p>
                <div className="flex gap-2">
                  <button
                    onClick={handleDeactivate}
                    disabled={deactivating}
                    className="flex-1 py-2 bg-red-500/10 hover:bg-red-500/20 border border-red-500/30 text-red-400 text-sm font-semibold rounded-lg transition-colors"
                  >
                    {deactivating ? w('deactivating') : w('yesDeactivate')}
                  </button>
                  <button
                    onClick={() => setConfirm(false)}
                    className="px-4 py-2 border border-gray-700 text-gray-400 hover:text-white text-sm rounded-lg transition-colors"
                  >
                    {c('cancel')}
                  </button>
                </div>
                {error && <p className="text-red-400 text-xs">{error}</p>}
              </div>
            ) : (
              <button
                onClick={() => setConfirm(true)}
                className="w-full py-2 text-gray-500 hover:text-red-400 text-sm transition-colors border border-transparent hover:border-red-500/20 rounded-lg"
              >
                {w('deactivate')}
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

// ── Main Page ─────────────────────────────────────────────────
export default function CustomersPage({ currency }: Props) {
  usePageLanguage();
  const w = useWords(PEOPLE_CUSTOMERS_WORDS);
  const cw = useWords(PEOPLE_CREDIT_WORDS);
  const c0 = useWords(OFFICE_COMMON_WORDS);
  const [customers, setCustomers]   = useState<CustomerWithTier[]>([]);
  const [loading, setLoading]       = useState(true);
  const [search, setSearch]         = useState('');
  const [page, setPage]             = useState(1);
  const [total, setTotal]           = useState(0);
  const [selected, setSelected]     = useState<CustomerWithTier | null>(null);
  const [showCreate, setShowCreate] = useState(false);
  const [createForm, setCreateForm] = useState({ name: '', phone: '', email: '', notes: '', kra_pin: '' });   // A595 D1: + KRA PIN
  const [segmentFilter, setSegmentFilter] = useState<Segment | 'all'>('all');
  const [creating, setCreating]     = useState(false);
  const [createError, setCreateError] = useState('');
  // A567: a credit limit on New Customer — only for someone who may approve one (customers.credit, as the cloud asks).
  const mayCredit = useSetsLimits().setsLimits;   // A585: the owner (New Customer's box too); A587: a partner at one of their branches
  const [createLimit, setCreateLimit] = useState('');
  const [createNotice, setCreateNotice] = useState('');
  const more = useRowMore();

  const LIMIT = 20;
  const searchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const fetchCustomers = useCallback(async (q: string, p: number) => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ page: String(p), limit: String(LIMIT) });
      if (q) params.set('search', q);
      const { customers: data, total: t } = await api.get<{ customers: CustomerWithTier[]; total: number }>(
        `/api/loyalty/customers?${params}`
      );
      setCustomers(data);
      setTotal(t);
    } catch {
      setCustomers([]);
      setTotal(0);
    } finally {
      setLoading(false);
    }
  }, []);

  // Initial load
  useEffect(() => { fetchCustomers('', 1); }, [fetchCustomers]);

  // Debounced search
  const handleSearch = (val: string) => {
    setSearch(val);
    setPage(1);
    if (searchTimer.current) clearTimeout(searchTimer.current);
    searchTimer.current = setTimeout(() => fetchCustomers(val, 1), 350);
  };

  const handlePageChange = (p: number) => {
    setPage(p);
    fetchCustomers(search, p);
  };

  const handleUpdated = (updated: CustomerWithTier) => {
    setCustomers(prev => prev.map(c => c.id === updated.id ? updated : c));
    setSelected(updated);
  };

  const handleDeactivated = (id: string) => {
    setCustomers(prev => prev.map(c => c.id === id ? { ...c, status: 'inactive' as const } : c));
  };

  const handleCreate = async () => {
    if (mayCredit && createLimit.trim()) {
      const r = limitFromInput(createLimit);
      if (r.ok === false) { setCreateError(sayLimitError(r.error, cw)); return; }
    }
    setCreating(true);
    setCreateError('');
    setCreateNotice('');
    try {
      const { customer, tier } = await api.post<{ customer: Customer; tier: Tier }>(
        '/api/loyalty/customer',
        {
          name:  createForm.name.trim(),
          phone: createForm.phone.trim(),
          email: createForm.email.trim() || null,
          notes: createForm.notes.trim() || null,
          ...(createForm.kra_pin.trim() ? { kra_pin: createForm.kra_pin.trim().toUpperCase() } : {}),   // A595 D1
        }
      );
      const newCustomer: CustomerWithTier = { ...customer, tier };
      // A567: the limit after the customer exists — the same approval as anywhere else (who and when are recorded).
      const limit = limitOnCreate(createLimit, mayCredit);
      if (limit !== null) {
        try { const req = limitRequest(customer.id, limit); await api.patch(req.path, req.body); }
        catch (e: any) { setCreateNotice(w('limitNotSaved', { name: customer.name, reason: e?.message ?? w('tryOnProfile') })); }
      }
      setCustomers(prev => [newCustomer, ...prev]);
      setTotal(t => t + 1);
      setShowCreate(false);
      setCreateForm({ name: '', phone: '', email: '', notes: '', kra_pin: '' });
      setCreateLimit('');
      setSelected(newCustomer);
    } catch (e: any) {
      setCreateError(e.message ?? w('failedToCreate'));
    } finally {
      setCreating(false);
    }
  };

  const totalPages = Math.ceil(total / LIMIT);

  // RFM segment computation (client-side — no extra API call)
  const withSegment = customers.map(c => ({ ...c, segment: getSegment(c) }));
  const segmentCounts = (Object.keys(SEGMENTS) as Segment[]).reduce((acc, s) => {
    acc[s] = withSegment.filter(c => c.segment === s).length;
    return acc;
  }, {} as Record<Segment, number>);
  const displayList = withSegment.filter(c =>
    segmentFilter === 'all' || c.segment === segmentFilter
  );

  return (
    <div className="flex flex-col h-full bg-gray-950">
      {/* Toolbar */}
      <div className="px-5 pt-4 pb-1 flex-shrink-0">
        <h1 className="text-xl font-bold text-white">{w('title')}<span className="text-[10px] font-medium text-blue-400 bg-blue-500/10 border border-blue-500/20 rounded-full px-2 py-0.5 ms-2 align-middle">{w('allBranchesTag')}</span></h1>
      </div>
      {/* Segment filter bar */}
      <div className="flex flex-wrap gap-2 px-5 pt-3 pb-2 flex-shrink-0">
        <button
          onClick={() => setSegmentFilter('all')}
          className={`text-xs px-3 py-1.5 rounded-full border transition-colors ${segmentFilter === 'all' ? 'bg-gray-700 text-white border-gray-600' : 'border-gray-700 text-gray-500 hover:border-gray-500 hover:text-gray-300'}`}>
          {w('allN', { count: customers.length })}
        </button>
        {(Object.keys(SEGMENTS) as Segment[]).map(s => {
          const cfg = SEGMENTS[s];
          const count = segmentCounts[s] ?? 0;
          return (
            <button key={s}
              onClick={() => setSegmentFilter(s === segmentFilter ? 'all' : s)}
              title={w(cfg.desc)}
              className="text-xs px-3 py-1.5 rounded-full border transition-colors"
              style={segmentFilter === s
                ? { background: cfg.color, borderColor: cfg.color, color: '#fff' }
                : { borderColor: '#374151', color: '#9ca3af' }}>
              {w('segN', { label: w(cfg.label), count })}
            </button>
          );
        })}
      </div>

      {createNotice && <p className="mx-5 mb-2 px-3 py-2 rounded-lg text-xs bg-red-500/10 text-red-400">{createNotice}</p>}
      <div className="flex items-center gap-3 px-5 py-3 border-b border-gray-800 flex-shrink-0">
        <div className="flex-1 relative">
          <span className="absolute start-3 top-1/2 -translate-y-1/2 text-gray-500 text-sm">🔍</span>
          <input
            type="text"
            value={search}
            onChange={e => handleSearch(e.target.value)}
            placeholder={w('searchNamePhone')}
            className="w-full bg-gray-900 border border-gray-700 rounded-lg ps-8 pe-4 py-2 text-white placeholder-gray-600 text-sm focus:outline-none focus:border-swift transition-colors"
          />
        </div>
        <button
          onClick={() => { setShowCreate(true); setCreateError(''); }}
          className="flex items-center gap-2 px-4 py-2 bg-swift hover:bg-swift-light text-gray-950 text-sm font-bold rounded-lg transition-colors flex-shrink-0"
        >
          <span>+</span> {w('newCustomer')}
        </button>
      </div>

      {/* Stats strip */}
      <div className="px-5 py-2.5 border-b border-gray-800/50 flex items-center gap-2 flex-shrink-0">
        <span className="text-gray-500 text-xs">
          {loading ? '—' : w('countN', { count: total })}
          {search && w('matching', { search })}
        </span>
      </div>

      {/* Table */}
      <div className="flex-1 overflow-y-auto">
        {loading ? (
          <div className="space-y-px p-4">
            {Array.from({ length: 8 }).map((_, i) => (
              <div key={i} className="h-14 bg-gray-800/30 rounded-lg animate-pulse mb-2" />
            ))}
          </div>
        ) : customers.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-full text-center py-20 px-6">
            <p className="text-4xl mb-3">👥</p>
            <p className="text-white text-base font-medium mb-1">
              {search ? w('noneFound') : w('noneYet')}
            </p>
            <p className="text-gray-500 text-sm">
              {search ? w('tryDifferent') : w('addFirst')}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto sm:overflow-visible">
          <div>
            {/* Header row — on a phone only Customer and Points; the rest open under a row with View more (A464) */}
            <div className="grid grid-cols-[1fr_auto] sm:grid-cols-[2fr_1fr_1fr_1fr_1fr_80px] gap-4 px-5 py-2.5 border-b border-gray-800/60 sticky top-0 bg-gray-950 z-10">
              {([['customer', w('customer')], ['tier', w('tier')], ['points', w('points')], ['spent', w('totalSpent')], ['visits', w('visits')], ['status', c0('status')]] as const).map(([k, h]) => (
                <span key={k} className={`text-gray-500 text-xs font-medium uppercase tracking-wide${k !== 'customer' && k !== 'points' ? ' hidden sm:block' : ''}`}>{h}</span>
              ))}
            </div>

            {/* Rows — a div acting as a button, so View more (a button) can sit inside it */}
            {displayList.map(c => (
              <div
                key={c.id}
                role="button"
                tabIndex={0}
                onClick={() => setSelected(c)}
                onKeyDown={e => { if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); setSelected(c); } }}
                className="w-full grid grid-cols-[1fr_auto] sm:grid-cols-[2fr_1fr_1fr_1fr_1fr_80px] gap-4 px-5 py-3.5 border-b border-gray-800/40 hover:bg-gray-800/30 transition-colors text-start group cursor-pointer"
              >
                <div className="min-w-0 sm:min-w-[auto]">
                  <p className="text-white text-sm font-medium group-hover:text-swift-text-hover transition-colors truncate">{c.name}</p>
                  <p className="text-gray-500 text-xs" dir="ltr">{c.phone}</p>
                  <ViewMore open={more.isOpen(c.id)} onClick={() => more.toggle(c.id)} />
                </div>
                <div className="hidden sm:flex items-center">
                  <TierBadge tier={c.tier} />
                </div>
                <div className="flex items-center">
                  <span className={`text-sm font-semibold ${TIER_COLORS[c.tier.name]}`}>
                    {num(c.loyalty_points)}
                  </span>
                </div>
                <div className="hidden sm:flex items-center">
                  <span className="text-white text-sm" dir="ltr">{money(c.total_spent, currency)}</span>
                </div>
                <div className="hidden sm:flex items-center">
                  <span className="text-white text-sm">{c.visit_count}</span>
                </div>
                <div className="hidden sm:flex items-center">
                  <StatusBadge status={c.status} />
                </div>
                {more.isOpen(c.id) && (
                  <div className="col-span-2 sm:hidden" data-testid="row-more-details">
                    <dl className="grid grid-cols-2 gap-x-4 gap-y-2 rounded-lg bg-gray-800/60 border border-gray-700/60 p-3 text-xs">
                      {([
                        [w('tier'), <TierBadge tier={c.tier} />],
                        [w('totalSpent'), <span className="text-white text-sm" dir="ltr">{money(c.total_spent, currency)}</span>],
                        [w('visits'), <span className="text-white text-sm">{c.visit_count}</span>],
                        [c0('status'), <StatusBadge status={c.status} />],
                      ] as [string, ReactNode][]).map(([label, value]) => (
                        <div key={label} className="min-w-0">
                          <dt className="text-gray-500">{label}</dt>
                          <dd className="text-gray-200 break-words">{value}</dd>
                        </div>
                      ))}
                    </dl>
                  </div>
                )}
              </div>
            ))}
          </div>
          </div>
        )}
      </div>

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="flex items-center justify-between px-5 py-3 border-t border-gray-800 flex-shrink-0">
          <span className="text-gray-500 text-xs">
            {c0('page', { page, pages: totalPages })}
          </span>
          <div className="flex gap-2">
            <button
              onClick={() => handlePageChange(page - 1)}
              disabled={page === 1}
              className="px-3 py-1.5 text-sm border border-gray-700 text-gray-400 hover:text-white disabled:opacity-30 rounded-lg transition-colors"
            >
              <span className="inline-block rtl:rotate-180">←</span> {c0('previous')}
            </button>
            <button
              onClick={() => handlePageChange(page + 1)}
              disabled={page === totalPages}
              className="px-3 py-1.5 text-sm border border-gray-700 text-gray-400 hover:text-white disabled:opacity-30 rounded-lg transition-colors"
            >
              {c0('next')} <span className="inline-block rtl:rotate-180">→</span>
            </button>
          </div>
        </div>
      )}

      {/* Create customer modal */}
      {showCreate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm px-4">
          <div className="bg-gray-950 border border-gray-800 rounded-2xl w-full max-w-sm p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-white font-semibold">{w('newCustomer')}</h3>
              <button onClick={() => setShowCreate(false)} aria-label={c0('close')} className="text-gray-500 hover:text-white transition-colors">✕</button>
            </div>
            <div className="space-y-3">
              {[
                { label: w('nameReq'), key: 'name', type: 'text', placeholder: w('fullName') },
                { label: w('phoneReq'), key: 'phone', type: 'tel', placeholder: '07xx xxx xxx' },
                { label: c0('email'), key: 'email', type: 'email', placeholder: w('optional') },
                { label: w('kraPin'), key: 'kra_pin', type: 'text', placeholder: w('kraPinHint') },   // A595 D1
                { label: c0('notes'), key: 'notes', type: 'text', placeholder: w('notesHint') },
              ].map(f => (
                <div key={f.key}>
                  <label className="block text-xs text-gray-500 mb-1">{f.label}</label>
                  <input
                    type={f.type}
                    value={createForm[f.key as keyof typeof createForm]}
                    onChange={e => setCreateForm(prev => ({ ...prev, [f.key]: e.target.value }))}
                    onKeyDown={e => e.key === 'Enter' && handleCreate()}
                    placeholder={f.placeholder}
                    className="w-full bg-gray-900 border border-gray-700 rounded-lg px-3 py-2 text-white text-sm placeholder-gray-600 focus:outline-none focus:border-swift transition-colors"
                  />
                </div>
              ))}
              {mayCredit && (
                <div>
                  <label className="block text-xs text-gray-500 mb-1">{w('creditLimit')}</label>
                  <input
                    type="number" min={0} value={createLimit} onChange={e => setCreateLimit(e.target.value)}
                    placeholder={w('creditLimitHint')}
                    data-testid="new-customer-credit-limit"
                    className="w-full bg-gray-900 border border-gray-700 rounded-lg px-3 py-2 text-white text-sm placeholder-gray-600 focus:outline-none focus:border-swift transition-colors"
                  />
                </div>
              )}
            </div>
            {createError && <p className="text-red-400 text-xs">{createError}</p>}
            <button
              onClick={handleCreate}
              disabled={creating || !createForm.name.trim() || !createForm.phone.trim()}
              className="w-full py-2.5 bg-swift hover:bg-swift-light disabled:opacity-40 text-gray-950 text-sm font-bold rounded-xl transition-colors"
            >
              {creating ? w('creating') : w('createCustomer')}
            </button>
          </div>
        </div>
      )}

      {/* Profile drawer */}
      {selected && (
        <CustomerDrawer
          customer={selected}
          currency={currency}
          onClose={() => setSelected(null)}
          onUpdated={handleUpdated}
          onDeactivated={handleDeactivated}
        />
      )}
    </div>
  );
}
