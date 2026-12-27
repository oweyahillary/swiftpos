/**
 * ChooseMode — the first-launch question: "What is this device?" (docs/designs/ANDROID-APP-DESIGN.md §2). Two steps: pick, then
 * confirm, because changing it later means Reset app (everything on the device is cleared). In the phone's language
 * (ShopLanguages, words/device.ts).
 */
import { useState } from 'react';
import type { DeviceMode } from '../device/mode';
import { DEVICE_WORDS } from '@zaptill/core/words/device';
import { LanguageToggle, useWords } from '@zaptill/ui/i18n';
import { ShopPage } from './shop/ShopLanguages';
import { SLOT, sentenceWith } from './sentence';

const CHOICES = [
  { mode: 'shop-pos', title: 'shopPos', detail: 'shopPosDetail' },
  { mode: 'owner-phone', title: 'ownerPhone', detail: 'ownerPhoneDetail' },
] as const satisfies ReadonlyArray<{ mode: DeviceMode; title: string; detail: string }>;

export default function ChooseMode(props: { onChosen: (mode: DeviceMode) => Promise<void> }) {
  return <ShopPage><Choose {...props} /></ShopPage>;
}

function Choose({ onChosen }: { onChosen: (mode: DeviceMode) => Promise<void> }) {
  const w = useWords(DEVICE_WORDS);
  const [picked, setPicked] = useState<DeviceMode | null>(null);
  const [saving, setSaving] = useState(false);
  const choice = CHOICES.find((c) => c.mode === picked);

  if (choice) {
    return (
      <main className="screen middle">
        <h1>{w(choice.title)}</h1>
        <p className="lead">{w(choice.detail)}</p>
        <p className="note">{sentenceWith(w('changeLater', { reset: SLOT }), <strong>{w('resetApp')}</strong>)}</p>
        <div className="actions">
          <button className="primary" disabled={saving} onClick={async () => { setSaving(true); try { await onChosen(choice.mode); } finally { setSaving(false); } }}>
            {saving ? w('saving') : w('useAs', { mode: w(choice.title) })}
          </button>
          <button className="ghost" disabled={saving} onClick={() => setPicked(null)}>{w('back')}</button>
        </div>
      </main>
    );
  }

  return (
    <main className="screen middle">
      <LanguageToggle className="ghost" />
      <h1>{w('whatDevice')}</h1>
      <p className="lead">{w('whatDeviceLead')}</p>
      <div className="choices">
        {CHOICES.map((c) => (
          <button key={c.mode} className="choice" onClick={() => setPicked(c.mode)}>
            <span className="choice-title">{w(c.title)}</span>
            <span className="choice-detail">{w(c.detail)}</span>
          </button>
        ))}
      </div>
    </main>
  );
}
