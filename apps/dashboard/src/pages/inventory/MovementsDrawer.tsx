import { useEffect, useState } from 'react';
import { api } from '../../lib/api';
import { dateTime } from '../../lib/format';
import Pager, { usePageSize } from '../../components/Pager';   // A475
import { paginate } from '@zaptill/core/paginate';
import { useWords } from '@zaptill/ui/i18n';   // multilingual phase 4
import { CATALOGUE_INVENTORY_WORDS } from '@zaptill/core/words/office/catalogue/inventory';

interface Movement {
  id: string;
  movement_type: 'sale' | 'restock' | 'write_off' | 'correction';
  quantity_change: number;
  quantity_after: number | null;   // A494: null while the item is being counted (blind count)
  notes: string | null;
  created_at: string;
}

interface Props {
  product: { id: string; name: string };
  branchId: string;
  onClose: () => void;
}

// label = a CATALOGUE_INVENTORY_WORDS key (the stored movement type stays English)
const TYPE_CONFIG: Record<string, { label: 'sale' | 'restock' | 'writeOff' | 'correction'; color: string; sign: string }> = {
  sale:       { label: 'sale',       color: 'text-red-400',   sign: '' },
  restock:    { label: 'restock',    color: 'text-green-400', sign: '+' },
  write_off:  { label: 'writeOff',   color: 'text-amber-400', sign: '' },
  correction: { label: 'correction', color: 'text-blue-400',  sign: '' },
};

export default function MovementsDrawer({ product, branchId, onClose }: Props) {
  const w = useWords(CATALOGUE_INVENTORY_WORDS);
  const [movements, setMovements] = useState<Movement[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api.get<Movement[]>(`/api/inventory/movements?product_id=${product.id}&branch_id=${branchId}&limit=100`)
      .then(data => { setMovements(data ?? []); setLoading(false); })
      .catch(() => setLoading(false));
  }, [product.id]);
  // A475: the last 100 movements in pages (25 / 50 / 100, remembered in this browser); another product → page 1.
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = usePageSize('swiftpos.pageSize.stockMovements');
  useEffect(() => { setPage(1); }, [product.id]);
  const paged = paginate(movements, page, pageSize);
  useEffect(() => { if (paged.page !== page) setPage(paged.page); }, [paged.page, page]);

  return (
    <>
      <div className="fixed inset-0 bg-black/50 z-40" onClick={onClose} />
      <div className="fixed end-0 top-0 h-full w-full max-w-md bg-gray-950 border-s border-gray-800 z-50 flex flex-col">

        <div className="px-6 py-5 border-b border-gray-800 flex items-start justify-between">
          <div>
            <h2 className="text-white font-semibold text-lg">{w('stockHistory')}</h2>
            <p className="text-gray-500 text-sm mt-0.5 truncate max-w-xs">{product.name}</p>
          </div>
          <button onClick={onClose} className="text-gray-500 hover:text-white transition-colors mt-1">✕</button>
        </div>

        <div className="flex-1 overflow-y-auto">
          {loading ? (
            <div className="flex justify-center py-16">
              <div className="w-6 h-6 border-2 border-swift border-t-transparent rounded-full animate-spin" />
            </div>
          ) : movements.length === 0 ? (
            <div className="text-center py-16 text-gray-600 text-sm">{w('noMovements')}</div>
          ) : (
            <div className="divide-y divide-gray-800">
              {paged.items.map(m => {
                const cfg = TYPE_CONFIG[m.movement_type];
                const label = cfg ? w(cfg.label) : m.movement_type;
                const isPositive = m.quantity_change > 0;
                return (
                  <div key={m.id} className="px-6 py-4 flex items-start justify-between gap-4">
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <span className={`text-xs font-medium px-2 py-0.5 rounded-full ${
                          m.movement_type === 'sale'       ? 'bg-red-500/10 text-red-400' :
                          m.movement_type === 'restock'    ? 'bg-green-500/10 text-green-400' :
                          m.movement_type === 'write_off'  ? 'bg-amber-500/10 text-amber-400' :
                                                             'bg-blue-500/10 text-blue-400'
                        }`}>{label}</span>
                      </div>
                      {m.notes && <p className="text-gray-500 text-xs mt-1 truncate">{m.notes}</p>}
                      <p className="text-gray-600 text-xs mt-1">{dateTime(m.created_at)}</p>
                    </div>
                    <div className="text-end flex-shrink-0" dir="ltr">
                      <p className={`font-semibold text-sm ${isPositive ? 'text-green-400' : 'text-red-400'}`}>
                        {isPositive ? '+' : ''}{m.quantity_change}
                      </p>
                      {m.quantity_after !== null && <p className="text-gray-500 text-xs mt-0.5">{w('nLeft', { count: m.quantity_after })}</p>}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
        {!loading && movements.length > 0 && (
          <Pager paged={paged} noun="movements" onPage={setPage} onSize={n => { setPageSize(n); setPage(1); }} />
        )}
      </div>
    </>
  );
}
