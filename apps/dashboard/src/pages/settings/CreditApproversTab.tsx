import { useEffect, useState } from 'react';
import { api } from '../../lib/api';
import { usePermissions } from '../../context/PermissionsContext';
import { staffForBranch, toggleApprover, type ApprovalRule, type ApproversView } from '../../lib/creditApprovers';
import { useWords, usePageLanguage } from '@zaptill/ui/i18n';   // multilingual phase 4
import { OFFICE_COMMON_WORDS } from '@zaptill/core/words/office/common';
import { SETTINGS_CREDIT_WORDS } from '@zaptill/core/words/office/settings/credit';

/** lib/creditApprovers.ts approvalSummary, as a word: off; on with people chosen; on with nobody yet. */
const summaryWord = (rule: ApprovalRule): 'summaryOff' | 'summaryOn' | 'summaryNobody' =>
  !rule.on ? 'summaryOff' : Object.values(rule.branches).some((ids) => ids.length > 0) ? 'summaryOn' : 'summaryNobody';

// Settings › Business › Credit approvals — A585 (owner, 2026-10-23: "credit limit — the owner for now; they can assign to
// branch manager for approval but they set the limit"). The owner turns approval on and picks, per branch, who may
// approve a sale on account (at the till with their PIN, or themselves when they sell). Off = today's rule. The owner
// alone sets every customer's limit; no approver can sell past it. GET / PUT /api/credit/approvers (the owner only).

export function CreditApproversView({ view, rule, onChange, onSave, saving, saved, error }: {
  view: ApproversView; rule: ApprovalRule; onChange: (r: ApprovalRule) => void; onSave: () => void;
  saving: boolean; saved: boolean; error: string;
}) {
  const w = useWords(SETTINGS_CREDIT_WORDS);
  const c = useWords(OFFICE_COMMON_WORDS);
  return (
    <div className="p-4 sm:p-6 space-y-4 max-w-2xl" data-testid="credit-approvers">
      <div className="rounded-xl border border-gray-800 bg-gray-900 p-4">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="text-white font-semibold">{w('title')}</h2>
            <p className="text-sm text-gray-400 mt-1">{w(summaryWord(rule))}</p>
            <p className="text-xs text-gray-500 mt-2">{w('limitNote')}</p>
          </div>
          <button type="button" role="switch" aria-checked={rule.on} aria-label={w('switchLabel')} data-testid="credit-approval-switch"
            onClick={() => onChange({ ...rule, on: !rule.on })}
            className={`relative w-10 h-6 rounded-full flex-shrink-0 transition-colors ${rule.on ? 'bg-swift-strong' : 'bg-gray-700'}`}>
            <span className={`absolute top-1 w-4 h-4 rounded-full bg-white shadow transition-all ${rule.on ? 'start-5' : 'start-1'}`} />
          </button>
        </div>
      </div>
      {rule.on && view.branches.map((b) => {
        const people = staffForBranch(view.staff, b.id);
        const picked = rule.branches[b.id] ?? [];
        return (
          <div key={b.id} className="rounded-xl border border-gray-800 bg-gray-900 p-4" data-testid={`approvers-${b.id}`}>
            <div className="flex items-center justify-between mb-2">
              <p className="text-white font-medium">{b.name || c('branch')}</p>
              <p className="text-xs text-gray-500">{picked.length ? w('chosenN', { count: picked.length }) : w('onlyYou')}</p>
            </div>
            {people.length === 0 && <p className="text-sm text-gray-500">{w('nobodyHere')}</p>}
            <div className="grid sm:grid-cols-2 gap-1.5">
              {people.map((s) => (
                <label key={s.id} className="flex items-center gap-2 rounded-lg bg-gray-800/60 px-3 py-2 text-sm cursor-pointer">
                  <input type="checkbox" checked={picked.includes(s.id)} onChange={() => onChange(toggleApprover(rule, b.id, s.id))} />
                  <span className="text-white">{s.name || c('staff')}</span>
                  {s.role && <span className="text-gray-500 text-xs">· {s.role}</span>}
                </label>
              ))}
            </div>
          </div>
        );
      })}
      <div className="flex items-center gap-3">
        <button onClick={onSave} disabled={saving} data-testid="credit-approvers-save"
          className="px-4 py-2 bg-swift hover:bg-swift-light disabled:opacity-40 text-gray-950 text-sm font-bold rounded-lg">
          {saving ? c('saving') : c('save')}
        </button>
        {saved && <span className="text-sm text-gray-300">{w('savedNote')}</span>}
        {error && <span className="text-sm text-red-400">{error}</span>}
      </div>
    </div>
  );
}

export default function CreditApproversTab() {
  usePageLanguage();
  const w = useWords(SETTINGS_CREDIT_WORDS);
  const c = useWords(OFFICE_COMMON_WORDS);
  const { isOwner } = usePermissions();
  const [view, setView] = useState<ApproversView | null>(null);
  const [rule, setRule] = useState<ApprovalRule | null>(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!isOwner) return;
    api.get<ApproversView>('/api/credit/approvers')
      .then((v) => { setView(v); setRule(v.rule); })
      .catch((e) => setError(e?.message ?? w('couldNotLoad')));
  }, [isOwner]);

  if (!isOwner) return <div className="p-4 sm:p-6 text-gray-500 text-sm">{w('ownerOnly')}</div>;
  if (!view || !rule) return <div className="p-4 sm:p-6 text-gray-500 text-sm">{error || c('loading')}</div>;

  const save = async () => {
    setSaving(true); setError(''); setSaved(false);
    try {
      const r = await api.put<{ rule: ApprovalRule }>('/api/credit/approvers', rule);
      setRule(r.rule); setSaved(true); setTimeout(() => setSaved(false), 4000);
    } catch (e: any) { setError(e?.message ?? w('couldNotSave')); }
    finally { setSaving(false); }
  };
  return <CreditApproversView view={view} rule={rule} onChange={setRule} onSave={save} saving={saving} saved={saved} error={error} />;
}
