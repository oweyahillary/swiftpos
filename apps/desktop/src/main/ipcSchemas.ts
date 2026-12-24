/**
 * ipcSchemas.ts — the single, complete registry of what every IPC channel's
 * payload must look like (register D7).
 *
 * The gap D7 names: `check-ipc-parity` proves a channel is bridged AND handled,
 * but nothing proved the two sides agreed on the PAYLOAD. 149 channels crossed
 * the preload boundary; a renderer sending the wrong shape surfaced as an
 * undefined-dereference deep in a handler — or a silent wrong write. Four
 * money-adjacent channels were validated by hand; the rest were open.
 *
 * This registry closes it for ALL of them, and `check-ipc-validation.mjs`
 * enforces that it STAYS closed: every channel handled in main must appear here
 * with an explicit decision, so a channel added tomorrow cannot ship
 * unvalidated — CI rejects it. That enforcement is the point. "We validated the
 * 149 today" rots the moment someone adds 150; the gate is what makes D7 a close
 * rather than a snapshot.
 *
 * Each entry is exactly one of:
 *   - a Schema        — an object payload; fields validated (incl. nested via
 *                       the object/objectArray specs in ipcValidate).
 *   - a Bare<...>     — a single non-bag payload: a scalar, a string[], an
 *                       arbitrary object, or an array of objects.
 *   - NO_PAYLOAD      — the handler takes no second argument; nothing to check.
 *
 * A schema names only the fields a handler DEPENDS on — extra fields pass
 * through untouched, so adding a field to a caller never trips a handler that
 * ignores it. Schemas prove STRUCTURE (right fields, right kinds), not business
 * rules; those stay in the handlers/services where they already live.
 *
 * order:create is validated against createLocalOrder's real shape
 * (syncEngine.ts) — the required money fields plus the nested items[] — but it
 * is listed in NEEDS_LIVE_TEST: it is the primary sale path and could not be run
 * on the bench (no Electron, no live sale), so ring ONE real order on a
 * dev-flavour till before trusting it in production. It IS validated; it simply
 * carries a one-order confirmation the others don't.
 */
import type { Schema } from './ipcValidate';
import { CATEGORY_LAYOUTS } from '@zaptill/core/categoryLayout';   // 8n
import { ONSCREEN_KEYBOARD_VALUES } from '@zaptill/core/onscreenKeyboard';   // owner 2026-11-09

export const NO_PAYLOAD = Symbol('NO_PAYLOAD');

/**
 * A channel whose payload is a single value rather than a named-field bag.
 *   scalar/stringArray  — the obvious bare cases.
 *   object              — must be a non-null, non-array object, any fields
 *                         (an opaque bag the handler reads defensively).
 *   objectArray         — must be an array whose elements are objects.
 *   nullableEnum        — a string enum OR null (idle:setSurface).
 */
export type Bare =
  | { kind: 'string'; min?: number }
  | { kind: 'number'; int?: boolean }
  | { kind: 'boolean' }
  | { kind: 'stringArray' }
  | { kind: 'enum'; values: readonly string[] }
  | { kind: 'nullableEnum'; values: readonly string[] }
  | { kind: 'object' }
  | { kind: 'objectArray'; minLen?: number };

export type ChannelSpec = Schema | Bare | typeof NO_PAYLOAD;

/** Structurally validated, but not yet confirmed on a live till. */
export const NEEDS_LIVE_TEST: ReadonlySet<string> = new Set(['order:create', 'branding:set']);

// Reusable fragments ---------------------------------------------------------
const idPatch: Schema = { id: { t: 'string' }, patch: { t: 'any' } };
const rangeArg: Schema = {
  preset: { t: 'enum', optional: true, values: ['today','yesterday','last7','last30','month','custom'] },
  from:   { t: 'string', optional: true },
  to:     { t: 'string', optional: true },
  limit:  { t: 'number', optional: true, int: true },
};
const stationTarget: Schema = {
  stationId:    { t: 'string' },
  paperWidthMm: { t: 'number', int: true },
};

// order:create — designed against createLocalOrder (syncEngine.ts). Required:
// branch_id, order_number, subtotal, vat_amount, total, and items[] where each
// item has product.{id,name}, unitPrice, quantity, lineTotal. Everything else is
// optional with a handler default. Structure only — the amounts' correctness is
// enforced server-side, not here.
const orderCreate: Schema = {
  branch_id:    { t: 'string' },
  order_number: { t: 'string' },
  subtotal:     { t: 'number' },
  vat_amount:   { t: 'number' },
  total:        { t: 'number' },
  // A552: a sale on account — the customer and, when the seller does not hold customers.credit, the approver's PIN.
  customer_id:  { t: 'string', optional: true },
  credit_pin:   { t: 'string', optional: true },
  items: {
    t: 'objectArray', minLen: 1,
    item: {
      product:   { t: 'object', schema: { id: { t: 'string' }, name: { t: 'string' } } },
      unitPrice: { t: 'number' },
      quantity:  { t: 'number' },
      lineTotal: { t: 'number' },
    },
  },
};

export const IPC_SCHEMAS: Record<string, ChannelSpec> = {
  // ── auth / session ────────────────────────────────────────────────────────
  'auth:enrolDevice':       { business_id: { t: 'string', min: 1 }, code: { t: 'string', min: 1 } },
  'auth:rejoin':            { business_id: { t: 'string', min: 1 }, code: { t: 'string', min: 1 } },   // A415: tech console only
  'auth:getSession':        NO_PAYLOAD,
  'auth:listBranches':      NO_PAYLOAD,
  'install:findServers':    NO_PAYLOAD,                                                          // A427
  'install:requestJoin':    { url: { t: 'string', min: 1 }, rejoin: { t: 'boolean', optional: true } }, // A427, A436
  'install:joinStatus':     NO_PAYLOAD,                                                          // A427
  'node:joinRequests':      NO_PAYLOAD,                                                          // A427
  'node:answerJoin':        { id: { t: 'string', min: 1 }, allow: { t: 'boolean' } },             // A427
  'node:tlsStatus':         NO_PAYLOAD,                                                          // A489
  'node:tlsRetrust':        NO_PAYLOAD,                                                          // A489
  'node:syncHealth':        NO_PAYLOAD,                                                          // A501
  'node:retryFailed':       NO_PAYLOAD,                                                          // A501
  'node:distribution':      NO_PAYLOAD,                                                          // A534 (A23)
  'node:drawersStatus':     NO_PAYLOAD,                                                          // A542
  'attendance:status':      NO_PAYLOAD,                                                          // A599
  'attendance:test':        { device_id: { t: 'string', min: 1 } },                              // A599
  'attendance:setTime':     { device_id: { t: 'string', min: 1 } },                              // A599
  'attendance:pullNow':     NO_PAYLOAD,                                                          // A599
  'attendance:addDevice':   { name: { t: 'string', min: 1 }, ip: { t: 'string', min: 1 }, port: { t: 'number', optional: true }, comm_key: { t: 'number', optional: true } },   // desktop: a tech adds the branch device
  'attendance:removeDevice': { device_id: { t: 'string', min: 1 } },                             // desktop: a tech removes it
  'attendance:enabled':     NO_PAYLOAD,                                                          // desktop: is the attendance feature on (manager nav)
  'attendance:cloudDevices': NO_PAYLOAD,                                                         // desktop: read-only health of a cloud_direct device (Tech panel)
  'attendanceReport:get':   { from: { t: 'string', min: 10 }, to: { t: 'string', min: 10 } },    // desktop: the branch attendance report
  'branding:get':           NO_PAYLOAD,
  // A301: structure only — the value rules (hex, PNG/JPEG, 250 KB, SVG-reject) live in
  // brandingGuard.ts and are enforced in setBranding. accentHex/logoPng are optional so
  // accent-only, logo-only, and clear-with-null all validate (the validator treats null on
  // an optional field as absent). In NEEDS_LIVE_TEST until confirmed on a real till.
  // A312: logoRgba is {width,height,data} — shape-checked by brandingGuard in main (the pixel array is
  // a typed array over structured clone, which the generic validator does not model → 'any').
  'branding:set':           { businessId: { t: 'string', min: 1 }, accentHex: { t: 'string', optional: true }, logoPng: { t: 'string', optional: true }, logoRgba: { t: 'any', optional: true }, receiptLogoEnabled: { t: 'boolean', optional: true } },
  // A306: auto-update UX. Both payload-less; the status push (update:status) is a send, not a
  // handled invoke, so it isn't a schema/parity channel.
  'update:getStatus':       NO_PAYLOAD,
  'update:getDiagnostics':  NO_PAYLOAD,   // A496
  'update:installNow':      NO_PAYLOAD,
  'auth:verifyPin':         { pin: { t: 'string', min: 1 }, branch_id: { t: 'string', min: 1 } },
  'auth:unlock':            { pin: { t: 'string', min: 1 } },   // A446
  'auth:getStaffSession':   NO_PAYLOAD,
  'auth:clearStaffSession': NO_PAYLOAD,

  // ── held orders ───────────────────────────────────────────────────────────
  'held:list':   NO_PAYLOAD,
  'held:hold':   { kind: 'object' },          // the whole order bag
  'held:recall': { id: { t: 'string' } },
  'held:delete': { id: { t: 'string' } },
  'held:import': { orders: { t: 'objectArray', item: {} } },

  // ── 0.6.28: kitchen ledger and kitchen voids ──────────────────────────────
  'kitchen:sent': { order_number: { t: 'string', min: 1 }, lines: { t: 'any' }, order_type: { t: 'string', optional: true }, table_number: { t: 'string', optional: true } },
  'kitchen:void': { order_number: { t: 'string', min: 1 }, lines: { t: 'any' }, reason: { t: 'string', min: 1 }, note: { t: 'string', optional: true }, cooked: { t: 'boolean', optional: true }, pin: { t: 'string', optional: true }, order_type: { t: 'string', optional: true }, table_number: { t: 'string', optional: true } },
  'kitchen:move': { order_number: { t: 'string', min: 1 }, from: { t: 'string', min: 1 }, to: { t: 'string', min: 1 } },
  'kitchen:open': NO_PAYLOAD,

  // ── idle ──────────────────────────────────────────────────────────────────
  'idle:setSurface': { kind: 'nullableEnum', values: ['manager','pos'] },
  'idle:clear':      NO_PAYLOAD,
  'idle:mayPreload': NO_PAYLOAD,                     // A517
  'idle:suppress':   NO_PAYLOAD,
  'idle:release':    { kind: 'number', int: true },

  // ── pos ───────────────────────────────────────────────────────────────────
  'pos:getTables':      NO_PAYLOAD,
  'pos:paymentMethods': NO_PAYLOAD,
  'pos:getPumps':       NO_PAYLOAD,
  'pos:forecourt':      NO_PAYLOAD,   // A588
  'pos:activatePump':   { kind: 'string', min: 1 },   // owner 2026-11-04: the pump's id
  'pos:init':           NO_PAYLOAD,
  'pos:getVariants':    { kind: 'string' },
  'pos:getModifiers':   { kind: 'string' },
  'pos:notePicks':      NO_PAYLOAD,
  'pos:features':       NO_PAYLOAD,
  'pos:stockCountFreeze': NO_PAYLOAD,   // A394
  'pos:stockView': NO_PAYLOAD,          // A563
  'pos:approveFrozenSale': { pin: { t: 'string', min: 1 }, product_id: { t: 'string', min: 1 } },   // A521
  'pos:history':        NO_PAYLOAD,
  'pos:reversalRules':  NO_PAYLOAD,   // 0.6.30
  'pos:help':           NO_PAYLOAD,   // 0.6.35 (A384)

  // ── escpos (kitchen exclusions + production + spool) ──────────────────────
  'escpos:kitchenExclusions':      NO_PAYLOAD,
  'escpos:setKitchenExclusions':   { kind: 'stringArray' },
  'escpos:clearKitchenExclusions': NO_PAYLOAD,
  'escpos:printProduction':        { kind: 'object' },   // production bag
  'escpos:printBill':              { kind: 'object' },   // owner 2026-11-04: the open order's bill (core, 2026-12-04)
  'escpos:reprintReceipt':         NO_PAYLOAD,
  'escpos:reprintReceiptForOrder': { kind: 'string' },
  'escpos:printShiftReport':       { kind: 'object' },   // shift payload
  'escpos:assignments':            NO_PAYLOAD,
  'escpos:assign':                 { stationId: { t: 'string' }, target: { t: 'string' }, paperWidthMm: { t: 'number', int: true } },
  'escpos:unassign':               { kind: 'string' },
  'escpos:status':                 NO_PAYLOAD,
  'escpos:enabled':                NO_PAYLOAD,
  'escpos:setEnabled':             { kind: 'boolean' },
  'escpos:retry':                  { kind: 'string' },
  'escpos:preview':                stationTarget,
  'escpos:canPrint':               { kind: 'enum', values: ['kitchen','dispatch','receipt'] },
  'escpos:test':                   stationTarget,

  // ── order (money path) ────────────────────────────────────────────────────
  'order:create': orderCreate,           // NEEDS_LIVE_TEST — see header note
  'order:void':   { orderId: { t: 'string', min: 1 }, reason: { t: 'string', min: 1 }, supervisor_pin: { t: 'string', optional: true }, override_pin: { t: 'string', optional: true }, authorizer_id: { t: 'string', optional: true } },
  'order:detail': { kind: 'string' },   // A444
  'pos:offers': NO_PAYLOAD,   // A445
  'node:tillVersions': NO_PAYLOAD,   // A443
  'manage:offers': NO_PAYLOAD,
  'manage:saveOffer': { kind: 'object' },
  'manage:deleteOffer': { kind: 'string' },
  'order:refund': { orderId: { t: 'string', min: 1 }, reason: { t: 'string', min: 1 }, override_pin: { t: 'string', optional: true }, authorizer_id: { t: 'string', optional: true } },

  // ── print (native) ────────────────────────────────────────────────────────
  'print:list':     NO_PAYLOAD,
  'print:shares':   NO_PAYLOAD,
  'print:probe':    { kind: 'string' },
  'print:geometry': { kind: 'string' },
  'print:preview':  { kind: 'object' },   // opts bag
  'print:html':     { kind: 'object' },   // opts bag

  // ── sync / net ────────────────────────────────────────────────────────────
  'sync:trigger':     NO_PAYLOAD,
  'sync:retryFailed': NO_PAYLOAD,
  'sync:status':      NO_PAYLOAD,
  'net:changed':      { kind: 'boolean' },

  // ── config ────────────────────────────────────────────────────────────────
  'config:get':            NO_PAYLOAD,
  'config:isConfigured':   NO_PAYLOAD,
  'config:save':           { kind: 'object' },  // config patch bag
  'config:clear':          NO_PAYLOAD,
  'config:testConnection': { kind: 'string' },
  'orders:nextBillNumber': NO_PAYLOAD,

  // ── device ────────────────────────────────────────────────────────────────
  'device:resetPreview': NO_PAYLOAD,
  'device:reset':        { force: { t: 'boolean', optional: true } },
  'device:identity':     NO_PAYLOAD,

  // ── shift / day / branch close ────────────────────────────────────────────
  'shift:current':          NO_PAYLOAD,
  'shift:stale':            NO_PAYLOAD,
  'day:gate':               NO_PAYLOAD,
  'day:current':            NO_PAYLOAD,
  'branchClose:overview':   NO_PAYLOAD,
  'branchClose:closeTill':  { device_id: { t: 'string' }, counted_cash: { t: 'number' }, notes: { t: 'string', optional: true } },
  'branchClose:confirmShift': { device_id: { t: 'string', min: 1 }, shift_id: { t: 'string', min: 1 }, counts: { t: 'any' }, reasons: { t: 'any', optional: true } },   // A452
  'branchClose:closeBranch':  { notes: { t: 'string', optional: true }, totals_confirmed: { t: 'boolean', optional: true }, without_tills: { t: 'stringArray', optional: true } },   // A452, A458, A521
  'branchClose:shiftMoney':   { device_id: { t: 'string', min: 1 }, shift_id: { t: 'string', min: 1 }, kind: { t: 'enum', values: ['float_in', 'float_out', 'expense'] }, amount: { t: 'number' }, reason: { t: 'string', optional: true }, description: { t: 'string', optional: true }, expense_category_id: { t: 'string', optional: true }, category_name: { t: 'string', optional: true }, payment_method: { t: 'string', optional: true }, count_ack: { t: 'boolean', optional: true } },   // A465; A594: count_ack
  'branchClose:cancelShiftMoney': { instruction_id: { t: 'number' } },   // A465
  'branchClose:forgetTill':   { device_id: { t: 'string', min: 1 } },   // F4 (A521: "Revoke this till")
  'branchClose:hideTill':     { device_id: { t: 'string', min: 1 } },   // A521
  'day:summary':            NO_PAYLOAD,
  'day:isManager':          NO_PAYLOAD,
  'day:conflicts':          NO_PAYLOAD,
  'day:retryConflict':      { shiftId: { t: 'string' } },
  'day:close':              { countedCash: { t: 'number' }, notes: { t: 'string', optional: true } },
  'shift:forceClose':       { reason: { t: 'string' } },
  'shift:open':             { opening_float: { t: 'number' }, drawer_label: { t: 'string', optional: true } },
  'shift:float':            { type: { t: 'enum', values: ['float_in','float_out'] }, amount: { t: 'number' }, reason: { t: 'string', optional: true }, pin: { t: 'string', optional: true }, countAck: { t: 'boolean', optional: true } },   // 0.6.37: pin; A594: countAck
  'shift:close':            { closing_float: { t: 'number' }, notes: { t: 'string', optional: true }, declared: { t: 'any', optional: true } },
  'shift:awaiting':         NO_PAYLOAD,
  'shift:canConfirm':       NO_PAYLOAD,
  'shift:closeRights':      NO_PAYLOAD,
  'shift:confirm':          { shiftId: { t: 'string', min: 1 }, pin: { t: 'string', optional: true }, counts: { t: 'any' }, reasons: { t: 'any', optional: true } },
  'shift:confirmView':      { kind: 'string' },
  'shift:remoteConfirmView': { kind: 'string' },   // A433
  'shift:remoteConfirm':    { shiftId: { t: 'string', min: 1 }, pin: { t: 'string', optional: true }, counts: { t: 'any' }, reasons: { t: 'any', optional: true } },   // A433
  'shift:zreport':          { kind: 'string' },
  'shift:history':          NO_PAYLOAD,

  // ── manage (catalogue) ────────────────────────────────────────────────────
  'manage:listProducts':        NO_PAYLOAD,
  'manage:createProduct':       { name: { t: 'string' } },
  'manage:updateProduct':       idPatch,
  'manage:listCategories':      NO_PAYLOAD,
  'manage:listStations':        NO_PAYLOAD,
  'manage:listPaymentMethods':  NO_PAYLOAD,
  'manage:createPaymentMethod': { name: { t: 'string' } },
  'manage:updatePaymentMethod': idPatch,
  'manage:deletePaymentMethod': { kind: 'string' },
  'manage:unassignedCategories':NO_PAYLOAD,
  'manage:createStation':       { name: { t: 'string' } },
  'manage:seedDefaultStations': NO_PAYLOAD,
  'manage:updateStation':       idPatch,
  'manage:deleteStation':       { kind: 'string' },
  'manage:setStationCategories':{ id: { t: 'string' }, categoryIds: { t: 'stringArray' } },
  // A414: wastage on the till (saved here first, sent later) and the expiry list (A413).
  'wastage:items':               NO_PAYLOAD,
  'wastage:record':              { reason: { t: 'string' }, note: { t: 'string', optional: true }, items: { t: 'objectArray', item: {} } },
  'wastage:state':               NO_PAYLOAD,
  'wastage:dismiss':             { kind: 'string' },
  // A545: credit sales a manager confirms or disputes (online, or kept and sent later).
  'credit:list':                 NO_PAYLOAD,
  'credit:decide':               { orderId: { t: 'string', min: 1 }, decision: { t: 'string', min: 1 }, reason: { t: 'string', optional: true } },
  'credit:awaiting':             NO_PAYLOAD,
  'credit:dismiss':              { kind: 'string' },
  'credit:customers':            { search: { t: 'string', optional: true } },   // A552: On account at the till
  'customer:create':             { name: { t: 'string' }, phone: { t: 'string' }, email: { t: 'string', optional: true }, kra_pin: { t: 'string', optional: true } },   // A595 D1
  'batches:expiring':            NO_PAYLOAD,
  'manage:createCategory':      { name: { t: 'string' } },
  'manage:updateCategory':      idPatch,
  'manage:bulkProducts':        { kind: 'objectArray' },   // rows: object[]
  'manage:listCombos':          NO_PAYLOAD,
  'manage:createCombo':         { name: { t: 'string' } },
  'manage:updateCombo':         idPatch,
  'manage:setComboItems':       { id: { t: 'string' }, items: { t: 'objectArray', item: {} } },
  'manage:listVariantGroups':   { kind: 'string' },
  'manage:updateVariantGroup':  idPatch,
  'manage:createVariantOption': { name: { t: 'string' } },
  'manage:updateVariantOption': idPatch,
  'manage:deleteVariantOption': { kind: 'string' },
  'manage:createVariantGroup':  { name: { t: 'string' } },
  'manage:deleteVariantGroup':  { kind: 'string' },
  'manage:listModifierGroups':  { kind: 'string' },
  'manage:createModifierGroup': { name: { t: 'string' } },
  'manage:deleteModifierGroup': { kind: 'string' },
  'manage:listStaff':           NO_PAYLOAD,
  'manage:listRoles':           NO_PAYLOAD,
  'manage:cachedMenu':          NO_PAYLOAD,   // A345: offline, read-only
  'manage:cachedStaff':         NO_PAYLOAD,   // A345: offline, read-only
  'manage:createStaff':         { name: { t: 'string' } },
  'manage:setStaffPin':         { id: { t: 'string', min: 1 }, pin: { t: 'string', min: 4 } },   // A448
  'manage:changeStates':        NO_PAYLOAD,   // A448
  'manage:dismissRefusedChanges': NO_PAYLOAD,   // A520
  'manage:updateStaff':         idPatch,
  'manage:getReceiptText':      NO_PAYLOAD,
  'manage:setReceiptText':      { header: { t: 'string' }, footer: { t: 'string' } },
  'manage:getContinuousOperation': NO_PAYLOAD,
  'manage:setContinuousOperation': { kind: 'boolean' },
  'manage:setReversalRule':        { key: { t: 'string', min: 1 }, value: { t: 'any' } },   // 0.6.30
  'pos:paymentMethodsEnabled':       NO_PAYLOAD,                                            // A429
  'manage:setPaymentMethodsEnabled': { kind: 'stringArray' },                                // A429
  'manage:getMpesa':                 NO_PAYLOAD,                                            // A492
  'manage:setMpesa':                 { kind: { t: 'string', optional: true }, number: { t: 'string', optional: true },
                                       account: { t: 'string', optional: true }, clear: { t: 'boolean', optional: true } },   // A492
  'pos:categoryLayout':             NO_PAYLOAD,                                            // 8n
  'pos:languages':                  NO_PAYLOAD,                                            // multilingual
  'manage:getOfficeLanguage':       NO_PAYLOAD,                                            // multilingual phase 5
  'manage:setOfficeLanguage':       { kind: 'string', min: 2 },                            // multilingual phase 5: 'en' or the second language
  'manage:setCategoryLayout':       { kind: 'enum', values: CATEGORY_LAYOUTS },              // 8n: 'panel' | 'top'
  'pos:onscreenKeyboard':           NO_PAYLOAD,                                            // owner 2026-11-09
  'manage:setOnscreenKeyboard':     { kind: 'enum', values: ONSCREEN_KEYBOARD_VALUES },      // owner 2026-11-09: 'on' | 'off'

  // ── manager (reports) ─────────────────────────────────────────────────────
  // salesSummary/topProducts/recentOrders take r?: RangeArg. The whole arg is
  // optional and every field within RangeArg is optional, so a fully-optional
  // bag accepts both an absent payload and a present partial one.
  'manager:salesSummary':   { ...rangeArg },
  'manager:topProducts':    { ...rangeArg },
  'manager:recentOrders':   { ...rangeArg },
  'manager:branchOrders':   { ...rangeArg },
  'manager:branchDay':      { ...rangeArg },   // A431 / A432
  'manager:branchShifts':   NO_PAYLOAD,   // A433
  'manager:remoteZReport':  { kind: 'string' },   // A433
  'manager:reportScope':    NO_PAYLOAD,
  'manager:resolveRange':   rangeArg,
  'manager:exportCsv':      { kind: 'object' },  // req bag
  'manager:dailyReport':    { kind: 'object' },  // req bag
  'manager:stockLevels':    NO_PAYLOAD,
  'manager:fuelSales':      NO_PAYLOAD,
  'manager:pumpStatus':     NO_PAYLOAD,
  'manager:tableOccupancy': NO_PAYLOAD,
  'manager:priceList':      NO_PAYLOAD,
  'manager:setBranchPrice': { product_id: { t: 'string' }, price: { t: 'number' } },
  'manager:clearBranchPrice':{ product_id: { t: 'string' } },
  'manager:branchReport':   NO_PAYLOAD,

  // ── expense ───────────────────────────────────────────────────────────────
  'expense:categories': NO_PAYLOAD,
  'expense:addCategory': { name: { t: 'string', min: 1 } },   // A341
  'expense:create':     { description: { t: 'string' }, amount: { t: 'number' }, expense_category_id: { t: 'string', optional: true }, paid_by: { t: 'string', optional: true }, payment_method: { t: 'string', optional: true }, category_name: { t: 'string', optional: true }, pin: { t: 'string', optional: true }, no_drawer: { t: 'boolean', optional: true } },   // 0.6.37: pin; A466: no_drawer
  'expense:list':       NO_PAYLOAD,
  'expense:range':      { ...rangeArg },

  // ── tech ──────────────────────────────────────────────────────────────────
  'tech:checkReveal':   { kind: 'string' },
  'tech:openSession':   { kind: 'string' },
  'tech:adoptFromNode': NO_PAYLOAD,
  'tech:getSession':    NO_PAYLOAD,
  'tech:closeSession':  NO_PAYLOAD,
  'tech:logAction':     { action: { t: 'string' }, detail: { t: 'any', optional: true } },
  'tech:promoteToNode': NO_PAYLOAD,
  'tech:backupNow':     NO_PAYLOAD,
  'tech:maintenance': NO_PAYLOAD,
  'tech:getGpuMode': NO_PAYLOAD,                     // A516
  'tech:setGpuMode': { mode: { t: 'string' } },      // A516
  'tech:chooseBackupDir': NO_PAYLOAD,                 // A380
  'transfers:list':     NO_PAYLOAD,                                                                       // A197
  'transfers:branches': NO_PAYLOAD,                                                                       // A197
  'transfers:create':   { to_branch_id: { t: 'string', min: 1 }, notes: { t: 'string', optional: true }, items: { t: 'any' } },   // A197
  'transfers:status':   { id: { t: 'string', min: 1 }, status: { t: 'string', min: 1 }, reason: { t: 'string', optional: true },
                          received_items: { t: 'any', optional: true }, receipt_note: { t: 'string', optional: true },
                          allow_same_user: { t: 'boolean', optional: true } },                            // A197
  // A564: another branch's stock, and asking that branch for an item (from the cloud, with the person's own sign-in).
  'branchStock:find':     { q: { t: 'string', optional: true }, product_id: { t: 'string', optional: true } },
  'branchStock:requests': NO_PAYLOAD,
  'branchStock:request':  { from_branch_id: { t: 'string', min: 1 }, product_id: { t: 'string', min: 1 }, quantity: { t: 'number' },
                            note: { t: 'string', optional: true } },
  'branchStock:decide':   { id: { t: 'string', min: 1 }, step: { t: 'string', min: 1 }, reason: { t: 'string', optional: true },
                            quantity: { t: 'number', optional: true } },
  // A571: barcode labels — the setup (this till's catalogue, the business's label, this till's label printer), print.
  'labels:setup': NO_PAYLOAD,
  'labels:save':  { settings: { t: 'any', optional: true }, printer: { t: 'any', optional: true } },
  'labels:print': { items: { t: 'any' }, path: { t: 'string', optional: true }, settings: { t: 'any', optional: true }, generate: { t: 'boolean', optional: true } },
  // A574: the business's barcode numbering (menu.edit; saved in the cloud).
  'labels:numbering': { numbering: { t: 'any' } },
  // A466: the monthly pack (A455) on the till — read, download and record for the books, from the cloud.
  'monthly:get':              { month: { t: 'string', min: 7 }, branch_id: { t: 'string', optional: true } },
  'monthly:export':           { month: { t: 'string', min: 7 }, branch_id: { t: 'string', optional: true } },
  'monthly:movements':        { month: { t: 'string', min: 7 }, branch_id: { t: 'string', optional: true } },
  'monthly:addMovement':      { movement_date: { t: 'string', min: 10 }, method: { t: 'string', min: 1 }, kind: { t: 'string', min: 1 },
                                amount: { t: 'number' }, note: { t: 'string', optional: true }, branch_id: { t: 'string', optional: true } },
  'monthly:removeMovement': { id: { t: 'string', min: 1 } },
  'tech:setBackupDir': { dir: { t: 'any', optional: true } },   // A380: a folder, or null for the default (A600: null was refused as missing)
  // A600: Manager › Settings › Backup (owner / manager / technician; restore the owner or a technician).
  'backup:status':            NO_PAYLOAD,
  'backup:now':               NO_PAYLOAD,
  'backup:chooseDir':         NO_PAYLOAD,
  'backup:setDir':            { dir: { t: 'any', optional: true } },   // a folder, or null for the default
  'backup:chooseRestoreFile': NO_PAYLOAD,
  'backup:restore':           { token: { t: 'string', min: 1 }, confirm: { t: 'string' } },
  // A602: the history upload's progress and the owner's choices (how far back, quiet hours) — the Backup panel's people.
  'historyUpload:status':      NO_PAYLOAD,
  'historyUpload:setSettings': { window: { t: 'string', optional: true }, quietFrom: { t: 'string', optional: true }, quietTo: { t: 'string', optional: true } },
  'tech:query':         { sql: { t: 'string' } },
  'tech:status':        NO_PAYLOAD,
  'tech:testConnection':NO_PAYLOAD,
  'tech:logTail':       { lines: { t: 'number', optional: true, int: true } },
  'tech:sendLogs':      NO_PAYLOAD,   // A519
  'tech:saveLog':       NO_PAYLOAD,   // A519
  'install:checkTerminalCode': { code: { t: 'string', min: 1 }, branch_id: { t: 'string', optional: true } },   // A519
  // A606: the customer screen — the POS's sale as the customer sees it (cleaned in main), the page's reads, the setup.
  'customerDisplay:update':   { kind: 'object' },
  'customerDisplay:current':  NO_PAYLOAD,
  'customerDisplay:content':  NO_PAYLOAD,
  'customerDisplay:slide':    { key: { t: 'string', min: 1 } },
  'customerDisplay:status':   NO_PAYLOAD,
  'customerDisplay:set':      { enabled: { t: 'boolean' }, displayId: { t: 'any', optional: true } },
  'customerDisplay:test':     NO_PAYLOAD,
  'customerDisplay:identify': NO_PAYLOAD,
  // A607: customer details at the counter (main/ipc/customerDetails.ts) — the request and the answer are cleaned in main
  // (customerDetails.ts sanitiseAsk / cleanAnswer); the answer is accepted only from the customer screen's own page.
  'customer:saleInfo':          NO_PAYLOAD,
  'customer:loyaltyPoints':     { kind: 'string', min: 1 },   // owner 2026-11-04: the customer's id
  'customerDisplay:askable':    NO_PAYLOAD,
  'customerDisplay:ask':        { id: { t: 'string', min: 4 }, purpose: { t: 'string' } },
  'customerDisplay:cancelAsk':  { id: { t: 'string', optional: true } },
  'customerDisplay:answer':     { id: { t: 'string', min: 1 } },
  'customerDisplay:setTouch':   { on: { t: 'boolean' } },
  'mpesa:stkOffered':           NO_PAYLOAD,
  'mpesa:stkStart':             { phone: { t: 'string', min: 1 }, amount: { t: 'number' }, ref: { t: 'string', min: 1 } },
  'mpesa:stkReset':             NO_PAYLOAD,
  'mpesa:stkState':             NO_PAYLOAD,
  'mpesa:receivedList':         { amount: { t: 'number', optional: true }, ref: { t: 'string', optional: true } },
  'mpesa:receivedClaim':        { trans_id: { t: 'string', min: 1 }, sale_ref: { t: 'string', min: 1 } },
  'mpesa:receivedRelease':      { trans_id: { t: 'string', min: 1 }, sale_ref: { t: 'string', min: 1 } },
};
