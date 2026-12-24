import { useState } from 'react';
import { api } from '../../lib/api';
import { useBranch } from '../../context/BranchContext';
import { useWords, usePageLanguage } from '@zaptill/ui/i18n';   // multilingual phase 4
import { OFFICE_COMMON_WORDS } from '@zaptill/core/words/office/common';
import { SETTINGS_KITCHEN_WORDS } from '@zaptill/core/words/office/settings/kitchen';

/**
 * Settings › Devices and printers › Kitchen display (A3 fault 1, slice 2).
 * An owner generates a branch-scoped KDS token, then opens /kds on the kitchen
 * screen and pastes it once. The token is confined server-side to that branch's
 * kitchen tickets.
 */
export default function KitchenDisplayTab() {
  usePageLanguage();
  const w = useWords(SETTINGS_KITCHEN_WORDS);
  const c = useWords(OFFICE_COMMON_WORDS);
  const { branches } = useBranch();
  const [branchId, setBranchId] = useState('');
  const [token, setToken]       = useState('');
  const [busy, setBusy]         = useState(false);
  const [error, setError]       = useState('');
  const [copied, setCopied]     = useState(false);

  const generate = async () => {
    if (!branchId) { setError(w('pickBranch')); return; }
    setBusy(true); setError(''); setToken('');
    try {
      const r = await api.post<{ token: string }>('/api/kitchen/kds-token', { branch_id: branchId });
      setToken(r.token);
    } catch (e: any) {
      setError(e?.message ?? w('couldNotGenerate'));
    } finally {
      setBusy(false);
    }
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(token);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch { /* clipboard blocked — the field is selectable as a fallback */ }
  };

  return (
    <div className="p-4 sm:p-6 max-w-2xl space-y-4">
      <div>
        <h2 className="text-lg font-semibold text-white">{w('kdsTitle')}</h2>
        <p className="text-sm text-gray-400 mt-1">
          {w('kdsIntro', { path: '\u0001' }).split('\u0001').map((piece, i) => (
            <span key={i}>{i > 0 && <code dir="ltr" className="text-swift-text">/kds</code>}{piece}</span>
          ))}
        </p>
      </div>

      <div className="flex flex-wrap gap-2 items-end">
        <div>
          <label className="block text-xs text-gray-400 mb-1">{c('branch')}</label>
          <select
            value={branchId}
            onChange={e => setBranchId(e.target.value)}
            className="bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-sm text-gray-200 focus:border-swift focus:outline-none"
          >
            <option value="">{w('selectBranch')}</option>
            {branches.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
          </select>
        </div>
        <button
          onClick={generate}
          disabled={busy || !branchId}
          className="bg-swift hover:bg-swift-light text-gray-950 font-semibold px-4 py-2 rounded-lg disabled:opacity-40 transition-colors"
        >{busy ? w('generating') : w('generate')}</button>
      </div>

      {error && <div className="text-sm text-red-400">{error}</div>}

      {token && (
        <div className="space-y-2">
          <label className="block text-xs text-gray-400">{w('pasteThis')}</label>
          <textarea
            readOnly
            value={token}
            rows={4}
            dir="ltr"
            onFocus={e => e.currentTarget.select()}
            className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-xs text-gray-200 font-mono break-all focus:border-swift focus:outline-none"
          />
          <div className="flex items-center gap-3">
            <button
              onClick={copy}
              className="bg-gray-800 hover:bg-gray-700 border border-gray-700 text-gray-200 text-sm px-4 py-2 rounded-lg transition-colors"
            >{copied ? w('copied') : w('copy')}</button>
            <span className="text-xs text-gray-500">{w('validFor')}</span>
          </div>
        </div>
      )}
    </div>
  );
}
