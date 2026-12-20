import { useState } from 'react';
import { useWords } from '@zaptill/ui/i18n';   // multilingual (phase 2b)
import { DIALOG_WORDS } from '@zaptill/core/words/dialogs';
import type { Say } from '@zaptill/core/words/define';
import type { HeldOrder } from '../lib/heldOrders';

// Held orders ("tabs") — recall a parked order back into the cart, or discard
// one that walked out. Local-only state until the order is actually charged.

interface Props {
  orders: HeldOrder[];
  currency: string;
  cartHasItems: boolean;
  onRecall: (id: string) => void;
  onDelete: (id: string) => void;
  onClose: () => void;
}

function timeAgo(iso: string, w: Say<typeof DIALOG_WORDS.en>) {
  const mins = Math.floor((Date.now() - new Date(iso).getTime()) / 60000);
  if (isNaN(mins) || mins < 1) return w('justNow');
  if (mins < 60) return w('minutesAgo', { count: mins });
  return w('hoursMinutesAgo', { h: Math.floor(mins / 60), m: mins % 60 });
}

export default function HeldOrdersModal({ orders, currency, cartHasItems, onRecall, onDelete, onClose }: Props) {
  const w = useWords(DIALOG_WORDS);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);

  return (
    <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 px-4 animate-fade-in">
      <div className="bg-gray-900 border border-gray-800 rounded-2xl w-full max-w-md p-6 space-y-4 max-h-[92vh] overflow-y-auto animate-pop-in">
        <div className="flex items-center justify-between">
          <h2 className="text-white font-semibold text-lg">{w('heldOrders')}</h2>
          <button onClick={onClose} className="text-gray-300 hover:text-white transition-colors">✕</button>
        </div>

        {cartHasItems && (
          <p className="text-xs text-amber-400 bg-amber-400/10 rounded-lg px-3 py-2">
            {w('holdOrClearFirst')}
          </p>
        )}

        {orders.length === 0 ? (
          <p className="text-sm text-gray-400 text-center py-10">{w('noHeld')}</p>
        ) : (
          <div className="space-y-2">
            {orders.map(o => {
              const total = o.cart.reduce((s, i) => s + i.lineTotal, 0);
              const items = o.cart.reduce((s, i) => s + i.quantity, 0);
              const unsent = o.cart.filter(i => !i.kotSent).length;
              return (
                <div key={o.id} className="bg-gray-800/40 border border-gray-800 rounded-xl px-4 py-3 flex items-center gap-3">
                  <div className="flex-1 min-w-0">
                    <p className="text-white text-sm font-medium truncate">{o.label}</p>
                    <p className="text-gray-300 text-xs">
                      {o.orderNumber} · {w('itemsN', { count: items })} · {timeAgo(o.heldAt, w)}
                      {unsent > 0 && <span className="text-amber-400">{w('notSentN', { count: unsent })}</span>}
                    </p>
                  </div>
                  <span className="text-green-400 text-sm font-semibold flex-shrink-0">
                    {currency} {total.toLocaleString()}
                  </span>
                  <div className="flex gap-1.5 flex-shrink-0">
                    <button
                      onClick={() => onRecall(o.id)}
                      disabled={cartHasItems}
                      className="bg-action-500 hover:bg-action-400 disabled:opacity-40 disabled:cursor-not-allowed text-gray-950 text-xs font-bold rounded-lg px-3 py-1.5 transition-colors"
                    >
                      {w('recall')}
                    </button>
                    {confirmDelete === o.id ? (
                      <button
                        onClick={() => { onDelete(o.id); setConfirmDelete(null); }}
                        className="bg-red-500 hover:bg-red-400 text-white text-xs font-bold rounded-lg px-3 py-1.5 transition-colors"
                      >
                        {w('sure')}
                      </button>
                    ) : (
                      <button
                        onClick={() => setConfirmDelete(o.id)}
                        className="text-gray-400 hover:text-red-400 text-xs rounded-lg px-2 py-1.5 transition-colors"
                        title={w('discardTitle')}
                      >
                        ✕
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
