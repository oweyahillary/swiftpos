import { useEffect, useState } from 'react';
import { posApi } from '../lib/posApi';
import { computeUnitPrice, computeLineTotal } from '../lib/cart';
import { useItemName, useWords } from '@zaptill/ui/i18n';   // multilingual
import { SALE_WORDS } from '@zaptill/core/words/sale';

interface Props {
  product: any;
  currency: string;
  onConfirm: (selectedVariants: any[], selectedModifiers: any[], unitPrice: number, lineTotal: number) => void;
  onClose: () => void;
}

export default function VariantModal({ product, currency, onConfirm, onClose }: Props) {
  const [variantGroups, setVariantGroups] = useState<any[]>([]);
  const [modifierGroups, setModifierGroups] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedVariants, setSelectedVariants] = useState<Record<string, any>>({});
  const [selectedModifiers, setSelectedModifiers] = useState<Record<string, any>>({});
  const [error, setError] = useState('');
  const w = useWords(SALE_WORDS);
  const nameOf = useItemName();   // multilingual phase 3: sizes and add-ons in the second language

  useEffect(() => {
    const fetches: Promise<any>[] = [
      product.has_variants ? posApi.pos.getVariants(product.id) : Promise.resolve([]),
      product.has_modifiers ? posApi.pos.getModifiers(product.id) : Promise.resolve([]),
    ];
    Promise.all(fetches).then(([vGroups, mGroups]) => {
      setVariantGroups(vGroups ?? []);
      setModifierGroups(mGroups ?? []);
      setLoading(false);
    });
  }, [product.id]);

  const selectVariant = (group: any, optionId: string) => {
    const option = group.variant_options.find((o: any) => o.id === optionId);
    if (!option) return;
    setSelectedVariants(prev => ({
      ...prev,
      [group.id]: { groupId: group.id, groupName: group.name, optionId: option.id, optionName: option.name, optionNameSecond: option.name_second ?? null, priceAdjustment: option.price_adjustment },
    }));
  };

  const toggleModifier = (group: any, optionId: string) => {
    const option = group.modifier_options.find((o: any) => o.id === optionId);
    if (!option) return;
    const key = `${group.id}__${optionId}`;
    setSelectedModifiers(prev => {
      if (prev[key]) { const next = { ...prev }; delete next[key]; return next; }
      return { ...prev, [key]: { groupId: group.id, groupName: group.name, optionId: option.id, optionName: option.name, optionNameSecond: option.name_second ?? null, price: option.price } };
    });
  };

  const handleConfirm = () => {
    setError('');
    for (const group of variantGroups) {
      if (group.required && !selectedVariants[group.id]) { setError(w('pickOne', { group: nameOf(group) })); return; }
    }
    for (const group of modifierGroups) {
      if (group.min_select > 0) {
        const selected = Object.values(selectedModifiers).filter((m: any) => m.groupId === group.id).length;
        if (selected < group.min_select) { setError(w('pickAtLeast', { count: group.min_select, group: nameOf(group) })); return; }
      }
    }
    const variantList = Object.values(selectedVariants);
    const modifierList = Object.values(selectedModifiers);
    const unitPrice = computeUnitPrice(product, variantList);
    const lineTotal = computeLineTotal(unitPrice, 1, modifierList);
    onConfirm(variantList, modifierList, unitPrice, lineTotal);
  };

  const previewUnit = computeUnitPrice(product, Object.values(selectedVariants));
  const previewTotal = computeLineTotal(previewUnit, 1, Object.values(selectedModifiers));

  return (
    <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 px-4 animate-fade-in">
      <div className="bg-gray-900 border border-gray-800 rounded-2xl w-full max-w-sm flex flex-col max-h-[85vh] animate-pop-in">
        <div className="px-6 pt-5 pb-4 border-b border-gray-800 flex items-start justify-between">
          <div>
            <h2 className="text-white font-semibold text-base">{nameOf(product)}</h2>
            <p className="text-gray-300 text-xs mt-0.5">{w('customise')}</p>
          </div>
          <button onClick={onClose} className="text-gray-300 hover:text-white transition-colors mt-0.5">✕</button>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-4 space-y-6">
          {loading ? (
            <div className="flex justify-center py-10">
              <div className="w-5 h-5 border-2 border-action-400 border-t-transparent rounded-full animate-spin" />
            </div>
          ) : (
            <>
              {variantGroups.map((group: any) => (
                <div key={group.id}>
                  <div className="flex items-center gap-2 mb-2">
                    <p className="text-white text-sm font-medium">{nameOf(group)}</p>
                    {group.required
                      ? <span className="text-xs text-amber-400 bg-amber-400/10 px-1.5 py-0.5 rounded">{w('required')}</span>
                      : <span className="text-xs text-gray-400">{w('optional')}</span>}
                  </div>
                  <div className="space-y-2">
                    {group.variant_options.map((opt: any) => {
                      const isSelected = selectedVariants[group.id]?.optionId === opt.id;
                      return (
                        <button key={opt.id} onClick={() => selectVariant(group, opt.id)}
                          className={`w-full flex items-center justify-between px-4 py-2.5 rounded-xl border text-sm transition-colors ${isSelected ? 'border-action-500 bg-action-500/10 text-white' : 'border-gray-700 bg-gray-800 text-gray-300 hover:border-gray-600'}`}>
                          <div className="flex items-center gap-2">
                            <span className={`w-4 h-4 rounded-full border-2 flex items-center justify-center flex-shrink-0 ${isSelected ? 'border-action-500' : 'border-gray-600'}`}>
                              {isSelected && <span className="w-2 h-2 rounded-full bg-action-500 block" />}
                            </span>
                            {nameOf(opt)}
                          </div>
                          <span className={opt.price_adjustment === 0 ? 'text-gray-300 text-xs' : 'text-green-400 text-xs'}>
                            {opt.price_adjustment === 0 ? w('included') : `+${currency} ${opt.price_adjustment.toLocaleString()}`}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}

              {modifierGroups.map((group: any) => (
                <div key={group.id}>
                  <div className="flex items-center gap-2 mb-2">
                    <p className="text-white text-sm font-medium">{nameOf(group)}</p>
                    <span className="text-xs text-gray-400">
                      {group.min_select > 0 ? w('minN', { count: group.min_select }) : w('optional')}
                      {group.max_select ? w('maxN', { count: group.max_select }) : ''}
                    </span>
                  </div>
                  <div className="space-y-2">
                    {group.modifier_options.map((opt: any) => {
                      const key = `${group.id}__${opt.id}`;
                      const isSelected = !!selectedModifiers[key];
                      const atMax = group.max_select !== null &&
                        Object.values(selectedModifiers).filter((m: any) => m.groupId === group.id).length >= group.max_select && !isSelected;
                      return (
                        <button key={opt.id} onClick={() => !atMax && toggleModifier(group, opt.id)} disabled={atMax}
                          className={`w-full flex items-center justify-between px-4 py-2.5 rounded-xl border text-sm transition-colors ${isSelected ? 'border-action-500 bg-action-500/10 text-white' : atMax ? 'border-gray-800 bg-gray-800/40 text-gray-400 cursor-not-allowed' : 'border-gray-700 bg-gray-800 text-gray-300 hover:border-gray-600'}`}>
                          <div className="flex items-center gap-2">
                            <span className={`w-4 h-4 rounded border-2 flex items-center justify-center flex-shrink-0 ${isSelected ? 'border-action-500 bg-action-500' : 'border-gray-600'}`}>
                              {isSelected && <span className="text-gray-950 text-xs leading-none">✓</span>}
                            </span>
                            {nameOf(opt)}
                          </div>
                          <span className={opt.price === 0 ? 'text-gray-300 text-xs' : 'text-green-400 text-xs'}>
                            {opt.price === 0 ? w('freeOption') : `+${currency} ${opt.price.toLocaleString()}`}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </>
          )}
        </div>

        <div className="px-6 py-4 border-t border-gray-800 space-y-3">
          {error && <p className="text-red-400 text-sm">{error}</p>}
          <div className="flex items-center justify-between text-sm">
            <span className="text-gray-400">{w('itemTotal')}</span>
            <span className="text-white font-semibold">{currency} {previewTotal.toLocaleString()}</span>
          </div>
          <button onClick={handleConfirm} disabled={loading}
            className="w-full bg-action-500 hover:bg-action-400 disabled:opacity-40 text-gray-950 font-bold rounded-xl py-3 transition-colors">
            {w('addToOrder')}
          </button>
        </div>
      </div>
    </div>
  );
}
