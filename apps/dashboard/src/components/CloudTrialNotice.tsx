/**
 * CloudTrialNotice — A569: a small, quiet line for the OWNER in the last 7 days of the cloud trial (lib/cloudTrialNotice.ts).
 * A584: the paid plan has no notice (owner: "no warning for web") — A581's plan line is gone; the trial's stays.
 * Asked once per page load (GET /api/business/cloud-trial); nothing for anyone else, and nothing when the call fails.
 */
import { useEffect, useState } from 'react';
import { api } from '../lib/api';
import { usePermissions } from '../context/PermissionsContext';
import { trialNotice, noticeDate, type TrialAnswer } from '../lib/cloudTrialNotice';
import { useWords } from '@zaptill/ui/i18n';
import { DAILY_PARTS_WORDS } from '@zaptill/core/words/office/daily/parts';

export default function CloudTrialNotice() {
  const { isOwner, isPartner } = usePermissions();
  const w = useWords(DAILY_PARTS_WORDS);
  const [trial, setTrial] = useState<TrialAnswer | null>(null);
  useEffect(() => {
    if (!isOwner || isPartner) { setTrial(null); return; }
    let live = true;
    api.get<{ trial: TrialAnswer | null }>('/api/business/cloud-trial')
      .then((r) => { if (live) setTrial(r?.trial ?? null); })
      .catch(() => {});
    return () => { live = false; };
  }, [isOwner, isPartner]);
  // lib/cloudTrialNotice decides whether a line shows; the line is said in the person's language.
  if (!trial || !trialNotice(trial)) return null;
  const text = w(trial.phase === 'active' ? 'trialEndsOn' : 'trialEndedOn', { date: noticeDate(trial.ends_at) });
  return (
    <div data-testid="cloud-trial-notice" role="status"
      className="mx-3 mt-3 md:mx-6 px-3 py-2 rounded-lg border border-amber-500/30 bg-amber-500/10 text-amber-400 text-xs">
      {text}
    </div>
  );
}
