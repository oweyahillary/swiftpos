/**
 * ModeHome — Stage 0's screen for each mode: what this device is, what comes in the next stage, updates, and Reset app.
 * Owner stage A replaces the owner's placeholder with the dashboard's owner screens; Till stage 1 the Shop POS's with
 * the web POS screens (loaded, not copied).
 */
import { useState } from 'react';
import type { DeviceMode } from '../device/mode';
import UpdatePanel from './UpdatePanel';
import { DEVICE_WORDS } from '@zaptill/core/words/device';
import { LanguageToggle, useWords } from '@zaptill/ui/i18n';
import { ShopPage } from './shop/ShopLanguages';

const WORDS = {
  'shop-pos': { title: 'shopPos', now: 'shopPosNow', next: 'shopPosNext' },
  'owner-phone': { title: 'ownerPhone', now: 'ownerPhoneNow', next: 'ownerPhoneNext' },
} as const satisfies Record<DeviceMode, { title: string; now: string; next: string }>;

export default function ModeHome(props: { mode: DeviceMode; version: string; onReset: () => Promise<void> }) {
  return <ShopPage><Home {...props} /></ShopPage>;
}

function Home({ mode, version, onReset }: { mode: DeviceMode; version: string; onReset: () => Promise<void> }) {
  const say = useWords(DEVICE_WORDS);
  const [confirming, setConfirming] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [problem, setProblem] = useState('');
  const w = WORDS[mode];

  const reset = async () => {
    setResetting(true); setProblem('');
    try { await onReset(); }
    catch (e) { setProblem(e instanceof Error ? e.message : String(e)); setResetting(false); }
  };

  return (
    <main className="screen">
      <header className="brand">
        <span className="mark" aria-hidden="true">Z</span>
        <span>ZapTill · {say(w.title)}</span>
      </header>
      <LanguageToggle className="ghost" />
      <section className="card">
        <p className="lead">{say(w.now)}</p>
        <p>{say(w.next)}</p>
      </section>
      <UpdatePanel mode={mode} version={version} />
      <section className="card">
        <h2>{say('thisDevice')}</h2>
        <p className="note">{say('appVersion', { version })}</p>
        {!confirming && <button className="ghost danger" onClick={() => setConfirming(true)}>{say('resetApp')}</button>}
        {confirming && (
          <>
            <p>{say('resetAsk')}</p>
            {problem && <p className="problem">{problem}</p>}
            <div className="actions">
              <button className="primary danger" disabled={resetting} onClick={reset}>{resetting ? say('resetting') : say('resetApp')}</button>
              <button className="ghost" disabled={resetting} onClick={() => setConfirming(false)}>{say('cancel')}</button>
            </div>
          </>
        )}
      </section>
    </main>
  );
}
