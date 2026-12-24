/**
 * terminalWrites.ts — A159: which WRITES a till (surface 'desktop') may make to the cloud.
 *
 * Till stage 1 (docs/designs/ANDROID-APP-DESIGN.md §11, 2026-11-05): the Android Shop POS (surface 'android-till') is guarded the
 * same way — its own session to TILL_WRITES, a person's PIN sign-in on it to TILL_WRITES + MANAGER_WRITES — plus the
 * writes the web POS screens it sells with make live (SHOP_POS_WRITES), for a person's PIN sign-in on a Shop POS only.
 *
 * A till holds two kinds of token:
 *   • the till's OWN token — its session from an enrolment code (`/enrol/redeem`), A415: the till, the business, the
 *     branch and no person (lib/deviceGrant.ts), kept on the till's disk for sync. Stolen, it must not be able to edit the business — products, prices, staff, settings.
 *     It may make only the till's own writes (TILL_WRITES): sales, sync, shift close, the replays.
 *   • a PERSON's token — a staff PIN sign-in on the till (`/verify-pin`, `pinSignIn: true`). A manager signed in on the
 *     till uses the manager screens (Menu, Staff, Payment methods, Stations, Settings, Expense types), which write the
 *     same routes the web dashboard does (MANAGER_WRITES). Each of those routes still checks the person's own
 *     permissions (requirePermission), so a person's token can do on the till only what that person may do anyway.
 * Every other desktop write is denied — a new dashboard route is closed to tills by default.
 *
 * Pure (no env, no database), so the tests run this exact rule — and tests/terminal-write-guard.test.mjs also reads
 * every cloud write in the till's source and fails when one is not covered here.
 */

/**
 * lib/posSurface.ts's isPosDeviceSurface, written out: this file is loaded as it is by the tests (no imports), and
 * tests/android-till-stage1.test.mjs checks the two agree.
 */
const POS_DEVICE = new Set(['desktop', 'android-till']);
const isPosDeviceSurface = (s: string | null | undefined): boolean => !!s && POS_DEVICE.has(s);

const WRITE_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

/** The till's own writes — allowed for either token. */
export const TILL_WRITES: RegExp[] = [
  /^\/api\/orders(\/|$)/,                 // sales push, /:id/void, /:id/refund (incl. 0.6.30 offline replays)
  /^\/api\/sync\/push$/,                  // business_days / shifts / floats / expenses / kitchen voids
  /^\/api\/sync\/backfill$/,              // A602: the sales history in bulk (the same rules as the two above)
  /^\/api\/branch-prices\/sync$/,         // price reconciliation
  // shift close / force-close (server-reconciled), A365 confirm (the till replays a manager's confirmation), A342
  // foreign-cash / foreign-orders (read-only POSTs for the web's part of the drawer). NOT a blanket /api/shifts: a shift
  // DELETE or create from a till stays denied.
  /^\/api\/shifts\/[^/]+\/(close|force-close|foreign-cash|foreign-orders|confirm)$/,
  /^\/api\/shifts\/confirmer$/,           // A365: whose PIN this is (read-only; the till confirms locally)
  /^\/api\/day-close\/ack$/,              // the till acknowledges a day close the web asked for
  /^\/api\/business\/branding$/,          // 0.6.25 (owner's decision): a logo uploaded on the till is saved to the cloud
  // A411 (owner, 2026-10-05: "cant it save local then push later"): station routing saved on the till while it was
  // offline is sent later with the till's own sign-in — the person who changed it may have signed out. ONLY a station's
  // category set (the till checked the person's stations.manage / products.manage before saving); creating, renaming
  // or deleting a station stays a PIN sign-in's.
  /^\/api\/stations\/[^/]+\/categories$/,
  // A414: wastage recorded on the till while offline is sent later with the till's own sign-in (the person may have
  // signed out; the till checked their inventory.waste / inventory.adjust first). Recording only — voiding an entry
  // (/api/wastage/:id/void, stock back) stays a person's.
  /^\/api\/wastage$/,
  // A448: changes saved on the till (stations, categories, products, a PIN) sent later with the till's own sign-in — the
  // person who made each may have signed out; the cloud checks THEIR permission for each change (lib/changeApply.ts).
  /^\/api\/changes$/,
  // A427: the branch server asks for one enrolment code for a till someone at the server allowed to join. The route
  // itself admits only a confirmed branch server, for its own licensed branch, a few times an hour (routes/pos.ts).
  /^\/api\/pos\/join-code$/,
  // SCOPE-SERVER-HANDOVER Slice C: a serving desktop reconciles the branch's LAN access code with the cloud under its
  // own device token (reconcileBranchNodeSecret — node-only, once a session). The route (claimBranchNodeSecret) is
  // self-scoped and refuses a non-serving device to SET a code; this gate only admits the path for the device session.
  /^\/api\/devices\/branch-node-secret$/,
  // A519: "Send logs to support" — the till's own log, under its own session only (routes/support.ts refuses a person's
  // token, caps the size and the rate).
  /^\/api\/support\/logs$/,
  // A534: the till's update state (downloading, downloaded, failed and why) for the admin portal — its own session only
  // (routes/desktopUpdate.ts refuses a person's token), only its own user_devices row.
  /^\/api\/desktop-update\/state$/,
  // A545: a credit sale confirmed / disputed by a manager on the till while it was offline, sent later with the till's own
  // sign-in naming who decided (routes/credit.ts checks THAT person holds customers.credit at the sale's branch).
  /^\/api\/credit\/sales\/[^/]+\/replay$/,
  /^\/api\/auth\//,                      // enrol, verify-pin, set-pin, refresh, logout, device-token
  /^\/api\/tech\//,                       // tech audit / session (also tech-token gated)
];

/** The manager screens on the till — allowed only for a person's PIN sign-in, never the device token. */
export const MANAGER_WRITES: RegExp[] = [
  /^\/api\/products(\/[^/]+)?$/,                           // create, edit, bulk
  /^\/api\/categories(\/[^/]+)?$/,
  /^\/api\/combos(\/[^/]+(\/items)?)?$/,
  /^\/api\/variants\/(groups|options)(\/[^/]+)?$/,
  /^\/api\/modifiers\/groups(\/[^/]+)?$/,
  /^\/api\/stations(\/[^/]+(\/categories)?)?$/,            // incl. seed-defaults
  /^\/api\/payment-methods(\/[^/]+)?$/,
  /^\/api\/staff(\/[^/]+)?$/,                              // managers cannot create or promote owners (A10, the route)
  /^\/api\/business\/settings$/,                           // per key: receipt.manage / settings.manage / owner-only rules
  /^\/api\/expenses\/categories$/,                         // 0.6.18: a manager adds an expense type
  /^\/api\/shifts\/[^/]+\/manager-confirm$/,              // A433: a manager confirms another till's shift, as themselves
  /^\/api\/branches\/[^/]+\/settings$/,                    // A429: a manager switches the branch's payment methods (settings.manage)
  /^\/api\/branches\/[^/]+\/mpesa$/,                       // A492: Manager › Settings › M-Pesa — the branch's number (settings.mpesa)
  /^\/api\/offers(\/[^/]+)?$/,                             // A445: Manager › Offers on the till (products.manage; own branch)
  /^\/api\/stock\/transfers$/,                              // A197: Manager › Stock › Transfers — a new transfer (inventory.transfer)
  /^\/api\/stock\/transfers\/[^/]+\/status$/,               // A197: despatch, receive, cancel (inventory.transfer; branch access)
  /^\/api\/stock\/requests$/,                               // A564: Manager › Stock › Other branches — ask another branch for an item (inventory.transfer; own branch)
  /^\/api\/stock\/requests\/[^/]+\/(accept|decline|cancel)$/,  // A564: accept and send / decline (the branch asked) · cancel (the branch that asked)
  /^\/api\/reports\/monthly\/movements(\/[^/]+)?$/,          // A466: Manager › Monthly pack › Record for the books (expenses.manage; own branch)
  /^\/api\/credit\/sales\/[^/]+\/(confirm|dispute)$/,         // A545: Manager › Credit sales — confirm / dispute as themselves (customers.credit)
  /^\/api\/products\/labels\/settings$/,                    // A571: Manager › Stock › Labels — the business's label (menu.edit)
  /^\/api\/products\/barcodes\/(generate|settings)$/,       // A574: Labels — generate missing codes before printing, the numbering (menu.edit)
  /^\/api\/loyalty\/customer$/,                              // A595 D1: + Customer on the POS — a person adds a customer (customers.edit / .view)
  // Owner, 2026-11-04: a cashier starting a fuel sale marks the pump dispensing — the person signed in, never the till's
  // own token (the route: orders.create or fuel.manage, the pump's branch, the online licence). Only this one pump write.
  /^\/api\/pumps\/[^/]+\/activate$/,
  /^\/api\/me\/office-language$/,                         // multilingual phase 5: the person's own back-office language (themselves only)
];

/**
 * Till stage 1: the writes the web POS screens make while selling (apps/dashboard/src/pages/pos), which the desktop makes
 * through its sync push instead — allowed only for a person's PIN sign-in on a Shop POS, never its own session and never
 * a desktop's. Each route still checks the person's own permissions. tests/android-till-stage1.test.mjs reads every write
 * in the web POS screens and fails when one is not covered by the lists here.
 */
export const SHOP_POS_WRITES: RegExp[] = [
  /^\/api\/shifts\/open$/,                          // Open shift (a declared float), on this POS's own drawer
  /^\/api\/shifts\/[^/]+\/(float|expense)$/,         // a float added, a pay-out, during the shift
  /^\/api\/staff\/clock$/,                           // clock in / out with a PIN
  /^\/api\/parking-sessions(\/[^/]+\/close)?$/,      // a parking bay's session started / ended
  /^\/api\/mpesa\/(stk-push|stk-push-pos)$/,         // the customer's M-Pesa prompt (online only, always)
  /^\/api\/payments\/c2b\/(claim|release)$/,         // A621: a Paybill / Till payment matched to the sale
  /^\/api\/inventory\/[^/]+\/threshold$/,            // the drawer's Stock tab: a low-stock level (inventory.adjust)
];

export type TerminalWriteVerdict = 'not-gated' | 'till' | 'manager' | 'denied';

/** What the guard decides for one request. `pinSignIn` = the token is a person's PIN sign-in on the till. */
export function terminalWriteVerdict(
  surface: string | null | undefined, method: string, path: string, pinSignIn = false,
): TerminalWriteVerdict {
  if (!isPosDeviceSurface(surface)) return 'not-gated';   // only POS devices' tokens are gated (desktop, Shop POS)
  if (!WRITE_METHODS.has(String(method).toUpperCase())) return 'not-gated';   // reads are always allowed
  const p = String(path || '').split('?')[0].replace(/\/+$/, '') || '/';
  if (TILL_WRITES.some((re) => re.test(p))) return 'till';
  if (MANAGER_WRITES.some((re) => re.test(p))) return pinSignIn ? 'manager' : 'denied';
  if (surface === 'android-till' && SHOP_POS_WRITES.some((re) => re.test(p))) return pinSignIn ? 'manager' : 'denied';
  return 'denied';
}

export function terminalWriteDenied(surface: string | null | undefined, method: string, path: string, pinSignIn = false): boolean {
  return terminalWriteVerdict(surface, method, path, pinSignIn) === 'denied';
}
