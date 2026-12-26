/**
 * OffersPage — A445: offers on the web. The owner's dashboard (Menu › Offers: every branch or chosen branches) and the
 * manager dashboard (Offers: their own branch — the cloud enforces it). The rules are shared/offers.ts, the same file
 * the till and the web POS apply them with.
 *
 * Owner, 2026-10-11: "a manager can create an offer i.e runs on specific days or on a certain duration" — % or amount
 * off, a special price, buy X get Y free, spend over X get money off, and a custom meal; "build on both online and
 * desktop app". Replaces the old Promotions page, whose promotions were shown on the web POS but never charged.
 */
import { useEffect, useMemo, useState } from 'react';
import { api } from '../lib/api';
import { cleanOffer, offerRunsAt, type MealPart, type Offer } from '@zaptill/core/offers';
import { offerWhatLabel, offerWhenLabel, offerRefusalWord } from '@zaptill/core/offerLabels';   // the Offers screens' words (not the POS's start-up)
import { useWords, usePageLanguage } from '@zaptill/ui/i18n';
import { OFFICE_COMMON_WORDS } from '@zaptill/core/words/office/common';
import { PEOPLE_OFFERS_WORDS } from '@zaptill/core/words/office/people/offers';
import { dayWord, offerKinds } from '@zaptill/core/words/office/people/offersSay';
import { useTerm } from '../lib/terminology';   // A573: neutral offer examples for shops, not burgers / pizza

export interface OffersClient {
  get: <T>(path: string) => Promise<T>;
  post: <T>(path: string, body: unknown) => Promise<T>;
  patch: <T>(path: string, body: unknown) => Promise<T>;
  delete: <T>(path: string) => Promise<T>;
}
type Row = Offer & { editable?: boolean; created_by_name?: string | null };
interface Named { id: string; name: string }

// A573: a food business reads burgers and "Meal deal", a shop neutral examples and "Bundle" — offerKinds (words/office/people/offersSay.ts).
const DAYS = [0, 1, 2, 3, 4, 5, 6];   // as offers store them: 0 = Sunday
const blank = (): Partial<Offer> => ({
  name: '', kind: 'percent_off', value: 0, spend_type: 'percent', applies_to: 'all', product_ids: [], category_ids: [],
  buy_qty: 2, get_qty: 1, get_product_id: null, min_spend: 0, meal_items: [], start_date: null, end_date: null,
  days: null, start_time: null, end_time: null, branch_ids: null, active: true,
});
const input = 'w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-sm text-white placeholder-gray-600 focus:outline-none focus:border-swift';
const chip = (on: boolean) => `px-3 py-1.5 rounded-lg text-xs border transition-colors ${on
  ? 'bg-swift/15 border-swift/50 text-white' : 'bg-gray-800 border-gray-700 text-gray-300 hover:border-gray-500'}`;

/** Owner login carries isOwner in the token (as OrdersPage reads it). */
function tokenIsOwner(): boolean {
  try {
    const t = localStorage.getItem('swiftpos_access_token');
    return t ? JSON.parse(atob(t.split('.')[1])).isOwner === true : false;
  } catch { return false; }
}

export default function OffersPage({ currency = 'KES' }: { currency?: string }) {
  usePageLanguage();
  return <OffersManager client={api} isOwner={tokenIsOwner()} branchId={null} currency={currency} />;
}

export function OffersManager({ client, isOwner, branchId, currency }: { client: OffersClient; isOwner: boolean; branchId: string | null; currency: string }) {
  const [rows, setRows] = useState<Row[]>([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState<Partial<Offer> | null>(null);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [products, setProducts] = useState<Named[]>([]);
  const [categories, setCategories] = useState<Named[]>([]);
  const [branches, setBranches] = useState<Named[]>([]);
  const w = useWords(PEOPLE_OFFERS_WORDS);
  /** A refusal (cleanOffer's, the cloud's — English) in the screen's words; anything else as it came. */
  const said = (english: string) => { const k = offerRefusalWord(english); return k ? w(k) : english; };
  const c0 = useWords(OFFICE_COMMON_WORDS);

  const load = () => {
    setLoading(true); setError('');
    client.get<Row[]>('/api/offers').then((r) => setRows(Array.isArray(r) ? r : []))
      .catch((e) => setError(e?.message ?? w('couldNotLoad'))).finally(() => setLoading(false));
  };
  useEffect(() => {
    load();
    client.get<any[]>('/api/products').then((p) => setProducts((p ?? []).map((x) => ({ id: String(x.id), name: String(x.name) })))).catch(() => {});
    client.get<any[]>('/api/categories').then((c) => setCategories((c ?? []).map((x) => ({ id: String(x.id), name: String(x.name) })))).catch(() => {});
    if (isOwner) client.get<any[]>('/api/branches').then((b) => setBranches((b ?? []).map((x) => ({ id: String(x.id), name: String(x.name) })))).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the client is the page's own; load once
  }, []);
  const productName = (id: string) => products.find((p) => p.id === id)?.name ?? w('anItem');

  const save = async (o: Partial<Offer>) => {
    const c = cleanOffer(o);
    if (c.ok === false) { setError(said(c.error)); return; }
    setSaving(true); setError('');
    try {
      const body = (c as { offer: Offer }).offer;
      if (o.id) await client.patch(`/api/offers/${o.id}`, body); else await client.post('/api/offers', body);
      setEditing(null); load();
    } catch (e: any) { setError(e?.message ? said(e.message) : w('couldNotSave')); }
    finally { setSaving(false); }
  };
  const remove = async (id: string) => {
    setError('');
    try { await client.delete(`/api/offers/${id}`); setDeleting(null); load(); }
    catch (e: any) { setError(e?.message ?? w('couldNotDelete')); }
  };

  const where = (o: Offer) => !o.branch_ids ? w('everyBranch')
    : o.branch_ids.map((id) => branches.find((b) => b.id === id)?.name ?? (id === branchId ? w('thisBranch') : w('aBranch'))).join(', ');
  const now = new Date();

  if (editing) {
    return <OfferForm draft={editing} onChange={setEditing} onSave={() => save(editing)} onCancel={() => { setEditing(null); setError(''); }}
      saving={saving} error={error} products={products} categories={categories} branches={branches} isOwner={isOwner} currency={currency} />;
  }
  return (
    <div className="p-4 sm:p-6 space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-white">{w('title')}</h1>
          <p className="text-sm text-gray-400 mt-1">{w('introWeb')}</p>
        </div>
        <button data-testid="offer-new" onClick={() => setEditing(blank())}
          className="shrink-0 px-4 py-2 bg-swift hover:bg-swift-light text-black text-sm font-semibold rounded-lg transition-colors">{w('newOfferBtn')}</button>
      </div>
      {error && <div className="text-sm text-red-300 bg-red-950/40 border border-red-800 rounded-lg px-3 py-2">{error}</div>}
      {loading && <p className="text-sm text-gray-400">{c0('loading')}</p>}
      {!loading && rows.length === 0 && !error && <p className="text-sm text-gray-400 py-10 text-center">{w('none')}</p>}
      <div className="grid gap-3 md:grid-cols-2">
        {rows.map((o) => {
          const running = offerRunsAt(o, now, branchId);
          return (
            <div key={o.id} data-testid="offer-row" className="bg-gray-900 border border-gray-800 rounded-xl p-4">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-white font-medium">{o.name}</p>
                  <p className="text-sm text-gray-300 mt-0.5">{offerWhatLabel(o, productName, w)}</p>
                  <p className="text-xs text-gray-400 mt-1">{offerWhenLabel(o, w)} · {where(o)}</p>
                </div>
                <span className={`shrink-0 text-xs px-2 py-0.5 rounded-full font-medium ${
                  !o.active ? 'bg-gray-800 text-gray-400' : running ? 'bg-amber-500/15 text-amber-300' : 'bg-gray-800 text-gray-200'}`}>
                  {!o.active ? w('off') : running ? w('runningNow') : w('scheduled')}
                </span>
              </div>
              {o.editable !== false ? (
                <div className="flex flex-wrap gap-2 mt-3">
                  <button onClick={() => save({ ...o, active: !o.active })} className={chip(false)}>{o.active ? w('switchOff') : w('switchOn')}</button>
                  <button onClick={() => setEditing(o)} className={chip(false)}>{c0('edit')}</button>
                  {deleting === o.id ? (<>
                    <button data-testid="offer-delete-yes" onClick={() => remove(o.id)} className="px-3 py-1.5 rounded-lg text-xs border border-red-500/60 text-red-300">{w('deleteIt')}</button>
                    <button onClick={() => setDeleting(null)} className={chip(false)}>{w('keepIt')}</button>
                  </>) : <button onClick={() => setDeleting(o.id)} className="px-3 py-1.5 rounded-lg text-xs border border-red-500/30 text-red-400">{c0('delete')}</button>}
                </div>
              ) : <p className="text-xs text-gray-500 mt-3">{w('ownerOnlyWeb')}</p>}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function OfferForm({ draft, onChange, onSave, onCancel, saving, error, products, categories, branches, isOwner, currency }: {
  draft: Partial<Offer>; onChange: (d: Partial<Offer>) => void; onSave: () => void; onCancel: () => void; saving: boolean; error: string;
  products: Named[]; categories: Named[]; branches: Named[]; isOwner: boolean; currency: string;
}) {
  const { isFood } = useTerm();
  const KINDS = offerKinds(isFood);
  const w = useWords(PEOPLE_OFFERS_WORDS);
  const c0 = useWords(OFFICE_COMMON_WORDS);
  const set = (patch: Partial<Offer>) => onChange({ ...draft, ...patch });
  const kind = draft.kind ?? 'percent_off';
  const usesItems = kind === 'percent_off' || kind === 'amount_off' || kind === 'special_price' || kind === 'buy_get';
  const num = (v: string) => (v === '' ? 0 : Number(v));
  const days = draft.days ?? [];
  const toggleDay = (d: number) => {
    const next = days.includes(d) ? days.filter((x) => x !== d) : [...days, d].sort();
    set({ days: next.length && next.length < 7 ? next : null });
  };
  const parts = draft.meal_items ?? [];
  const setPart = (i: number, p: Partial<MealPart>) => set({ meal_items: parts.map((x, n) => (n === i ? { ...x, ...p } : x)) });
  const chosenBranches = draft.branch_ids ?? [];

  return (
    <div className="p-4 sm:p-6 space-y-5 max-w-2xl" data-testid="offer-form">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-semibold text-white">{draft.id ? w('editOffer') : w('newOffer')}</h1>
        <button onClick={onCancel} className="text-sm text-gray-400 hover:text-white">{c0('cancel')}</button>
      </div>
      <Field label={w('nameLabel')}>
        <input className={input} value={draft.name ?? ''} maxLength={80} onChange={(e) => set({ name: e.target.value })} placeholder={w('namePh')} />
      </Field>
      <div className="space-y-1.5">
        <span className="text-xs text-gray-400">{w('whatKind')}</span>
        <div className="flex flex-wrap gap-2">{KINDS.map((k) => <button key={k.kind} onClick={() => set({ kind: k.kind })} className={chip(kind === k.kind)}>{w(k.label)}</button>)}</div>
        <p className="text-xs text-gray-500">{(() => { const k = KINDS.find((x) => x.kind === kind); return k ? w(k.hint) : null; })()}</p>
      </div>

      {kind === 'percent_off' && <Field label={w('kindPercent')}><input type="number" min="1" max="100" className={input} value={draft.value || ''} onChange={(e) => set({ value: num(e.target.value) })} /></Field>}
      {kind === 'amount_off' && <Field label={w('amountOffEach', { currency })}><input type="number" min="0" className={input} value={draft.value || ''} onChange={(e) => set({ value: num(e.target.value) })} /></Field>}
      {kind === 'special_price' && <Field label={w('specialEach', { currency })}><input type="number" min="0" className={input} value={draft.value ?? ''} onChange={(e) => set({ value: num(e.target.value) })} /></Field>}
      {kind === 'buy_get' && (
        <div className="grid grid-cols-2 gap-3">
          <Field label={w('buy')}><input type="number" min="1" className={input} value={draft.buy_qty || ''} onChange={(e) => set({ buy_qty: num(e.target.value) })} /></Field>
          <Field label={w('getFree')}><input type="number" min="1" className={input} value={draft.get_qty || ''} onChange={(e) => set({ get_qty: num(e.target.value) })} /></Field>
          <div className="col-span-2">
            <Field label={w('whichFree')}>
              <select className={input} value={draft.get_product_id ?? ''} onChange={(e) => set({ get_product_id: e.target.value || null })}>
                <option value="">{w('sameItems')}</option>
                {products.map((p) => <option key={p.id} value={p.id}>{w('mustBeInOrder', { name: p.name })}</option>)}
              </select>
            </Field>
          </div>
        </div>
      )}
      {kind === 'spend_get' && (
        <div className="grid grid-cols-2 gap-3">
          <Field label={w('billReaches', { currency })}><input type="number" min="0" className={input} value={draft.min_spend || ''} onChange={(e) => set({ min_spend: num(e.target.value) })} /></Field>
          <Field label={w('customerGets')}>
            <div className="flex gap-2">
              <input type="number" min="0" className={input} value={draft.value || ''} onChange={(e) => set({ value: num(e.target.value) })} />
              <select className={`${input} w-28`} value={draft.spend_type ?? 'percent'} onChange={(e) => set({ spend_type: e.target.value as Offer['spend_type'] })}>
                <option value="percent">{w('kindPercent')}</option><option value="amount">{w('currencyOff', { currency })}</option>
              </select>
            </div>
          </Field>
        </div>
      )}
      {kind === 'meal' && (
        <div className="space-y-3">
          <Field label={w('mealPrice', { currency })}><input type="number" min="0" className={input} value={draft.value || ''} onChange={(e) => set({ value: num(e.target.value) })} /></Field>
          <p className="text-xs text-gray-400">{w('mealParts')}</p>
          {parts.map((p, i) => (
            <div key={i} className="bg-gray-900 border border-gray-800 rounded-xl p-3 space-y-2">
              <div className="flex gap-2">
                <input className={input} placeholder={w('partPh')} value={p.label} onChange={(e) => setPart(i, { label: e.target.value })} />
                <input type="number" min="1" className={`${input} w-20`} value={p.qty} onChange={(e) => setPart(i, { qty: Math.max(1, num(e.target.value)) })} />
                <button onClick={() => set({ meal_items: parts.filter((_, n) => n !== i) })} className="text-red-400 text-sm px-2">{c0('remove')}</button>
              </div>
              <PickList label={w('anyCategories')} items={categories} picked={p.category_ids} onChange={(v) => setPart(i, { category_ids: v })} />
              <PickList label={w('orItems')} items={products} picked={p.product_ids} onChange={(v) => setPart(i, { product_ids: v })} />
            </div>
          ))}
          <button onClick={() => set({ meal_items: [...parts, { label: '', product_ids: [], category_ids: [], qty: 1 }] })} className={chip(false)}>{w('addPart')}</button>
        </div>
      )}
      {usesItems && (
        <div className="space-y-2">
          <span className="text-xs text-gray-400">{kind === 'buy_get' ? w('whichBought') : w('whichItems')}</span>
          <div className="flex gap-2">
            {(['all', 'categories', 'products'] as const).map((a) => (
              <button key={a} onClick={() => set({ applies_to: a })} className={chip((draft.applies_to ?? 'all') === a)}>
                {a === 'all' ? w('everything') : a === 'categories' ? w('chosenCategories') : w('chosenItems')}
              </button>
            ))}
          </div>
          {draft.applies_to === 'categories' && <PickList label={w('categories')} items={categories} picked={draft.category_ids ?? []} onChange={(v) => set({ category_ids: v })} />}
          {draft.applies_to === 'products' && <PickList label={w('itemsLabel')} items={products} picked={draft.product_ids ?? []} onChange={(v) => set({ product_ids: v })} />}
        </div>
      )}

      <div className="space-y-2 border-t border-gray-800 pt-4">
        <span className="text-xs text-gray-400">{w('whenRunsWeb')}</span>
        <div className="grid grid-cols-2 gap-3">
          <Field label={w('fromDate')}><input type="date" className={input} value={draft.start_date ?? ''} onChange={(e) => set({ start_date: e.target.value || null })} /></Field>
          <Field label={w('toDate')}><input type="date" className={input} value={draft.end_date ?? ''} onChange={(e) => set({ end_date: e.target.value || null })} /></Field>
          <Field label={w('fromTime')}><input type="time" className={input} value={draft.start_time ?? ''} onChange={(e) => set({ start_time: e.target.value || null })} /></Field>
          <Field label={w('toTime')}><input type="time" className={input} value={draft.end_time ?? ''} onChange={(e) => set({ end_time: e.target.value || null })} /></Field>
        </div>
        <div className="flex flex-wrap gap-1.5 items-center">
          {DAYS.map((d) => <button key={d} onClick={() => toggleDay(d)} className={chip(days.includes(d))}>{w(dayWord(d))}</button>)}
          {!days.length && <span className="text-xs text-gray-500 ms-1">{w('everyDay')}</span>}
        </div>
      </div>

      <div className="space-y-2 border-t border-gray-800 pt-4">
        <span className="text-xs text-gray-400">{w('whereRuns')}</span>
        {isOwner ? (
          <>
            <div className="flex gap-2">
              <button onClick={() => set({ branch_ids: null })} className={chip(!draft.branch_ids)}>{w('everyBranch')}</button>
              <button onClick={() => set({ branch_ids: chosenBranches.length ? chosenBranches : (branches[0] ? [branches[0].id] : []) })} className={chip(!!draft.branch_ids)}>{w('chosenBranches')}</button>
            </div>
            {draft.branch_ids && <PickList label={w('branches')} items={branches} picked={chosenBranches} onChange={(v) => set({ branch_ids: v.length ? v : null })} />}
          </>
        ) : <p className="text-sm text-gray-300">{w('yourBranch')}</p>}
        <label className="flex items-center gap-2 text-sm text-gray-300">
          <input type="checkbox" checked={draft.active !== false} onChange={(e) => set({ active: e.target.checked })} /> {w('on')}
        </label>
      </div>

      {error && <div className="text-sm text-red-300 bg-red-950/40 border border-red-800 rounded-lg px-3 py-2">{error}</div>}
      <div className="flex gap-2">
        <button data-testid="offer-save" onClick={onSave} disabled={saving} className="px-4 py-2 bg-swift hover:bg-swift-light text-black text-sm font-semibold rounded-lg disabled:opacity-50">
          {saving ? c0('saving') : w('saveOffer')}
        </button>
        <button onClick={onCancel} className={chip(false)}>{c0('cancel')}</button>
      </div>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <label className="block space-y-1"><span className="text-xs text-gray-400">{label}</span>{children}</label>;
}

function PickList({ label, items, picked, onChange }: { label: string; items: Named[]; picked: string[]; onChange: (v: string[]) => void }) {
  const w = useWords(PEOPLE_OFFERS_WORDS);
  const c0 = useWords(OFFICE_COMMON_WORDS);
  const [q, setQ] = useState('');
  const shown = useMemo(() => items.filter((i) => i.name.toLowerCase().includes(q.trim().toLowerCase())).slice(0, 200), [items, q]);
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs text-gray-400">{label}{picked.length ? w('chosenN', { count: picked.length }) : ''}</span>
        <input className="bg-gray-800 border border-gray-700 rounded-lg px-2 py-1 text-xs text-white w-40" placeholder={c0('search')} value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      <div className="max-h-44 overflow-y-auto bg-gray-900 border border-gray-800 rounded-lg divide-y divide-gray-800">
        {shown.map((i) => (
          <label key={i.id} className="flex items-center gap-2 px-3 py-1.5 text-sm text-gray-200 cursor-pointer hover:bg-gray-800">
            <input type="checkbox" checked={picked.includes(i.id)} onChange={(e) => onChange(e.target.checked ? [...picked, i.id] : picked.filter((x) => x !== i.id))} />
            {i.name}
          </label>
        ))}
        {shown.length === 0 && <p className="px-3 py-2 text-xs text-gray-500">{w('nothingMatches')}</p>}
      </div>
    </div>
  );
}
