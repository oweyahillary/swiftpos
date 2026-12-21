/**
 * Settings › Branding › Your name (owner, 2026-12-21). While ZapTill has switched Languages on and set a second language:
 *
 *   - the business's name in that language, typed as on the client's logo ("اليمن للمندي")
 *   - the order the names show in — "{language} above English" (the default), "English above {language}", "English only",
 *     "{language} only", "Logo only". ONE order for every screen and the printed receipt ("They should share the name
 *     order"); languages.ts businessNameLines decides each place, so the preview here is what the POS shows.
 *
 * Saved through the business settings (settings.business); the cloud refuses both while the Languages switch is off.
 */
import { useEffect, useState } from 'react';
import { useI18n } from '@zaptill/ui/i18n';
import {
  SECOND_LANGUAGE_KEY, BUSINESS_NAME_SECOND_KEY, BUSINESS_NAME_ORDER_KEY, BUSINESS_NAME_SECOND_MAX, BUSINESS_NAME_ORDERS,
  MULTILINGUAL_FEATURE, businessNameSecondSettingValue, businessNameOrderOf, businessNameLines, secondLanguageOf,
  type BusinessNameOrder,
} from '@zaptill/core/languages';
import type { MessageKey } from '@zaptill/core/messages/index';
import { api } from '../../lib/api';
import { LANGUAGES_CHANGED_EVENT } from '../../context/LanguageProviders';

const ORDER_LABEL: Record<BusinessNameOrder, MessageKey> = {
  second_first: 'lang.names.order.second_first', english_first: 'lang.names.order.english_first',
  english_only: 'lang.names.order.english_only', second_only: 'lang.names.order.second_only',
  logo_only: 'lang.names.order.logo_only',
};

export default function BusinessNamesSection({ logoSrc, bizName }: {
  /** The logo as the Branding page shows it now (null = none). */
  logoSrc: string | null;
  /** The business's name (English). */
  bizName: string;
}) {
  const { t } = useI18n();
  const [ready, setReady] = useState(false);
  const [second, setSecond] = useState<string | null>(null);
  const [savedName, setSavedName] = useState('');
  const [nameDraft, setNameDraft] = useState('');
  const [order, setOrder] = useState<BusinessNameOrder>('second_first');
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    let live = true;
    Promise.all([
      api.get<Record<string, boolean>>('/api/flags'),
      api.get<Array<{ key: string; value: string }>>('/api/business/settings'),
    ]).then(([flags, rows]) => {
      if (!live) return;
      const map: Record<string, string> = {};
      for (const r of rows ?? []) map[r.key] = r.value;
      const on = flags?.[MULTILINGUAL_FEATURE] === true;
      setSecond(on ? secondLanguageOf(map[SECOND_LANGUAGE_KEY]) : null);
      const name = businessNameSecondSettingValue(map[BUSINESS_NAME_SECOND_KEY]) ?? '';
      setSavedName(name); setNameDraft(name);
      setOrder(businessNameOrderOf(map[BUSINESS_NAME_ORDER_KEY]));
      setReady(true);
    }).catch(() => { if (live) setReady(true); });
    return () => { live = false; };
  }, []);

  if (!ready || !second) return null;

  const language = t(`lang.name.${second}` as MessageKey);

  async function save(key: string, value: string): Promise<boolean> {
    try {
      await api.post('/api/business/settings', { key, value });
      window.dispatchEvent(new Event(LANGUAGES_CHANGED_EVENT));
      setStatus({ ok: true, text: t('lang.settings.saved') });
      return true;
    } catch (e) {
      setStatus({ ok: false, text: e instanceof Error ? e.message : 'Could not save' });
      return false;
    }
  }

  const shown = businessNameSecondSettingValue(nameDraft) || null;
  const preview = businessNameLines({ order, english: bizName, second, shown, hasLogo: !!logoSrc });
  const needsName = !shown && order !== 'english_only' && order !== 'logo_only';

  return (
    <section className="rounded-xl border border-gray-800 bg-gray-900 p-4 sm:p-5" data-testid="business-names-section">
      <h3 className="text-sm font-semibold text-white">{t('lang.names.title')}</h3>
      <p className="text-xs text-gray-500 mt-0.5 mb-4">{t('lang.names.explain')}</p>

      <div className="grid md:grid-cols-2 gap-6">
        <div className="space-y-5">
          <div>
            <label className="text-white text-sm" htmlFor="business-name-second">{t('lang.settings.businessName', { language })}</label>
            <p className="text-gray-500 text-xs mt-0.5 mb-2">{t('lang.settings.businessNameNote')}</p>
            <input id="business-name-second" data-testid="business-name-second" dir="auto" lang={second}
              className="w-full bg-gray-950 border border-gray-800 rounded-lg px-3 py-2 text-white text-base"
              maxLength={BUSINESS_NAME_SECOND_MAX} value={nameDraft}
              onChange={(e) => setNameDraft(e.target.value)}
              onBlur={async () => {
                const v = businessNameSecondSettingValue(nameDraft) ?? '';
                if (v === savedName) { setNameDraft(v); return; }
                if (await save(BUSINESS_NAME_SECOND_KEY, v)) { setSavedName(v); setNameDraft(v); }
              }} />
          </div>

          <div>
            <label className="text-white text-sm" htmlFor="business-name-order">{t('lang.names.order')}</label>
            <select id="business-name-order" data-testid="business-name-order"
              className="mt-2 w-full bg-gray-950 border border-gray-800 rounded-lg px-3 py-2 text-white text-sm"
              value={order}
              onChange={async (e) => {
                const next = businessNameOrderOf(e.target.value);
                const before = order;
                setOrder(next);
                if (!(await save(BUSINESS_NAME_ORDER_KEY, next))) setOrder(before);
              }}>
              {BUSINESS_NAME_ORDERS.map((o) => <option key={o} value={o}>{t(ORDER_LABEL[o], { language })}</option>)}
            </select>
            {order === 'logo_only' && <p className="text-xs text-gray-500 mt-2">{t('lang.names.logoOnlyNote')}</p>}
            {needsName && <p className="text-xs text-amber-400/80 mt-2" data-testid="business-name-needs">{t('lang.names.needsName', { language })}</p>}
          </div>
          {status && <p className={`text-xs ${status.ok ? 'text-gray-400' : 'text-red-400'}`} role="status">{status.text}</p>}
        </div>

        {/* What the POS sign-in shows: the logo, then the names in this order. */}
        <div>
          <span className="text-xs text-gray-500">{t('lang.names.preview')}</span>
          <div className="mt-2 rounded-xl bg-[#0b1220] border border-gray-800 p-5 flex flex-col items-center text-center" data-testid="business-names-preview">
            {logoSrc && (
              <span className="inline-flex items-center justify-center bg-white rounded-xl" style={{ padding: '6px 8px' }}>
                <img src={logoSrc} alt="" style={{ maxHeight: 72, maxWidth: 140, objectFit: 'contain', display: 'block' }} />
              </span>
            )}
            {preview.map((n, i) => (
              <div key={n.english ? 'en' : 'second'} dir={n.dir} lang={n.lang}
                className={`text-lg font-bold text-white ${i === 0 ? (logoSrc ? 'mt-3' : '') : 'mt-0.5'}`}>{n.text}</div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
