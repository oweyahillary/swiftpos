/**
 * desktopSchema.ts — the desktop schema generation this server expects.
 *
 * Single source of truth, because two routes need it and they must never
 * disagree: /api/sync/push decides whether to warn a till that it is behind, and
 * /api/devices/fleet shows an operator which tills those are. Duplicating the
 * number would let the warning and the screen diverge on the next deploy, and the
 * screen would say every till was current while the push said otherwise.
 *
 * WHEN TO MOVE THESE
 *   REQUIRED — raise whenever a till needs a newer local schema to send everything
 *              the server now stores. A till below this keeps trading and syncing
 *              and is merely reported as behind. Raising it is cheap and honest.
 *
 *   HARD_MIN — raise ONLY when older payloads are genuinely incompatible, because
 *              a till below this is refused outright. Raising it for tidiness
 *              turns a deploy into a fleet-wide outage in the middle of service.
 *
 * Pairs with LOCAL_SCHEMA_VERSION in apps/desktop/src/main/localDb.ts. Both move
 * together, or the check means nothing.
 */

/**
 * Schema 45 = branch replication: per-device `seq` on the five replicated
 * tables, node_queue, peer_cursors, outbox_cursors — plus orders.pump_id.
 *
 * Moved 43 → 45 in one step. 44 (device_id on expenses and float_transactions)
 * was written but no till was ever built from it, so it never existed in the
 * field and there is nothing to be compatible with.
 *
 * This one has to move with the till release rather than after it. A till on 44
 * acting as the branch NODE would ingest peer rows with no seq, and every one of
 * them would be invisible to the cursor that decides what still needs
 * replicating — so the peer would re-offer its whole history every pass and the
 * node would refuse it every pass.
 */
/**
 * Schema 52 = per-terminal `kitchen_exclusions_override` (A66). Local-only, but
 * REQUIRED moves with LOCAL_SCHEMA_VERSION by convention (the test enforces
 * equality) so the "behind" check stays meaningful; a till on 51 keeps trading
 * and syncing and is merely shown as behind until it takes the A66 build.
 */
/** Schema 53 = branding.receipt_logo_enabled (A311). Pulled only; same convention. */
/** Schema 54 = branding.theme_id (A325). Pulled only; same convention. */
/** Schema 55 = orders.origin (cross-sync stage 1: the web's sales downloaded onto a till). Pulled only; same convention. */
/** Schema 56 = device_config.web_pos_enabled (A346: the till shows Stock only with the web POS). Pulled only; same convention. */
/** Schema 57 = A365 shift confirmation (declared / confirmed methods on shifts). A till on 56 keeps trading and syncing;
 *  its closes simply carry no declaration, so nothing of its awaits a manager. */
/** Schema 58 = A367 order notes (orders.notes, order_items.notes, device_config.order_note_picks). A till on 57 keeps
 *  trading; its sales simply carry no notes. */
/** 59 = 0.6.27: POS switches, delivery fee, expense method, confirm reasons. Additive; a till on 58 keeps syncing. */
/** 60 = 0.6.28: kitchen_lines (local) and kitchen_voids (pushed, migration 112). A till on 59 keeps syncing; it simply
 *  sends no kitchen voids. */
/** 61 = 0.6.30: pending_reversals (offline voids/refunds, replayed to /api/orders/:id/void|refund) and
 *  device_config.reversal_rules (pulled). A till on 60 keeps syncing; it simply cannot void or refund offline. */
/** 62 = 0.6.31: products.show_days (pulled; migration 113). A till on 61 keeps syncing; it shows every product every day. */
/** 63 = 0.6.33: orders.delivery_free (free delivery; migration 115). A till on 62 keeps syncing; its deliveries are paid. */
/** 64 = 0.6.34: device_config.business_day_cutoff (pulled). A till on 63 keeps syncing; its day ends at midnight. */
/** 65 = 0.6.35: device_config.support_contact (pulled). A till on 64 keeps syncing; its Help shows SwiftPOS support. */
/** 66 = 0.6.37: device_config.cashier_history_methods (pulled) and expenses/float_transactions.approved_by (pushed;
 *  migration 118). A till on 65 keeps syncing; its cashiers see every method and its pay-outs carry no approver. */
/** 67 = A394: device_config.stock_count_freeze (pulled). A till on 66 keeps syncing; it simply does not stop selling an
 *  item a frozen stock count is counting (the count still takes its sales into account). */
/** 68 = A416: device_config.cashier_sees_shift_sales (pulled). A till on 67 keeps syncing; its cashiers simply do not see
 *  their sales at close (the switch's default). */
/** 69 = A429: device_config.payment_methods_enabled (pulled). A till on 68 keeps syncing; it simply shows its old
 *  built-in payment buttons, not the branch's choice. */
/** 71 = A448: local_changes (local only — changes made on the till, sent through POST /api/changes). A till on 70 keeps
 *  syncing; its manager screens simply write to the cloud first, as before. */
/** 70 = A445: offers (pulled) and orders.offer_discount / orders.offers (the order payload). A till on 69 keeps syncing;
 *  it simply applies no offers (its sales carry none, so the cloud applies none to them). */
/** 72 = the till sync audit (2026-10-14): sync_queue.drawer_wait_at, sync_error on the cash tables, an index — all local only.
 *  A till on 71 keeps syncing; it simply keeps the old order of its sale queue. */
/** 73 = A537: menus and categories.menu_id (both pulled; migration 155). A till on 72 keeps syncing; its sale screen
 *  simply shows no menus (the plain category list). */
/** 74 = A544: branch_branding (pulled; migration 156). A till on 73 keeps syncing; it simply wears the business's
 *  branding, not its branch's override. */
/** 75 = A552: credit_customers (pulled — the customers a till sells to on account, GET /api/pos/credit-customers) and
 *  customer_credit_transactions.synced_at (local). A till on 74 keeps syncing; it simply offers no On account. */
/** 76 = A578: menus.availability (pulled — a menu's hours; migration 165). A till on 75 keeps syncing; it simply shows
 *  every menu all day, as before. */
/** 77 = A577: products.sold_by / unit_label and device_config.scale_barcodes (all pulled). A till on 76 keeps syncing; it
 *  simply sells every item each (no weight keypad) and reads no scale labels. */
/** 78 = A607: orders.buyer_kra_pin (the order payload; migration 181). A till on 77 keeps syncing; its sales simply carry
 *  no buyer KRA PIN (eTIMS then uses the attached customer's PIN, if any). */
/** 79 = A619: device_config.platform_prices and products.platform_prices (both pulled; migration 187). A POS on 78 keeps
 *  syncing; its sales simply stay at normal prices whatever the method (the cloud prices a sale for a platform only when
 *  the sale claims it). */
/** 80 = multilingual phase 3: name_second on the menu tables and menus (all pulled; migrations 215, 216). A POS on 79 keeps syncing; its
 *  screens and printouts simply show the English names. */
export const REQUIRED_DESKTOP_SCHEMA = 80;

/** 42 still sends valid rows; it just omits covers. Not worth blocking a till. */
export const HARD_MIN_DESKTOP_SCHEMA = 41;
