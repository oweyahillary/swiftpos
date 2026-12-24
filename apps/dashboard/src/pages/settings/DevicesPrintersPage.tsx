import SettingsSection from './SettingsSection';
import DevicesTab from './DevicesTab';
import { useBusiness } from '../../context/BusinessContext';
import { foodAreas } from '@zaptill/core/businessTerms';   // A573
import { useWords, usePageLanguage } from '@zaptill/ui/i18n';   // multilingual phase 4
import { SETTINGS_SECTIONS_WORDS } from '@zaptill/core/words/office/settings/sections';

// Settings › Devices and printers (register A133).
// Terminals (fleet health) and Devices (enrolment) are two views of the same
// physical estate, previously split between a top-level item and a Staff tab —
// now together. Printers and Print stations join them.
//
// Terminals / Printers / Print stations are rendered by their existing
// standalone page components via the route table (App.tsx); Devices is a panel
// wrapped here.

export default function DevicesPrintersPage() {
  usePageLanguage();
  const w = useWords(SETTINGS_SECTIONS_WORDS);
  const TABS = [
    { to: 'terminals', label: w('terminals') },
    { to: 'devices',   label: w('devices') },
    { to: 'printers',  label: w('printers') },
    { to: 'stations',  label: w('printStations') },
    { to: 'kitchen-display', label: w('kitchenDisplay') },
  ];
  // A573: the kitchen display is a restaurant's or café's (the sidebar's KDS entry already was) — a shop has no kitchen.
  const kds = foodAreas(useBusiness().business?.type).kds;
  return <SettingsSection title={w('devicesPrinters')} tabs={kds ? TABS : TABS.filter((t) => t.to !== 'kitchen-display')} />;
}

export function DevicesRoute() {
  return (
    <div className="p-4 sm:p-6">
      <DevicesTab />
    </div>
  );
}
