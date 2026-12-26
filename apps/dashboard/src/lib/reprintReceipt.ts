/**
 * reprintReceipt — reprint an existing order's customer receipt as a DUPLICATE,
 * using the SAME renderer that printed it at the till (renderReceiptEscPos). Not a
 * new design — it re-renders the stored order (GET /api/orders/:id) with the
 * shared `reprint` marker so the ticket carries a "Duplicate Print" header + a
 * RePrint timestamp, then sends the bytes to the branch receipt printer via the
 * bridge. Prints only where the bridge is connected (i.e. on the till). (A261)
 */
import { monoRasterFromString } from './escposRenderer';
import { renderReceiptEscPos } from './escposRenderer';
import { buildReceiptBusinessConfig } from './buildReceiptOrder';
import { webPrintLanguages, webReceiptNameLines } from './posLanguageCache';   // multilingual: the reprint in the receipt's chosen language(s)
import { resolveBranchBranding, branchBrandingFromWire } from '@zaptill/core/branchBranding';   // A547
import { getQZStatus, printBytesToServer } from './localPrintServer';
import { api } from './api';
import type { BranchPrinter } from './printKOT';
import { inEnglish, type Say } from '@zaptill/core/words/define';
import { DAILY_PRINTING_WORDS } from '@zaptill/core/words/office/daily/printing';
/** What the screen says after printing (its words, in its language; left out, English). The printout follows the printout language. */
export type PrintingSay = Say<(typeof DAILY_PRINTING_WORDS)['en']>;
const ENGLISH: PrintingSay = inEnglish(DAILY_PRINTING_WORDS);

const cents = (n: unknown) => Math.round((Number(n) || 0) * 100);
/** Multilingual phase 3: a second-language name the cloud added to the order (GET /api/orders/:id), or nothing. */
const second = (field: 'nameSecond' | 'optionSecond', raw: unknown) =>
  (typeof raw === 'string' && raw.trim() ? { [field]: raw.trim() } : {});

/** Map the stored order (GET /api/orders/:id) into the ReceiptOrder shape. */
function toReceiptOrder(o: any) {
  const lines = (o.order_items ?? []).map((it: any) => {
    const attrs = (it.order_item_variants ?? []).map((v: any) => ({
      group: v.group_name ?? '', option: v.option_name ?? v.name ?? '', ...second('optionSecond', v.option_name_second),
      count: 1, priceDelta: cents(v.price_adjustment ?? 0),
    }));
    const units: any[] = [];
    if (attrs.length) units.push({
      productId: it.product_name, name: it.product_name, ...second('nameSecond', it.product_name_second), quantity: 1, portions: 1,
      priceDelta: 0, chosen: true, attributes: attrs, stationIds: [],
    });
    for (const m of it.order_item_modifiers ?? []) units.push({
      productId: m.name, name: m.name, ...second('nameSecond', m.option_name_second), quantity: 1, portions: 1,
      priceDelta: cents(m.price ?? 0), chosen: true, attributes: [], stationIds: [],
    });
    return {
      name: it.product_name, ...second('nameSecond', it.product_name_second), quantity: Number(it.quantity) || 1,
      unitPrice: cents(it.unit_price), lineTotal: cents(it.subtotal),
      stationIds: [], units,
      note: it.notes || undefined,   // A367: a duplicate carries the notes the original did
    };
  });
  return {
    billNumber:  o.order_number,
    orderType:   o.order_type ?? 'counter',
    cashierName: o.cashier_name ?? 'Reprint',
    soldAt:      o.created_at,
    tableNumber: o.table_number ?? undefined,
    lines,
    payments:    (o.payments ?? []).map((p: any) => ({ label: p.method, amount: cents(p.amount) })),
    changeGiven: cents(o.change_given ?? o.change ?? 0),
    total:       cents(o.total),
    // A349: a discounted order's lines sum to total + discount — without it the duplicate could not be rendered.
    discount:    cents(o.discount_amount ?? 0),
    tip:         cents(o.tip_amount ?? 0),
    kotCount:    0,
    note:        o.notes || undefined,   // A367
  };
}

/** A547: the footer a till of the order's branch prints — its branch override when themes are on, else the business's. */
export function effectiveFooter(businessFooter: string, served: { themeId?: string | null; branchBranding?: unknown } | null | undefined): string {
  return resolveBranchBranding({ themeId: served?.themeId ?? null, receiptFooter: businessFooter },
    branchBrandingFromWire(served?.branchBranding)).receiptFooter;
}

export async function reprintOrderReceipt(orderId: string, say: PrintingSay = ENGLISH): Promise<{ ok: boolean; message: string }> {
  if (getQZStatus() !== 'connected') {
    return { ok: false, message: say('notConnectedReprint') };
  }

  let order: any;
  try { order = await api.get<any>(`/api/orders/${orderId}`); }
  catch (e: any) { return { ok: false, message: e?.message ?? say('couldNotLoadOrder') }; }

  const [business, branding, settings, printers, flags, served] = await Promise.all([
    api.get<any>('/api/business').catch(() => ({ name: 'Receipt' })),
    // A313: a duplicate must carry the same logo the original did — same gate as the live sale.
    api.get<{ logo_receipt: string | null; receipt_logo_enabled: boolean } | null>('/api/business/branding').catch(() => null),
    api.get<{ key: string; value: string }[]>('/api/business/settings').catch(() => [] as { key: string; value: string }[]),
    api.get<BranchPrinter[]>(`/api/printers?branch_id=${order.branch_id}`).catch(() => [] as BranchPrinter[]),
    // A530: the client's switches ({ key: enabled }) — a duplicate keeps the classic receipt parts the admin portal set.
    api.get<Record<string, boolean>>('/api/flags').catch(() => null),
    // A547 (A544's "not done" (a)): the order's branch as a till of it is served — the business's effective theme (null =
    // themes off) and the branch's override. An older cloud or a refusal → null → the business footer, as before.
    order.branch_id
      ? api.get<{ themeId: string | null; branchBranding: unknown }>(`/api/business/branding/branches/${order.branch_id}/served`).catch(() => null)
      : Promise.resolve(null),
  ]);

  const receipt = (printers ?? []).find(p => p.enabled && !!p.printer_name && (p.is_default_receipt || p.type === 'receipt'));
  if (!receipt) return { ok: false, message: say('noReceiptPrinter') };

  const map: Record<string, string> = {};
  for (const s of settings ?? []) map[s.key] = s.value;
  const biz = buildReceiptBusinessConfig(business, undefined, 0, {
    languages:  webPrintLanguages(), nameLines: webReceiptNameLines,   // multilingual
    branchName: order.branch_name ?? undefined,
    header:     map['receipt_header'] || undefined,
    // A547: the branch's effective footer, as the till prints it — the branch's override → the business's (the shared
    // resolver, lib/branchBranding.ts, the copy the web POS and the till use).
    footerText: effectiveFooter(map['receipt_footer'] ?? '', served) || undefined,
    pay: { label: map['receipt_pay_label'] ?? '', number: map['receipt_pay_number'] ?? '' },   // A450
    logoRaster: branding?.receipt_logo_enabled && branding.logo_receipt ? monoRasterFromString(branding.logo_receipt) : null,
    posFeatures: flags,   // A530
  });

  try {
    const bytes = renderReceiptEscPos(toReceiptOrder(order), biz as any, receipt.paper_width, { at: new Date(), count: 1 });
    await printBytesToServer(`printer:${receipt.printer_name}`, bytes);
    return { ok: true, message: say('duplicateSent', { printer: receipt.printer_name }) };
  } catch (e: any) {
    return { ok: false, message: e?.message ?? say('reprintFailed') };
  }
}
