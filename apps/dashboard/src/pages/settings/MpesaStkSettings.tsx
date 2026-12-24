/**
 * MpesaStkSettings — A618: Settings › Business › Integrations › M-Pesa (STK push). The owner's only.
 *
 * Owner, 2026-11-01: "it should be per branch since different branches might have different payment method some paybill
 * some buy goods". The Daraja details (Lipa Na M-Pesa Online) that send the payment prompt to a customer's phone: the
 * business default, and a branch's own where it differs. Until now they could be put in only by SQL.
 *
 *   - The default card and a row per branch ("Own settings" / "Uses the business default"); Edit opens the form.
 *   - The form: Paybill or Buy Goods; the shortcode (Buy Goods: the store number, and the Buy Goods Till number customers pay
 *     to); the consumer key; the consumer secret and the passkey (password fields, blank = keep the saved one); Sandbox or
 *     Live. Save, Test connection (a Daraja token — nobody is charged), Remove own (a branch: back to the default).
 *   - A warning when a branch's receipt M-Pesa line (set on the POS: Manager › Settings › M-Pesa, A492) names another
 *     number than the one STK payments go to.
 * The cloud (routes/mpesaSettings.ts) never sends a secret, the passkey or the whole key — only whether each is saved.
 */
import { useCallback, useEffect, useState } from 'react';
import { api } from '../../lib/api';
import ConfirmModal, { useConfirm } from '../../components/ConfirmModal';
import { useWords, usePageLanguage } from '@zaptill/ui/i18n';   // multilingual phase 4
import { OFFICE_COMMON_WORDS } from '@zaptill/core/words/office/common';
import { SETUP_MPESA_STK_WORDS } from '@zaptill/core/words/office/setup/mpesaStk';
import type { Say } from '@zaptill/core/words/define';

type MpesaType = 'CustomerPayBillOnline' | 'CustomerBuyGoodsOnline';
type Environment = 'sandbox' | 'production';

interface MpesaStatus {
  configured: boolean; type: string | null; shortcode: string | null; tillNumber: string | null; environment: string | null;
  keyLast4: string | null; secretSaved: boolean; passkeySaved: boolean; updatedAt: string | null; updatedBy: string | null;
}
interface BranchLine {
  id: string; name: string; own: MpesaStatus | null; uses: 'own' | 'default' | 'none';
  paysTo: string | null; receipt: string | null; receiptWarning: string | null;
}
interface MpesaSettings { serverEnvironment: Environment; branchTable: boolean; default: MpesaStatus; branches: BranchLine[] }

/** Which details the form edits: the default, or a branch's own. */
type Target = { kind: 'default' } | { kind: 'branch'; id: string; name: string };

const card = 'rounded-xl border border-gray-800 bg-gray-900';
const input = 'w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-swift';
const btn = 'rounded-lg border border-gray-700 px-3 py-1.5 text-xs text-gray-300 hover:border-gray-500 disabled:opacity-40';
const warn = 'rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-300';

type SW = Say<typeof SETUP_MPESA_STK_WORDS.en>;

const envLabel = (e: string | null, w: SW) => (e === 'production' ? w('live') : e === 'sandbox' ? w('sandboxTesting') : w('notRecorded'));

/** "Paybill 174379" / "Buy Goods 163726 (store 174379)". */
export function describeStatus(s: MpesaStatus | null, w: SW): string {
  if (!s || !s.shortcode) return w('notSetUp');
  if (s.type === 'CustomerPayBillOnline') return w('paybillN', { code: s.shortcode });
  return s.tillNumber && s.tillNumber !== s.shortcode ? w('buyGoodsStore', { number: s.tillNumber, code: s.shortcode }) : w('buyGoodsN', { code: s.shortcode });
}

/** A branch's line: its own, the default it uses (and where that pays), or nothing. */
function branchSummary(b: BranchLine, w: SW): string {
  if (b.uses === 'own') return w('ownSettings', { status: describeStatus(b.own, w) });
  if (b.uses === 'none') return w('noneRefOnly');
  return b.paysTo ? w('usesDefaultTo', { to: b.paysTo }) : w('usesDefault');
}

/** A message after Save / Test / Remove: done (teal), still going (grey) or refused (red). */
type Result = { text: string; tone: 'ok' | 'wait' | 'bad' };
function resultClass(r: Result): string {
  return r.tone === 'wait' ? 'text-gray-400' : r.tone === 'ok' ? 'text-swift' : 'text-red-400';
}

/** These details are for one M-Pesa and the server sends prompts to the other — say so. */
function envWarning(s: MpesaStatus | null, server: Environment, w: SW): string | null {
  if (!s?.environment || s.environment === server) return null;
  return w('envWarning', { marked: envLabel(s.environment, w), server: envLabel(server, w) });
}

function StatusLine({ s }: { s: MpesaStatus }) {
  const w = useWords(SETUP_MPESA_STK_WORDS);
  return (
    <p className="text-xs text-gray-500 mt-1">
      {envLabel(s.environment, w)}{s.keyLast4 ? w('keyEnding', { last4: s.keyLast4 }) : ''}
      {s.updatedAt ? w('savedAt', { when: new Date(s.updatedAt).toLocaleString('en-KE', { dateStyle: 'medium', timeStyle: 'short' }) }) : ''}
      {s.updatedBy ? w('savedBy', { name: s.updatedBy }) : ''}
    </p>
  );
}

function MpesaForm({ target, status, branchTable, onSaved, onCancel }: {
  target: Target; status: MpesaStatus | null; branchTable: boolean; onSaved: (msg: string) => void; onCancel: () => void;
}) {
  const w = useWords(SETUP_MPESA_STK_WORDS);
  const c = useWords(OFFICE_COMMON_WORDS);
  const [type, setType] = useState<MpesaType>(status?.type === 'CustomerPayBillOnline' ? 'CustomerPayBillOnline' : 'CustomerBuyGoodsOnline');
  const [shortcode, setShortcode] = useState(status?.shortcode ?? '');
  const [till, setTill] = useState(status?.tillNumber ?? '');
  const [key, setKey] = useState('');
  const [secret, setSecret] = useState('');
  const [passkey, setPasskey] = useState('');
  const [environment, setEnvironment] = useState<Environment>(status?.environment === 'sandbox' ? 'sandbox' : 'production');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const buyGoods = type === 'CustomerBuyGoodsOnline';
  const path = target.kind === 'default' ? '/api/mpesa/settings/default' : `/api/mpesa/settings/branches/${target.id}`;

  const save = async () => {
    setBusy(true); setError('');
    try {
      await api.put(path, { type, shortcode, till_number: buyGoods ? till : '', consumer_key: key, consumer_secret: secret, passkey, environment });
      onSaved(target.kind === 'default' ? w('defaultSaved') : w('branchSaved', { branch: target.name }));
    } catch (e: any) { setError(e?.message ?? c('couldNotSave')); }
    finally { setBusy(false); }
  };

  if (target.kind === 'branch' && !branchTable) {
    return <p className={warn}>{w('branchNeedsMigration')}</p>;
  }
  return (
    <div className="mt-3 space-y-3 border-t border-gray-800 pt-3" data-testid="mpesa-form">
      <div className="flex gap-2">
        {([['CustomerPayBillOnline', 'Paybill'], ['CustomerBuyGoodsOnline', 'Buy Goods']] as const).map(([t, label]) => (
          <button key={t} type="button" onClick={() => setType(t)}
            className={`rounded-lg px-3 py-1.5 text-sm border ${type === t ? 'border-swift text-swift' : 'border-gray-700 text-gray-400 hover:border-gray-500'}`}>{label}</button>
        ))}
      </div>
      <label className="block text-xs text-gray-400">{buyGoods ? w('storeNumber') : w('paybillNumber')}
        <input className={`${input} mt-1`} inputMode="numeric" value={shortcode} onChange={(e) => setShortcode(e.target.value)} placeholder={w('example', { value: '174379' })} />
      </label>
      {buyGoods && (
        <label className="block text-xs text-gray-400">{w('buyGoodsNumber')}
          <input className={`${input} mt-1`} inputMode="numeric" value={till} onChange={(e) => setTill(e.target.value)} placeholder={w('example', { value: '163726' })} />
        </label>
      )}
      <label className="block text-xs text-gray-400">{w('consumerKey')}{status?.keyLast4 ? w('keySaved', { last4: status.keyLast4 }) : ''}
        <input className={`${input} mt-1`} autoComplete="off" value={key} onChange={(e) => setKey(e.target.value)} />
      </label>
      <label className="block text-xs text-gray-400">{w('consumerSecret')}{status?.secretSaved ? w('savedKeep') : ''}
        <input className={`${input} mt-1`} type="password" autoComplete="new-password" value={secret} onChange={(e) => setSecret(e.target.value)} />
      </label>
      <label className="block text-xs text-gray-400">{w('passkey')}{status?.passkeySaved ? w('savedKeep') : ''}
        <input className={`${input} mt-1`} type="password" autoComplete="new-password" value={passkey} onChange={(e) => setPasskey(e.target.value)} />
      </label>
      <div className="flex gap-2">
        {([['sandbox', w('sandboxTesting')], ['production', w('live')]] as const).map(([v, label]) => (
          <button key={v} type="button" onClick={() => setEnvironment(v)}
            className={`rounded-lg px-3 py-1.5 text-sm border ${environment === v ? 'border-swift text-swift' : 'border-gray-700 text-gray-400 hover:border-gray-500'}`}>{label}</button>
        ))}
      </div>
      {error && <p className="text-xs text-red-400">{error}</p>}
      <div className="flex gap-2">
        <button type="button" onClick={() => void save()} disabled={busy}
          className="rounded-lg bg-swift px-4 py-2 text-sm font-semibold text-gray-950 hover:bg-swift-light disabled:opacity-40">{busy ? c('saving') : c('save')}</button>
        <button type="button" onClick={onCancel} className={btn}>{c('cancel')}</button>
      </div>
    </div>
  );
}

export default function MpesaStkSettings() {
  usePageLanguage();   // the M-Pesa route's content (with MpesaNotificationsSettings)
  const w = useWords(SETUP_MPESA_STK_WORDS);
  const c = useWords(OFFICE_COMMON_WORDS);
  const [data, setData] = useState<MpesaSettings | null>(null);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState<string | null>(null);   // 'default' or a branch id
  const [msg, setMsg] = useState<Record<string, Result>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [confirmState, showConfirm, closeConfirm] = useConfirm();

  const load = useCallback(async () => {
    try { setData(await api.get<MpesaSettings>('/api/mpesa/settings')); setError(''); }
    catch (e: any) { setError(e?.message ?? w('couldNotLoad')); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const tell = (id: string, text: string, tone: Result['tone'] = 'bad') => setMsg((m) => ({ ...m, [id]: { text, tone } }));
  const test = async (id: string, branchId: string | null) => {
    setBusy(id); tell(id, w('testing'), 'wait');
    try {
      const r = await api.post<{ ok: boolean; error?: string; source: string; environment: string }>('/api/mpesa/settings/test', branchId ? { branch_id: branchId } : {});
      const which = r.source === 'branch' ? w('itsOwn') : w('theDefault');
      tell(id, r.ok ? w('connected', { env: envLabel(r.environment, w), which }) : w('refused', { which, reason: r.error ?? w('noReason') }), r.ok ? 'ok' : 'bad');
    } catch (e: any) { tell(id, e?.message ?? w('couldNotTest')); }
    finally { setBusy(null); }
  };
  const removeOwn = (b: BranchLine) => showConfirm({
    title: w('removeTitle', { branch: b.name }),
    message: w('removeMessage'),
    intent: 'destructive',
    confirmLabel: c('remove'),
    onConfirm: async () => {
      try { await api.delete(`/api/mpesa/settings/branches/${b.id}`); tell(b.id, w('ownRemoved'), 'ok'); await load(); }
      catch (e: any) { tell(b.id, e?.message ?? w('couldNotRemove')); }
    },
  });
  const saved = async (id: string, text: string) => { setEditing(null); tell(id, text, 'ok'); await load(); };

  if (error) return <p className="text-sm text-red-400">{error}</p>;
  if (!data) return <p className="text-sm text-gray-500">{w('loading')}</p>;

  return (
    <div className="space-y-3" data-testid="mpesa-stk-settings">
      <div>
        <h2 className="text-lg font-semibold text-white">{w('title')}</h2>
        <p className="text-sm text-gray-400 mt-1">
          {w('intro')}
        </p>
      </div>

      <div className={`${card} p-4`}>
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <p className="text-sm font-medium text-white">{w('businessDefault')}</p>
            <p className={`text-sm mt-0.5 ${data.default.configured ? 'text-swift' : 'text-gray-500'}`}>{describeStatus(data.default, w)}</p>
            {data.default.shortcode && <StatusLine s={data.default} />}
          </div>
          <div className="flex gap-2">
            <button className={btn} onClick={() => setEditing(editing === 'default' ? null : 'default')}>{data.default.shortcode ? c('edit') : w('setUp')}</button>
            {data.default.configured && <button className={btn} disabled={busy === 'default'} onClick={() => void test('default', null)}>{w('testConnection')}</button>}
          </div>
        </div>
        {data.default.shortcode && !data.default.configured && <p className={`${warn} mt-2`}>{w('incomplete')}</p>}
        {envWarning(data.default, data.serverEnvironment, w) && <p className={`${warn} mt-2`}>{envWarning(data.default, data.serverEnvironment, w)}</p>}
        {msg.default && <p className={`mt-2 text-xs ${resultClass(msg.default)}`}>{msg.default.text}</p>}
        {editing === 'default' && (
          <MpesaForm target={{ kind: 'default' }} status={data.default} branchTable={data.branchTable}
            onSaved={(t) => void saved('default', t)} onCancel={() => setEditing(null)} />
        )}
      </div>

      {data.branches.map((b) => (
        <div key={b.id} className={`${card} p-4`} data-testid="mpesa-branch">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <p className="text-sm font-medium text-white">{b.name}</p>
              <p className={`text-sm mt-0.5 ${b.uses === 'none' ? 'text-gray-500' : 'text-gray-300'}`}>
                {branchSummary(b, w)}
              </p>
              {b.own && <StatusLine s={b.own} />}
            </div>
            <div className="flex flex-wrap gap-2">
              <button className={btn} onClick={() => setEditing(editing === b.id ? null : b.id)}>{b.own ? w('editOwn') : w('giveOwn')}</button>
              {b.uses !== 'none' && <button className={btn} disabled={busy === b.id} onClick={() => void test(b.id, b.id)}>{w('testConnection')}</button>}
              {b.own && <button className={`${btn} text-red-400 border-red-500/30 hover:border-red-500/60`} disabled={busy === b.id} onClick={() => removeOwn(b)}>{w('removeOwn')}</button>}
            </div>
          </div>
          {b.own && !b.own.configured && <p className={`${warn} mt-2`}>{w('ownIncomplete')}</p>}
          {b.receiptWarning && <p className={`${warn} mt-2`} data-testid="mpesa-receipt-warning">{b.receiptWarning} {w('receiptWhere')}</p>}
          {envWarning(b.own, data.serverEnvironment, w) && <p className={`${warn} mt-2`}>{envWarning(b.own, data.serverEnvironment, w)}</p>}
          {msg[b.id] && <p className={`mt-2 text-xs ${resultClass(msg[b.id])}`}>{msg[b.id].text}</p>}
          {editing === b.id && (
            <MpesaForm target={{ kind: 'branch', id: b.id, name: b.name }} status={b.own} branchTable={data.branchTable}
              onSaved={(t) => void saved(b.id, t)} onCancel={() => setEditing(null)} />
          )}
        </div>
      ))}
      <p className="text-xs text-gray-500">
        {w('whereToFind')}
      </p>
      <ConfirmModal state={confirmState} onClose={closeConfirm} />
    </div>
  );
}
