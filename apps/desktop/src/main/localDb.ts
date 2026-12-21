// Local SQLite database — offline-first POS terminal
import Database from 'better-sqlite3';
import path from 'path';
import { randomUUID } from 'node:crypto';
import { app } from 'electron';
import { monoRasterFromRGBA, monoRasterToString } from '@swiftpos/printing';
import { validateBrandingWrite } from './brandingGuard';
import { branchBrandingFromWire, resolveBranchBranding, type BranchBranding } from '@zaptill/core/branchBranding';   // A544
import { applyPendingRestore } from './restoreSwap';   // A600

// Resolved lazily, NOT at import time.
//
// app.getPath('userData') was being read while this module loaded, and imports
// hoist — so nothing could run before it. That made it impossible to relocate
// the folder on startup, because the path was already fixed by the time any
// migration code could execute. Deferring it to first use costs nothing and
// leaves that window open.
export function getDbPath(): string {
  return path.join(app.getPath('userData'), 'swiftpos.db');
}

let _db: Database.Database | null = null;

/** Closes the handle so the file can be deleted. Used only by device:reset. */
export function closeLocalDb(): void {
  try { _db?.close(); } catch { /* already closed */ }
  _db = null;
}

export function getLocalDb(): Database.Database {
  if (_db) return _db;

  // A600: a restore chosen on Manager › Settings › Backup is swapped in here, before the file is opened.
  applyPendingRestore(getDbPath());
  _db = new Database(getDbPath());
  _db.pragma('journal_mode = WAL');
  _db.pragma('foreign_keys = ON');

  initSchema(_db);
  return _db;
}

function initSchema(db: Database.Database) {
  db.exec(`
    -- ── Auth / session ──────────────────────────────────────
    CREATE TABLE IF NOT EXISTS session (
      id          INTEGER PRIMARY KEY CHECK (id = 1),
      token       TEXT NOT NULL,
      refresh_token TEXT,
      user_id     TEXT NOT NULL,
      business_id TEXT NOT NULL,
      business_name TEXT NOT NULL,
      currency    TEXT NOT NULL DEFAULT 'KES',
      logged_in_at TEXT NOT NULL
    );

    -- ── Device configuration ───────────────────────────────
    -- Singleton row written once at first-run install (see deviceConfig.ts).
    -- Holds the runtime server URL, deploy mode, bound branch and business type.
    -- Its presence (configured=1) is what App.tsx uses to decide install vs login.
    CREATE TABLE IF NOT EXISTS device_config (
      id            INTEGER PRIMARY KEY CHECK (id = 1),
      deploy_mode   TEXT NOT NULL DEFAULT 'cloud',
      server_url    TEXT NOT NULL,
      branch_id     TEXT,
      business_type TEXT,
      device_name   TEXT,
      device_id     TEXT,
      device_role   TEXT NOT NULL DEFAULT 'till',
      node_url      TEXT,
      configured    INTEGER NOT NULL DEFAULT 0,
      created_at    TEXT NOT NULL,
      updated_at    TEXT NOT NULL
    );

    -- ── Offline sign-in cache ────────────────────────────────────────────────
    --
    -- One row per staff member who has signed in ON THIS TERMINAL while online,
    -- so a line fault does not stop the floor starting a shift. See pinCache.ts
    -- for what is deliberately NOT here: no override_pin_hash, no legacy hash
    -- format, and nothing at all when safeStorage cannot wrap it.
    --
    -- pin_hash_enc is safeStorage-wrapped (DPAPI on Windows), base64. It is
    -- machine+user bound, so a copied .db is useless on another machine.
    CREATE TABLE IF NOT EXISTS staff_pin_cache (
      staff_id     TEXT PRIMARY KEY,
      name         TEXT NOT NULL,
      role_name    TEXT,
      branch_id    TEXT NOT NULL,
      permissions  TEXT NOT NULL DEFAULT '{}',
      pin_hash_enc TEXT NOT NULL,
      cached_at    TEXT NOT NULL
    );

    -- Branch NODE roster (PHASE5 §4a / A17). Node-only: the whole branch's active
    -- staff, pulled from GET /api/pos/branch-staff, so the node can authenticate
    -- a peer's cashier offline (POST /node/verify-pin). Hashes wrapped with
    -- safeStorage, exactly like staff_pin_cache. Unlike that cache there is NO
    -- cached_at / TTL — a node is the branch's authority and its roster is valid
    -- until replaced (§4e). Replaced wholesale on each pull so a deactivated
    -- staff member disappears here too.
    CREATE TABLE IF NOT EXISTS branch_staff (
      staff_id              TEXT PRIMARY KEY,
      name                  TEXT NOT NULL,
      role_name             TEXT,
      branch_id             TEXT NOT NULL,
      permissions           TEXT NOT NULL DEFAULT '{}',
      pin_hash_enc          TEXT NOT NULL,
      override_pin_hash_enc  TEXT,
      status                TEXT NOT NULL DEFAULT 'active',
      updated_at            TEXT
    );

    -- ── Held orders (restaurant tabs) ────────────────────────────────────────
    --
    -- These are OPEN TABLES. Until 2026-08-08 they lived in the renderer's
    -- localStorage as a single JSON blob, read through a swallowing catch that
    -- returned an empty list. A truncated write — a power cut mid-persist, which
    -- a restaurant till on unprotected mains meets eventually — made the parse
    -- throw and the app report ZERO open tables. The food is already cooked and
    -- the KOTs are on the pass; there is no bill for any of it, and no error.
    --
    -- One row per tab, so a corrupt row costs one table rather than all of them,
    -- and better-sqlite3's synchronous writes land or don't — no half-written
    -- blob. Still deliberately LOCAL-ONLY and out of sync_queue: a held order
    -- has no payment, so it is not yet an order. It joins the queue when charged.
    --
    -- The cart column stays JSON: it carries per-line kotSent flags and nested
    -- variant and modifier selections; normalising it would buy nothing — nothing
    -- queries inside a held cart.
    --
    -- NOT cleared by clearCatalogue(). Logging out mid-service must not bin the
    -- floor's open tables; the same reasoning that keeps orders and sync_queue.
    CREATE TABLE IF NOT EXISTS held_orders (
      id              TEXT PRIMARY KEY,
      order_number    TEXT NOT NULL,
      label           TEXT NOT NULL,
      order_type      TEXT NOT NULL,
      table_number    TEXT NOT NULL DEFAULT '',
      delivery_person TEXT,
      cart            TEXT NOT NULL,
      held_at         TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_held_orders_held_at ON held_orders(held_at);

    -- ── Client branding (A295) — synced down from cloud, remote wins ──────────
    -- One row per business (a till serves one). Populated by the branding sync (a
    -- later cloud slice); until then the table is empty and PinPage renders the
    -- SwiftPOS default via resolveBranding (shared/contrast.ts). LOCAL mirror of the
    -- cloud business_branding; NOT cleared by clearCatalogue() — a logout must not
    -- un-brand the till; it re-syncs anyway. accent_hex may be null (logo-only, or
    -- nothing set); logo_png is base64/data-uri; logo_receipt is the thermal mono
    -- raster (later slice), null until built.
    CREATE TABLE IF NOT EXISTS branding (
      business_id   TEXT PRIMARY KEY,
      accent_hex    TEXT,
      logo_png      TEXT,
      logo_receipt  TEXT,
      synced_at     TEXT,
      receipt_logo_enabled INTEGER NOT NULL DEFAULT 0,
      theme_id      TEXT,
      primary_hex   TEXT,
      secondary_hex TEXT,
      logo_url      TEXT          -- the Cloudinary URL whose bytes are cached in logo_png for the offline lock screen, else null
    );

    -- ── Active staff (PIN login) — singleton, layered on top of till session ─
    CREATE TABLE IF NOT EXISTS staff_session (
      id            INTEGER PRIMARY KEY CHECK (id = 1),
      staff_id      TEXT NOT NULL,
      staff_name    TEXT NOT NULL,
      role_name     TEXT,
      branch_id     TEXT NOT NULL,
      branch_name   TEXT,
      permissions   TEXT NOT NULL DEFAULT '{}',
      token         TEXT NOT NULL,
      refresh_token TEXT,
      logged_in_at  TEXT NOT NULL
    );

    -- ── Catalogue (synced down, remote wins) ────────────────
    CREATE TABLE IF NOT EXISTS categories (
      id          TEXT PRIMARY KEY,
      name        TEXT NOT NULL,
      color       TEXT,
      icon        TEXT,
      sort_order  INTEGER DEFAULT 0,
      status      TEXT DEFAULT 'active',
      synced_at   TEXT
    );

    CREATE TABLE IF NOT EXISTS products (
      id            TEXT PRIMARY KEY,
      category_id   TEXT,
      name          TEXT NOT NULL,
      description   TEXT,
      base_price    REAL NOT NULL DEFAULT 0,
      image_url     TEXT,
      has_variants  INTEGER DEFAULT 0,
      has_modifiers INTEGER DEFAULT 0,
      track_stock   INTEGER DEFAULT 1,
      status        TEXT DEFAULT 'active',
      synced_at     TEXT
    );

    -- Monotonic counters, currently just the bill sequence. Kept in its own
    -- table rather than device_config so the increment is one small atomic
    -- transaction with no read-modify-write race between windows. Deliberately
    -- NOT using UPDATE...RETURNING, which needs SQLite 3.35+ and would fail at
    -- runtime on a till rather than at build time.
    CREATE TABLE IF NOT EXISTS counters (
      name  TEXT PRIMARY KEY,
      value INTEGER NOT NULL DEFAULT 0
    );

    -- Combo component definitions, refreshed by each catalogue pull. A combo is
    -- sold as ONE cart line; these rows exist so the dispatcher and kitchen
    -- tickets can expand it. is_kitchen is denormalised from the component's
    -- own category so ticket printing never needs a join while offline.
    CREATE TABLE IF NOT EXISTS combo_items (
      combo_id    TEXT NOT NULL,
      product_id  TEXT NOT NULL,
      name        TEXT NOT NULL,
      quantity    INTEGER NOT NULL DEFAULT 1,
      sort_order  INTEGER NOT NULL DEFAULT 0,
      is_kitchen  INTEGER NOT NULL DEFAULT 0,
      synced_at   TEXT,
      PRIMARY KEY (combo_id, product_id)
    );

    CREATE TABLE IF NOT EXISTS variant_groups (
      id          TEXT PRIMARY KEY,
      product_id  TEXT NOT NULL,
      name        TEXT NOT NULL,
      required    INTEGER DEFAULT 0,
      sort_order  INTEGER DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS variant_options (
      id                TEXT PRIMARY KEY,
      variant_group_id  TEXT NOT NULL,
      name              TEXT NOT NULL,
      price_adjustment  REAL DEFAULT 0,
      sort_order        INTEGER DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS modifier_groups (
      id          TEXT PRIMARY KEY,
      product_id  TEXT NOT NULL,
      name        TEXT NOT NULL,
      min_select  INTEGER DEFAULT 0,
      max_select  INTEGER,
      sort_order  INTEGER DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS modifier_options (
      id                 TEXT PRIMARY KEY,
      modifier_group_id  TEXT NOT NULL,
      name               TEXT NOT NULL,
      price              REAL DEFAULT 0,
      sort_order         INTEGER DEFAULT 0
    );

    -- ── Branches ────────────────────────────────────────────
    CREATE TABLE IF NOT EXISTS branches (
      id          TEXT PRIMARY KEY,
      name        TEXT NOT NULL,
      is_main     INTEGER DEFAULT 0
    );

    -- ── Dining tables (synced down, remote wins) ────────────
    -- Reference data for the restaurant table map. slot_type also covers
    -- parking bays ('parking_bay') for when that mode ports over.
    CREATE TABLE IF NOT EXISTS tables (
      id          TEXT PRIMARY KEY,
      name        TEXT NOT NULL,
      capacity    INTEGER DEFAULT 4,
      sort_order  INTEGER DEFAULT 0,
      slot_type   TEXT DEFAULT 'dining',
      pos_x       REAL,
      pos_y       REAL,
      zone        TEXT,
      shape       TEXT,
      synced_at   TEXT
    );

    -- Fuel pumps (petrol stations). Synced down, remote wins. The fuel product
    -- (name + price/litre) is resolved by joining fuel_product_id -> products,
    -- so pumps carry no price of their own.
    CREATE TABLE IF NOT EXISTS pumps (
      id              TEXT PRIMARY KEY,
      branch_id       TEXT,
      fuel_product_id TEXT,
      name            TEXT NOT NULL,
      status          TEXT DEFAULT 'idle',
      sort_order      INTEGER DEFAULT 0,
      synced_at       TEXT
    );

    CREATE TABLE IF NOT EXISTS stock_levels (
      product_id  TEXT NOT NULL,
      branch_id   TEXT NOT NULL,
      quantity    INTEGER NOT NULL DEFAULT 0,
      low_stock_threshold INTEGER NOT NULL DEFAULT 5,
      synced_at   TEXT,
      PRIMARY KEY (product_id, branch_id)
    );

    CREATE TABLE IF NOT EXISTS stock_movements (
      id              TEXT PRIMARY KEY,
      product_id      TEXT NOT NULL,
      branch_id       TEXT NOT NULL,
      movement_type   TEXT NOT NULL,
      quantity_change INTEGER NOT NULL,
      quantity_after  INTEGER NOT NULL,
      notes           TEXT,
      created_at      TEXT NOT NULL
    );

    -- ── Orders (written locally, synced up) ─────────────────
    CREATE TABLE IF NOT EXISTS orders (
      id            TEXT PRIMARY KEY,
      business_id   TEXT NOT NULL,
      branch_id     TEXT NOT NULL,
      order_number  TEXT NOT NULL UNIQUE,
      order_type    TEXT DEFAULT 'retail',
      status        TEXT DEFAULT 'completed',
      subtotal      REAL NOT NULL,
      vat_amount    REAL NOT NULL,
      discount_amount REAL DEFAULT 0,
      total         REAL NOT NULL,
      created_at    TEXT NOT NULL,
      device_id     TEXT,
      sync_status   TEXT DEFAULT 'pending'
    );

    CREATE TABLE IF NOT EXISTS order_items (
      id            TEXT PRIMARY KEY,
      order_id      TEXT NOT NULL,
      product_id    TEXT NOT NULL,
      product_name  TEXT NOT NULL,
      category_name TEXT,
      unit_price    REAL NOT NULL,
      quantity      INTEGER NOT NULL,
      subtotal      REAL NOT NULL
    );

    -- Custom payment methods (A96), cached from /api/pos/init so they appear as
    -- tender options offline. Built-in Cash/M-Pesa/Card are not stored here.
    -- Replaced wholesale on each pull. Local mirror only, never pushed.
    CREATE TABLE IF NOT EXISTS payment_methods (
      code       TEXT PRIMARY KEY,
      name       TEXT NOT NULL,
      sort_order INTEGER NOT NULL DEFAULT 0
    );

    -- Local-only (never synced). The exact order payload that printed, kept so
    -- any recent order can be reprinted byte-identically from Order History
    -- (register A94) — replayed through the same queueThermal path as the
    -- original, marked "Duplicate Print". Pruned to the last 200 per boot.
    CREATE TABLE IF NOT EXISTS receipt_payloads (
      order_id   TEXT PRIMARY KEY,
      payload    TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS order_item_variants (
      id                   TEXT PRIMARY KEY,
      order_item_id        TEXT NOT NULL,
      variant_group_name   TEXT NOT NULL,
      variant_option_name  TEXT NOT NULL,
      price_adjustment     REAL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS order_item_modifiers (
      id                    TEXT PRIMARY KEY,
      order_item_id         TEXT NOT NULL,
      modifier_group_name   TEXT NOT NULL,
      modifier_option_name  TEXT NOT NULL,
      price                 REAL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS payments (
      id              TEXT PRIMARY KEY,
      order_id        TEXT NOT NULL,
      method          TEXT NOT NULL,
      amount          REAL NOT NULL,
      amount_tendered REAL NOT NULL,
      change_given    REAL DEFAULT 0,
      reference       TEXT,
      status          TEXT DEFAULT 'completed',
      created_at      TEXT NOT NULL,
      sync_status     TEXT DEFAULT 'pending'
    );

    -- ── Sync queue ──────────────────────────────────────────
    CREATE TABLE IF NOT EXISTS sync_queue (
      id          INTEGER PRIMARY KEY AUTOINCREMENT,
      order_id    TEXT NOT NULL UNIQUE,
      payload     TEXT NOT NULL,
      attempts    INTEGER DEFAULT 0,
      last_error  TEXT,
      created_at  TEXT NOT NULL,
      status      TEXT DEFAULT 'pending'
    );

    -- ── Customer credit ledger (offline) ────────────────────
    CREATE TABLE IF NOT EXISTS customer_credit_transactions (
      id            TEXT PRIMARY KEY,
      customer_id   TEXT NOT NULL,
      branch_id     TEXT,
      order_id      TEXT,
      type          TEXT NOT NULL,
      amount        REAL NOT NULL,
      created_at    TEXT NOT NULL,
      sync_status   TEXT DEFAULT 'pending'
    );

    -- A552: the customers this till may sell to on account (pulled: GET /api/pos/credit-customers, or the branch server's
    -- copy). credit_balance is the cloud's; the till adds its own sales on account the cloud had not taken when it was
    -- read (pulled_at, this till's clock — creditSale.ts). Replaced on every pull.
    CREATE TABLE IF NOT EXISTS credit_customers (
      id             TEXT PRIMARY KEY,
      name           TEXT NOT NULL,
      phone          TEXT,
      status         TEXT DEFAULT 'active',
      credit_limit   REAL NOT NULL DEFAULT 0,
      credit_balance REAL NOT NULL DEFAULT 0,
      pulled_at      TEXT NOT NULL
    );

    -- ════════════════════════════════════════════════════════
    -- Phase B — attribution + offline operational reporting
    -- See syncEngine.ts SYNC_DIRECTION for the per-table sync direction.
    -- ════════════════════════════════════════════════════════

    -- Staff reference data. PULL-DOWN, remote wins — never edited on the till.
    -- Gives offline shift/EOD reports real cashier names, not just ids.
    CREATE TABLE IF NOT EXISTS users (
      id          TEXT PRIMARY KEY,
      name        TEXT NOT NULL,
      role_name   TEXT,
      status      TEXT DEFAULT 'active',
      synced_at   TEXT
    );

    -- Cash-up shifts. PUSH-UP, local origin — opened/closed at the till offline,
    -- then synced to the server (which has /api/shifts/open|close|float).
    CREATE TABLE IF NOT EXISTS shifts (
      id              TEXT PRIMARY KEY,
      business_id     TEXT NOT NULL,
      branch_id       TEXT NOT NULL,
      cashier_id      TEXT NOT NULL,
      opened_at       TEXT NOT NULL,
      closed_at       TEXT,
      status          TEXT NOT NULL DEFAULT 'open',
      opening_float   REAL NOT NULL DEFAULT 0,
      closing_float   REAL,
      expected_cash   REAL,
      cash_variance   REAL,
      notes           TEXT,
      created_at      TEXT NOT NULL,
      sync_status     TEXT NOT NULL DEFAULT 'pending'
    );

    -- ── Print stations ────────────────────────────────────────────────────────
    -- Mirrors public.print_stations / category_stations (migration 44). PULL-DOWN:
    -- defined once in the manager screen and pulled by every till, so three
    -- terminals cannot disagree about where an order prints.
    --
    -- Replaces categories.is_kitchen as the routing authority. That boolean is why
    -- 3PC Chicken never reached the kitchen: routing was one tick box on the
    -- category, nobody had ticked it, and nothing said so.
    --
    -- The PRINTER is deliberately not here. A station is a business idea ("Grill");
    -- which physical printer serves it is a property of THIS terminal, so that
    -- binding lives in the local printer settings keyed on station_id.
    CREATE TABLE IF NOT EXISTS print_stations (
      id          TEXT PRIMARY KEY,
      name        TEXT NOT NULL,
      -- kitchen = prepared items only; dispatch = everything, for packing;
      -- receipt = the customer copy, item names and not itemised.
      kind        TEXT NOT NULL DEFAULT 'kitchen',
      sort_order  INTEGER NOT NULL DEFAULT 0,
      active      INTEGER NOT NULL DEFAULT 1,
      synced_at   TEXT
    );

    CREATE TABLE IF NOT EXISTS category_stations (
      category_id TEXT NOT NULL,
      station_id  TEXT NOT NULL,
      PRIMARY KEY (category_id, station_id)
    );

    CREATE INDEX IF NOT EXISTS category_stations_station_idx ON category_stations (station_id);

    -- ── Trading days, per till ────────────────────────────────────────────────
    -- Mirrors public.business_days (migration 41). One row per TILL per trading
    -- date. Opens implicitly when the first cashier opens a drawer that date;
    -- closes only when a MANAGER counts the cash.
    --
    -- Local origin, PUSH-UP. This table is the authority while offline: the till
    -- must be able to refuse a sale at 6am with no network, so the gate cannot
    -- live on the server.
    CREATE TABLE IF NOT EXISTS business_days (
      id            TEXT PRIMARY KEY,
      business_id   TEXT NOT NULL,
      branch_id     TEXT NOT NULL,
      device_id     TEXT,
      terminal_code TEXT,
      -- LOCAL calendar date at this till, 'YYYY-MM-DD'. Taken from the machine's
      -- own clock, not derived from a timestamp: the terminal is physically in
      -- the shop, so it is the authority on which trading day a sale belongs to.
      business_date TEXT NOT NULL,
      opened_at     TEXT NOT NULL,
      opened_by     TEXT,
      closed_at     TEXT,
      closed_by     TEXT,           -- MUST be a manager
      status        TEXT NOT NULL DEFAULT 'open',
      -- The manager's independent count at day close. This is the SECOND count:
      -- each cashier already counted their own drawer blind at their own close.
      counted_cash  REAL,
      expected_cash REAL,
      cash_variance REAL,
      notes         TEXT,
      created_at    TEXT NOT NULL,
      sync_status   TEXT NOT NULL DEFAULT 'pending'
    );

    -- One day row per till per date.
    CREATE UNIQUE INDEX IF NOT EXISTS business_days_till_date
      ON business_days (branch_id, COALESCE(device_id, ''), business_date);

    -- The rule itself, in the database rather than only in code: a till may have
    -- ONE open day at a time. So "you cannot start a new day until yesterday's
    -- is closed" survives a bug in the calling code.
    CREATE UNIQUE INDEX IF NOT EXISTS business_days_one_open_per_till
      ON business_days (branch_id, COALESCE(device_id, ''))
      WHERE status = 'open';

    CREATE INDEX IF NOT EXISTS business_days_date_idx ON business_days (business_date DESC);

    -- Float in/out movements within a shift. PUSH-UP, local origin.
    CREATE TABLE IF NOT EXISTS float_transactions (
      id          TEXT PRIMARY KEY,
      shift_id    TEXT NOT NULL,
      branch_id   TEXT NOT NULL,
      cashier_id  TEXT NOT NULL,
      type        TEXT NOT NULL,          -- 'float_in' | 'float_out'
      amount      REAL NOT NULL,
      reason      TEXT,
      created_at  TEXT NOT NULL,
      sync_status TEXT NOT NULL DEFAULT 'pending'
    );

    -- Petty-cash / operating expenses recorded at the till. PUSH-UP, local origin.
    CREATE TABLE IF NOT EXISTS expenses (
      id                  TEXT PRIMARY KEY,
      business_id         TEXT NOT NULL,
      branch_id           TEXT NOT NULL,
      expense_category_id TEXT,
      description         TEXT NOT NULL,
      amount              REAL NOT NULL,
      paid_by             TEXT,
      expense_date        TEXT NOT NULL,
      shift_id            TEXT,
      created_at          TEXT NOT NULL,
      sync_status         TEXT NOT NULL DEFAULT 'pending'
    );

    -- ── 0.6.28 (60): what went to the kitchen, and what was taken back ─────────
    -- kitchen_lines — LOCAL ONLY. One row per cart line per order number: how many are on a kitchen ticket (sent_qty)
    -- and how many were voided since. A row stays 'open' until the order is paid ('paid') or every sent item is voided
    -- ('voided'). It is what makes a sent order impossible to lose: Clear, a crash or a restart leaves the row, End
    -- Shift lists it (with 'kitchen_void_approval' it blocks), and item_json rebuilds the line. Never pushed — the sale
    -- or the void is the record the cloud gets.
    CREATE TABLE IF NOT EXISTS kitchen_lines (
      order_number  TEXT NOT NULL,
      line_id       TEXT NOT NULL,
      product_id    TEXT,
      product_name  TEXT NOT NULL,
      unit_price    REAL NOT NULL DEFAULT 0,
      sent_qty      REAL NOT NULL DEFAULT 0,
      voided_qty    REAL NOT NULL DEFAULT 0,
      item_json     TEXT,
      order_type    TEXT,
      table_number  TEXT,
      shift_id      TEXT,
      cashier_id    TEXT,
      device_id     TEXT,
      status        TEXT NOT NULL DEFAULT 'open',
      first_sent_at TEXT NOT NULL,
      updated_at    TEXT NOT NULL,
      PRIMARY KEY (order_number, line_id)
    );
    CREATE INDEX IF NOT EXISTS idx_kitchen_lines_open ON kitchen_lines(status, shift_id);

    -- kitchen_voids — PUSHED (/api/sync/push, migration 112). One row per line taken back after it was sent: what, how
    -- many, what it would have sold for, why, whether it was already cooked, who rang it and who approved it.
    CREATE TABLE IF NOT EXISTS kitchen_voids (
      id               TEXT PRIMARY KEY,
      business_id      TEXT,
      branch_id        TEXT,
      shift_id         TEXT,
      order_number     TEXT NOT NULL,
      order_id         TEXT,
      product_id       TEXT,
      product_name     TEXT NOT NULL,
      quantity         REAL NOT NULL,
      unit_price       REAL NOT NULL DEFAULT 0,
      amount           REAL NOT NULL DEFAULT 0,
      reason           TEXT NOT NULL,
      note             TEXT,
      cooked           INTEGER NOT NULL DEFAULT 0,
      cashier_id       TEXT,
      cashier_name     TEXT,
      approved_by      TEXT,
      approved_by_name TEXT,
      device_id        TEXT,
      created_at       TEXT NOT NULL,
      sync_status      TEXT NOT NULL DEFAULT 'pending'
    );
    CREATE INDEX IF NOT EXISTS idx_kitchen_voids_shift ON kitchen_voids(shift_id);

    -- ── 0.6.30 (61): voids and refunds made while the till could not reach the cloud (A336 stage 3) ──────────────
    -- pending_reversals — LOCAL, replayed one by one to POST /api/orders/:id/void|refund (not /api/sync/push) once the
    -- sale itself is on the cloud. The till applied it at the counter (the order is voided / the refund rows are
    -- written); this row carries who approved it (the manager whose PIN the till checked) and when, so the cloud
    -- records the same thing. sync_status: pending → synced, or refused (the cloud said no, nothing a retry fixes).
    CREATE TABLE IF NOT EXISTS pending_reversals (
      id               TEXT PRIMARY KEY,
      order_id         TEXT NOT NULL,
      kind             TEXT NOT NULL,
      reason           TEXT NOT NULL,
      approved_by      TEXT NOT NULL,
      approved_by_name TEXT,
      done_by          TEXT,
      amount           REAL NOT NULL DEFAULT 0,
      device_id        TEXT,
      approved_at      TEXT NOT NULL,
      sync_status      TEXT NOT NULL DEFAULT 'pending',
      last_error       TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_pending_reversals_status ON pending_reversals(sync_status);

    -- Branch price overrides set by the manager on THIS device (the branch
    -- authority). LOCAL ORIGIN — the manager owns the branch's prices offline.
    -- Kept in its own table (not just products.branch_price) for two reasons:
    --   1. Durability: pullCatalogue overwrites products.branch_price from the
    --      server; this table lets us re-apply unsynced local edits afterwards
    --      so a manager's offline price change is never clobbered by a sync.
    --   2. Up-sync (step 6): synced=0 rows are exactly what flows up to the
    --      cloud, carrying who/when for newest-wins. price NULL = "cleared,
    --      revert to base_price" (and delete the cloud override on up-sync).
    CREATE TABLE IF NOT EXISTS local_price_edits (
      product_id  TEXT PRIMARY KEY,
      price       REAL,                    -- NULL = cleared (revert to base_price)
      updated_at  TEXT NOT NULL,
      updated_by  TEXT NOT NULL DEFAULT 'pc',
      synced      INTEGER NOT NULL DEFAULT 0
    );
  `);

  // ── Additive migrations for existing installs ──────────────────────────────
  // CREATE TABLE IF NOT EXISTS won't add columns to an already-created table, so
  // bring older local DBs up to date. Each guarded so it's safe to run every boot.
  migrateColumns(db, 'session', [
    ['refresh_token', 'TEXT'],
  ]);

  // Register D5 - credentials wrapped at rest (safeStorage/DPAPI). The plaintext
  // columns above are KEPT and still read as a fallback: an install that predates
  // this, or a machine where wrapping is unavailable, must keep working. See
  // main/tokenStore.ts for why plaintext is never cleared until the wrapped value
  // has been read back in the same write.
  migrateColumns(db, 'session', [
    ['token_enc',         'TEXT'],
    ['refresh_token_enc', 'TEXT'],
  ]);
  migrateColumns(db, 'staff_session', [
    ['token_enc',         'TEXT'],
    ['refresh_token_enc', 'TEXT'],
  ]);

  // How a shift was closed. 'counted' means a human counted the drawer;
  // 'forced' means a manager ended it without a count. Kept distinct forever so
  // an unverified close can never be mistaken for a verified one in any report.
  //
  // The rest mirror migration 41. device_id/terminal_code matter because a branch
  // runs three tills and, without them, three drawers reach the server
  // distinguishable only by cashier — so one person covering two tills in a day
  // produces a reconciliation nobody can attribute.
  //
  // drawer_label is free text on purpose. Sites move physical drawers between
  // terminals and we get no say in it, so cash is never inferred from where a
  // drawer sits: opening_float is counted at open, closing_float at close, and
  // each shift stands alone. The label only records WHICH drawer, which is the
  // first question anyone asks when a variance appears.
  migrateColumns(db, 'shifts', [
    ['closed_by', 'TEXT'],
    ['close_method', 'TEXT'],
    ['business_day_id', 'TEXT'],
    ['business_date', 'TEXT'],
    ['device_id', 'TEXT'],
    ['terminal_code', 'TEXT'],
    ['drawer_label', 'TEXT'],
    ['opened_by', 'TEXT'],
  ]);

  // A365 (schema 57): a manager confirms every shift. The cashier's per-method declaration at End Shift, then the
  // manager's blind recount, what the till recorded, who and when (JSON maps {"cash": n, "mpesa": n, …}).
  // confirm_sync: 'pending' until the confirmation reaches the cloud (syncEngine pushShiftConfirmations).
  migrateColumns(db, 'shifts', [
    ['declared_methods', 'TEXT'],
    ['expected_methods', 'TEXT'],
    ['confirmed_methods', 'TEXT'],
    ['confirmed_by', 'TEXT'],
    ['confirmed_at', 'TEXT'],
    ['confirm_self', 'INTEGER NOT NULL DEFAULT 0'],
    ['confirm_sync', 'TEXT'],
  ]);

  // Records what this install has applied. Two jobs: it makes a terminal's
  // schema reportable, and it lets one-off backfills be skipped once done —
  // without it every backfill re-runs on every boot, which is tolerable while
  // they are all `WHERE x IS NULL` but not once one does real work.
  db.exec(`
    CREATE TABLE IF NOT EXISTS schema_version (
      id          INTEGER PRIMARY KEY CHECK (id = 1),
      version     INTEGER NOT NULL,
      applied_at  TEXT NOT NULL
    );
  `);

  // Backfill business_date on shifts written before the column existed, from the
  // local opened_at. SQLite stores these as ISO strings, so the date is the first
  // ten characters — and because opened_at was written by THIS machine in local
  // time, no timezone conversion is needed or wanted here.
  db.exec(`
    UPDATE shifts
       SET business_date = substr(opened_at, 1, 10)
     -- own: the comment above is the reason — opened_at was written by THIS
     -- machine in local time. That stops being true for ingested peer rows, so
     -- rewriting theirs would apply this till's timezone to another's clock.
     WHERE business_date IS NULL AND opened_at IS NOT NULL
       AND COALESCE(device_id,'') = COALESCE((SELECT device_id FROM device_config WHERE id=1),'')
  `);

  db.prepare(`
    INSERT INTO schema_version (id, version, applied_at) VALUES (1, ?, ?)
    ON CONFLICT(id) DO UPDATE SET version=excluded.version, applied_at=excluded.applied_at
  `).run(LOCAL_SCHEMA_VERSION, new Date().toISOString());

  // A179: repair expenses minted before the id-generation fix. A prefixed id
  // (exp_…) is not a valid UUID, so the cloud rejects it (22P02); batched with
  // shifts/days/floats, one such row blocks ALL of them from syncing. These rows
  // never synced (the push always 500'd) and nothing references expenses.id, so
  // regenerating to a UUID is safe and lets the record — and its batch-mates —
  // finally push. Idempotent: after the fix there are no non-UUID ids to match.
  try {
    const bad = db.prepare(
      `SELECT id FROM expenses WHERE sync_status='pending' AND id NOT GLOB '*-*-*-*-*'`
    ).all() as { id: string }[];
    if (bad.length) {
      const fix = db.prepare(`UPDATE expenses SET id=? WHERE id=?`);
      for (const r of bad) fix.run(randomUUID(), r.id);
      console.log(`[localDb] A179: regenerated ${bad.length} non-UUID expense id(s) so the sync batch can push`);
    }
  } catch (e) { /* non-fatal — never block startup on a repair */ }

  migrateColumns(db, 'orders', [
    // Diners on the bill, for Average Per Cover. Postgres has had this since the
    // baseline (DEFAULT 1 NOT NULL); the till never did, so APC could not be
    // computed offline and the parity check flagged it. Defaults to 1 so a
    // non-dine-in sale still divides sensibly and existing rows stay valid.
    ['covers', 'INTEGER DEFAULT 1'],
    ['tip_amount', 'REAL DEFAULT 0'],
    ['customer_id', 'TEXT'],
    ['customer_name', 'TEXT'],
    ['customer_phone', 'TEXT'],
    ['idempotency_key', 'TEXT'],
    // Phase B — cashier/shift attribution + void support for offline reports.
    ['cashier_id', 'TEXT'],
    ['shift_id', 'TEXT'],
    ['void_reason', 'TEXT'],
    ['voided_at', 'TEXT'],
    ['voided_by', 'TEXT'],
    // Refunds (migration 37). The order stays 'completed' — the sale happened —
    // so these columns, not the status, are what a report keys on. Held locally
    // so the Z-report is right on a till that has not synced.
    ['refunded_at', 'TEXT'],
    ['refunded_amount', 'REAL DEFAULT 0'],
    ['refund_reason', 'TEXT'],
    // Desktop multi-till — which physical terminal created this order.
    ['device_id', 'TEXT'],
  ]);
  // Desktop multi-till identity + aggregation-node role on the device config.
  migrateColumns(db, 'orders', [
    // Rider name on a delivery. Local copy so the branch/manager views can show
    // it without a round trip; the cloud payload carries it independently.
    ['delivery_person', 'TEXT'],
    // Catering/Tourism Levy charged on this sale. The cloud payload always
    // carried it, but there was no local column, so the till's own Z-report and
    // the node's branch report showed VAT alone — the tax on the customer's
    // paper did not reconcile with the tax in the till's own reports.
    ['ctl_amount', 'REAL DEFAULT 0'],
  ]);
  // 55 (cross-sync stage 1, 2026-09-27): where a sale was RUNG. NULL = on this till (every sale before 55,
  // and every sale this till makes); 'web' = rung on the web POS on this till's drawer and downloaded from the
  // cloud (webSales.ts). Such a row is never pushed, relayed to the node, or claimed as this till's own.
  migrateColumns(db, 'orders', [
    ['origin', 'TEXT'],
  ]);
  // A367 (58): notes — one on each line ("3 normal, 2 spicy", "no salt") and one on the whole order. Both columns have
  // been in Postgres since the baseline; they travel in the order payload (POST /api/orders), not /api/sync/push.
  migrateColumns(db, 'orders', [['notes', 'TEXT']]);
  migrateColumns(db, 'order_items', [['notes', 'TEXT']]);
  migrateColumns(db, 'held_orders', [['order_note', 'TEXT']]);   // a held tab keeps its order note (local only)
  // 0.6.27 (59): the prospect's requests.
  //   orders.delivery_fee — what the customer pays on top of the bill for delivery (pass-through to the rider, like a
  //     tip: in the payment legs, not in orders.total/sales). held_orders keeps it with the rider.
  //   expenses.payment_method — the method an expense was paid with; only 'cash' comes out of the drawer, others
  //     (M-Pesa…) come off that method's expected total. NULL = before 59 = cash (what every expense was).
  //   expenses.expense_type_name — the expense TYPE's name, stored with the row so the Z-report shows it offline.
  //   shifts.confirm_reasons — the manager's reason per method where their count differs from the cashier's.
  //   float_transactions.order_id — a pay-out the till made FOR a sale (the rider's delivery fee): voiding the sale
  //     cancels it with a matching pay-in.
  migrateColumns(db, 'orders', [['delivery_fee', 'REAL DEFAULT 0']]);
  migrateColumns(db, 'held_orders', [['delivery_fee', 'REAL']]);
  migrateColumns(db, 'expenses', [['payment_method', 'TEXT'], ['expense_type_name', 'TEXT']]);
  migrateColumns(db, 'shifts', [['confirm_reasons', 'TEXT']]);
  migrateColumns(db, 'float_transactions', [['order_id', 'TEXT']]);
  // 0.6.37 (66): the manager who approved a cash-out (pay-out) or an expense, by PIN or signed in — pushed (migration
  // 118) and shown on the Z-report. NULL = before 66, a pay-in, or a rider's fee (paid by the sale, not asked).
  migrateColumns(db, 'expenses', [['approved_by', 'TEXT'], ['approved_by_name', 'TEXT']]);
  migrateColumns(db, 'float_transactions', [['approved_by', 'TEXT'], ['approved_by_name', 'TEXT']]);
  // 0.6.33 (63): a FREE delivery — the shop pays the rider the fee, the customer does not (migration 115). orders.
  // delivery_fee stays the rider's fee (the drawer pay-out); delivery_free = 1 keeps it out of what the customer paid.
  migrateColumns(db, 'orders', [['delivery_free', 'INTEGER DEFAULT 0']]);
  migrateColumns(db, 'held_orders', [['delivery_free', 'INTEGER']]);

  migrateColumns(db, 'categories', [
    // Drives kitchen ticket routing — see migrations/34_kitchen_categories.sql
    ['is_kitchen', 'INTEGER DEFAULT 0'],
    // A537 (73): the menu it is under (Food, Soft drinks …; migration 155) — the sale screen's category panel. NULL = none.
    ['menu_id', 'TEXT'],
  ]);
  // A537 (73): menus — the business's menus (pos/init `menus`, GET /api/pos/changes table menus), the tabs at the top of
  // the sale screen's category panel. Owner, 2026-10-20: "some restaurants have different menus — food menu,
  // non-alcoholic drinks menu, alcoholic drinks menu, tea menu etc". Pulled, never pushed; replaced wholesale on a pull.
  db.exec(`CREATE TABLE IF NOT EXISTS menus (
    id TEXT PRIMARY KEY, name TEXT NOT NULL, sort_order INTEGER DEFAULT 0, active INTEGER DEFAULT 1,
    color TEXT, icon TEXT, synced_at TEXT
  )`);
  // A578 (76): the menu's hours — days of the week and time windows as JSON text (shared/menuHours.ts; migration 165).
  // NULL = always (every menu before 76, and an older cloud or branch server that sends none). Pulled, never pushed.
  migrateColumns(db, 'menus', [['availability', 'TEXT']]);
  // A544 (74): this till's branch's override of the business branding (pos/init `branchBranding`, GET /api/pos/changes
  // table branch_branding; migration 156). Owner, 2026-10-21: "phase 2 branding — we need to do it before value add" …
  // "yes start". Pulled, never pushed; only this till's own branch's row is kept. NULL column = the business's.
  db.exec(`CREATE TABLE IF NOT EXISTS branch_branding (
    branch_id TEXT PRIMARY KEY, theme_id TEXT, accent_hex TEXT, receipt_footer TEXT, synced_at TEXT
  )`);

  // ── Branch replication: which terminal created this row? ──────────────────
  // orders, shifts and business_days already carry device_id. expenses and
  // float_transactions did not, which is the only reason a separate ownership
  // marker looked necessary — it is not. device_id already means exactly the
  // right thing, dayService.getOpenDay() already scopes on it correctly, and
  // Postgres carries it on the same rows, so parity improves rather than
  // diverging.
  //
  // This matters because a till acting as the branch node ingests its peers'
  // cash records into these same tables, so a manager can see the whole branch
  // in one place. Without a scope predicate, getOpenShift() —
  //     SELECT * FROM shifts WHERE status='open' ORDER BY opened_at DESC LIMIT 1
  // — stops meaning "my open drawer" and starts meaning "the newest open drawer
  // anywhere at this branch". The sell gate is built on that query.
  //
  // "Mine" is COALESCE(device_id,'') = COALESCE(?,''), not device_id = ?: rows
  // written before the column existed carry NULL, and on a till that has never
  // been given a device_id both sides are '' and it still matches. Peer rows
  // always carry theirs, so they never do.
  //
  // scripts/check-own-rows.mjs fails CI on any query that neither scopes nor
  // declares itself branch-wide. There are 35 such sites; remembering them is
  // not a strategy.
  migrateColumns(db, 'expenses',           [['device_id', 'TEXT']]);
  migrateColumns(db, 'float_transactions', [['device_id', 'TEXT']]);

  // ── Branch replication, v45: sequence, outbox, cursors ────────────────────
  //
  // `seq` is a per-device monotonic counter, assigned by the device that CREATES
  // the row and never rewritten by anyone who ingests it. Together with
  // device_id it is a total order per terminal: "everything device X has made up
  // to N". That is the whole addressing scheme Phase 2's pull replication needs
  // (`GET /node/since?device=X&after=N`), and it costs one integer now against
  // another visit to three terminals later.
  //
  // NOT globally unique and deliberately not a timestamp. Two tills will both
  // hold seq 41 for different rows, and (device_id, seq) is what identifies one.
  // A clock can go backwards — it is one right-click on Windows — and a counter
  // that goes backwards silently un-replicates rows a peer has already seen.
  migrateColumns(db, 'orders',             [['seq', 'INTEGER']]);
  migrateColumns(db, 'shifts',             [['seq', 'INTEGER']]);
  migrateColumns(db, 'expenses',           [['seq', 'INTEGER']]);
  migrateColumns(db, 'float_transactions', [['seq', 'INTEGER']]);
  migrateColumns(db, 'business_days',      [['seq', 'INTEGER']]);

  // orders.pump_id exists in Postgres and never existed here, so every offline
  // fuel sale lost its pump attribution — which is why fuel reports read zero.
  // Riding along with this bump rather than triggering a second till rebuild.
  migrateColumns(db, 'orders', [['pump_id', 'TEXT']]);

  // Retire 'node_ack'.
  //
  // It meant "the branch node has this order but the cloud may not", and it
  // existed because one sync_status column was being asked to describe two
  // destinations. The node is now a separate destination with its own queue, so
  // sync_status describes the cloud and nothing else.
  //
  // Back to 'pending', not 'synced': the cloud genuinely may not have these. A
  // till upgrading from a build that used node_ack has orders whose only proof
  // of delivery was a node that is no longer an uplink, and the push is
  // idempotent on the order id — so re-offering costs one request per order and
  // assuming delivery costs a day's sales.
  // branch-wide: a one-time schema migration over whatever this database holds,
  // run before device_config is necessarily readable. Scoping it would leave any
  // row it missed stranded in a status no code path will ever select again —
  // which for an order means a sale that never reaches the cloud and never
  // appears in any queue a person can see.
  db.exec(`UPDATE orders SET sync_status='pending' WHERE sync_status='node_ack'`);

  // Attribute the rows written between v44 and v45.
  //
  // v44 added device_id to these two tables and scoped every collection query on
  // it, but their INSERT sites were not updated to populate it. A NULL-attributed
  // row does not match COALESCE(device_id,'') = COALESCE(own,'') on any till that
  // has a device_id — so from the moment a till ran v44, its expenses and its
  // drawer floats stopped being collected by the push entirely. Silent, and on
  // the cash path: expected cash would be wrong by exactly the floats nobody
  // could see.
  //
  // branch-wide: every NULL-attributed row in these tables predates the node, so
  // there is no peer row here to mis-claim — no build that could ingest one has
  // ever shipped. Scoping this would be scoping on the column it exists to fill.
  db.exec(`
    UPDATE expenses SET device_id = (SELECT device_id FROM device_config WHERE id=1)
     WHERE device_id IS NULL;
    -- branch-wide: same one-time attribution backfill as the statement above.
    UPDATE float_transactions SET device_id = (SELECT device_id FROM device_config WHERE id=1)
     WHERE device_id IS NULL;
  `);

  db.exec(`
    -- The till's outbox TO the branch node. Deliberately a separate table from
    -- sync_queue, not a column on it.
    --
    -- The node and the cloud are two independent destinations. One sync_status
    -- column cannot hold two opinions, and the attempt to make it — marking a
    -- node-acked order 'synced' — is what made a peer till close its shift
    -- against a server that did not have the sales and report a cash variance
    -- that did not exist. Separate state per destination is the fix; 'node_ack'
    -- was the workaround.
    --
    -- One queue for all five replicated types. table_name says which, row_id is
    -- the row's own UUID, so a retry always resolves to the same record and
    -- ingest can stay idempotent on id.
    CREATE TABLE IF NOT EXISTS node_queue (
      id          INTEGER PRIMARY KEY AUTOINCREMENT,
      table_name  TEXT NOT NULL,
      row_id      TEXT NOT NULL,
      payload     TEXT NOT NULL,
      attempts    INTEGER DEFAULT 0,
      last_error  TEXT,
      created_at  TEXT NOT NULL,
      status      TEXT NOT NULL DEFAULT 'pending',
      UNIQUE (table_name, row_id)
    );
    CREATE INDEX IF NOT EXISTS node_queue_pending_idx
      ON node_queue (status, created_at);

    -- Per-device high-water marks. On a node: the last seq ingested from each
    -- peer, which is what makes ingest resumable rather than re-offering a
    -- peer's whole history after any outage. In Phase 2 this becomes the pull
    -- cursor unchanged — the same number means the same thing in both models,
    -- which is why it goes in now.
    CREATE TABLE IF NOT EXISTS peer_cursors (
      device_id   TEXT NOT NULL,
      table_name  TEXT NOT NULL,
      last_seq    INTEGER NOT NULL DEFAULT 0,
      updated_at  TEXT NOT NULL,
      PRIMARY KEY (device_id, table_name)
    );

    -- ── Central day close (Phase 4) — node side ─────────────────────────────
    -- Instructions the node holds for its peers. PULL, never push: peers run no
    -- server, so the node cannot reach out — a peer collects its instructions
    -- on a short poll and acks the outcome. An instruction stays collectable
    -- until it is ACKED, not merely delivered: a peer that crashes between
    -- collecting and executing must be re-offered, and the executor is
    -- idempotent (a day already closed acks success, it does not close twice).
    CREATE TABLE IF NOT EXISTS node_instructions (
      id          INTEGER PRIMARY KEY AUTOINCREMENT,
      device_id   TEXT NOT NULL,             -- target peer
      kind        TEXT NOT NULL,             -- 'close_day'
      payload     TEXT NOT NULL,             -- JSON
      created_by  TEXT,                      -- manager staff_id on the node
      created_at  TEXT NOT NULL,
      delivered_at TEXT,
      status      TEXT NOT NULL DEFAULT 'pending',  -- pending | acked | failed
      ack         TEXT,                      -- JSON from the peer
      acked_at    TEXT
    );
    CREATE INDEX IF NOT EXISTS node_instructions_pending_idx
      ON node_instructions (device_id, status);

    -- What each peer last said about itself, piggybacked on its instruction
    -- poll. Exists because the node's replicated COPIES of peer shifts and days
    -- go stale after close (append-only; updates are not re-offered until
    -- Phase 2 events) — so the close screen must never read cash state from
    -- replicas. Staleness is shown, not hidden: the screen prints last_seen.
    -- Phase 2a: the distribution queries walk (device_id, seq) per replicated
    -- table — a peer catching up after a day off must not table-scan the
    -- node's orders on every pull.
    CREATE INDEX IF NOT EXISTS idx_orders_device_seq          ON orders (device_id, seq);
    CREATE INDEX IF NOT EXISTS idx_shifts_device_seq          ON shifts (device_id, seq);
    CREATE INDEX IF NOT EXISTS idx_float_tx_device_seq        ON float_transactions (device_id, seq);
    CREATE INDEX IF NOT EXISTS idx_expenses_device_seq        ON expenses (device_id, seq);
    CREATE INDEX IF NOT EXISTS idx_business_days_device_seq   ON business_days (device_id, seq);

    -- Phase 2b: mutations as events. A close or a void is a FACT that
    -- happened on one device, so it replicates like every other fact — an
    -- append-only row — instead of an UPDATE that replicas never see. applied
    -- is local bookkeeping (0 = target not yet mutated here, 1 = done,
    -- -1 = refused: the event named a row its origin does not own) and is
    -- deliberately NOT replicated, same as sync_status.
    CREATE TABLE IF NOT EXISTS events (
      id           TEXT PRIMARY KEY,
      business_id  TEXT,
      branch_id    TEXT,
      device_id    TEXT,
      seq          INTEGER,
      kind         TEXT NOT NULL,        -- shift_closed | day_closed | day_reopened | order_voided
      target_table TEXT NOT NULL,
      target_id    TEXT NOT NULL,
      payload      TEXT NOT NULL,        -- JSON column:value, applied through a per-kind whitelist
      created_at   TEXT NOT NULL,
      applied      INTEGER NOT NULL DEFAULT 0,
      sync_status  TEXT DEFAULT 'pending'
    );
    CREATE INDEX IF NOT EXISTS idx_events_device_seq ON events (device_id, seq);
    CREATE INDEX IF NOT EXISTS idx_events_unapplied  ON events (applied);

    -- Phase 2c: maintenance bookkeeping — prune timestamps, snapshot results,
    -- and the two knobs (retention days, snapshot count). A key/value table
    -- instead of device_config columns: device_config's save path lists its
    -- columns explicitly and every addition churns it.
    CREATE TABLE IF NOT EXISTS maintenance_state (
      key        TEXT PRIMARY KEY,
      value      TEXT,
      updated_at TEXT NOT NULL
    );

    -- A531: a branch server's log of the cloud's row changes it has applied, in the order applied (lseq) — its tills
    -- take them from here (/node/live) instead of each asking the cloud. row = the row as the cloud sent it (a staff row
    -- without its PIN hash: those are served from branch_staff, unwrapped, to a proven till only). Kept 7 days.
    CREATE TABLE IF NOT EXISTS live_log (
      lseq       INTEGER PRIMARY KEY AUTOINCREMENT,
      cloud_seq  INTEGER NOT NULL,
      topic      TEXT NOT NULL,
      table_name TEXT NOT NULL,
      row_id     TEXT NOT NULL,
      op         TEXT NOT NULL,
      row        TEXT,
      at         TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS node_peer_state (
      device_id   TEXT PRIMARY KEY,
      state       TEXT NOT NULL,             -- JSON: business_date, day open?, open drawers…
      updated_at  TEXT NOT NULL
    );

    -- The local counter behind seq. A single row per table rather than
    -- MAX(seq)+1 over the data: on a node those tables hold peers' rows too, and
    -- MAX over the mixed set would hand this device a number derived from
    -- somebody else's counter.
    CREATE TABLE IF NOT EXISTS device_seq (
      table_name  TEXT PRIMARY KEY,
      next_seq    INTEGER NOT NULL DEFAULT 1
    );

    -- The outbound mirror of peer_cursors: how far this till has offered its own
    -- rows to the node. Without it, node_queue would have to be kept forever —
    -- pruning a delivered row would make the next scan re-enqueue it, and a
    -- till that has traded for a year would rescan a year of orders every pass.
    --
    -- Separate from peer_cursors rather than keyed by this device's own id in
    -- that table. The two answer different questions ("what have I taken FROM X"
    -- versus "what have I given TO the node"), and one table answering both is
    -- how somebody eventually reads the wrong one.
    CREATE TABLE IF NOT EXISTS outbox_cursors (
      table_name  TEXT PRIMARY KEY,
      last_seq    INTEGER NOT NULL DEFAULT 0,
      updated_at  TEXT NOT NULL
    );
  `);

  // Partial indexes on the two hot "mine" predicates. On the node these tables
  // hold several terminals' rows, so status alone stops being selective.
  db.exec(`
    CREATE INDEX IF NOT EXISTS shifts_own_open_idx
      ON shifts (device_id, status, opened_at);
    CREATE INDEX IF NOT EXISTS business_days_own_idx
      ON business_days (device_id, status, business_date);
    -- (device_id, seq) is the replication address; every "what has X made since
    -- N" question reads exactly this shape.
    CREATE INDEX IF NOT EXISTS orders_replication_idx
      ON orders (device_id, seq);
    CREATE INDEX IF NOT EXISTS shifts_replication_idx
      ON shifts (device_id, seq);
    CREATE INDEX IF NOT EXISTS business_days_replication_idx
      ON business_days (device_id, seq);
  `);

  // A311 (schema 53): the client's opt-in receipt-logo toggle, pulled remote-wins
  // with the rest of the branding row. INTEGER 0/1 — SQLite has no boolean.
  migrateColumns(db, 'branding', [['receipt_logo_enabled', 'INTEGER NOT NULL DEFAULT 0']]);
  // A325 (schema 54): the EFFECTIVE action theme the cloud serves (null = themes off → today's look).
  migrateColumns(db, 'branding', [['theme_id', 'TEXT']]);
  // A597: the owner's brand colours (#rrggbb, pulled with the branding row; null while themes are off). NO schema bump: they
  // are pulled only, never pushed (nothing the cloud stores goes unsent), and migrateColumns adds them on every start —
  // a database without them reads as "none" (getBranding's fallback), which is today's look.
  migrateColumns(db, 'branding', [['primary_hex', 'TEXT'], ['secondary_hex', 'TEXT']]);
  migrateColumns(db, 'branding', [['logo_url', 'TEXT']]);   // Cloudinary logo: the URL whose bytes are cached in logo_png
  migrateColumns(db, 'device_config', [
    ['device_id', 'TEXT'],
    ['device_role', "TEXT NOT NULL DEFAULT 'till'"],
    ['node_url', 'TEXT'],
    // Shared secret for the branch LAN channel (X-Node-Secret). Nullable so
    // existing installs migrate cleanly; the node mints one on first start.
    ['node_secret', 'TEXT'],
    // Short terminal identifier ('T1', 'T2'...). Prefixes every bill number so
    // three tills in one branch cannot mint the same one.
    ['terminal_code', 'TEXT'],
    // Business VAT rate, refreshed from /api/pos/init on every catalogue pull.
    // The till used to hardcode 16, which computed the wrong tax for any
    // business on a different rate and printed it on the customer's receipt.
    ['vat_rate', 'REAL'],
    // Catering/Tourism Levy percentage, same refresh path as vat_rate.
    ['ctl_rate', 'REAL'],
    // Discount ceiling the server enforces on write, same refresh path again.
    // Cached so an offline till clamps to the real policy rather than guessing.
    ['max_discount_pct', 'REAL'],
    // Owner-authored receipt text, refreshed by each catalogue pull. Cached
    // locally so an offline till still prints the right address and footer.
    ['receipt_header', 'TEXT'],
    ['receipt_footer', 'TEXT'],
    // 24-hour / continuous operation (A104): 1 = never hard-lock on rollover,
    // just a grace banner. Per business, cached from init on every pull.
    ['continuous_operation', 'INTEGER'],
    // Thermal (ESC/POS) printing on THIS terminal.
    //
    // DEFAULTS ON as of 0.5.27. It defaulted OFF while the HTML path was the
    // fallback — "a till that prints nothing during service is worse than one
    // that prints slowly", and that was right at the time. The HTML sale path is
    // now gone (thermal ran a full service on 2026-08-10, dispatch slips
    // included), so OFF no longer means "print the old way" — it means print
    // NOTHING. The old default is now the dangerous one.
    //
    // A new column on an existing install takes this default too, so a till
    // upgrading straight from an HTML build lands ON. Tills that were switched
    // on during the trial already hold 1; the backfill below covers any that
    // were explicitly set to 0. See main/escposBridge.ts.
    ['escpos_enabled', 'INTEGER NOT NULL DEFAULT 1'],
    // JSON array of names that must never reach a kitchen ticket. Owner-stated,
    // pulled with the catalogue, cached so an offline till still honours it.
    // This is the CLOUD BASELINE (business-wide, dashboard-edited).
    ['kitchen_exclusions', 'TEXT'],
    // Per-terminal local override. NULL = follow the cloud baseline above;
    // non-NULL (a JSON array, possibly empty) = this terminal's own list, which
    // WINS over the baseline and is never overwritten by a catalogue pull. This
    // is how a local edit is "final" while the cloud default keeps updating.
    ['kitchen_exclusions_override', 'TEXT'],
    // A346: does the business have the web POS? Pulled (webPosEnabled), never pushed. NULL = not told yet = no.
    ['web_pos_enabled', 'INTEGER'],
    // A367 (58): the owner's quick picks for order notes, a JSON array. Pulled (noteQuickPicks), never pushed.
    ['order_note_picks', 'TEXT'],
    // 0.6.27 (59): the per-client POS switches (JSON object). Pulled (posFeatures), never pushed. NULL = all off.
    ['pos_features', 'TEXT'],
    // 0.6.30 (61): the owner's void window and offline void/refund rules (JSON object). Pulled (reversalRules), never
    // pushed. NULL = not told yet → the defaults (30 minutes, cash, the till's own sales).
    ['reversal_rules', 'TEXT'],
    // 0.6.34 (64): minutes after midnight the business day ends (0 = midnight). Pulled (businessDayCutoff), never
    // pushed. NULL/0 = midnight, as every till before 0.6.34.
    ['business_day_cutoff', 'INTEGER'],
    // 0.6.35 (65): the shop's own tech, JSON {name, phone} or 'null' (none → SwiftPOS support). Pulled (support),
    // never pushed. NULL = not told yet → SwiftPOS support's numbers on the Help screen.
    ['support_contact', 'TEXT'],
    // A627: cashier_history_methods (66), cashier_sees_shift_sales + cashier_history_totals (68) are retired — what a
    // cashier sees in History / at close is a per-person right now, not a pulled device_config flag. Dropped from the
    // create-list; a local DB that already has these columns keeps them (inert, never read or written).
    // A394 (67): the items a stock count freezes at this branch, JSON {ref, productIds} (shared/stockCountFreeze.ts).
    // Pulled (stockCount), never pushed. NULL = not told yet = nothing frozen.
    ['stock_count_freeze', 'TEXT'],
    // A429 (69): the payment methods this branch takes — a JSON list of codes. Pulled (paymentMethodsEnabled), never
    // pushed. NULL = not told yet = the catalogue's defaults (shared/paymentCatalogue.ts).
    ['payment_methods_enabled', 'TEXT'],
    // A577 (77): how the business's weighing scales print their labels — JSON (shared/scaleBarcode.ts). Pulled
    // (scaleBarcodes), never pushed. NULL = not told yet = the default layout (21–29, item 5, price 5).
    ['scale_barcodes', 'TEXT'],
    // A619 (79): the delivery platforms' prices — JSON { rounding, rules } (shared/platformPrices.ts). Pulled (platformPrices),
    // never pushed. NULL = not told yet = normal prices.
    ['platform_prices', 'TEXT'],
  ]);

  // A445 (70): offers — the branch's offers, pulled with the menu (pos/init `offers`) and applied to the cart by the till's
  // own clock (shared/offers.ts), offline too. One row per offer, the whole offer as JSON; replaced wholesale on each pull.
  // Never pushed. orders.offer_discount / orders.offers — what offers took off a sale and which (part of discount_amount,
  // which stays the whole discount); they ride in the order payload (POST /api/orders), where the cloud checks them.
  db.exec(`CREATE TABLE IF NOT EXISTS offers (id TEXT PRIMARY KEY, data TEXT NOT NULL)`);

  // A448 (71): local_changes — a manager's change made on this till (a print station, a category, a product, a cashier, a
  // PIN), applied here at once and queued for the cloud (localChanges.ts). Local only: what is sent is the change itself
  // (POST /api/changes), and the till keeps its own until the cloud has answered.
  db.exec(`CREATE TABLE IF NOT EXISTS local_changes (
    id TEXT PRIMARY KEY, entity TEXT NOT NULL, op TEXT NOT NULL, entity_id TEXT NOT NULL, base TEXT, data TEXT NOT NULL,
    made_by TEXT, made_by_name TEXT, made_at TEXT NOT NULL, state TEXT NOT NULL DEFAULT 'pending', message TEXT,
    canonical_id TEXT, tries INTEGER NOT NULL DEFAULT 0, updated_at TEXT NOT NULL)`);
  db.exec(`CREATE INDEX IF NOT EXISTS local_changes_open ON local_changes (state, made_at)`);
  migrateColumns(db, 'orders', [['offer_discount', 'REAL DEFAULT 0'], ['offers', 'TEXT']]);

  // 72 (till sync audit, 2026-10-14). All local only, nothing new is sent:
  //   sync_queue.drawer_wait_at — a sale whose drawer is not on the cloud yet (424) waits its turn BEHIND newer sales instead
  //     of holding the first 50 places of every pass (syncEngine.pushPendingOrders);
  //   sync_error on the three cash tables without a notes column — the code the cloud refused a row with, so a row parked
  //     for a passing reason by an older cloud can be told from one refused for its data (requeueTransientConflicts);
  //   an index on sync_queue (status) — every pass and every badge read filters on it, and synced rows are now pruned.
  migrateColumns(db, 'sync_queue', [['drawer_wait_at', 'TEXT']]);
  // A552 (75): when the sale's order reached the cloud — a charge synced before a credit list was read is in that list's
  // balance; one synced later (or not yet) is added on top (creditSale.ts).
  migrateColumns(db, 'customer_credit_transactions', [['synced_at', 'TEXT']]);
  migrateColumns(db, 'expenses', [['sync_error', 'TEXT']]);
  migrateColumns(db, 'float_transactions', [['sync_error', 'TEXT']]);
  migrateColumns(db, 'kitchen_voids', [['sync_error', 'TEXT']]);
  db.exec(`CREATE INDEX IF NOT EXISTS sync_queue_status_idx ON sync_queue (status, created_at)`);

  // 0.5.27 one-time backfill. Changing a column DEFAULT does not touch rows that
  // already exist, so a till that ran the trial with thermal OFF would keep 0 —
  // and with the HTML sale path removed it would print nothing at all. Guarded
  // by a marker row so a manager who deliberately switches it off later is not
  // overridden on the next boot.
  try {
    const done = db.prepare(
      `SELECT value FROM maintenance_state WHERE key = 'escpos_default_on_0527'`).get() as
      { value?: string } | undefined;
    if (!done) {
      db.prepare(`UPDATE device_config SET escpos_enabled = 1 WHERE escpos_enabled = 0`).run();
      db.prepare(
        `INSERT OR REPLACE INTO maintenance_state (key, value, updated_at)
         VALUES ('escpos_default_on_0527', 'applied', ?)`
      ).run(new Date().toISOString());
    }
  } catch {
    // maintenance_state absent on a build predating schema 49. The column
    // default covers new installs; this is belt and braces, never a reason to
    // fail startup.
  }
  migrateColumns(db, 'order_items', [
    ['course', 'TEXT'],
    ["fire_status", "TEXT DEFAULT 'fired'"],
  ]);
  migrateColumns(db, 'products', [
    ['barcode', 'TEXT'],
    ['plu',     'TEXT'],
    ['is_fuel', 'INTEGER DEFAULT 0'],
    // Per-branch price override for the branch this till is bound to (nullable).
    // Effective price = branch_price ?? base_price. See BRANCH_AUTHORITY_AND_SYNC_DESIGN.md §6.
    ['branch_price', 'REAL'],
    // Kitchen routing override (migration 38). NULL = follow the category,
    // which is why it is nullable INTEGER rather than a 0/1 default: "nobody
    // has said" and "explicitly not kitchen" are different answers.
    ['is_kitchen', 'INTEGER'],
    // 0.6.31 (62): the days the product is on the POS grid, a JSON array (0 = Sunday … 6 = Saturday). Pulled, never
    // pushed. NULL = every day. Off the grid on other days but still found by search and sold (shared/productDays.ts).
    ['show_days', 'TEXT'],
    // A577 (77): how the item is sold — 'weight' = its quantity is kilograms (a scale label, the weight keypad) — and its
    // unit ('kg', or 'g' for an item shown in grams). Pulled, never pushed. NULL = sold each (every till before 77).
    ['sold_by', 'TEXT'],
    ['unit_label', 'TEXT'],
    // A619 (79): the item's own price per delivery platform, JSON ({"glovo": 1200}; migration 187). Pulled, never pushed.
    // NULL = the platform's uplift.
    ['platform_prices', 'TEXT'],
  ]);
  // A607 (78): the buyer's KRA PIN on this sale (customer details at the counter) — in the order payload (POST /api/orders
  // buyer_kra_pin → the receipt and KRA eTIMS); migration 181. NULL = none.
  migrateColumns(db, 'orders', [
    ['buyer_kra_pin', 'TEXT'],
  ]);
  // Multilingual phase 3 (80): each menu entry's name in the business's second language (migration 215) — pulled, never
  // pushed. NULL = the English name (@zaptill/core/itemNames). combo_items keeps its part's, as it keeps its name.
  // menus: multilingual round 2 (migration 216) — the same step, since 80 has not reached a client yet.
  for (const table of ['products', 'categories', 'variant_groups', 'variant_options', 'modifier_groups', 'modifier_options', 'combo_items', 'menus']) {
    migrateColumns(db, table, [['name_second', 'TEXT']]);
  }
}

// Adds columns that don't yet exist on a table (SQLite has no ADD COLUMN IF NOT EXISTS).
/**
 * The local schema generation this build ships.
 *
 * Bumped whenever localDb.ts gains a table or column. Reported to the server on
 * every sync so a terminal running an old build is VISIBLE rather than
 * discovered when its push starts failing at 06:00 — the till updates by
 * installing an .exe by hand, so some terminal is always behind.
 *
 * Numbered to track the Postgres migration it pairs with: 42 = the schema after
 * migrations 41 and 42. 43 adds orders.covers locally — Postgres already had it,
 * so there is no migration 43; the number moves because a till on 42 cannot send
 * covers and its reports will read APC as unavailable.
 */
// 44: device_id on expenses and float_transactions, so all five replicated
// tables can be scoped to the terminal that created them. Additive and
// nullable, but REQUIRED_DESKTOP_SCHEMA moves with it: a 43 till acting as the
// branch NODE would ingest peer rows it cannot tell apart from its own.
//
// 45: branch replication. `seq` on the five replicated tables (per-device
// monotonic, assigned at creation, never rewritten on ingest), node_queue as
// the till's outbox to the branch node, peer_cursors as the per-peer high-water
// mark, device_seq as the counter behind seq. Plus orders.pump_id, which
// Postgres has always had and this schema never did — riding along rather than
// causing a second rebuild.
//
// 44 and 45 will in practice ship in the same installer, since no till was ever
// built from 44. REQUIRED_DESKTOP_SCHEMA must reach 45 in that same release: a
// node on 44 would ingest peer rows with no seq, and every one of them would be
// invisible to the cursor that decides what still needs replicating.
// 52 adds device_config.kitchen_exclusions_override — a per-terminal local
// override that wins over the synced cloud baseline. Additive and idempotent
// like every column here; an older till converges by running migrateColumns.
// 53 adds branding.receipt_logo_enabled (A311) — pulled, never pushed, so no
// push payload changes; REQUIRED moves with it by convention only.
// 54 adds branding.theme_id (A325) — pulled, never pushed; same convention as 53.
// 55 adds orders.origin — the web POS's sales on this till's drawer, downloaded (cross-sync stage 1). Pulled,
// never pushed; REQUIRED moves with it by convention.
// 56 adds device_config.web_pos_enabled (A346) — whether the business has the web POS, which decides whether the
// manager screen shows Stock. Pulled, never pushed; REQUIRED moves with it by convention.
// 57 adds the A365 shift-confirmation columns on shifts (declared / expected / confirmed methods, confirmed_by/at,
// confirm_self, confirm_sync). Pushed through POST /api/shifts/:id/close and /confirm, not /api/sync/push.
// 58 adds A367 order notes: orders.notes and order_items.notes (in the order payload, POST /api/orders), and
// device_config.order_note_picks (the owner's quick picks, pulled). REQUIRED moves with it by convention.
// 59 adds 0.6.27: device_config.pos_features (pulled), orders.delivery_fee (order payload), expenses.payment_method +
// expense_type_name (local only; the cloud joins expense_categories), shifts.confirm_reasons (/confirm), float_transactions.order_id (local link; the pay-out
// itself syncs as before). REQUIRED moves with it by convention.
// 60 adds 0.6.28: kitchen_lines (local only — what is on a kitchen ticket per order) and kitchen_voids (pushed through
// /api/sync/push; migration 112). REQUIRED moves with it.
// 61 adds 0.6.30 (A336 stage 3): pending_reversals (offline voids/refunds, replayed to /api/orders/:id/void|refund)
// and device_config.reversal_rules (pulled). REQUIRED moves with it by convention.
// 62 adds 0.6.31: products.show_days (pulled; migration 113) — the days a product is on the grid. REQUIRED moves with it.
// 63 adds 0.6.33: orders.delivery_free + held_orders.delivery_free (free delivery; the order payload, migration 115).
// 64 adds 0.6.34: device_config.business_day_cutoff (pulled) — when the business day ends. REQUIRED moves with it.
// 65 adds 0.6.35: device_config.support_contact (pulled) — the shop's own tech on the Help screen. REQUIRED moves with it.
// 66 adds 0.6.37: device_config.cashier_history_methods (pulled) and expenses/float_transactions.approved_by (pushed:
// the manager who approved a cash-out or an expense). REQUIRED moves with it.
// 67 adds A394: device_config.stock_count_freeze (pulled) — the items a stock count freezes. REQUIRED moves with it.
// 68 adds A416 + A418: device_config.cashier_sees_shift_sales and cashier_history_totals (pulled) — a cashier sees their
// sales at close, and a total in History. REQUIRED moves with it.
// 69 adds A429: device_config.payment_methods_enabled (pulled) — the payment methods the branch takes. REQUIRED moves.
// 70 adds A445: offers (pulled, the branch's offers) and orders.offer_discount + orders.offers (the order payload). REQUIRED moves.
// 71 adds A448: local_changes (local only — a manager's change made on this till, queued for the cloud). REQUIRED moves.
// 72 adds the till sync audit's local columns: sync_queue.drawer_wait_at, sync_error on expenses / float_transactions /
// kitchen_voids, and an index on sync_queue (status). Local only. REQUIRED moves.
// 73 adds A537: menus (pulled — the business's menus) and categories.menu_id (pulled; migration 155). REQUIRED moves.
// 74 adds A544: branch_branding (pulled — this branch's override of the theme, brand colour and receipt footer; migration
// 156). REQUIRED moves.
// 75 adds A552: credit_customers (pulled — the customers this till sells to on account, their limit and balance) and
// customer_credit_transactions.synced_at (local — when the sale's order reached the cloud). REQUIRED moves.
// 76 adds A578: menus.availability (pulled — a menu's hours, days and time windows; migration 165). REQUIRED moves.
// 77 adds A577: products.sold_by + products.unit_label (pulled — items sold by weight) and device_config.scale_barcodes
// (pulled — the scale label layout). REQUIRED moves.
// 78 adds A607: orders.buyer_kra_pin (the order payload — the buyer's KRA PIN for this sale; migration 181). REQUIRED moves.
// 79 adds A619: device_config.platform_prices and products.platform_prices (both pulled — the delivery platforms' prices;
// migration 187). REQUIRED moves.
// 80 adds multilingual phase 3: name_second on products, categories, variant/modifier groups and options, combo_items, and
// (round 2) menus (all pulled — the menu's names in the business's second language; migrations 215, 216). REQUIRED moves.
export const LOCAL_SCHEMA_VERSION = 80;

/** What this install has actually applied, for support and for skipping backfills. */
export function getLocalSchemaVersion(): number {
  try {
    const row = getLocalDb().prepare(
      `SELECT version FROM schema_version WHERE id=1`).get() as { version: number } | undefined;
    return row?.version ?? 0;
  } catch {
    return 0;   // table predates this mechanism
  }
}

function migrateColumns(db: Database.Database, table: string, cols: [string, string][]) {
  const existing = new Set(
    (db.prepare(`PRAGMA table_info(${table})`).all() as any[]).map(c => c.name)
  );
  for (const [name, def] of cols) {
    if (!existing.has(name)) {
      db.exec(`ALTER TABLE ${table} ADD COLUMN ${name} ${def}`);
    }
  }
}

/**
 * A295: the client branding for this till (accent + logo), or null when none is
 * set — an empty table renders the SwiftPOS default via resolveBranding. One row
 * per business; a till serves one, so LIMIT 1 is that row. Fail-soft: any read
 * error → null, so the lock screen never fails to render over a branding read.
 */
export interface BrandingRow {
  accentHex: string | null;
  logoPng: string | null;
  /** The Cloudinary brand-logo URL (unified). The screens render it directly when online; logoPng is the cached OFFLINE
   *  fallback. null = none / not migrated. */
  logoUrl?: string | null;
  /** A310/A311: `mono1:w:h:base64` raster string, or null. Decoded by shared/printing only. */
  logoReceipt: string | null;
  /** A311: the client's opt-in toggle. The print path prints the logo only when this is true. */
  receiptLogoEnabled: boolean;
  /** A325: the effective action theme id from the cloud, or null (themes off → today's look). Resolved against the
   *  registry (themes.ts) by the screens, so an id from a newer cloud degrades to the default, never to nothing. */
  themeId: string | null;
  /** A544: this till's branch's override, as pulled (null = none, or themes off). accentHex / themeId above stay the
   *  BUSINESS's (the till's branding editor edits those); `effective` is what the screens wear. */
  branch?: BranchBranding | null;
  /** A597: the owner's brand colours as pulled (null = none, or themes off). */
  primaryHex?: string | null;
  secondaryHex?: string | null;
  /** A544: resolved per field — the branch's override → the business's → the ZapTill default (branchBranding.ts).
   *  A597: + the brand colours the screens wear (none while a branch's own theme overrides, or themes are off). */
  effective?: { themeId: string | null; accentHex: string | null; primaryHex?: string | null; secondaryHex?: string | null };
}

/** A544: the override of THIS till's branch (device_config.branch_id), or null. Fail-soft (a database before 74 → null). */
export function getBranchBranding(): BranchBranding | null {
  try {
    const row = getLocalDb().prepare(
      `SELECT bb.branch_id, bb.theme_id, bb.accent_hex, bb.receipt_footer FROM branch_branding bb
         JOIN device_config dc ON dc.id = 1 AND dc.branch_id = bb.branch_id LIMIT 1`).get() as
      { branch_id: string; theme_id: string | null; accent_hex: string | null; receipt_footer: string | null } | undefined;
    return row ? branchBrandingFromWire({ branchId: row.branch_id, themeId: row.theme_id, accentHex: row.accent_hex, receiptFooter: row.receipt_footer }) : null;
  } catch {
    return null;
  }
}

/** A597: the brand colours, or none on a database that has not added the columns yet (fail-soft: today's look). */
function getBrandColours(): { primary_hex: string | null; secondary_hex: string | null } {
  try {
    return (getLocalDb().prepare(`SELECT primary_hex, secondary_hex FROM branding LIMIT 1`).get() as
      { primary_hex: string | null; secondary_hex: string | null } | undefined) ?? { primary_hex: null, secondary_hex: null };
  } catch {
    return { primary_hex: null, secondary_hex: null };
  }
}

export function getBranding(): BrandingRow | null {
  try {
    const row = getLocalDb().prepare(
      `SELECT accent_hex, logo_png, logo_url, logo_receipt, receipt_logo_enabled, theme_id FROM branding LIMIT 1`).get() as
      { accent_hex: string | null; logo_png: string | null; logo_url: string | null; logo_receipt: string | null; receipt_logo_enabled: number | null; theme_id: string | null } | undefined;
    if (!row) return null;
    const branch = getBranchBranding();
    const colours = getBrandColours();
    const eff = resolveBranchBranding({ themeId: row.theme_id ?? null, accentHex: row.accent_hex ?? null,
      primaryHex: colours.primary_hex ?? null, secondaryHex: colours.secondary_hex ?? null }, branch);
    return {
      accentHex: row.accent_hex ?? null,
      logoPng: row.logo_png ?? null,
      logoUrl: row.logo_url ?? null,
      logoReceipt: row.logo_receipt ?? null,
      receiptLogoEnabled: row.receipt_logo_enabled === 1,
      themeId: row.theme_id ?? null,
      primaryHex: colours.primary_hex ?? null,
      secondaryHex: colours.secondary_hex ?? null,
      branch,
      effective: { themeId: eff.themeId, accentHex: eff.accentHex, primaryHex: eff.primaryHex, secondaryHex: eff.secondaryHex },
    };
  } catch {
    return null;
  }
}

/**
 * A544: the receipt footer this till prints — its branch's own (when set, and the business has themes: the stored
 * effective theme is not null) instead of the business's footer box text (`businessFooter`, device_config.receipt_footer).
 * Only the owner's box: the closing block, TAX RECEIPT and the credit stay (shared/printing — client copy can add, never
 * replace). Fail-soft: any read error → the business's.
 */
export function effectiveReceiptFooter(businessFooter: string | null | undefined): string {
  try {
    const t = getLocalDb().prepare(`SELECT theme_id FROM branding LIMIT 1`).get() as { theme_id: string | null } | undefined;
    return resolveBranchBranding({ themeId: t?.theme_id ?? null, receiptFooter: businessFooter ?? '' }, getBranchBranding()).receiptFooter;
  } catch {
    return businessFooter ?? '';
  }
}

/**
 * A544: store the branch override a pull carried (pos/init `branchBranding`, a `branding` / `branch_branding` change, a
 * branch server's bundle). undefined = not said (an older cloud or server) → keep; null = none (or themes off) → this
 * till holds none; a row → this till's branch's only (any other branch's row is dropped). Remote wins; never pushed.
 */
export function applyPulledBranchBranding(v: unknown): void {
  if (v === undefined) return;
  const db = getLocalDb();
  const clean = branchBrandingFromWire(v);
  const own = (db.prepare(`SELECT branch_id FROM device_config WHERE id = 1`).get() as { branch_id?: string | null } | undefined)?.branch_id ?? null;
  db.transaction(() => {
    if (!clean || (own && clean.branchId !== own)) { db.prepare(`DELETE FROM branch_branding`).run(); return; }
    db.prepare(`DELETE FROM branch_branding WHERE branch_id <> ?`).run(clean.branchId);
    db.prepare(`INSERT INTO branch_branding (branch_id, theme_id, accent_hex, receipt_footer, synced_at) VALUES (?, ?, ?, ?, ?)
      ON CONFLICT(branch_id) DO UPDATE SET theme_id = excluded.theme_id, accent_hex = excluded.accent_hex,
        receipt_footer = excluded.receipt_footer, synced_at = excluded.synced_at`)
      .run(clean.branchId, clean.themeId, clean.accentHex, clean.receiptFooter, new Date().toISOString());
  })();
}

/**
 * A301: the desktop-local WRITE path for this till's client branding (accent + logo).
 * Lets a real accent/logo be written locally and SEEN flowing through PinPage's existing
 * read seam before any cloud branding sync exists — proving the whole chain visually.
 *
 * Merge semantics (so two separate actions don't clobber each other): an OMITTED field
 * (undefined) is left as-is, an explicit NULL clears it, a value sets it. So "set the
 * accent" never wipes an existing logo. Read-merge-write runs in ONE transaction so two
 * writes cannot interleave — the same discipline held-order recall uses.
 *
 * Validation is delegated to the pure validateBrandingWrite (brandingGuard.ts): accent must
 * be hex; a logo must be a PNG/JPEG data-URI under 250 KB; SVG is rejected (its sanitiser is
 * a later slice — rule 20). Invalid input THROWS; the write is not swallowed (rule 7), and
 * the same check runs here at the persist boundary because the renderer is not trusted.
 *
 * One row per business — a till serves one, which is why getBranding reads LIMIT 1. synced_at
 * is stamped with the local write time for this slice; when the cloud sync lands it defines
 * remote-wins provenance against this column.
 */
export function setBranding(
  businessId: string,
  write: { accentHex?: string | null; logoPng?: string | null;
           logoRgba?: { width: number; height: number; data: ArrayLike<number> } | null;
           receiptLogoEnabled?: boolean },
): BrandingRow {
  if (!businessId) throw new Error('branding: businessId is required');
  const clean = validateBrandingWrite(write);
  // A312: the ONE place colour becomes ink. Pixels in, mono1 string out; done outside
  // the transaction (pure CPU, no DB) so a slow threshold never holds the write lock.
  const receipt: string | null | undefined =
    clean.logoRgba === undefined ? undefined
    : clean.logoRgba === null ? null
    : monoRasterToString(monoRasterFromRGBA(clean.logoRgba.data, clean.logoRgba.width, clean.logoRgba.height));
  const db = getLocalDb();
  const now = new Date().toISOString();
  const tx = db.transaction(() => {
    const existing = db
      .prepare(`SELECT accent_hex, logo_png, logo_receipt, receipt_logo_enabled FROM branding WHERE business_id = ?`)
      .get(businessId) as { accent_hex: string | null; logo_png: string | null; logo_receipt: string | null; receipt_logo_enabled: number } | undefined;
    const accent =
      clean.accentHex === undefined ? existing?.accent_hex ?? null : clean.accentHex;
    const logo = clean.logoPng === undefined ? existing?.logo_png ?? null : clean.logoPng;
    const logoReceipt = receipt === undefined ? existing?.logo_receipt ?? null : receipt;
    const enabled = clean.receiptLogoEnabled === undefined
      ? (existing?.receipt_logo_enabled === 1) : clean.receiptLogoEnabled;
    db.prepare(
      `INSERT INTO branding (business_id, accent_hex, logo_png, logo_receipt, receipt_logo_enabled, synced_at)
       VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(business_id) DO UPDATE SET
         accent_hex   = excluded.accent_hex,
         logo_png     = excluded.logo_png,
         logo_receipt = excluded.logo_receipt,
         receipt_logo_enabled = excluded.receipt_logo_enabled,
         synced_at    = excluded.synced_at`,
    ).run(businessId, accent, logo, logoReceipt, enabled ? 1 : 0, now);
    // A325: the tech write never touches theme_id (the cloud owns it); report what is stored.
    const themeId = (db.prepare(`SELECT theme_id FROM branding WHERE business_id = ?`).get(businessId) as
      { theme_id: string | null } | undefined)?.theme_id ?? null;
    return { accentHex: accent, logoPng: logo, logoReceipt, receiptLogoEnabled: enabled, themeId };
  });
  return tx();
}

/**
 * A304: write branding pulled from the cloud into the local mirror (remote-wins). Called by
 * the catalogue pull ONLY when the cloud returned a branding object; a null from the cloud
 * means "no branding row" and the caller skips this, leaving any local (tech-set, A302) value
 * intact. Keyed by the till session's business_id — the same PK A301/A302 use — and no-ops
 * if the till has no session yet. The cloud already validated on write (A303), so this trusts
 * the payload but still only touches the two columns.
 */
/**
 * A325: store the EFFECTIVE action theme the cloud served (`themeId` in /api/pos/init). Its own write — it touches
 * ONLY theme_id, never the logo or colour — because a business can have themes without a branding row, and
 * `branding: null` means "leave the local branding alone". `undefined` = the cloud predates A325 → no-op (keep).
 * The value is stored as-is when it looks like an id; the screens resolve it against the registry.
 */
export function applyPulledTheme(themeId: string | null | undefined): void {
  if (themeId === undefined) return;
  const value = typeof themeId === 'string' && /^[a-z][a-z0-9-]{1,31}$/.test(themeId) ? themeId : null;
  const db = getLocalDb();
  const sess = db.prepare(`SELECT business_id FROM session WHERE id = 1`).get() as { business_id: string } | undefined;
  if (!sess?.business_id) return;
  db.prepare(
    `INSERT INTO branding (business_id, theme_id, synced_at) VALUES (?, ?, ?)
     ON CONFLICT(business_id) DO UPDATE SET theme_id = excluded.theme_id, synced_at = excluded.synced_at`,
  ).run(sess.business_id, value, new Date().toISOString());
}

export function applyPulledBranding(b: {
  accentHex: string | null; logoPng: string | null;
  /** A311: absent on an older cloud → keep the local value (COALESCE below), not clear it. */
  logoReceipt?: string | null; receiptLogoEnabled?: boolean | null;
  /** The Cloudinary brand logo (an https URL). When set, logo_png keeps the locally-cached bytes and cacheLogoFromUrl
   *  refreshes them; absent (older cloud) → keep; explicit null → clear the cache marker. */
  logoUrl?: string | null;
  /** A597: the owner's brand colours. Absent (an older cloud, or a branch server on an older build) → keep. */
  primaryHex?: string | null; secondaryHex?: string | null;
}): void {
  const db = getLocalDb();
  const sess = db.prepare(`SELECT business_id FROM session WHERE id = 1`).get() as
    { business_id: string } | undefined;
  if (!sess?.business_id) return;   // no business bound yet — nothing to key the row to
  const now = new Date().toISOString();
  // A311: the two receipt fields are remote-wins like the rest, EXCEPT when the
  // cloud omitted them entirely (undefined — a cloud not yet on migration 105).
  // Then the local value stands; a null from the cloud still clears/disables.
  const lr = b.logoReceipt === undefined ? null : b.logoReceipt;
  const lrKeep = b.logoReceipt === undefined ? 1 : 0;
  const en = b.receiptLogoEnabled === undefined || b.receiptLogoEnabled === null ? null : (b.receiptLogoEnabled ? 1 : 0);
  const enKeep = b.receiptLogoEnabled === undefined ? 1 : 0;
  // When the cloud serves a Cloudinary URL, the base64 logo_png is no longer pushed — keep the locally-cached bytes (the
  // offline lock screen reads them) and let cacheLogoFromUrl below refresh them. Without a URL, logo_png is remote-wins.
  const hasUrl = typeof b.logoUrl === 'string' && /^https:\/\//i.test(b.logoUrl);
  const logoKeep = hasUrl ? 1 : 0;
  db.prepare(
    `INSERT INTO branding (business_id, accent_hex, logo_png, logo_receipt, receipt_logo_enabled, synced_at)
     VALUES (?, ?, ?, ?, COALESCE(?, 0), ?)
     ON CONFLICT(business_id) DO UPDATE SET
       accent_hex = excluded.accent_hex,
       logo_png   = CASE WHEN ? = 1 THEN branding.logo_png ELSE excluded.logo_png END,
       logo_receipt = CASE WHEN ? = 1 THEN branding.logo_receipt ELSE excluded.logo_receipt END,
       receipt_logo_enabled = CASE WHEN ? = 1 THEN branding.receipt_logo_enabled ELSE COALESCE(?, 0) END,
       synced_at  = excluded.synced_at`,
  ).run(sess.business_id, b.accentHex, b.logoPng, lr, en, now, logoKeep, lrKeep, enKeep, en);
  // The cloud cleared the logo → forget which URL the cache came from, so a new URL later re-fetches.
  if (b.logoUrl === null) db.prepare(`UPDATE branding SET logo_url = NULL WHERE business_id = ?`).run(sess.business_id);
  // Store the Cloudinary URL NOW — not only after the byte cache below succeeds. The screens render it directly when online
  // (getBranding → PinPage/LockCurtain/ManagerPage), with the cached logo_png as the OFFLINE fallback. This is what makes
  // the logo appear even when the one-time byte cache failed — the regression after the base64→Cloudinary move.
  else if (hasUrl) db.prepare(`UPDATE branding SET logo_url = ? WHERE business_id = ?`).run((b.logoUrl as string).trim(), sess.business_id);
  // Cache the bytes once as logo_png for the OFFLINE screens (best-effort, never blocks; skipped when already cached).
  if (hasUrl) void cacheLogoFromUrl(sess.business_id, b.logoUrl);
  // A597: the brand colours — their own write, remote-wins, only when the cloud said (undefined = keep). Anything but a
  // #rrggbb colour is stored as null (none). The row exists: the write above made it.
  const hex = (v: unknown) => (typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v.trim()) ? v.trim().toLowerCase() : null);
  if (b.primaryHex !== undefined) db.prepare(`UPDATE branding SET primary_hex = ? WHERE business_id = ?`).run(hex(b.primaryHex), sess.business_id);
  if (b.secondaryHex !== undefined) db.prepare(`UPDATE branding SET secondary_hex = ? WHERE business_id = ?`).run(hex(b.secondaryHex), sess.business_id);
}

/**
 * Fetch the business's Cloudinary brand logo ONCE and cache its bytes as the local branding.logo_png, so the offline lock
 * screen renders it without the network (the colour logo moved from a 145 KB base64 in the DB to a Cloudinary URL). The
 * URL the bytes came from is remembered in branding.logo_url: a pull with the same URL and bytes already cached does
 * nothing, a changed URL re-fetches, and a fetch that fails (offline) leaves the current cached logo in place. Only a
 * PNG/JPEG under a sane cap is taken (the lock screen's <img> and brandingGuard's RASTER contract). Best-effort — never
 * throws into the pull; the lock screen keeps whatever it last had until a fetch succeeds.
 */
export async function cacheLogoFromUrl(businessId: string, url: string | null | undefined): Promise<void> {
  if (!businessId) return;
  const want = typeof url === 'string' && /^https:\/\//i.test(url.trim()) ? url.trim() : null;
  if (!want) return;   // no URL → the legacy base64 path (applyPulledBranding) owns logo_png
  const db = getLocalDb();
  const row = db.prepare(`SELECT logo_png, logo_url FROM branding WHERE business_id = ?`).get(businessId) as
    { logo_png: string | null; logo_url: string | null } | undefined;
  if (row && row.logo_url === want && row.logo_png) return;   // already cached for this exact URL
  try {
    const res = await fetch(want, { signal: AbortSignal.timeout(12_000) });
    if (!res.ok) return;   // leave the cached logo; the next pull tries again
    const ct = (res.headers.get('content-type') ?? '').toLowerCase();
    if (!/^image\/(png|jpe?g)/.test(ct)) return;   // only the raster the lock screen + raster path expect
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length === 0 || buf.length > 512 * 1024) return;   // a logo is small; an untrusted URL blob is not cached unbounded
    const mime = /jpe?g/.test(ct) ? 'image/jpeg' : 'image/png';
    const dataUri = `data:${mime};base64,${buf.toString('base64')}`;
    db.prepare(`UPDATE branding SET logo_png = ?, logo_url = ?, synced_at = ? WHERE business_id = ?`)
      .run(dataUri, want, new Date().toISOString(), businessId);
  } catch { /* offline / fetch failed / timeout — keep the cached logo */ }
}
