import { useEffect, useMemo, useRef, useState } from 'react';
import { resolveBranding, pickButtonText } from '@zaptill/core/contrast';
import { THEMES, isFreeThemeId, resolveTheme, suggestThemeFor, resolveBrandLayer, themeTokens, brandPalette, brandNotes, STATUS_SHADES, type Theme } from '@zaptill/core/themes';
import { logoColoursFromDataUri, type LogoColours } from '../../lib/logoColours';   // A605
import { BRANDING_SAVED_EVENT } from '../../lib/themeVars';
import { accentWriteError, footerWriteError, normaliseHex, resolveBranchBranding, FOOTER_LINE_MAX, FOOTER_LINE_NARROW } from '@zaptill/core/branchBranding';   // A544
import { monoRasterFromRGBA, monoRasterToString, monoRasterFromString, fitMonoRaster, RECEIPT_LOGO_MAX_WIDTH, RECEIPT_LOGO_MAX_HEIGHT, RECEIPT_LOGO_PRINT_MAX_HEIGHT, type MonoRaster } from '../../lib/escposRenderer';
import { api } from '../../lib/api';
import { uploadImage } from '../../lib/upload';   // the logo goes to Cloudinary; the DB keeps the URL, not the base64
import CustomerScreenSection from './CustomerScreenSection';   // A606
import BusinessNamesSection from './BusinessNamesSection';   // owner 2026-12-21: the names and their order
import { money } from '../../lib/format';
import { useWords, usePageLanguage } from '@zaptill/ui/i18n';   // multilingual phase 4
import type { Say } from '@zaptill/core/words/define';
import { OFFICE_COMMON_WORDS } from '@zaptill/core/words/office/common';
import { SETTINGS_BRANDING_WORDS } from '@zaptill/core/words/office/settings/branding';

type BrandingSay = Say<typeof SETTINGS_BRANDING_WORDS.en>;
/** The receipt preview copies what the printer prints — the same English lines the receipt itself carries. */
const RECEIPT_SAMPLE = { columns: 'Item            Qty   Amt', thanks: 'Thank you for your business!', powered: 'Powered by ZapTill' } as const;

/**
 * Settings › Business › Branding (A308, SCOPE-A295 §6). The owner/admin-facing editor for
 * client branding: pick an accent (a vetted palette + an optional custom colour, legibility-
 * guarded) and upload a logo (PNG/JPEG, auto-shrunk to the 250 KB cap the till stores), with a
 * LIVE lock-screen preview so the client sees exactly what a till will show.
 *
 * Writes the same `business_branding` row (PUT /api/business/branding, A303) the till pulls and
 * renders (A304). The server re-validates at the persist boundary; this page just makes it
 * settable without a technician.
 *
 * A313: receipt preview + "Print logo on receipts" toggle added — the raster is thresholded HERE with
 * the bundled shared/printing rule, so what the client approves is byte-for-byte what a till prints.
 * (Earlier note, kept for history:) SCOPE §6 also asks for a RECEIPT preview. Receipt-logo printing (monochrome `logo_receipt`)
 * is not built yet (the receipt renderer prints no logo today), so a receipt preview would show a
 * feature that doesn't print. Deferred with that slice; this page ships the lock-screen half, which
 * is the live feature. The receipt preview becomes required the moment receipt-logo printing lands.
 */

// SCOPE §8.A — the vetted accent palette (WCAG-checked on the lock surface + white button text).
const PALETTE: Array<{ name: string; word: 'colourTeal' | 'colourIndigo' | 'colourViolet' | 'colourEmerald' | 'colourBlue' | 'colourRose' | 'colourPink' | 'colourAmber'; hex: string }> = [
  { word: 'colourTeal', name: 'ZapTill Teal', hex: '#0d9488' },
  { word: 'colourIndigo', name: 'Indigo',        hex: '#6366f1' },
  { word: 'colourViolet', name: 'Violet',        hex: '#7c3aed' },
  { word: 'colourEmerald', name: 'Emerald',       hex: '#059669' },
  { word: 'colourBlue', name: 'Blue',          hex: '#3b82f6' },   // A329: was 'ZapTill Blue' (slot 1); ZapTill is teal now
  { word: 'colourRose', name: 'Rose',          hex: '#e11d48' },
  { word: 'colourPink', name: 'Pink',          hex: '#db2777' },
  { word: 'colourAmber', name: 'Amber',         hex: '#b45309' },
];
// A319: the till's OWN rule, not a copy of the idea. `lib/contrast.ts` is a byte-identical copy of
// shared/contrast.ts (check-shared-sync), the file the till's lock screen (PinPage) resolves with. The
// page used to carry its own maths that demanded WHITE button text and measured #0f172a — so it rejected
// #F5B800 (black text on it is 11.7:1, which the till accepts) and told the owner, falsely, that tills
// would fall back to the default (tester, VERIFY-BRANDING-PHASE1 A5, 2026-09-23).
// The surface MUST equal PinPage's LOCK_SURFACE — pinned by tests/branding-web-contrast.test.mjs.
const LOCK_SURFACE = '#0d1424';
const MAX_LOGO_BYTES = 250 * 1024;

// ── client-side logo resize: shrink to fit the 250 KB cap, re-encode PNG (shrink, never crop) ──
const STEP_EDGES = [1024, 768, 512, 384, 256];
function dataUriBytes(u: string): number {
  const b64 = u.slice(u.indexOf(',') + 1);
  const pad = b64.endsWith('==') ? 2 : b64.endsWith('=') ? 1 : 0;
  return Math.floor((b64.length * 3) / 4) - pad;
}
async function prepareLogo(file: File, words: BrandingSay): Promise<{ dataUri: string; warning?: string }> {
  if (file.type === 'image/svg+xml' || /\.svg$/i.test(file.name)) throw new Error(words('svgNotSupported'));
  if (!['image/png', 'image/jpeg'].includes(file.type)) throw new Error(words('usePngJpeg'));
  if (file.size > 10 * 1024 * 1024) throw new Error(words('over10mb'));
  const bmp = await createImageBitmap(file);
  try {
    const longest = Math.max(bmp.width, bmp.height);
    const start = Math.min(longest, 1024);
    for (const edge of [start, ...STEP_EDGES.filter((e) => e < start)]) {
      const scale = Math.min(1, edge / longest);
      const w = Math.max(1, Math.round(bmp.width * scale));
      const h = Math.max(1, Math.round(bmp.height * scale));
      const c = document.createElement('canvas'); c.width = w; c.height = h;
      const ctx = c.getContext('2d'); if (!ctx) throw new Error(words('couldNotProcess'));
      ctx.clearRect(0, 0, w, h); ctx.drawImage(bmp, 0, 0, w, h);
      const uri = c.toDataURL('image/png');
      if (dataUriBytes(uri) <= MAX_LOGO_BYTES) {
        return { dataUri: uri, warning: edge < start ? words('logoReduced', { edge, kb: MAX_LOGO_BYTES / 1024 }) : (longest < 128 ? words('logoSmall') : undefined) };
      }
    }
    throw new Error(words('tooDetailed'));
  } finally { bmp.close(); }
}

/** A313: the receipt raster for a prepared logo — decode on a canvas (fitted to 384×288, alpha kept; 0.6.25: a small logo is
 *  scaled UP to fill the box so it does not print tiny; A530: stored at this size, printed at 120 unless 'receipt_full_logo'),
 *  then threshold with the SAME shared/printing rule the till uses. Returns the stored string. */
async function receiptRasterFor(dataUri: string, words: BrandingSay): Promise<string> {
  const bmp = await createImageBitmap(await (await fetch(dataUri)).blob());
  try {
    const scale = Math.min(RECEIPT_LOGO_MAX_WIDTH / bmp.width, RECEIPT_LOGO_MAX_HEIGHT / bmp.height);
    const w = Math.max(1, Math.round(bmp.width * scale)), h = Math.max(1, Math.round(bmp.height * scale));
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const ctx = c.getContext('2d', { willReadFrequently: true }); if (!ctx) throw new Error(words('couldNotReadPixels'));
    ctx.clearRect(0, 0, w, h); ctx.drawImage(bmp, 0, 0, w, h);
    return monoRasterToString(monoRasterFromRGBA(ctx.getImageData(0, 0, w, h).data, w, h));
  } finally { bmp.close(); }
}

/** A530: the stored logo (up to 288 dots) at the size the compact receipt prints it (120 dots). This page does not know
 *  the client's 'receipt_full_logo' switch — the caption says what it does. */
function fitStoredLogo(r: MonoRaster | null): MonoRaster | null {
  return r ? fitMonoRaster(r, RECEIPT_LOGO_MAX_WIDTH, RECEIPT_LOGO_PRINT_MAX_HEIGHT) : null;
}

/** Paint a MonoRaster onto a canvas, 1 px per dot, for the receipt preview. */
function paintRaster(r: MonoRaster, c: HTMLCanvasElement): void {
  c.width = r.width; c.height = r.height;
  const ctx = c.getContext('2d'); if (!ctx) return;
  const img = ctx.createImageData(r.width, r.height);
  const stride = Math.ceil(r.width / 8);
  for (let y = 0; y < r.height; y++) for (let x = 0; x < r.width; x++) {
    const black = (r.bytes[y * stride + (x >> 3)] & (0x80 >> (x & 7))) !== 0;
    const p = (y * r.width + x) * 4;
    img.data[p] = img.data[p + 1] = img.data[p + 2] = black ? 0 : 255; img.data[p + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
}

/** A605: what the page's form holds — compared with what was last loaded or saved, so the save bar shows only on a change. */
interface BrandingDraft {
  accentHex: string; logoPng: string | null; logoUrl: string | null; logoReceipt: string | null; receiptLogoEnabled: boolean;
  themeId: string | null; primary: string; secondary: string;
}

export default function BrandingTab() {
  usePageLanguage();
  const w = useWords(SETTINGS_BRANDING_WORDS);
  const c = useWords(OFFICE_COMMON_WORDS);
  const [accentHex, setAccentHex] = useState<string>('');     // '' = default
  // logoPng: a data-URI, only from a FRESH file pick this session (preview + colour + raster). logoUrl: the saved/to-be-saved
  // Cloudinary URL. The logo shown/used is logoPng ?? logoUrl; a logo EXISTS when either is set.
  const [logoPng, setLogoPng] = useState<string | null>(null);
  const [logoUrl, setLogoUrl] = useState<string | null>(null);
  const [logoReceipt, setLogoReceipt] = useState<string | null>(null);        // A313: mono1 raster string
  const [receiptLogoEnabled, setReceiptLogoEnabled] = useState(false);      // A313: opt-in toggle
  const [ownName, setBizName] = useState('');   // '' until loaded: the name shown falls back to w('yourBusiness')
  const bizName = ownName || w('yourBusiness');
  // A327 (Phase 2 slice 4): the business's ACTION theme. Shown and saved only when its `themes` flag is on (admin portal);
  // a null stored id means "not chosen" — the cloud then serves Ocean, so the picker shows Ocean selected.
  const [themesEnabled, setThemesEnabled] = useState(false);
  const [themeId, setThemeId] = useState<string | null>(null);
  // A597 (owner, 2026-10-27): the owner's own primary and secondary colours — any colour. Shown with themes on (premium);
  // editable by the owner alone (the cloud says who: brand_colours_editable). '' = not chosen.
  const [primary, setPrimary] = useState('');
  const [secondary, setSecondary] = useState('');
  const [coloursEditable, setColoursEditable] = useState(false);
  const receiptRef = useRef<HTMLCanvasElement | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [msgIsError, setMsgIsError] = useState(false);
  const [warn, setWarn] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);
  // A605: the form as last loaded / saved (null until loaded) — the save bar at the bottom shows only when it differs.
  const [saved, setSaved] = useState<BrandingDraft | null>(null);
  // A605: the logo's own colours ("Use colours from my logo") and which colour a click sets.
  const [logoColours, setLogoColours] = useState<LogoColours | null>(null);

  useEffect(() => {
    api.get<{ accent_hex?: string | null; logo_png?: string | null; logo_url?: string | null; logo_receipt?: string | null; receipt_logo_enabled?: boolean; theme_id?: string | null; themes_enabled?: boolean;
      primary_hex?: string | null; secondary_hex?: string | null; brand_colours_editable?: boolean } | null>('/api/business/branding')
      .then((b) => { setAccentHex(b?.accent_hex ?? ''); setLogoPng(b?.logo_png ?? null); setLogoUrl(b?.logo_url ?? null); setLogoReceipt(b?.logo_receipt ?? null); setReceiptLogoEnabled(b?.receipt_logo_enabled === true);
        setThemesEnabled(b?.themes_enabled === true); setThemeId(b?.theme_id ?? null);
        setPrimary(b?.primary_hex ?? ''); setSecondary(b?.secondary_hex ?? ''); setColoursEditable(b?.brand_colours_editable === true);
        setSaved({ accentHex: b?.accent_hex ?? '', logoPng: b?.logo_png ?? null, logoUrl: b?.logo_url ?? null, logoReceipt: b?.logo_receipt ?? null, receiptLogoEnabled: b?.receipt_logo_enabled === true,
          themeId: b?.theme_id ?? null, primary: b?.primary_hex ?? '', secondary: b?.secondary_hex ?? '' }); })
      .then(() => api.get<{ name?: string }>('/api/business').then((biz) => { if (biz?.name) setBizName(biz.name); }).catch(() => {}))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  // The logo to show and act on: the fresh data-URI if one was picked this session, else the saved Cloudinary URL.
  const logoSrc = logoPng ?? logoUrl;
  const hasLogo = !!(logoPng || logoUrl);

  // A605: the logo's colours, read in the browser from its pixels (lib/logoColours.ts) — again whenever the logo changes.
  // Works for a data-URI or a (CORS-enabled Cloudinary) URL; a tainted/failed read just yields no suggestion.
  useEffect(() => {
    if (!logoSrc) { setLogoColours(null); return; }
    let live = true;
    logoColoursFromDataUri(logoSrc, 5).then((c) => { if (live) setLogoColours(c); }).catch(() => { if (live) setLogoColours(null); });
    return () => { live = false; };
  }, [logoSrc]);

  const custom = accentHex.trim() !== '' && !PALETTE.some((p) => p.hex.toLowerCase() === accentHex.trim().toLowerCase());
  // Exactly what a till will do with this value: its accent, or the default when it falls back.
  const brand = resolveBranding(accentHex.trim() || null, LOCK_SURFACE);
  const legible = accentHex.trim() === '' || !brand.usedFallback;
  const shownAccent = brand.accent;
  // A327: what the till's lock screen will actually wear — the brand colour; with themes ON and no brand colour, the
  // chosen theme (the till's PinPage rule, A326). With themes OFF: exactly the Phase 1 preview (shownAccent).
  // A617 (owner, 2026-11-01: "basic themes for everyone, the rest premium"): without Themes, a free theme (Ocean, Teal,
  // Sky — themes.ts FREE_THEME_IDS) or ZapTill's default look (null), exactly what the cloud serves the POS.
  const theme: Theme | null = themesEnabled || isFreeThemeId(themeId) ? resolveTheme(themeId) : null;
  const lockAccent = theme && accentHex.trim() === '' ? theme.shades[500] : shownAccent;
  const suggested = themesEnabled ? suggestThemeFor(accentHex.trim() || null) : null;
  // A597: what is saved — #rgb is widened to #rrggbb; '' clears; anything else stops the save and says why.
  const primaryHex = primary.trim() ? normaliseHex(primary) : null;
  const secondaryHex = secondary.trim() ? normaliseHex(secondary) : null;
  const colourErr = (primary.trim() && !primaryHex) || (secondary.trim() && !secondaryHex) ? w('colourFormat') : '';
  const sendColours = themesEnabled && coloursEditable;
  // A617: the theme is saved with Themes (as before), or without it when the owner picked a free one or the default.
  const sendTheme = themesEnabled || themeId !== saved?.themeId;
  const primaryWorn = themesEnabled ? primaryHex : null;   // the brand colours are worn only with Themes
  // The lock screen: the accent above when set; otherwise, with brand colours, the primary at its shade seen there.
  const lockShown = theme && accentHex.trim() === '' && brandPalette(primaryWorn) ? brandPalette(primaryWorn)!.layer : lockAccent;
  // A617: the free themes by name, from the one list (themes.ts FREE_THEME_IDS).
  const freeThemeNames = THEMES.filter((t) => isFreeThemeId(t.id)).map((t) => t.name).join(', ');

  const draft: BrandingDraft = { accentHex, logoPng, logoUrl, logoReceipt, receiptLogoEnabled, themeId, primary, secondary };
  const dirty = !!saved && JSON.stringify(draft) !== JSON.stringify(saved);
  // A saved message stays in the bar a few seconds, then the bar goes (it shows again on the next change).
  useEffect(() => {
    if (!msg || msgIsError || dirty) return;
    const t = setTimeout(() => setMsg(''), 6000);
    return () => clearTimeout(t);
  }, [msg, msgIsError, dirty]);
  const say = (text: string, error = false) => { setMsg(text); setMsgIsError(error); };

  const onPick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0]; if (fileRef.current) fileRef.current.value = '';
    if (!f) return; say(''); setWarn('');
    try {
      const { dataUri, warning } = await prepareLogo(f, w);
      setLogoPng(dataUri); if (warning) setWarn(warning);
      setLogoReceipt(await receiptRasterFor(dataUri, w));   // the mono thermal raster is still derived locally and stored
      // Upload the image to Cloudinary; the DB keeps the URL, not the base64. If the upload fails, fall back to the base64
      // (logoPng) so a logo is never lost to a flaky network.
      try { setLogoUrl(await uploadImage(f)); }
      catch { setLogoUrl(null); setWarn(w('noHosting')); }
    }
    catch (err: any) { say(String(err?.message ?? err), true); }
  };

  const save = async () => {
    setBusy(true); say('');
    try {
      await api.put('/api/business/branding', {
        accent_hex: accentHex.trim() || null,
        // On Cloudinary → store the URL and drop any base64; otherwise the base64 (a legacy or upload-failed logo) is the
        // logo and any stale URL is cleared. logo_receipt + the toggle hang off whether a logo exists at all.
        ...(logoUrl ? { logo_url: logoUrl, logo_png: null } : { logo_png: logoPng, logo_url: null }),
        logo_receipt: hasLogo ? logoReceipt : null,           // A313: no logo → no raster
        receipt_logo_enabled: hasLogo && receiptLogoEnabled,
        // A327: only when the business has themes — the cloud refuses a theme without the flag (A325); A617: a free one
        // (or the default) without it.
        ...(sendTheme ? { theme_id: theme?.id ?? null } : {}),
        // A597: the brand colours — the owner's alone, and only with themes (the cloud refuses anyone else: 403).
        ...(sendColours ? { primary_hex: primaryHex, secondary_hex: secondaryHex } : {}),
      });
      setSaved(draft);
      say(w('savedNote'));
      window.dispatchEvent(new Event(BRANDING_SAVED_EVENT)); // A328: the dashboard re-reads its own theme now
    } catch (err: any) { say(err?.message ?? w('couldNotSave'), true); }
    finally { setBusy(false); }
  };
  const discard = () => {
    if (!saved) return;
    setAccentHex(saved.accentHex); setLogoPng(saved.logoPng); setLogoUrl(saved.logoUrl); setLogoReceipt(saved.logoReceipt); setReceiptLogoEnabled(saved.receiptLogoEnabled);
    setThemeId(saved.themeId); setPrimary(saved.primary); setSecondary(saved.secondary); setWarn(''); say('');
  };

  const clearAll = async () => {
    if (typeof window !== 'undefined' && typeof window.confirm === 'function'
      && !window.confirm(w('confirmReset'))) return;
    setBusy(true); say('');
    try {
      await api.put('/api/business/branding', { accent_hex: null, logo_png: null, logo_url: null, logo_receipt: null, receipt_logo_enabled: false, theme_id: null,   // A617: null is always allowed
        ...(sendColours ? { primary_hex: null, secondary_hex: null } : {}) });
      setAccentHex(''); setLogoPng(null); setLogoUrl(null); setLogoReceipt(null); setReceiptLogoEnabled(false); setWarn(''); setThemeId(null);
      if (sendColours) { setPrimary(''); setSecondary(''); }
      setSaved({ accentHex: '', logoPng: null, logoUrl: null, logoReceipt: null, receiptLogoEnabled: false, themeId: null,
        primary: sendColours ? '' : primary, secondary: sendColours ? '' : secondary });
      window.dispatchEvent(new Event(BRANDING_SAVED_EVENT));
      say(w('resetDone'));
    } catch (err: any) { say(err?.message ?? w('couldNotReset'), true); }
    finally { setBusy(false); }
  };

  if (loading) return <div className="p-4 sm:p-6 text-gray-500">{w('loading')}</div>;

  return (
    <div className="p-4 sm:p-6 max-w-5xl" data-testid="branding-page">
      <h2 className="text-lg font-semibold text-white mb-1">{w('title')}</h2>
      <p className="text-sm text-gray-400 mb-6">{w('intro')}</p>

      <div className="space-y-6">
        {/* ── Logo ── */}
        <Section title={w('logo')} hint={w('logoHint')}>
          <div className="flex flex-wrap items-center gap-4">
            <div className="h-20 w-20 rounded-xl logo-chip-light flex items-center justify-center overflow-hidden shrink-0">
              {logoSrc ? <img src={logoSrc} alt={w('logoAlt')} className="max-h-full max-w-full object-contain" /> : <span className="text-[11px] text-gray-500">{w('noLogo')}</span>}
            </div>
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <label className="cursor-pointer rounded-lg border border-gray-700 px-3 py-2 text-sm text-gray-300 hover:bg-gray-800">
                  {logoSrc ? w('changeLogo') : w('uploadLogo')}
                  <input ref={fileRef} type="file" accept="image/png,image/jpeg" onChange={onPick} className="sr-only" />
                </label>
                {logoSrc && <button type="button" onClick={() => { setLogoPng(null); setLogoUrl(null); setLogoReceipt(null); setReceiptLogoEnabled(false); }} className="text-sm text-gray-400 hover:text-gray-200 underline">{w('removeLogo')}</button>}
              </div>
              <p className="text-xs text-gray-500">{w('logoFiles')}</p>
              {warn && <p className="text-xs text-amber-600">{warn}</p>}
            </div>
          </div>
          {/* A313: opt-in receipt logo */}
          <label className="flex items-center gap-2 mt-4 text-sm text-gray-300">
            <input type="checkbox" checked={receiptLogoEnabled} disabled={!hasLogo} onChange={(e) => setReceiptLogoEnabled(e.target.checked)} />
            {w('printLogo')}
          </label>
          <p className="text-xs text-gray-500 ms-6">{w('printLogoNote')}</p>
        </Section>

        {/* ── Your name: in the second language, and the order the names show in (owner, 2026-12-21) ── */}
        <BusinessNamesSection logoSrc={logoSrc} bizName={bizName} />

        {/* ── Brand colours (A597 / A605) ── */}
        {themesEnabled && (
          <BrandColoursField editable={coloursEditable} primary={primary} secondary={secondary}
            onPrimary={setPrimary} onSecondary={setSecondary} primaryHex={primaryHex} secondaryHex={secondaryHex} error={colourErr}
            logoColours={hasLogo ? logoColours : null} logo={logoSrc} bizName={bizName} />
        )}

        {/* ── Lock screen ── */}
        <Section title={w('lockColour')} hint={themesEnabled && primaryHex ? w('lockHintPrimary') : w('lockHint')}>
          <div className="grid md:grid-cols-2 gap-6">
            <div>
              <div className="flex flex-wrap gap-2 mb-3">
                {PALETTE.map((p) => (
                  <button key={p.hex} title={w(p.word)} onClick={() => setAccentHex(p.hex)}
                    className={`h-8 w-8 rounded-full border-2 ${accentHex.trim().toLowerCase() === p.hex.toLowerCase() ? 'border-gray-300' : 'border-transparent'}`}
                    style={{ background: p.hex }} aria-label={w(p.word)} />
                ))}
                <button title={w('zaptillDefault')} onClick={() => setAccentHex('')}
                  className={`h-8 px-3 rounded-full border text-xs ${accentHex.trim() === '' ? 'border-gray-300' : 'border-gray-700'} text-gray-300`}>
                  {w('default')}
                </button>
              </div>
              <div className="flex items-center gap-2 mb-1">
                <input type="text" value={accentHex} onChange={(e) => setAccentHex(e.target.value)} placeholder="#0d9488" dir="ltr"
                  className="border border-gray-700 bg-gray-800 rounded-lg px-3 py-2 text-sm font-mono w-36" aria-label={w('lockColour')} />
                <span className="text-xs text-gray-500">{w('customHex')}</span>
              </div>
              {custom && !legible && (
                <p className="text-xs text-amber-600 mb-4">{w('notLegible')}</p>
              )}
            </div>
            <div>
              <LockPreview accent={lockShown} logo={logoSrc} />
              <p className="text-xs text-gray-500 mt-2">{w('lockLook')}</p>
            </div>
          </div>
        </Section>

        {/* ── App theme (A327) — the colours of buttons when no primary colour is chosen. A617: shown to every business —
             ZapTill's default look and the free themes for all; the others locked without Themes. ── */}
        <Section title={w('appTheme')} hint={primaryWorn ? w('themeHintPrimary') : w('themeHint')}>
          <div className="grid md:grid-cols-2 gap-6">
            <div className={primaryWorn ? 'opacity-60' : ''}>
              <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label={w('appTheme')}>
                {!themesEnabled && (
                  // A617: without Themes, null is ZapTill's default look (with Themes, null serves Ocean — no tile).
                  <button type="button" role="radio" aria-checked={theme === null} onClick={() => setThemeId(null)} data-testid="theme-default"
                    className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-start text-sm ${theme === null ? 'border-gray-300 ring-2 ring-gray-300' : 'border-gray-700 hover:border-gray-500'}`}>
                    <span className="h-5 w-5 rounded bg-swift" aria-hidden />
                    <span className="font-medium text-gray-300">{w('zaptillDefault')}</span>
                    {theme === null && <span className="ms-auto text-sm font-bold text-gray-300" aria-hidden>✓</span>}
                  </button>
                )}
                {THEMES.map((t) => {
                  const on = theme?.id === t.id;
                  const locked = !themesEnabled && !isFreeThemeId(t.id);   // A617: premium without Themes
                  return (
                    // Selected = the theme's OWN colour as border + ring, and a tick — readable in dark AND light mode.
                    // (The dashboard is dark-first: gray-900/200 invert between modes, which made the selected tile the
                    // faintest one in dark mode — owner's screenshots, 2026-09-24.)
                    <button key={t.id} type="button" role="radio" aria-checked={on} disabled={locked} onClick={() => setThemeId(t.id)}
                      data-testid={`theme-${t.id}`} title={locked ? w('askZaptill') : undefined}
                      className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-start text-sm ${on ? '' : 'border-gray-700 hover:border-gray-500'} ${locked ? 'opacity-50 cursor-not-allowed' : ''}`}
                      style={on ? { borderColor: t.shades[500], boxShadow: `0 0 0 2px ${t.shades[500]}` } : undefined}>
                      <span className="h-5 w-5 rounded" style={{ background: t.shades[500] }} aria-hidden />
                      <span className="font-medium text-gray-300">{t.name}</span>
                      {suggested === t.id && <span className="text-[10px] font-semibold text-gray-400">{w('suggested')}</span>}
                      {locked && <span className="ms-auto text-[10px] font-semibold text-gray-400">{w('premium')}</span>}
                      {on && <span className="ms-auto text-sm font-bold" style={{ color: t.shades[500] }} aria-hidden>✓</span>}
                    </button>
                  );
                })}
              </div>
              {!themesEnabled && (
                <p className="text-xs text-gray-500 mt-2" data-testid="themes-premium-note">{w('freeThemes', { names: freeThemeNames })}</p>
              )}
              {suggested && theme?.id !== suggested && (
                <p className="text-xs text-gray-400 mt-2">{w('suggestedBeside', { theme: resolveTheme(suggested).name })} <button type="button" className="underline" onClick={() => setThemeId(suggested)}>{w('useIt')}</button></p>
              )}
            </div>
            {theme && !primaryWorn && (<div>
              <TillPreview theme={theme} brandHex={accentHex.trim() || null} primaryHex={primaryWorn} secondaryHex={themesEnabled ? secondaryHex : null} />
              <p className="text-xs text-gray-500 mt-2">{w('themeNote')}</p>
            </div>)}
          </div>
        </Section>

        {/* ── Receipt (A313) ── */}
        <Section title={w('receiptPreview')} hint={w('receiptHint')}>
          {/* A530: the logo is stored up to 36 mm and shown at the 15 mm the receipt prints it (full size with the switch). */}
          <ReceiptPreview raster={hasLogo && receiptLogoEnabled ? fitStoredLogo(monoRasterFromString(logoReceipt)) : null} name={bizName} canvasRef={receiptRef} />
          <p className="text-xs text-gray-500 mt-2">{hasLogo && receiptLogoEnabled
            ? w('receiptLogoNote') : w('receiptTurnOn')}</p>
        </Section>

        {!themesEnabled && (
          <p className="text-xs text-gray-500" data-testid="branch-branding-premium-note">{w('branchPremium')}</p>
        )}
      </div>

      {/* A544: a branch's own theme, colour and receipt footer — only with themes (the premium switch, A325). */}
      {themesEnabled && <BranchBrandingSection client={api} />}

      {/* A606: the customer screen's slideshow (the owner's; the online licence) — its own save. */}
      <CustomerScreenSection />

      <div className="mt-10 border-t border-gray-800 pt-4">
        <button type="button" onClick={clearAll} disabled={busy} className="text-sm text-gray-400 hover:text-red-400 underline disabled:opacity-40">{w('resetAll')}</button>
      </div>

      {/* A605 (owner, 2026-10-28: "the save button … move it at the bottom"): ONE save for this page's form, in a bar pinned
          to the bottom of the screen — shown only when something has changed, and briefly with the saved message. */}
      <SaveBar show={dirty || !!msg} dirty={dirty} busy={busy} canSave={!(sendColours && !!colourErr)} message={msg} error={msgIsError}
        hint={sendColours && colourErr ? colourErr : ''} onSave={save} onDiscard={discard} label={c('save')} />
    </div>
  );
}

/** A605: a section of the Branding page — one card, a title and a line saying what it is for. */
function Section({ title, hint, children, testId }: { title: string; hint?: string; children: React.ReactNode; testId?: string }) {
  return (
    <section className="rounded-xl border border-gray-800 bg-gray-900 p-4 sm:p-5" data-testid={testId}>
      <h3 className="text-sm font-semibold text-white">{title}</h3>
      {hint && <p className="text-xs text-gray-400 mt-0.5 mb-4">{hint}</p>}
      {!hint && <div className="mb-3" />}
      {children}
    </section>
  );
}

/** A605: the save bar — pinned to the bottom of the screen while something has changed: what is wrong or what happened on
 *  the left, Discard changes and Save on the right. The same bar for the page and (inside its own panel) each branch. */
function SaveBar({ show, dirty, busy, canSave, message, error, hint, onSave, onDiscard, label, sticky = true }: {
  show: boolean; dirty: boolean; busy: boolean; canSave: boolean; message: string; error: boolean; hint?: string;
  onSave: () => void; onDiscard: () => void; label: string; sticky?: boolean;
}) {
  const w = useWords(SETTINGS_BRANDING_WORDS);
  const c = useWords(OFFICE_COMMON_WORDS);
  if (!show) return null;
  const text = hint || message || (dirty ? w('unsaved') : '');
  return (
    <div data-testid={sticky ? 'branding-save-bar' : 'branch-save-bar'}
      className={`${sticky ? 'sticky bottom-0 z-20 -mx-4 sm:-mx-6 mt-8 px-4 sm:px-6 shadow-[0_-8px_24px_rgba(0,0,0,0.25)]' : 'mt-5 -mx-4 px-4 rounded-b-lg'} border-t border-gray-800 bg-gray-900 py-3 flex flex-wrap items-center gap-3`}>
      <p className={`flex-1 min-w-[12rem] text-sm ${error || hint ? 'text-amber-600' : 'text-gray-400'}`} role="status" aria-live="polite">{text}</p>
      {dirty && (<>
        <button type="button" onClick={onDiscard} disabled={busy}
          className="rounded-lg border border-gray-700 px-4 py-2 text-sm text-gray-300 hover:bg-gray-800 disabled:opacity-40">{w('discard')}</button>
        <button type="button" onClick={onSave} disabled={busy || !canSave}
          className="rounded-lg bg-swift-strong hover:bg-swift-deep text-white px-5 py-2 text-sm font-semibold disabled:opacity-40">
          {busy ? <><span className="spin-dot" aria-hidden />{c('saving')}</> : label}
        </button>
      </>)}
    </div>
  );
}

// ── A544: Per branch ───────────────────────────────────────────────────────────────────────────────────────────────
// Owner, 2026-10-21: "phase 2 branding — we need to do it before value add" … "yes start" (per-branch branding,
// docs/SCOPE-A295-branding.md §14–15). Each branch may override the business's action theme, brand colour and receipt
// footer — each on its own ("Use the business's" = no override). The till and the web POS resolve branch → business →
// ZapTill default with the same rule (lib/branchBranding.ts). The owner sees every branch; a manager (the manager
// portal's Branding, under their own sign-in) only their own — the cloud lists and allows exactly that. With themes off
// the cloud refuses a change and nothing is applied; this section then shows only the "part of Themes" note.
export interface BranchBrandingClient {
  get: <T>(path: string) => Promise<T>;
  patch: <T>(path: string, body: unknown) => Promise<T>;
  delete: <T>(path: string) => Promise<T>;
}
interface BranchBrandingRow {
  branch_id: string; name: string; is_main?: boolean;
  theme_id: string | null; accent_hex: string | null; receipt_footer: string | null; updated_at?: string | null;
}
interface BranchBrandingList {
  themes_enabled: boolean;
  limits?: { line_max: number; line_narrow: number; max_lines: number; max_chars: number };
  branches: BranchBrandingRow[];
}

export function BranchBrandingSection({ client }: { client: BranchBrandingClient }) {
  const [list, setList] = useState<BranchBrandingList | null>(null);
  const [business, setBusiness] = useState<BusinessLook>({ theme_id: null, accent_hex: null });
  const [err, setErr] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  const w = useWords(SETTINGS_BRANDING_WORDS);
  const load = () => {
    setErr('');
    client.get<BranchBrandingList>('/api/business/branding/branches')
      .then((l) => { setList(l); if (l?.branches?.length === 1) setOpen(l.branches[0].branch_id); })
      .catch((e: any) => setErr(e?.message ?? w('couldNotLoadBranches')));
    client.get<{ theme_id?: string | null; accent_hex?: string | null; primary_hex?: string | null; secondary_hex?: string | null } | null>('/api/business/branding')
      .then((b) => setBusiness({ theme_id: b?.theme_id ?? null, accent_hex: b?.accent_hex ?? null, primary_hex: b?.primary_hex ?? null, secondary_hex: b?.secondary_hex ?? null }))
      .catch(() => { /* the preview falls back to the default theme */ });
  };
  useEffect(load, []);   // eslint-disable-line react-hooks/exhaustive-deps

  if (err) return <div className="mt-10 text-sm text-amber-600" data-testid="branch-branding">{err}</div>;
  if (!list) return <div className="mt-10 text-sm text-gray-500">{w('loadingBranches')}</div>;
  if (!list.themes_enabled) {
    return <p className="mt-10 text-xs text-gray-500" data-testid="branch-branding-premium-note">{w('branchPremiumShort')}</p>;
  }
  return (
    <div className="mt-10 border-t border-gray-800 pt-6" data-testid="branch-branding">
      <h3 className="text-base font-semibold mb-1">{w('perBranch')}</h3>
      <p className="text-sm text-gray-500 mb-4">{w('perBranchIntro')}</p>
      {list.branches.length === 0 && <p className="text-sm text-gray-500">{w('noBranch')}</p>}
      <div className="space-y-3">
        {list.branches.map((b) => (
          <BranchBrandingEditor key={b.branch_id} row={b} business={business} limits={list.limits} client={client}
            open={open === b.branch_id} onToggle={() => setOpen(open === b.branch_id ? null : b.branch_id)}
            onSaved={(r) => setList((l) => l ? { ...l, branches: l.branches.map((x) => x.branch_id === r.branch_id ? { ...x, ...r } : x) } : l)} />
        ))}
      </div>
    </div>
  );
}

/** The business's look a branch falls back to (A597: + its brand colours, which a branch's own theme overrides). */
type BusinessLook = { theme_id: string | null; accent_hex: string | null; primary_hex?: string | null; secondary_hex?: string | null };

function BranchBrandingEditor({ row, business, limits, client, open, onToggle, onSaved }: {
  row: BranchBrandingRow; business: BusinessLook;
  limits?: BranchBrandingList['limits']; client: BranchBrandingClient; open: boolean; onToggle: () => void;
  onSaved: (r: Partial<BranchBrandingRow> & { branch_id: string }) => void;
}) {
  const [themeId, setThemeId] = useState<string | null>(row.theme_id);
  const [accent, setAccent] = useState<string>(row.accent_hex ?? '');      // '' = the business's
  const [footer, setFooter] = useState<string>(row.receipt_footer ?? '');  // '' = the business's
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [msgErr, setMsgErr] = useState(false);
  const w = useWords(SETTINGS_BRANDING_WORDS);
  const lineMax = limits?.line_max ?? FOOTER_LINE_MAX;
  // A605: changed from what is stored → the panel's save bar offers Save and Discard changes.
  const changed = themeId !== row.theme_id || accent.trim() !== (row.accent_hex ?? '') || footer !== (row.receipt_footer ?? '');
  const discard = () => { setThemeId(row.theme_id); setAccent(row.accent_hex ?? ''); setFooter(row.receipt_footer ?? ''); setMsg(''); setMsgErr(false); };
  const lineNarrow = limits?.line_narrow ?? FOOTER_LINE_NARROW;

  // The same checks the cloud runs (lib/branchBranding.ts): a colour seen on the dark till (3:1), a plain-text footer
  // whose lines fit the paper.
  const accentErr = accent.trim() ? accentWriteError(accent.trim()) : null;
  const footerErr = footerWriteError(footer);
  // What this branch will wear: branch → business → ZapTill default (the till's own rule).
  const bizTheme = resolveTheme(business.theme_id).id;
  const look = resolveBranchBranding({ themeId: bizTheme, accentHex: business.accent_hex, primaryHex: business.primary_hex ?? null, secondaryHex: business.secondary_hex ?? null },
    { branchId: row.branch_id, themeId, accentHex: accentErr ? null : (normaliseHex(accent) ?? null), receiptFooter: footer || null });
  const summary = [row.theme_id ? w('summaryTheme', { name: resolveTheme(row.theme_id).name }) : null, row.accent_hex ? w('summaryColour', { hex: row.accent_hex }) : null,
    row.receipt_footer ? w('summaryFooter') : null].filter(Boolean).join(' · ') || w('summaryFollows');

  const save = async () => {
    setBusy(true); setMsg(''); setMsgErr(false);
    try {
      const r = await client.patch<BranchBrandingRow>(`/api/business/branding/branches/${row.branch_id}`, {
        theme_id: themeId, accent_hex: accent.trim() ? accent.trim() : null, receipt_footer: footer.trim() ? footer : null,
      });
      onSaved({ branch_id: row.branch_id, theme_id: r?.theme_id ?? null, accent_hex: r?.accent_hex ?? null, receipt_footer: r?.receipt_footer ?? null });
      setMsg(w('branchSaved'));
    } catch (e: any) { setMsg(e?.message ?? w('couldNotSaveShort')); setMsgErr(true); }
    finally { setBusy(false); }
  };
  const clear = async () => {
    setBusy(true); setMsg('');
    try {
      await client.delete(`/api/business/branding/branches/${row.branch_id}`);
      setThemeId(null); setAccent(''); setFooter('');
      onSaved({ branch_id: row.branch_id, theme_id: null, accent_hex: null, receipt_footer: null });
      setMsg(w('cleared'));
    } catch (e: any) { setMsg(e?.message ?? w('couldNotClear')); setMsgErr(true); }
    finally { setBusy(false); }
  };

  return (
    <div className="rounded-lg border border-gray-800" data-testid={`branch-branding-${row.branch_id}`}>
      <button type="button" onClick={onToggle} className="w-full flex items-center justify-between px-4 py-3 text-start">
        <span className="text-sm font-medium text-gray-300">{row.is_main ? w('main', { name: row.name }) : row.name}</span>
        <span className="text-xs text-gray-500">{summary}</span>
      </button>
      {open && (
        <div className="grid md:grid-cols-2 gap-6 px-4 pb-4">
          <div>
            <label className="block text-sm font-medium text-gray-300 mb-2">{w('appTheme')}</label>
            <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label={w('branchTheme', { name: row.name })}>
              <button type="button" role="radio" aria-checked={themeId === null} onClick={() => setThemeId(null)}
                className={`rounded-lg border px-3 py-2 text-start text-sm ${themeId === null ? 'border-gray-400' : 'border-gray-700 hover:border-gray-500'}`}>
                <span className="font-medium text-gray-300">{w('useBusiness')}</span>
              </button>
              {THEMES.map((t) => {
                const on = themeId === t.id;
                return (
                  <button key={t.id} type="button" role="radio" aria-checked={on} onClick={() => setThemeId(t.id)}
                    className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-start text-sm ${on ? '' : 'border-gray-700 hover:border-gray-500'}`}
                    style={on ? { borderColor: t.shades[500], boxShadow: `0 0 0 2px ${t.shades[500]}` } : undefined}>
                    <span className="h-5 w-5 rounded" style={{ background: t.shades[500] }} aria-hidden />
                    <span className="font-medium text-gray-300">{t.name}</span>
                    {on && <span className="ms-auto text-sm font-bold" style={{ color: t.shades[500] }} aria-hidden>✓</span>}
                  </button>
                );
              })}
            </div>

            <label className="block text-sm font-medium text-gray-300 mb-2 mt-5">{w('brandColour')}</label>
            <div className="flex flex-wrap gap-2 mb-2">
              {PALETTE.map((p) => (
                <button key={p.hex} type="button" title={w(p.word)} onClick={() => setAccent(p.hex)}
                  className={`h-7 w-7 rounded-full border-2 ${accent.trim().toLowerCase() === p.hex.toLowerCase() ? 'border-gray-300' : 'border-transparent'}`}
                  style={{ background: p.hex }} aria-label={w(p.word)} />
              ))}
              <button type="button" onClick={() => setAccent('')}
                className={`h-7 px-3 rounded-full border text-xs ${accent.trim() === '' ? 'border-gray-300' : 'border-gray-700'} text-gray-400`}>{w('useBusiness')}</button>
            </div>
            <input type="text" value={accent} onChange={(e) => setAccent(e.target.value)} placeholder={business.accent_hex ?? '#0d9488'} dir="ltr"
              className="border border-gray-700 bg-gray-800 rounded-lg px-3 py-2 text-sm font-mono w-36" aria-label={w('branchColour', { name: row.name })} />
            {accentErr && <p className="text-xs text-amber-600 mt-1">{accentErr}</p>}

            <label className="block text-sm font-medium text-gray-300 mb-1 mt-5">{w('receiptFooter')}</label>
            <p className="text-xs text-gray-500 mb-2">{w('footerNote', { max: lineMax, narrow: lineNarrow })}</p>
            <textarea value={footer} onChange={(e) => setFooter(e.target.value)} rows={4} placeholder={w('footerEmpty')}
              className="border border-gray-700 bg-gray-800 rounded-lg px-3 py-2 text-sm font-mono w-full" aria-label={w('branchFooter', { name: row.name })} />
            {footer && (
              <div className="text-[11px] font-mono text-gray-500 mt-1" data-testid="footer-line-widths">
                {footer.replace(/\r\n?/g, '\n').split('\n').map((l, i) => (
                  <div key={i} className={l.length > lineMax ? 'text-amber-600' : ''}>
                    {w('lineWidth', { n: i + 1, length: l.length, max: lineMax })}{l.length > lineNarrow && l.length <= lineMax ? w('wraps58') : ''}
                  </div>
                ))}
              </div>
            )}
            {footerErr && <p className="text-xs text-amber-600 mt-1">{footerErr}</p>}
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-300 mb-2">{w('posPreview', { name: row.name })}</label>
            <TillPreview theme={resolveTheme(look.themeId)} brandHex={look.accentHex} primaryHex={look.primaryHex} secondaryHex={look.secondaryHex} />
            <p className="text-xs text-gray-500 mt-2">{look.fromBranch.theme || look.fromBranch.accent ? w('ownLook') : w('businessLook')}</p>
            {look.receiptFooter && (<>
              <label className="block text-sm font-medium text-gray-300 mb-2 mt-4">{w('footerOnReceipt')}</label>
              <div className="bg-white border rounded-lg p-3 w-[280px] font-mono text-[11px] text-gray-900 whitespace-pre-wrap text-center" data-testid="footer-preview">
                {look.receiptFooter}
                <div className="text-gray-400">------------------------</div>
                <div>{RECEIPT_SAMPLE.thanks}</div>
                <div>{RECEIPT_SAMPLE.powered}</div>
              </div>
            </>)}
          </div>
          {/* A605: this branch's save at the bottom of its own panel — Clear override on the left; Discard changes and
              Save on the right, shown when something changed. */}
          <div className="md:col-span-2 -mx-4 -mb-4 px-4 py-3 border-t border-gray-800 flex flex-wrap items-center gap-3" data-testid="branch-save-bar">
            <button type="button" onClick={clear} disabled={busy || (!row.theme_id && !row.accent_hex && !row.receipt_footer)}
              className="text-sm text-gray-400 hover:text-gray-200 underline disabled:opacity-40 disabled:no-underline">{w('clearOverride')}</button>
            <p className={`flex-1 min-w-[10rem] text-xs ${msgErr ? 'text-amber-600' : 'text-gray-400'}`} role="status" aria-live="polite">{msg || (changed ? w('branchUnsaved') : '')}</p>
            {changed && (<>
              <button type="button" onClick={discard} disabled={busy}
                className="rounded-lg border border-gray-700 px-4 py-2 text-sm text-gray-300 hover:bg-gray-800 disabled:opacity-40">{w('discard')}</button>
              <button type="button" onClick={save} disabled={busy || !!accentErr || !!footerErr}
                className="rounded-lg bg-swift-strong hover:bg-swift-deep text-white px-5 py-2 text-sm font-semibold disabled:opacity-40">{w('saveBranch', { name: row.name })}</button>
            </>)}
          </div>
        </div>
      )}
    </div>
  );
}

// ── A597 / A605: the owner's brand colours ──────────────────────────────────────────────────────────────────────────
// Owner, 2026-10-27: a primary and a secondary colour, ANY colour — never refused. Owner, 2026-10-28 (A605): "professional
// and clean, not just branding for the sake … match colors perfectly". The colours can come straight from the logo; the
// live preview draws the dashboard and the POS with the SAME palette the apps use (lib/themes.ts brandPalette: each job the
// nearest shade on the colour's own scale that reads there); a note appears only when a colour needed help, in plain words.
function BrandColoursField({ editable, primary, secondary, onPrimary, onSecondary, primaryHex, secondaryHex, error, logoColours, logo, bizName }: {
  editable: boolean; primary: string; secondary: string; onPrimary: (v: string) => void; onSecondary: (v: string) => void;
  primaryHex: string | null; secondaryHex: string | null; error: string;
  logoColours: LogoColours | null; logo: string | null; bizName: string;
}) {
  const [target, setTarget] = useState<'primary' | 'secondary'>('primary');
  const w = useWords(SETTINGS_BRANDING_WORDS);
  const c = useWords(OFFICE_COMMON_WORDS);
  void c;
  const notes = [...brandNotes(primaryHex), ...brandNotes(secondaryHex).map((n) => n.replace(/^Your /, 'Your secondary '))];
  // [the field's id (its test id), its label, the typed value, its setter, the cleaned colour, what it colours]
  const fields: Array<[string, string, string, (v: string) => void, string | null, string]> = [
    ['primary', w('primary'), primary, onPrimary, primaryHex, w('primaryWhat')],
    ['secondary', w('secondary'), secondary, onSecondary, secondaryHex, w('secondaryWhat')],
  ];
  const fromLogo = logoColours?.colours ?? [];
  const pick = (hex: string) => {
    if (target === 'primary') { onPrimary(hex); setTarget('secondary'); } else onSecondary(hex);
  };
  return (
    <Section title={w('brandColours')} testId="brand-colours" hint={w('brandHint')}>
      {!editable && (
        <p className="text-xs text-gray-400 mb-3" data-testid="brand-colours-owner-only">{w('ownerOnly')}</p>
      )}
      <div className="grid lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] gap-6">
        <div>
          {fields.map(([id, label, value, set, hex, what]) => (
            <div key={id} className="mb-4">
              <div className="flex items-center gap-2">
                <span className="w-20 text-sm font-medium text-gray-300">{label}</span>
                <input type="color" value={hex ?? '#0d9488'} disabled={!editable} onChange={(e) => set(e.target.value)}
                  className="h-9 w-11 cursor-pointer rounded-md border border-gray-700 bg-transparent p-0.5 disabled:opacity-40" aria-label={w('colourPicker', { label })} />
                <input type="text" value={value} disabled={!editable} onChange={(e) => set(e.target.value)} placeholder={w('notSet')} dir="ltr"
                  className="border border-gray-700 bg-gray-800 rounded-lg px-3 py-2 text-sm font-mono w-28 disabled:opacity-40" aria-label={w('colourField', { label })} data-testid={`brand-${id}`} />
                {editable && value.trim() !== '' && (
                  <button type="button" onClick={() => set('')} className="text-xs text-gray-400 hover:text-gray-200 underline">{w('clear')}</button>
                )}
              </div>
              <p className="text-[11px] text-gray-500 mt-1 ms-[5.5rem]">{what}</p>
            </div>
          ))}
          {error && <p className="text-xs text-amber-600 mb-3">{error}</p>}

          {/* "Use colours from my logo": the logo's own colours, one click each */}
          {editable && logo && (
            <div className="rounded-lg border border-gray-800 p-3 mb-3" data-testid="logo-colours">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                <p className="text-xs font-medium text-gray-300">{w('fromLogo')}</p>
                <div className="inline-flex rounded-md border border-gray-700 p-0.5 text-[11px]" role="radiogroup" aria-label={w('setWhich')}>
                  {(['primary', 'secondary'] as const).map((t) => (
                    <button key={t} type="button" role="radio" aria-checked={target === t} onClick={() => setTarget(t)}
                      className={`rounded px-2 py-0.5 ${target === t ? 'bg-gray-700 text-white' : 'text-gray-400 hover:text-gray-200'}`}>
                      {t === 'primary' ? w('setPrimary') : w('setSecondary')}
                    </button>
                  ))}
                </div>
              </div>
              {fromLogo.length === 0
                ? <p className="text-xs text-gray-500">{logoColours ? w('noLogoColours') : w('readingLogo')}</p>
                : (<div className="flex flex-wrap gap-2">
                    {fromLogo.map((hex) => {
                      const used = hex === primaryHex || hex === secondaryHex;
                      return (
                        <button key={hex} type="button" onClick={() => pick(hex)} title={target === 'primary' ? w('useAsPrimary', { hex: hex.toUpperCase() }) : w('useAsSecondary', { hex: hex.toUpperCase() })}
                          className="group flex items-center gap-1.5 rounded-full border border-gray-700 py-1 ps-1 pe-2.5 hover:border-gray-500" data-testid="logo-colour">
                          <span className="h-6 w-6 rounded-full" style={{ background: hex, boxShadow: 'inset 0 0 0 1px rgba(0,0,0,0.12)' }} aria-hidden />
                          <span className="font-mono text-[11px] text-gray-300" dir="ltr">{hex.toUpperCase()}</span>
                          {used && <span className="text-[10px] text-gray-500">{hex === primaryHex ? w('usedPrimary') : w('usedSecondary')}</span>}
                        </button>
                      );
                    })}
                  </div>)}
            </div>
          )}

          {notes.length > 0 && (
            <div className="rounded-lg border border-gray-800 bg-gray-800 p-3 space-y-1.5" data-testid="brand-colour-notes">
              {notes.map((n) => <p key={n} className="text-xs text-gray-300">{n}</p>)}
            </div>
          )}
        </div>
        <BrandLivePreview primaryHex={primaryHex} secondaryHex={secondaryHex} logo={logo} bizName={bizName} />
      </div>
    </Section>
  );
}

/** A605: the live preview — a small dashboard (menu, a card, a primary button, a chart) and a small POS (header, product
 *  tiles, the pay button), in light or dark, drawn with exactly the shades the apps will use (brandPalette). */
function BrandLivePreview({ primaryHex, secondaryHex, logo, bizName }: { primaryHex: string | null; secondaryHex: string | null; logo: string | null; bizName: string }) {
  const [mode, setMode] = useState<'light' | 'dark'>('light');
  const w = useWords(SETTINGS_BRANDING_WORDS);
  const p = brandPalette(primaryHex), s = brandPalette(secondaryHex);
  if (!p) {
    return (
      <div className="rounded-lg border border-dashed border-gray-700 p-6 text-center text-xs text-gray-500" data-testid="brand-colours-preview">
        {w('choosePrimary')}
      </div>
    );
  }
  const k = p[mode], s2 = s ? s[mode] : null;
  // A609: the secondary's accents, as index.css draws them (data-brand-2): its ring shade on the line under the logo, the
  // active menu marker and the active tab; none chosen → the neutral line and the primary, as before.
  const accent = s2 ? s2.ring : null;
  const S = mode === 'light'   // A609: the light greys and edges index.css now uses
    ? { page: '#f8fafc', card: '#ffffff', edge: '#dbe2ea', ink: '#0f172a', muted: '#4f5d73', soft: '#f1f5f9', neutral: '#94a3b8' }
    : { page: '#030712', card: '#111827', edge: '#1f2937', ink: '#f9fafb', muted: '#9ca3af', soft: '#1f2937', neutral: '#4b5563' };
  const bars = [42, 64, 50, 78, 58, 88, 70];
  const paid = STATUS_SHADES.paid[mode === 'light' ? 3 : 1];
  return (
    <div data-testid="brand-colours-preview">
      <div className="flex items-center justify-between mb-2">
        <p className="text-xs font-medium text-gray-300">{w('livePreview')}</p>
        <div className="inline-flex rounded-md border border-gray-700 p-0.5 text-[11px]" role="radiogroup" aria-label={w('previewMode')}>
          {(['light', 'dark'] as const).map((m) => (
            <button key={m} type="button" role="radio" aria-checked={mode === m} onClick={() => setMode(m)}
              className={`rounded px-2 py-0.5 ${mode === m ? 'bg-gray-700 text-white' : 'text-gray-400 hover:text-gray-200'}`}>{m === 'light' ? w('light') : w('dark')}</button>
          ))}
        </div>
      </div>
      {/* The web dashboard */}
      <div className="rounded-lg overflow-hidden flex" style={{ background: S.page, border: `1px solid ${S.edge}`, minHeight: 168 }} data-testid="preview-dashboard">
        <div className="w-[34%] flex flex-col" style={{ background: k.tint, borderInlineEnd: `1px solid ${S.edge}` }}>
          <div className="h-1" style={{ background: p.base }} aria-hidden data-testid="preview-band" />
          <div className="px-2.5 py-2 flex items-center gap-1.5" style={{ borderBottom: `1px solid ${accent ?? S.edge}` }} data-testid="preview-divider">
            {logo && <img src={logo} alt="" className="h-5 max-w-[28px] object-contain rounded logo-chip-light p-0.5" />}
            <span className="text-[10px] font-bold truncate" style={{ color: S.ink }}>{bizName}</span>
          </div>
          <div className="p-1.5 space-y-0.5 text-[10px]">
            <div className="rounded px-2 py-1 font-medium" style={{ background: k.subtle, color: k.text, boxShadow: `inset 2px 0 0 ${accent ?? k.primary}` }}>{w('pvOverview')}</div>
            {(['pvSales', 'pvProducts', 'pvSettings'] as const).map((n) => <div key={n} className="px-2 py-1" style={{ color: S.muted }}>{w(n)}</div>)}
          </div>
        </div>
        <div className="flex-1 p-2.5 space-y-2 min-w-0">
          <div className="rounded-md p-2" style={{ background: S.card, border: `1px solid ${S.edge}` }}>
            <div className="flex gap-2 mb-1.5 text-[9px]" style={{ borderBottom: `1px solid ${S.edge}` }} data-testid="preview-tabs">
              <span className="pb-0.5 -mb-px font-medium" style={{ color: k.text, borderBottom: `2px solid ${accent ?? k.ring}` }}>{w('pvToday')}</span>
              <span className="pb-0.5" style={{ color: S.muted }}>{w('pvThisWeek')}</span>
            </div>
            <div className="flex items-center justify-between">
              <div>
                <div className="text-[9px]" style={{ color: S.muted }}>{w('pvSalesToday')}</div>
                <div className="text-[13px] font-bold" style={{ color: S.ink }}>{money(48250)}</div>
              </div>
              <span className="rounded-md px-2 py-1 text-[10px] font-semibold" style={{ background: k.primary, color: k.onPrimary }}>{w('pvNewSale')}</span>
            </div>
            <div className="mt-2 flex items-end gap-1 h-12" aria-hidden>
              {bars.map((h, i) => (
                <div key={i} className="flex-1 flex items-end gap-px">
                  <div className="flex-1 rounded-t-sm" style={{ height: `${h}%`, background: k.chart }} />
                  <div className="flex-1 rounded-t-sm" style={{ height: `${Math.round(h * 0.7)}%`, background: s2 ? s2.chart : S.neutral }} />
                </div>
              ))}
            </div>
          </div>
          <div className="text-[10px]" style={{ color: S.muted }}>{w('pvLinkLine', { link: '\u0001' }).split('\u0001').map((piece, i) => (
              <span key={i}>{i > 0 && <span className="underline" style={{ color: k.text }}>{w('pvLink')}</span>}{piece}</span>
            ))}
            <span className="inline-block align-middle ms-1 h-3.5 w-12 rounded" style={{ background: S.card, outline: `2px solid ${k.ring}`, outlineOffset: 1 }} /></div>
        </div>
      </div>
      {/* The POS */}
      <div className="rounded-lg overflow-hidden mt-2" style={{ background: S.page, border: `1px solid ${S.edge}` }} data-testid="preview-pos">
        <div className="h-[3px]" style={{ background: mode === 'dark' ? p.layer : p.base }} aria-hidden />
        <div className="flex">
          <div className="flex-1 p-2.5 min-w-0">
            <div className="flex gap-1 mb-2 text-[10px]">
              <span className="rounded-full px-2 py-0.5 font-medium" style={{ background: k.primary, color: k.onPrimary }}>{w('pvAll')}</span>
              {(['pvDrinks', 'pvSnacks'] as const).map((n) => <span key={n} className="rounded-full px-2 py-0.5" style={{ background: S.soft, color: S.muted }}>{w(n)}</span>)}
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              {([['pvWrap', 550], ['pvSoda', 120], ['pvChips', 200]] as const).map(([n, v], i) => (
                <div key={n} className="rounded-md p-1.5" style={{ background: i === 0 ? k.subtle : S.card, border: `1px solid ${i === 0 ? k.ring : S.edge}` }}>
                  <div className="text-[10px] truncate" style={{ color: S.ink }}>{w(n)}</div>
                  <div className="text-[10px] font-semibold" style={{ color: S.muted }}>{money(v)}</div>
                </div>
              ))}
            </div>
          </div>
          <div className="w-[34%] p-2.5 flex flex-col gap-1.5" style={{ background: S.card, borderInlineStart: `1px solid ${S.edge}` }}>
            <div className="text-[10px]" style={{ color: S.ink }}>{w('pvOrderN', { n: 104 })} <span className="ms-1 rounded px-1 text-[9px] font-semibold" style={{ color: paid, border: `1px solid ${paid}` }}>{w('pvPaid')}</span></div>
            <div className="text-[10px]" style={{ color: k.text }}>{w('pvAddNote')}</div>
            <div className="mt-auto rounded-md py-1.5 text-center text-[11px] font-bold" style={{ background: k.primary, color: k.onPrimary }} data-testid="preview-pay">{w('pvPay', { amount: money(670) })}</div>
          </div>
        </div>
      </div>
      <p className="text-[11px] text-gray-500 mt-2">{w('pvNeutral')}</p>
    </div>
  );
}

// A small, honest mock of the till lock screen (two columns, accent on divider/dot/Enter,
// logo on a white chip, non-removable "powered by SwiftPOS").
function LockPreview({ accent, logo }: { accent: string; logo: string | null }) {
  const btnText = pickButtonText(accent).text;   // the till's choice of black/white on this accent (A319)
  const w = useWords(SETTINGS_BRANDING_WORDS);
  return (
    <div className="rounded-xl overflow-hidden border" style={{ background: LOCK_SURFACE }}>
      <div className="flex" style={{ minHeight: 220 }}>
        <div className="flex-1 p-5 flex flex-col items-center justify-center gap-3">
          <div className="h-16 w-16 rounded-lg bg-white flex items-center justify-center overflow-hidden">
            {logo ? <img src={logo} alt="" className="max-h-full max-w-full object-contain" /> : <span className="text-[10px] text-gray-400">SP</span>}
          </div>
          <div className="text-gray-200 text-sm font-medium">{w('pvYourBusiness')}</div>
          <div className="text-gray-500 text-xs">{w('pvMainBranch')}</div>
        </div>
        <div className="w-px" style={{ background: accent }} />
        <div className="flex-1 p-5 flex flex-col items-center justify-center gap-3">
          <div className="flex gap-2">
            {[0, 1, 2, 3].map((i) => (
              <span key={i} className="h-2.5 w-2.5 rounded-full" style={{ background: i === 0 ? accent : '#334155' }} />
            ))}
          </div>
          <div className="grid grid-cols-3 gap-1.5">
            {['1','2','3','4','5','6','7','8','9'].map((d) => (
              <span key={d} className="h-8 w-8 rounded-md bg-[#1e293b] text-gray-300 text-sm flex items-center justify-center">{d}</span>
            ))}
          </div>
          <button className="w-full rounded-md py-1.5 text-sm font-semibold" style={{ background: accent, color: btnText }}>{w('pvEnter')}</button>
        </div>
      </div>
      <div className="text-[10px] text-gray-500 px-3 pb-2">{w('pvPoweredBy')}</div>
    </div>
  );
}

/** A327: a small, honest mock of the till with the theme applied — the same rules the till uses (themes.ts via
 *  A326's themeVars): action = the theme's 500/400; brand strip + sidebar tint = the brand colour when it can be seen,
 *  otherwise the theme's own tint and no strip; status and money stay green. */
function TillPreview({ theme, brandHex, primaryHex = null, secondaryHex = null }: { theme: Theme; brandHex: string | null; primaryHex?: string | null; secondaryHex?: string | null }) {
  // A597 / A605: a primary brand colour replaces the theme's shades — the POS's dark-screen palette (renderer/lib/themeVars.ts
  // brandColourVars): the key action with its one readable label, the text shade, the faint sidebar tint. One-colour strip.
  const p = brandPalette(primaryHex);
  const k = p ? { fillDark: p.dark.primary, onFillDark: p.dark.onPrimary, textDark: p.dark.text, tint: p.tint } : themeTokens(theme);
  const accent = resolveBrandLayer(brandHex);
  const brand = accent ?? (p ? { brand: p.layer, tint: p.tint } : null);
  void secondaryHex;   // the secondary is for accents and charts, not the POS strip (A605)
  const strip = brand ? brand.brand : null;
  const w = useWords(SETTINGS_BRANDING_WORDS);
  return (
    <div className="rounded-xl overflow-hidden border relative" style={{ background: '#030712' }} data-testid="till-preview">
      {strip && <div className="absolute inset-x-0 top-0 h-[3px]" style={{ background: strip }} aria-hidden data-testid="brand-strip" />}
      <div className="flex" style={{ minHeight: 170 }}>
        <div className="w-10 flex flex-col items-center gap-2 pt-4" style={{ background: brand ? brand.tint : k.tint }}>
          {[0, 1, 2].map((i) => <span key={i} className="h-5 w-5 rounded" style={{ background: i === 0 ? k.fillDark : '#1f2937' }} />)}
        </div>
        <div className="flex-1 p-3">
          <div className="flex gap-1.5 mb-2">
            <span className="px-2 py-0.5 rounded-full text-[11px] font-medium" style={{ background: k.fillDark, color: k.onFillDark }}>{w('pvAll')}</span>
            <span className="px-2 py-0.5 rounded-full text-[11px] bg-[#1f2937] text-gray-300">{w('pvBurgers')}</span>
            <span className="px-2 py-0.5 rounded-full text-[11px] bg-[#1f2937] text-gray-300">{w('pvDrinks')}</span>
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            {([['pvWrap', '550'], ['pvSoda', '120']] as const).map(([n, p], i) => (
              <div key={n} className="rounded-md p-2 bg-[#111827]" style={{ border: `1px solid ${i === 0 ? k.fillDark : '#1f2937'}` }}>
                <div className="text-[11px] text-gray-100">{w(n)}</div>
                <div className="text-[11px] font-semibold" style={{ color: '#4ade80' }}>{money(p)}</div>
              </div>
            ))}
          </div>
        </div>
        <div className="w-32 p-3 bg-[#111827] flex flex-col gap-1.5">
          <div className="text-[11px] text-gray-100">{w('pvOrder')} <span className="text-[10px] font-semibold px-1 rounded" style={{ color: '#4ade80', background: 'rgba(34,197,94,.14)' }}>{w('pvPaid')}</span></div>
          <div className="text-[10px]" style={{ color: k.textDark }}>{w('pvAddNote')}</div>
          <div className="mt-auto rounded-md text-center text-[11px] font-bold py-1.5" data-testid="charge" style={{ background: k.fillDark, color: k.onFillDark }}>{w('pvCharge', { amount: money(670) })}</div>
        </div>
      </div>
    </div>
  );
}

/** A313: a paper-coloured strip showing the mono raster above the name, as the printer will lay it out. */
function ReceiptPreview({ raster, name, canvasRef }: { raster: MonoRaster | null; name: string; canvasRef: React.RefObject<HTMLCanvasElement | null> }) {
  useEffect(() => {
    const c = canvasRef.current;
    if (!c) return;
    if (raster) paintRaster(raster, c); else { c.width = 1; c.height = 1; }
  }, [raster, canvasRef]);
  const w = useWords(SETTINGS_BRANDING_WORDS);
  return (
    <div className="bg-white border rounded-lg p-3 w-[280px] font-mono text-[11px] text-gray-900" style={{ boxShadow: 'inset 0 0 0 1px #eee' }}>
      {raster
        ? <canvas ref={canvasRef} className="block mx-auto max-w-full" style={{ imageRendering: 'pixelated', width: Math.min(raster.width, 240) }} />
        : <div className="text-center text-gray-300">{w('pvNoLogo')}</div>}
      <div className="text-center font-bold mt-1">{name.toUpperCase()}</div>
      <div className="text-center text-gray-500">------------------------</div>
      <div className="text-gray-500">{RECEIPT_SAMPLE.columns}</div>
      <div className="text-gray-400">...</div>
    </div>
  );
}
