import { useEffect, useState } from 'react';
import { RELEASE, releaseLabel, releasesDiffer } from '@zaptill/core/release';
import { isProdDeployment } from '../lib/appFlavor';
import { useWords } from '@zaptill/ui/i18n';
import { DAILY_PARTS_WORDS } from '@zaptill/core/words/office/daily/parts';

/**
 * ReleaseBadge — 0.6.28 (owner: "add versioning on the website also so that i can tell which one i am running").
 * "SwiftPOS v0.6.28 · 47a86c9" for this website (the release it was built as, and the commit Vercel built), and the
 * cloud's own from GET /api/version. When the two differ, it says so in amber — one was deployed and the other not yet.
 * `getCloud` is the caller's signed-in fetch (the dashboard's api, or the web POS's posApi); no answer → the cloud line
 * is simply not shown.
 */
type Cloud = { release: string; commit: string | null };

/** A420 (owner, 2026-10-09: "remove version on client side in production"): clients do not see it; the dev web still
 *  does, and the admin portal (ReleaseLine) and the browser console keep telling the owner which release runs where. */
export default function ReleaseBadge(props: { getCloud?: () => Promise<Cloud>; tone?: 'dark' | 'plain' }) {
  if (isProdDeployment()) return null;
  return <Badge {...props} />;
}

function Badge({ getCloud, tone = 'dark' }: {
  getCloud?: () => Promise<Cloud>;
  tone?: 'dark' | 'plain';
}) {
  const w = useWords(DAILY_PARTS_WORDS);
  const [cloud, setCloud] = useState<Cloud | null>(null);
  useEffect(() => {
    if (!getCloud) return;
    let live = true;
    getCloud().then((c) => { if (live && c?.release) setCloud(c); }).catch(() => {});
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const differ = releasesDiffer(RELEASE, cloud?.release);
  const muted = tone === 'dark' ? '#64748b' : 'inherit';
  return (
    <div data-testid="release-badge" title={w('websiteBuilt', { time: __WEB_BUILD_TIME__, ref: __WEB_BUILD_REF__ })}
         style={{ fontSize: 10, lineHeight: 1.5, color: muted, userSelect: 'text' }}>
      <div>ZapTill {releaseLabel(RELEASE, __WEB_BUILD_SHA__)}</div>
      {cloud && (
        <div style={differ ? { color: '#f59e0b' } : undefined} data-testid="release-cloud">
          {w('cloudRelease', { release: releaseLabel(cloud.release, cloud.commit) })}{differ ? w('notSameRelease') : ''}
        </div>
      )}
    </div>
  );
}
