/**
 * ShopDevice — this tablet's own page (/pos/device): which business, branch and branch server it belongs to, its receipt
 * printer (saved and tested here), updates (only between shifts), and Reset app. Open without a connection too.
 * In the POS's language (ShopLanguages, words/device.ts); the test ticket it prints stays English (the printer's code page).
 */
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import UpdatePanel from '../UpdatePanel';
import { readServerLink, type ServerLink } from '../../shop/branchServer';
import { RawPrinter } from '../../native/plugins';
import { printerAddress } from '../../shop/rules';
import { readReceiptPrinter, saveReceiptPrinter } from '../../shop/printing';
import { deviceId, type PosSession } from '../../shop/tillSession';
import { DEVICE_WORDS } from '@zaptill/core/words/device';
import { useWords } from '@zaptill/ui/i18n';
import { ShopPage } from './ShopLanguages';
import { SLOT, sentenceWith } from '../sentence';

/** ESC @ (reset), a few lines, feed and cut — enough to prove the address and the paper. */
function testTicket(posName: string): string {
  const text = `ZapTill test print\n${posName}\n${new Date().toLocaleString()}\n\n\n`;
  const bytes = [0x1b, 0x40, ...Array.from(new TextEncoder().encode(text)), 0x1d, 0x56, 0x42, 0x00];
  return btoa(String.fromCharCode(...bytes));
}

interface DeviceProps { till: PosSession; version: string; onReset: () => Promise<void>; onJoinAgain: () => void }

export default function ShopDevice(props: DeviceProps) {
  return <ShopPage><Device {...props} /></ShopPage>;
}

function Device({ till, version, onReset, onJoinAgain }: DeviceProps) {
  const w = useWords(DEVICE_WORDS);
  const [server, setServer] = useState<ServerLink | null>(null);
  const [address, setAddress] = useState(readReceiptPrinter);
  const [printNote, setPrintNote] = useState('');
  const [confirming, setConfirming] = useState(false);
  const [problem, setProblem] = useState('');
  // The LIVE device id (same value the join sends): shown so a technician can confirm a reinstall keeps it — a stable id
  // rejoins this POS's seat (A182). If it has drifted from the seat the POS joined as (till.deviceId), the platform changed
  // the id since enrolment, which is exactly what makes a reinstall take a NEW seat — surfaced here instead of guessed.
  const [liveId, setLiveId] = useState('');
  useEffect(() => { void readServerLink().then(setServer); }, []);
  useEffect(() => { void deviceId().then(setLiveId).catch(() => {}); }, []);

  const saveAndTest = async () => {
    const a = printerAddress(address);
    if (!a) { setPrintNote(w('notAnAddress')); return; }
    saveReceiptPrinter(address);
    setPrintNote(w('savedPrinting'));
    try { await RawPrinter.send({ host: a.host, port: a.port, data: testTicket(till.posName) }); setPrintNote(w('savedSent')); }
    catch (e) { setPrintNote(w('savedFailed', { problem: e instanceof Error ? e.message : String(e) })); }
  };

  const reset = async () => {
    setProblem('');
    try { await onReset(); } catch (e) { setProblem(e instanceof Error ? e.message : String(e)); }
  };

  return (
    <main className="screen">
      <header className="brand"><span className="mark" aria-hidden="true">Z</span><span>{w('brandShopPos')}</span></header>
      <Link className="text-button" to="/pos">{w('backToPin')}</Link>
      <section className="card">
        <h2>{w('thisPos')}</h2>
        <p><strong>{till.posName}</strong></p>
        <p className="note">{till.businessName}{till.branchName ? ` · ${till.branchName}` : ''}</p>
        {server
          ? <p className="note">{sentenceWith(w('printsThrough', { name: SLOT, address: server.url.replace(/^http:\/\//, ''), code: server.securityCode }), <strong>{server.name}</strong>)}</p>
          : <p className="note">{w('noServerPrints')}</p>}
      </section>

      <section className="card">
        <h2>{w('receiptPrinter')}</h2>
        <p className="note">{w('printerNote')} {server ? w('printerNoteServer') : w('printerNoteNoServer')}</p>
        <label className="field"><span>{w('printerAddress')}</span>
          <input value={address} inputMode="decimal" autoCapitalize="none" onChange={(e) => setAddress(e.target.value)} />
        </label>
        <div className="actions"><button className="primary" onClick={() => void saveAndTest()}>{w('saveTest')}</button></div>
        {printNote && <p className="note">{printNote}</p>}
      </section>

      <UpdatePanel mode="shop-pos" version={version} />

      <section className="card">
        <h2>{w('thisDevice')}</h2>
        <p className="note">{w('appVersion', { version })}</p>
        {liveId && <p className="note">{sentenceWith(w('deviceId', { id: SLOT }), <code className="code">{liveId}</code>)}</p>}
        {liveId && till.deviceId && liveId !== till.deviceId && (
          <p className="problem">{sentenceWith(w('idChanged', { id: SLOT }), <code className="code">{till.deviceId}</code>)}</p>
        )}
        <div className="actions">
          <button className="ghost" onClick={onJoinAgain}>{w('joinAgain')}</button>
          {!confirming && <button className="ghost danger" onClick={() => setConfirming(true)}>{w('resetApp')}</button>}
        </div>
        {confirming && (
          <>
            <p>{w('resetAskShop')}</p>
            {problem && <p className="problem">{problem}</p>}
            <div className="actions">
              <button className="primary danger" onClick={() => void reset()}>{w('resetApp')}</button>
              <button className="ghost" onClick={() => setConfirming(false)}>{w('cancel')}</button>
            </div>
          </>
        )}
      </section>
    </main>
  );
}
