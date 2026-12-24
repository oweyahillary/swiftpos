/**
 * PumpMonitorPhone — the petrol pump monitor, reflowed for the owner / manager phone Home. The desktop Overview shows the
 * pumps as a wide 10-column table (OverviewPage); on a phone that table scrolls sideways and reads badly, so here each pump
 * is its own stacked card: name + status, grade and price, a tank-level bar with the remaining litres (LOW when it is low),
 * and today's sold / revenue / transactions. Pure presentation of the pump-monitor data OverviewPage already loads
 * (/api/reports/pump-monitor) — one data path, one design (pos-one-design). Rendered via OverviewPhone's livePanel slot.
 */
import { money, litres } from '../../lib/format';
import { useWords } from '@zaptill/ui/i18n';
import { DAILY_OVERVIEW_WORDS } from '@zaptill/core/words/office/daily/overview';

interface Pump {
  pump_id: string;
  pump_name: string;
  product_name?: string | null;
  price_per_litre?: number | null;
  opening_litres?: number | null;
  sold_litres?: number | null;
  remaining_litres?: number | null;
  capacity_litres?: number | null;
  is_low?: boolean;
  revenue_today?: number | null;
  transactions_today?: number | null;
  pump_status?: string | null;
}
interface PumpMonitor {
  totals?: { total_revenue_today?: number | null; total_litres_today?: number | null; total_transactions?: number | null };
  pumps?: Pump[];
}

const STATUS: Record<string, string> = {
  dispensing: 'bg-blue-500/15 text-blue-400',
  idle:       'bg-green-500/15 text-green-400',
  error:      'bg-red-500/15 text-red-400',
};

export default function PumpMonitorPhone({ pumpMonitor, currency }: { pumpMonitor: PumpMonitor; currency: string }) {
  const w = useWords(DAILY_OVERVIEW_WORDS);
  // The pump's status is the cloud's value; its word is shown (an unknown one as it came).
  const statusWord = (s: string) => (s === 'dispensing' || s === 'idle' || s === 'error' ? w(`pump_${s}`) : s);
  const totals = pumpMonitor.totals ?? {};
  const pumps = pumpMonitor.pumps ?? [];

  return (
    <div className="rounded-2xl overflow-hidden bg-gray-900 border border-gray-800">
      {/* Header + totals */}
      <div className="px-4 py-3 border-b border-gray-800">
        <p className="flex items-center gap-2 text-[13px] font-bold text-gray-400">
          <span className="w-1.5 h-1.5 rounded-full bg-green-400 animate-pulse" /> {w('pumpMonitor')}
        </p>
        <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-[12.5px] font-semibold text-gray-500 tabular-nums">
          <span className="text-green-400">{money(totals.total_revenue_today ?? 0, currency)}</span>
          <span dir="ltr">{w('litresSold', { litres: litres(totals.total_litres_today, 1) })}</span>
          <span>{w('fillsN', { count: totals.total_transactions ?? 0 })}</span>
        </div>
      </div>

      {pumps.length === 0 ? (
        <p className="px-4 py-5 text-sm text-gray-600">{w('noPumpsYet')}</p>
      ) : pumps.map((pp) => {
        const pct = pp.capacity_litres && pp.remaining_litres != null
          ? Math.min(100, Math.round((pp.remaining_litres / pp.capacity_litres) * 100)) : null;
        const low = !!pp.is_low;
        const barColour = low ? 'bg-red-500' : (pct ?? 100) < 50 ? 'bg-amber-400' : 'bg-green-500';
        const remainColour = low ? 'text-red-400' : (pct ?? 100) < 50 ? 'text-amber-400' : 'text-green-400';
        return (
          <div key={pp.pump_id} className={`px-4 py-3.5 border-b border-gray-800 last:border-b-0 ${low ? 'bg-red-500/5' : ''}`}>
            <div className="flex items-center justify-between gap-2">
              <span className="font-bold text-white truncate">{pp.pump_name}</span>
              <span className={`text-[11px] font-semibold px-2 py-0.5 rounded-full flex-shrink-0 ${STATUS[pp.pump_status ?? 'idle'] ?? 'bg-gray-700 text-gray-400'}`}>
                {statusWord(pp.pump_status ?? 'idle')}
              </span>
            </div>
            <p className="mt-0.5 text-[13px] text-gray-500">
              {pp.product_name ?? '—'}{pp.price_per_litre ? ` · ${w('perLitre', { price: money(pp.price_per_litre, currency) })}` : ''}
            </p>

            {/* Tank level */}
            <div className="mt-2.5">
              <div className="flex items-center justify-between text-[12.5px] mb-1">
                <span className="text-gray-500 font-medium">{w('remaining')}</span>
                <span className={`font-bold tabular-nums ${remainColour}`}>
                  {litres(pp.remaining_litres, 1, '—')}
                  {low && <span className="ms-1.5 text-[10px] bg-red-500/20 text-red-400 px-1.5 py-0.5 rounded-full align-middle">{w('low')}</span>}
                </span>
              </div>
              {pct != null && (
                <div className="h-1.5 bg-gray-800 rounded-full overflow-hidden">
                  <div className={`h-full rounded-full ${barColour}`} style={{ width: `${pct}%` }} />
                </div>
              )}
            </div>

            {/* Today */}
            <div className="mt-2.5 flex flex-wrap gap-x-4 gap-y-0.5 text-[12.5px] text-gray-500 tabular-nums">
              <span>{w('sold')} <span className="font-semibold text-amber-400">{litres(pp.sold_litres, 1, '—')}</span></span>
              <span>{w('revenue')} <span className="font-semibold text-green-400">{money(pp.revenue_today ?? 0, currency)}</span></span>
              <span><span className="font-semibold text-gray-300">{pp.transactions_today ?? 0}</span> {w('fills')}</span>
            </div>
          </div>
        );
      })}
    </div>
  );
}
