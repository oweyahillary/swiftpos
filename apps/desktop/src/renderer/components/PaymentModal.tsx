import MethodDot from '@zaptill/ui/MethodDot';
import { methodColour, methodSolid, methodTint } from '@zaptill/core/paymentColours';
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { computeTotals, buildLegView, round2, EPSILON, DEFAULT_MAX_DISCOUNT_PCT, platformOfLegs, legsAfterPick } from '../lib/payment';
import type { DraftLeg, LegMethod } from '../lib/payment';
import { cleanDeliveryFee, amountDue as amountDueWithFee } from '@zaptill/core/delivery';
import { enabledFromSetting, paymentButtons, catalogueMethod, withRoomCharge } from '@zaptill/core/paymentCatalogue';   // A429
import type { AppliedOffer } from '@zaptill/core/offers';   // A445
import type { PlatformQuote, PlatformRecord } from '@zaptill/core/platformPrices';   // A619 (types only: the file loads on demand)
import type { CartItem } from '../lib/cart';
import { posApi, type CreditCustomerView } from '../lib/posApi';   // A552
const MpesaStk = lazy(() => import('./MpesaStkPanel'));   // A607: the M-Pesa prompt, loaded when an M-Pesa leg shows
const MpesaReceived = lazy(() => import('./MpesaReceivedPanel'));   // A621: payments to the Till number / Paybill, tapped
// 2026-11-04 (one design for both POS): split the bill evenly / by item — loaded when opened.
const BillSplitPanel = lazy(() => import('./BillSplitPanel'));
import QuickCash from '@zaptill/ui/QuickCash';
import TipPicker from '@zaptill/ui/TipPicker';
import DiscountBox from '@zaptill/ui/DiscountBox';
import type { BillLine } from '@zaptill/ui/BillSplit';
import { QUICK_CASH_LOOK, TIP_LOOK, DISCOUNT_LOOK } from './paymentLooks';
import { PAY_WORDS } from '@zaptill/core/words/payment';
import { useWords } from '@zaptill/ui/i18n';
import { useMethodWords } from '@zaptill/ui/methodWords';

// Payment modal — split tender + discount + tip.
//
// The main process (createLocalOrder) and the server (POST /api/orders) both
// already accept a `payments[]` array, discount_amount and tip_amount — this
// modal is the renderer finally catching up with that contract.
//
// All money maths lives in ../lib/payment.ts (pure, dryrun-testable).

export type { LegMethod };

export interface PaymentLeg {
  method: string;
  amount: number;
  amount_tendered: number;
  change_given: number;
  reference: string | null;
}

export interface PaymentResult {
  /** The whole discount: the offers' + the manual one (orders.discount_amount). */
  discountAmount: number;
  /** A445: the part offers took off, and which (orders.offer_discount / orders.offers). */
  offerDiscount: number;
  offers: AppliedOffer[];
  tipAmount: number;
  /** The BILL — subtotal minus discount, excluding tip. Goes to orders.total. */
  total: number;
  /** What the customer paid: total + tipAmount (+ deliveryFee). The legs sum to this. */
  amountDue: number;
  /** 0.6.27: the delivery fee paid on top of the bill (pass-through to the rider; not sales). 0 = none. */
  deliveryFee: number;
  vatAmount: number;
  ctlAmount: number;
  legs: PaymentLeg[];
  /** A552: a sale (partly) on account — the customer, and the approver's PIN when the seller does not hold customers.credit. */
  credit?: { customerId: string; pin?: string };
  /** A619: the sale at a delivery platform's prices (its lines, subtotal and offers) — absent: the rung prices. */
  platform?: PlatformCart;
}

/** A619: a cart re-priced for a delivery platform (shared/platformPrices.ts platformQuote), its offers, its record and what
 *  changed in words ("1,000 → 1,150"). */
export type PlatformCart = PlatformQuote<CartItem> & { offers: AppliedOffer[]; record: PlatformRecord; label: string };

/** A619: a delivery platform — the payment catalogue's kind 'delivery' (shared/platformPrices.ts PLATFORM_METHODS). */
const isPlatform = (code: string) => catalogueMethod(code)?.kind === 'delivery';

interface Props {
  subtotal: number;       // VAT-inclusive cart subtotal
  vatRate: number;        // e.g. 16
  ctlRate?: number;       // Catering/Tourism Levy %, 0 = not applicable
  // Discount ceiling the SERVER will enforce. Passed in so the till clamps to
  // the same number rather than printing a discount the books won't record.
  maxDiscountPct?: number;
  /** A490: may this person give a discount by hand (sales.discount)? Without it the Discount box is not offered (the
   *  main process refuses a sale carrying one). Offers still apply. Absent: allowed, as before. */
  allowDiscount?: boolean;
  currency: string;
  placing: boolean;
  error: string;
  // Custom tenders beyond the built-ins (A96), cached from the last pull so they
  // work offline. Rendered as extra method buttons; all are non-cash.
  customMethods?: { code: string; name: string }[];
  /** A429: the payment methods the branch takes (catalogue codes); null / absent = the catalogue's defaults. */
  enabledMethods?: string[] | null;
  /** 0.6.27: a delivery fee to collect on top of the bill ('delivery_fee' switch; 0 = none). */
  deliveryFee?: number;
  /** 0.6.27: who takes the order (shown beside the fee). */
  rider?: string | null;
  /** A445: the offers on this cart (applied by the cart, shared/offers.ts) — shown, and taken off before a manual discount. */
  offers?: AppliedOffer[];
  /** A552: On account on this till — offered (the branch takes it and a credit customer is held), and whether the person
   *  signed in approves it themselves (customers.credit) or needs a manager's PIN. Absent / not offered: no button. */
  onAccount?: { offered: boolean; selfApproves: boolean; chosen?: boolean } | null;   // A585: chosen = the owner chose the approvers
  onConfirm: (result: PaymentResult) => void;
  onClose: () => void;
  /** A606: what the customer screen shows while paying — the discount, the amount due and the legs (the customer screen's
   *  feed, lib/customerDisplayFeed.ts payFigures, works out the cash given, the change and the method). */
  onDisplay?: (v: { discount: number; amountDue: number; legs: DraftLeg[]; view: Array<{ method: string; resolvedTendered: number; change: number }> }) => void;
  /** A607: the number the customer gave for the M-Pesa prompt (masked: shown masked to this person). */
  stkPhone?: string | null;
  stkMasked?: boolean;
  /** A619: the cart at a delivery platform's prices (null: they do not apply). Absent: every method at the rung prices. */
  platformCart?: (platform: string) => PlatformCart | null;
  /** 2026-11-04: the bill's lines, for "Split the bill" by item (absent / one line: evenly only). */
  lines?: BillLine[];
  /** 2026-11-04: opened from the cart's Split bill — "Split the bill" shows at once. */
  startSplit?: boolean;
  /** Owner, 2026-11-04: Room charge is offered (the Rooms switch and the online licence). */
  rooms?: boolean;
}

// A429: the buttons are the branch's switched-on methods from shared/paymentCatalogue.ts (Cash, M-Pesa, Card, Glovo
// until a manager changes them; Airtel Money, T-Kash, bank transfer, the delivery apps … when switched on), then the
// business's own methods (A96). Delivery apps (Glovo …) collect from the customer and settle later, so nothing enters
// the drawer: cash reconciliation filters on method = 'cash' specifically, so no other method can inflate expected cash.

export default function PaymentModal({ subtotal: rungSubtotal, vatRate, ctlRate = 0, maxDiscountPct = DEFAULT_MAX_DISCOUNT_PCT, allowDiscount = true, currency, placing, error, customMethods = [], enabledMethods = null, deliveryFee: feeIn = 0, rider = null, offers: rungOffers = [], onAccount = null, onConfirm, onClose, onDisplay, stkPhone, stkMasked, platformCart, lines = [], startSplit = false, rooms = false }: Props) {
  const w = useWords(PAY_WORDS);
  const mw = useMethodWords();
  const buttons = useMemo(() => withRoomCharge(paymentButtons(enabledFromSetting(enabledMethods), customMethods, 'till'), rooms),
    [enabledMethods, customMethods, rooms]);
  // A552: On account only where this till offers it (a credit customer held; main/creditSale.ts decides again at the sale).
  const methods = useMemo(() => buttons.filter((b) => b.code !== 'credit' || onAccount?.offered), [buttons, onAccount?.offered]);
  // The first leg starts on cash when the branch takes cash, else on its first method.
  const firstMethod = methods.some((b) => b.code === 'cash') ? 'cash' : (methods.find((b) => b.code !== 'credit')?.code ?? methods[0]?.code ?? 'cash');

  // ── Payment legs ────────────────────────────────────────
  // Single leg by default; "Split payment" adds more. A blank amount means
  // "the remaining balance", so the common flow needs zero typing.
  const [legs, setLegs] = useState<DraftLeg[]>([
    { method: firstMethod, amount: '', tendered: '', reference: '' },
  ]);

  // ── A619: delivery platform prices ──────────────────────
  // Owner, 2026-11-01: "the moment a cashier picks glovo or uber eats as the payment method the price changes". With a
  // platform as the ONE payment, every line is at its price (shared/platformPrices.ts) and its offers recomputed on them;
  // any other method: the rung prices again. A platform pays the whole bill (picking it leaves one leg; no split), and
  // Charge asks first — only for a platform.
  const platform = platformOfLegs(legs, isPlatform);
  const platformName = platform ? (buttons.find((b) => b.code === platform)?.name ?? platform) : '';
  const quote = useMemo(() => (platform && platformCart ? platformCart(platform) : null), [platform, platformCart]);
  const subtotal = quote?.platformSubtotal ?? rungSubtotal;
  const offers = quote ? quote.offers : rungOffers;
  const [confirmingPlatform, setConfirmingPlatform] = useState(false);
  useEffect(() => { setConfirmingPlatform(false); }, [platform]);
  // The platform's prices load with the payment screen (POSPage): until they are here a platform is not charged.
  const platformWaiting = !!platform && !quote;

  // ── Adjustments ─────────────────────────────────────────
  const [discountInput, setDiscountInput] = useState('');
  const [discountMode, setDiscountMode] = useState<'amount' | 'percent'>('amount');
  const [tipChosen, setTipChosen] = useState(0);
  const [showAdjustments, setShowAdjustments] = useState(false);
  const [showSplit, setShowSplit] = useState(startSplit);
  const [localError, setLocalError] = useState('');
  // 2026-11-04 (as the web POS): no tip on a sale On account — the tip buttons hide and any tip chosen is not charged.
  const onAccountChosen = legs.some((l) => l.method === 'credit');
  const tipRaw = onAccountChosen ? 0 : tipChosen;

  const discountRaw = allowDiscount ? (parseFloat(discountInput) || 0) : 0;   // A490: no hand discount without sales.discount
  const offersOff = round2(offers.reduce((s, o) => s + o.amount, 0));
  const { discountAmount, offerDiscount, manualDiscount, tipAmount, vatAmount, ctlAmount, total, amountDue: billAndTip, discountCapped } = useMemo(
    () => computeTotals(subtotal, { discountRaw, discountMode, tipRaw, vatRate, ctlRate, maxDiscountPct, offerDiscount: offersOff }),
    [subtotal, discountRaw, discountMode, tipRaw, vatRate, ctlRate, maxDiscountPct, offersOff]
  );
  // 0.6.27: the delivery fee rides on top like the tip — in the legs, not in the bill (total) or its taxes.
  const deliveryFee = cleanDeliveryFee(feeIn);
  const amountDue = amountDueWithFee(billAndTip, 0, deliveryFee);

  const { view: legView, remaining, cashShort, balanced, allPositive } = useMemo(
    () => buildLegView(legs, amountDue),
    [legs, amountDue]
  );

  // ── A552: On account — the customer (this till's list), what they owe and have left, the approver's PIN ──
  const creditIdx = legView.findIndex((l) => l.method === 'credit');
  const creditAmount = creditIdx >= 0 ? legView[creditIdx].resolvedAmount : 0;
  const [custSearch, setCustSearch] = useState('');
  const [custList, setCustList] = useState<CreditCustomerView[]>([]);
  const [customer, setCustomer] = useState<CreditCustomerView | null>(null);
  const [creditPin, setCreditPin] = useState('');
  useEffect(() => {
    if (creditIdx < 0) return;
    let live = true;
    const t = setTimeout(() => {
      posApi.order.creditCustomers(custSearch.trim()).then((r) => {
        if (!live) return;
        setCustList(r?.customers ?? []);
        // the chosen customer's figures as they are now (a pull may have moved them)
        setCustomer((c) => (c ? (r?.customers ?? []).find((x) => x.id === c.id) ?? c : c));
      }).catch(() => { if (live) setCustList([]); });
    }, 200);
    return () => { live = false; clearTimeout(t); };
  }, [custSearch, creditIdx]);
  const needsPin = !onAccount?.selfApproves;
  const creditProblem = creditIdx < 0 ? ''
    : !customer ? w('chooseCreditCustomer')
    : customer.credit_limit <= 0 ? w('noCreditLimit', { name: customer.name })
    : creditAmount > customer.available + EPSILON ? w('overCreditLimit', { name: customer.name })
    : needsPin && creditPin.trim().length < 4 ? (onAccount?.chosen ? w('approverPinNeeded') : w('managerPinNeeded'))
    : '';
  const creditOk = !creditProblem;

  const canConfirm = balanced && allPositive && !cashShort && creditOk && !placing && !platformWaiting;   // A619
  // A606: the customer screen follows the payment (main cleans it; only these figures cross).
  useEffect(() => { onDisplay?.({ discount: discountAmount, amountDue, legs, view: legView }); }, [discountAmount, amountDue, legView, legs]);   // eslint-disable-line react-hooks/exhaustive-deps

  const setLeg = (i: number, patch: Partial<DraftLeg>) =>
    setLegs(prev => prev.map((l, idx) => (idx === i ? { ...l, ...patch } : l)));

  const addLeg = () => {
    // Pin the current leg amounts so the new leg picks up the remainder
    setLegs(prev => {
      const pinned = prev.map((l, i) => ({
        ...l,
        amount: l.amount.trim() !== '' ? l.amount : String(legView[i]?.resolvedAmount || ''),
      }));
      // The next leg: a method the branch takes that no leg uses yet (M-Pesa after cash, as before), else the first.
      const used = new Set(pinned.map(l => l.method));
      const order = ['cash', 'mpesa', ...methods.map(b => b.code)];
      const nextMethod: string = order.find(c => !used.has(c) && methods.some(b => b.code === c)) ?? methods.find(b => b.code !== 'credit')?.code ?? 'cash';
      return [...pinned, { method: nextMethod, amount: '', tendered: '', reference: '' }];
    });
  };

  const removeLeg = (i: number) => setLegs(prev => prev.filter((_, idx) => idx !== i));

  // 2026-11-04 (owner: split evenly per person, split by item per guest): the bill split between people becomes one
  // payment per person, on the first method — the cashier picks each person's (any method, as a split payment always was).
  const splitBetween = (shares: Array<{ who: string; amount: number }>) => {
    setLegs(shares.map((sh) => ({ method: firstMethod, amount: String(sh.amount), tendered: '', reference: '', who: sh.who })));
    setShowSplit(false);
  };

  // 2026-11-02 (owner: "once prompting is confirmed and paid by the customer it should print direct no need to click
  // charge"): while an M-Pesa prompt is out Charge is not shown; once the customer pays (the receipt fills the leg) the
  // sale completes and prints by itself — when that payment settles the bill (a split with another leg still to take, an
  // account sale, or a failed charge: Charge, as before). A621: so does a payment received to the Till number / Paybill
  // that the cashier tapped (stkCompletes covers both).
  const [stkStage, setStkStage] = useState<string>('idle');
  const stkCompletes = useRef(false);
  const stkOut = stkStage === 'sending' || stkStage === 'waiting';

  const handleConfirm = () => {
    setLocalError('');
    if (!balanced) { setLocalError(w('mustAddUp', { amount: `${currency} ${amountDue.toLocaleString()}` })); return; }
    if (cashShort) { setLocalError(w('cashShort')); return; }
    if (creditProblem) { setLocalError(creditProblem); return; }   // A552
    onConfirm({
      discountAmount,
      offerDiscount,
      offers: offerDiscount > 0 ? offers : [],
      tipAmount,
      total,
      amountDue,
      deliveryFee,
      vatAmount,
      ctlAmount,
      legs: legView.map(l => ({
        method: l.method,
        amount: l.resolvedAmount,
        amount_tendered: l.method === 'cash' ? l.resolvedTendered : l.resolvedAmount,
        change_given: l.method === 'cash' ? l.change : 0,
        reference: l.method !== 'cash' && l.method !== 'credit' ? (l.reference || null) : null,
      })),
      // A552: the customer, and the approver's PIN when the seller does not approve it themselves (checked in main).
      ...(creditIdx >= 0 && customer ? { credit: { customerId: customer.id, ...(needsPin ? { pin: creditPin.trim() } : {}) } } : {}),
      ...(quote ? { platform: quote } : {}),   // A619: the lines at the platform's prices
    });
  };
  useEffect(() => {
    if (!stkCompletes.current) return;
    stkCompletes.current = false;
    if (canConfirm && !platform) handleConfirm();
  }, [legs]);   // eslint-disable-line react-hooks/exhaustive-deps

  const fmt = (n: number) => `${currency} ${n.toLocaleString(undefined, { maximumFractionDigits: 2 })}`;

  return (
    <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 px-4 animate-fade-in">
      <div className="bg-gray-900 border border-gray-800 rounded-2xl w-full max-w-md p-6 space-y-4 max-h-[92vh] overflow-y-auto animate-pop-in">
        <div className="flex items-center justify-between">
          <h2 className="text-white font-semibold text-lg">{w('title')}</h2>
          <button onClick={onClose} className="text-gray-300 hover:text-white transition-colors">✕</button>
        </div>

        {/* Totals */}
        <div className="bg-gray-800/60 rounded-xl px-4 py-3 space-y-1 text-sm">
          <div className="flex justify-between text-gray-400">
            <span>{w('subtotal')}</span><span>{fmt(subtotal)}</span>
          </div>
          {/* A619: the platform's prices, said plainly — never a "+15%" line */}
          {quote && (
            <div className="text-sky-300 text-xs" data-testid="platform-prices">{w('prices', { platform: platformName, changes: quote.label })}</div>
          )}
          {/* A445: each offer by name, then the cashier's own discount. */}
          {offerDiscount > 0 && offers.map((o) => (
            <div key={o.offer_id} data-testid="payment-offer" className="flex justify-between text-amber-300">
              <span>{w('offer', { name: o.name })}</span><span>−{fmt(o.amount)}</span>
            </div>
          ))}
          {manualDiscount > 0 && (
            <div className="flex justify-between text-amber-400">
              <span>{discountMode === 'percent' ? w('discountPct', { pct: discountRaw }) : w('discount')}</span>
              <span>−{fmt(manualDiscount)}</span>
            </div>
          )}
          {tipAmount > 0 && (
            <div className="flex justify-between text-gray-400">
              <span>{w('tip')}</span><span>{fmt(tipAmount)}</span>
            </div>
          )}
          {deliveryFee > 0 && (
            <div className="flex justify-between text-gray-400" data-testid="pay-delivery-fee">
              <span>{rider ? w('deliveryFeeBy', { rider }) : w('deliveryFee')}</span><span>{fmt(deliveryFee)}</span>
            </div>
          )}
          {ctlRate > 0 && (
            <div className="flex justify-between text-gray-300 text-xs">
              <span>{w('inclCtl', { rate: ctlRate })}</span><span>{fmt(ctlAmount)}</span>
            </div>
          )}
          {vatRate > 0 && (
            <div className="flex justify-between text-gray-300 text-xs">
              <span>{w('inclVat', { rate: vatRate })}</span><span>{fmt(vatAmount)}</span>
            </div>
          )}
          <div className="flex justify-between text-white font-bold text-xl pt-1 border-t border-gray-700">
            <span>{w('totalDue')}</span><span>{fmt(amountDue)}</span>
          </div>
        </div>

        {/* Discount (folded: most sales have none). 2026-11-04: one box for both POS (@zaptill/ui DiscountBox). */}
        {allowDiscount && (
          <button onClick={() => setShowAdjustments(s => !s)} className="text-xs text-gray-300 hover:text-white transition-colors">
            {showAdjustments ? '▾' : '▸'} {w('discount')}
          </button>
        )}
        {allowDiscount && showAdjustments && (
          <DiscountBox value={discountInput} mode={discountMode} onValue={setDiscountInput} onMode={setDiscountMode} currency={currency}
            capped={discountCapped ? w('capped', { pct: maxDiscountPct, amount: fmt(manualDiscount) }) : null}
            look={DISCOUNT_LOOK} />
        )}

        {/* Tip: 5 / 10 / 15 % of the bill, a typed amount, Clear (2026-11-04, as the web POS) — not On account. */}
        {!onAccountChosen && <TipPicker base={total} tip={tipAmount} onTip={setTipChosen} currency={currency} format={fmt} look={TIP_LOOK} />}

        {/* Payment legs */}
        <div className="space-y-3">
          {legView.map((leg, i) => (
            <div key={i} className="bg-gray-800/40 border border-gray-800 rounded-xl p-3 space-y-3">
              {legs[i].who && <p className="text-xs font-semibold text-gray-300" data-testid="leg-who">{legs[i].who}</p>}
              <div className="flex items-center gap-2">
                <div className="grid grid-cols-3 gap-1.5 flex-1">
                  {methods.map(b => ({ code: b.code, label: mw.name(b.code, b.name), icon: b.icon })).map(m => (
                    <button
                      key={m.code}
                      // A552: one leg on account per sale (one customer)
                      disabled={m.code === 'credit' && creditIdx >= 0 && creditIdx !== i}
                      onClick={() => setLegs(prev => legsAfterPick(prev, i, m.code, isPlatform))}   // A619: a platform pays the whole bill
                      aria-pressed={leg.method === m.code}
                      className={`py-2 rounded-lg text-xs border transition-colors ${leg.method === m.code ? 'font-bold' : 'font-medium bg-gray-800 border-gray-700 text-gray-300 hover:border-gray-600'}`}
                      // A344: each method in its own colour. A430: the SELECTED one solid in it, white text, a halo and a ✓.
                      style={leg.method === m.code ? { backgroundColor: methodSolid(m.code), borderColor: methodSolid(m.code), color: '#ffffff', boxShadow: `0 0 0 3px ${methodTint(m.code, 0.45)}` } : { backgroundColor: methodTint(m.code), borderColor: methodColour(m.code).dot }}
                    >
                      {leg.method === m.code ? <span aria-hidden className="me-1">✓</span> : <MethodDot method={m.code} />}{m.icon} {m.label}
                    </button>
                  ))}
                </div>
                {legs.length > 1 && (
                  <button onClick={() => removeLeg(i)} className="text-gray-400 hover:text-red-400 transition-colors px-1">✕</button>
                )}
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-xs text-gray-300 mb-1">{w('amount')}</label>
                  <input
                    type="number" min="0" value={legs[i].amount}
                    onChange={e => setLeg(i, { amount: e.target.value })}
                    placeholder={String(leg.resolvedAmount || amountDue)}
                    className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-white text-sm font-semibold focus:outline-none focus:border-action-500"
                  />
                </div>
                {leg.method === 'cash' ? (
                  <div>
                    <label className="block text-xs text-gray-300 mb-1">{w('tendered')}</label>
                    <input
                      type="number" min="0" value={legs[i].tendered}
                      onChange={e => setLeg(i, { tendered: e.target.value })}
                      placeholder={String(leg.resolvedAmount)}
                      className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-white text-sm font-semibold focus:outline-none focus:border-action-500"
                    />
                  </div>
                ) : leg.method === 'credit' ? (
                  <div className="text-xs text-gray-300 self-end pb-2" data-testid="credit-leg-note">{w('onCustomerAccount')}</div>
                ) : (
                  <div>
                    <label className="block text-xs text-gray-300 mb-1">
                      {w('reference')} <span className="text-gray-400">{w('optional')}</span>
                    </label>
                    <input
                      type="text" value={legs[i].reference}
                      onChange={e => setLeg(i, { reference: leg.method === 'mpesa' ? e.target.value.toUpperCase() : e.target.value })}
                      placeholder={mw.reference(leg.method, buttons.find(b => b.code === leg.method)?.reference ?? PAY_WORDS.en.ref_card)}
                      className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-white text-sm font-mono focus:outline-none focus:border-action-500"
                    />
                  </div>
                )}
              </div>
              {/* 2026-11-04 (as the web POS): Exact and the next notes up fill the cash given; the change shows below. */}
              {leg.method === 'cash' && (
                <QuickCash due={leg.resolvedAmount} given={leg.resolvedTendered} format={(n) => n.toLocaleString()}
                  onPick={(v) => setLeg(i, { tendered: String(v) })} look={QUICK_CASH_LOOK} />
              )}
              {leg.method === 'mpesa' && <Suspense fallback={null}><MpesaStk amount={leg.resolvedAmount} currency={currency} phone={stkPhone} masked={stkMasked} onStage={setStkStage}
                onPaid={(r, paid) => { stkCompletes.current = paid + EPSILON >= leg.resolvedAmount; setLeg(i, { reference: r }); }} /></Suspense>}
              {leg.method === 'mpesa' && <Suspense fallback={null}><MpesaReceived toPay={leg.resolvedAmount} currency={currency} reference={legs[i].reference} placing={placing}
                onCode={(code) => { stkCompletes.current = code !== ''; setLeg(i, { reference: code }); }} /></Suspense>}

              {/* A552: On account — the customer (search by name or phone), what they owe and have left, the PIN */}
              {leg.method === 'credit' && (
                <div className="space-y-2" data-testid="credit-panel">
                  {customer ? (
                    <div className="bg-gray-800 rounded-lg px-3 py-2 text-sm space-y-1">
                      <div className="flex justify-between items-center">
                        <span className="text-white font-semibold">{customer.name}{customer.phone ? <span className="text-gray-400 font-normal"> · {customer.phone}</span> : null}</span>
                        <button onClick={() => setCustomer(null)} className="text-xs text-action-400 hover:text-action-300">{w('changeIt')}</button>
                      </div>
                      <div className="flex justify-between text-gray-300"><span>{w('creditLimit')}</span><span>{fmt(customer.credit_limit)}</span></div>
                      {customer.owed_here !== undefined
                        ? <><div className="flex justify-between text-gray-300"><span>{w('owedHere')}</span><span>{fmt(customer.owed_here)}</span></div>
                            <div className="flex justify-between text-gray-400"><span>{w('owedTotal')}</span><span>{fmt(customer.owed)}</span></div></>
                        : <div className="flex justify-between text-gray-300"><span>{w('owedNow')}</span><span>{fmt(customer.owed)}</span></div>}
                      <div className="flex justify-between font-semibold">
                        <span className="text-gray-300">{w('leftToUse')}</span>
                        <span className={customer.available + EPSILON >= creditAmount ? 'text-white' : 'text-red-400'}>{fmt(Math.max(0, customer.available))}</span>
                      </div>
                      {customer.pending > 0 && <p className="text-[11px] text-gray-400">{w('pendingHere', { amount: fmt(customer.pending) })}</p>}
                    </div>
                  ) : (
                    <div className="space-y-1">
                      <input
                        type="text" value={custSearch} autoFocus
                        onChange={e => setCustSearch(e.target.value)}
                        placeholder={w('customerSearch')}
                        className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-action-500"
                      />
                      <div className="max-h-40 overflow-y-auto space-y-1">
                        {custList.map(c => (
                          <button key={c.id} onClick={() => setCustomer(c)} disabled={c.status !== 'active'}
                            className="w-full flex justify-between items-center bg-gray-800 hover:bg-gray-700 disabled:opacity-40 rounded-lg px-3 py-1.5 text-start text-sm">
                            <span className="text-white">{c.name}{c.phone ? <span className="text-gray-400"> · {c.phone}</span> : null}</span>
                            <span className={c.available > 0 ? 'text-gray-300 text-xs' : 'text-red-400 text-xs'}>{w('leftAmount', { amount: fmt(Math.max(0, c.available)) })}</span>
                          </button>
                        ))}
                        {custList.length === 0 && <p className="text-xs text-gray-400 px-1">{w('noCreditMatch')}</p>}
                      </div>
                    </div>
                  )}
                  {needsPin && (
                    <div>
                      <label className="block text-xs text-gray-300 mb-1">{onAccount?.chosen ? w('approverPinLabel') : w('managerPinLabel')}</label>
                      <input
                        type="password" inputMode="numeric" autoComplete="off" maxLength={6} value={creditPin}
                        onChange={e => setCreditPin(e.target.value.replace(/\D/g, ''))}
                        placeholder={onAccount?.chosen ? w('approverPin') : w('managerPin')} data-testid="credit-pin"
                        className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-white text-sm font-mono focus:outline-none focus:border-action-500"
                      />
                    </div>
                  )}
                  {creditProblem && <p className="text-xs text-amber-400">{creditProblem}</p>}
                </div>
              )}

              {leg.method === 'cash' && leg.change > 0 && (
                <div className="flex justify-between text-sm bg-gray-800 rounded-lg px-3 py-2">
                  <span className="text-gray-400">{w('change')}</span>
                  <span className="text-white font-semibold">{fmt(leg.change)}</span>
                </div>
              )}
            </div>
          ))}

          <div className="flex items-center justify-between">
            {/* A619: no split while a delivery platform is chosen — it pays the whole bill */}
            {platform ? <span className="text-xs text-gray-400">{w('paysWhole', { platform: platformName })}</span> : (
            <div className="flex items-center gap-4">
              <button onClick={addLeg} className="text-xs text-action-400 hover:text-action-300 transition-colors font-medium">
                {w('splitPayment')}
              </button>
              <button onClick={() => setShowSplit((v) => !v)} data-testid="split-bill" aria-expanded={showSplit}
                className="text-xs text-action-400 hover:text-action-300 transition-colors font-medium">
                {w('splitBill')}
              </button>
            </div>
            )}
            {Math.abs(remaining) > EPSILON && (
              <span className={`text-xs font-medium ${remaining > 0 ? 'text-amber-400' : 'text-red-400'}`}>
                {remaining > 0 ? w('remaining', { amount: fmt(remaining) }) : w('over', { amount: fmt(Math.abs(remaining)) })}
              </span>
            )}
          </div>
        </div>

        {showSplit && !platform && (
          <Suspense fallback={null}>
            <BillSplitPanel total={amountDue} lines={lines} format={fmt} onUse={splitBetween} onCancel={() => setShowSplit(false)} />
          </Suspense>
        )}

        {(error || localError) && <p className="text-red-400 text-sm">{error || localError}</p>}

        {confirmingPlatform && platform ? (
          // A619: "a confirmation of payment method when a cashier clicks charge glovo, uber but cash there is no need"
          <div className="bg-gray-800/60 border border-gray-700 rounded-xl p-3 space-y-3" data-testid="platform-confirm">
            <div>
              <p className="text-white font-semibold">{w('chargeToQ', { platform: platformName })}</p>
              <p className="text-sky-300 text-sm mt-0.5">
                {w('prices', { platform: platformName, changes: quote?.label ?? '' })} · {fmt(amountDue)}
              </p>
            </div>
            <input
              type="text" value={legs[0]?.reference ?? ''} autoFocus
              onChange={e => setLeg(0, { reference: e.target.value })}
              placeholder={mw.reference(platform, buttons.find(b => b.code === platform)?.reference ?? w('orderRef'))}
              className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-white text-sm font-mono focus:outline-none focus:border-action-500"
            />
            <div className="flex gap-2">
              <button type="button" onClick={() => setConfirmingPlatform(false)} disabled={placing}
                className="flex-1 bg-gray-800 hover:bg-gray-700 text-white rounded-xl py-3 text-sm font-medium">{w('back')}</button>
              <button type="button" onClick={handleConfirm} disabled={!canConfirm}
                className="flex-[2] bg-action-500 hover:bg-action-400 disabled:opacity-40 disabled:cursor-not-allowed text-gray-950 font-bold rounded-xl py-3 transition-colors">
                {placing && <span className="btn-spinner" aria-hidden="true" />}{placing ? w('processing') : w('chargeTo', { platform: platformName })}
              </button>
            </div>
          </div>
        ) : stkOut ? (
          <p className="w-full rounded-xl bg-gray-800 py-3 text-center text-sm text-sky-300" data-testid="stk-completes">
            {w('completesWhenPaid')}
          </p>
        ) : (
        <button
          onClick={platform ? () => setConfirmingPlatform(true) : handleConfirm}   // A619: a platform asks first
          disabled={!canConfirm}
          className="w-full bg-action-500 hover:bg-action-400 disabled:opacity-40 disabled:cursor-not-allowed text-gray-950 font-bold rounded-xl py-3 transition-colors"
        >
          {placing && <span className="btn-spinner" aria-hidden="true" />}{placing ? w('processing') : w('charge', { amount: fmt(amountDue) })}
        </button>
        )}
      </div>
    </div>
  );
}
