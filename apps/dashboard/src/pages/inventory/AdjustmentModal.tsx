import { useState } from 'react';
import { api } from '../../lib/api';
import { useWords } from '@zaptill/ui/i18n';   // multilingual phase 4
import { OFFICE_COMMON_WORDS } from '@zaptill/core/words/office/common';
import { CATALOGUE_INVENTORY_WORDS } from '@zaptill/core/words/office/catalogue/inventory';

type AdjustType = 'restock' | 'write_off' | 'correction';

interface Props {
  product: {
    id: string;
    name: string;
    currentQty: number;
  };
  branchId: string;
  currency: string;
  onClose: () => void;
  onSaved: () => void;
}

// label / description = CATALOGUE_INVENTORY_WORDS keys (the type sent stays the English value)
const TYPES = [
  { value: 'restock',    label: 'restock',    description: 'restockHelp', color: 'green' },
  { value: 'write_off',  label: 'writeOff',   description: 'writeOffHelp', color: 'red' },
  { value: 'correction', label: 'correction', description: 'correctionHelp', color: 'blue' },
] as const satisfies readonly { value: AdjustType; label: string; description: string; color: string }[];

export default function AdjustmentModal({ product, branchId, currency: _currency, onClose, onSaved }: Props) {
  const w = useWords(CATALOGUE_INVENTORY_WORDS);
  const c = useWords(OFFICE_COMMON_WORDS);
  const [type, setType] = useState<AdjustType>('restock');
  const [quantity, setQuantity] = useState('');
  const [notes, setNotes] = useState('');
  // A413: a delivery's expiry date and the supplier's batch / lot number (both optional) — the item's batch on Stock › Expiry.
  const [expiry, setExpiry] = useState('');
  const [batchNo, setBatchNo] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const qty = parseInt(quantity) || 0;

  const preview = () => {
    if (!qty) return null;
    if (type === 'correction') return qty;
    if (type === 'restock') return product.currentQty + qty;
    if (type === 'write_off') return Math.max(0, product.currentQty - qty);
    return null;
  };

  const handleSave = async () => {
    if (!qty || qty <= 0) { setError(w('enterValidQty')); return; }
    setSaving(true);
    setError('');

    try {
      const out = await api.post<{ batch_warning?: string }>('/api/inventory/adjust', {
        product_id: product.id,
        branch_id: branchId,
        type,
        quantity: qty,
        notes: notes.trim() || null,
        ...(type === 'restock' ? { expiry_date: expiry || null, batch_no: batchNo.trim() || null } : {}),
      });
      if (out?.batch_warning) window.alert(out.batch_warning);
      onSaved();
    } catch (err: any) {
      setError(err.message);
      setSaving(false);
    }
  };

  const newQty = preview();

  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 px-4 py-6 overflow-y-auto">
      <div className="bg-gray-900 border border-gray-800 rounded-2xl p-6 w-full max-w-md space-y-5 max-h-[90vh] overflow-y-auto my-auto">

        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-white font-semibold text-lg">{w('adjustStock')}</h2>
            <p className="text-gray-500 text-sm mt-0.5 truncate max-w-xs">{product.name}</p>
          </div>
          <button onClick={onClose} className="text-gray-500 hover:text-white transition-colors">✕</button>
        </div>

        {/* Current stock */}
        <div className="bg-gray-800 rounded-xl px-4 py-3 flex items-center justify-between">
          <span className="text-gray-400 text-sm">{w('currentStock')}</span>
          <span className="text-white font-bold text-xl">{w('nUnits', { count: product.currentQty })}</span>
        </div>

        {/* Type selector */}
        <div className="space-y-2">
          {TYPES.map(t => (
            <button
              key={t.value}
              onClick={() => setType(t.value)}
              className={`w-full text-start px-4 py-3 rounded-xl border transition-colors ${
                type === t.value
                  ? t.color === 'green'
                    ? 'border-green-500 bg-green-500/10'
                    : t.color === 'red'
                    ? 'border-red-500 bg-red-500/10'
                    : 'border-blue-500 bg-blue-500/10'
                  : 'border-gray-700 bg-gray-800 hover:border-gray-600'
              }`}
            >
              <p className={`text-sm font-medium ${
                type === t.value
                  ? t.color === 'green' ? 'text-green-400' : t.color === 'red' ? 'text-red-400' : 'text-blue-400'
                  : 'text-gray-300'
              }`}>{w(t.label)}</p>
              <p className="text-gray-500 text-xs mt-0.5">{w(t.description)}</p>
            </button>
          ))}
        </div>

        {/* Quantity */}
        <div>
          <label className="block text-sm text-gray-400 mb-1.5">
            {type === 'correction' ? w('newStockCount') : c('quantity')}
          </label>
          <input
            type="number"
            min="1"
            value={quantity}
            onChange={e => setQuantity(e.target.value)}
            placeholder={type === 'correction' ? w('currentN', { count: product.currentQty }) : w('enterQty')}
            autoFocus
            className="w-full bg-gray-800 border border-gray-700 rounded-lg px-4 py-2.5 text-white placeholder-gray-600 focus:outline-none focus:border-swift transition-colors text-lg font-semibold"
          />
        </div>

        {/* Preview */}
        {newQty !== null && (
          <div className="bg-gray-800 rounded-xl px-4 py-3 flex items-center justify-between">
            <span className="text-gray-400 text-sm">{w('stockAfter')}</span>
            <div className="flex items-center gap-2" dir="ltr">
              <span className="text-gray-500 text-sm line-through">{product.currentQty}</span>
              <span className="text-white font-bold text-lg">→ {newQty}</span>
            </div>
          </div>
        )}

        {/* A413: expiry date and batch number of a delivery */}
        {type === 'restock' && (
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-sm text-gray-400 mb-1.5">{w('expiryDate')} <span className="text-gray-600">({c('optional')})</span></label>
              <input type="date" value={expiry} onChange={e => setExpiry(e.target.value)}
                className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2.5 text-white focus:outline-none focus:border-swift transition-colors" />
            </div>
            <div>
              <label className="block text-sm text-gray-400 mb-1.5">{w('batchNo')} <span className="text-gray-600">({c('optional')})</span></label>
              <input value={batchNo} onChange={e => setBatchNo(e.target.value)} maxLength={60} placeholder={w('egLot')}
                className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2.5 text-white placeholder-gray-600 focus:outline-none focus:border-swift transition-colors" />
            </div>
          </div>
        )}

        {/* Notes */}
        <div>
          <label className="block text-sm text-gray-400 mb-1.5">{w('reason')} <span className="text-gray-600">({c('optional')})</span></label>
          <input
            type="text"
            value={notes}
            onChange={e => setNotes(e.target.value)}
            placeholder={w('egReason')}
            className="w-full bg-gray-800 border border-gray-700 rounded-lg px-4 py-2.5 text-white placeholder-gray-600 focus:outline-none focus:border-swift transition-colors"
          />
        </div>

        {error && <p className="text-red-400 text-sm">{error}</p>}

        <div className="flex gap-3">
          <button onClick={onClose} className="flex-1 bg-gray-800 hover:bg-gray-700 text-gray-300 rounded-lg py-2.5 text-sm transition-colors">
            {c('cancel')}
          </button>
          <button
            onClick={handleSave}
            disabled={saving || !qty || qty <= 0}
            className="flex-1 bg-swift hover:bg-swift-light disabled:opacity-40 text-gray-950 font-semibold rounded-lg py-2.5 text-sm transition-colors"
          >
            {saving ? c('saving') : w('saveAdjustment')}
          </button>
        </div>
      </div>
    </div>
  );
}
