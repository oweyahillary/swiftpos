/**
 * BranchBillingCard — A612 phase 3 and 4: the cloud billed per branch, on the client's Plan & billing (under CloudPlanCard).
 *
 * Owner, 2026-10-30: "monthly subscription should be per branch for premium services or web — if a branch does not pay it
 * should not view its data" · invoices: one per business, to the owner · the items Cloud, Analytics, Attendance, Themes ·
 * "one premium package that of 15000 that covers all the items". (docs/tasks/A612-per-branch-cloud.md)
 *
 * Billed as one business: a note and (super admin) "Bill per branch" — every branch gets the business's plan and paid-until.
 * Billed per branch: each branch's plan, premium, package, "Disable", paid-until and where it stands; Record payment for the
 * branches ticked (each moves on one of its own periods — the cloud says what it covers and the amount expected first).
 * Cloud: routes/cloudPlanAdmin.ts (…/cloud-plan/branches/*, …/branch-payments).
 *
 * A617 (owner, 2026-11-01: per-client prices; current clients keep Themes, free): a branch's own monthly price for each
 * add-on and the package (blank = ZapTill's price, shown as the placeholder); the table marks a branch on an own price.
 */
import { useCallback, useEffect, useState } from "react";
import { C, S } from "./theme";
import { expiryText, milestoneText, trialDate, type CloudStandingView, type Tone } from "./cloudPlan";

type Req = (method: string, path: string, body?: unknown) => Promise<any>;
interface BranchPlan { period: string; amount: number; custom_until: string | null; paid_until: string | null; web_off: boolean; premium: string[]; package: boolean }
interface BranchRow { branch_id: string; name: string | null; is_main: boolean; plan: BranchPlan | null; premium: string[]; package: boolean; own_prices?: OwnPrices; standing: CloudStandingView | null; period_total: number | null }
/** A617: a branch's own monthly prices (a key missing = ZapTill's price). */
type OwnKey = "analytics" | "attendance" | "themes" | "package";
type OwnPrices = Partial<Record<OwnKey, number>>;
interface Prices { cloud: number; analytics: number; attendance: number; themes: number; package: number }
/** A624: the cloud payments and the notices sent — one history, now the sole place to see them (CloudPlanCard hides). */
interface Payment { id: string; amount: number; method: string; reference: string | null; paid_at: string; paid_until_after: string; branch_ids?: string[] | null }
interface Reminder { milestone: string; sent_at: string }
interface View { per_branch: boolean; themes_free?: boolean; billing_code?: string | null; credit_balance?: number; branches: BranchRow[]; prices: Prices; plan: { period: string } | null; payments?: Payment[]; reminders?: Reminder[]; defaults: { periods: Array<{ value: string; label: string }>; methods: string[] } }
interface Preview { expected: number; branches: Array<{ branch_id: string; name: string; from: string; until: string; fresh: boolean }> }

const TONE: Record<string, string> = { ok: "#34e5a0", warn: "#f59e0b", bad: C.danger, muted: C.muted };
const kes = (n: number | null | undefined) => (n === null || n === undefined ? "—" : `KES ${Number(n).toLocaleString("en-KE")}`);
const PREMIUM: Array<[string, string]> = [["analytics", "Analytics"], ["attendance", "Attendance"], ["themes", "Themes"]];
const OWN_PRICES: Array<[OwnKey, string]> = [["analytics", "Analytics"], ["attendance", "Attendance"], ["themes", "Themes"], ["package", "Premium package"]];
/** A617: the own prices as the form holds them ('' = ZapTill's price). */
const ownDraft = (o: OwnPrices | undefined): Record<OwnKey, string> =>
  Object.fromEntries(OWN_PRICES.map(([k]) => [k, o?.[k] === undefined ? "" : String(o[k])])) as Record<OwnKey, string>;
/** A617: what the save sends — every key as typed (blank → null: ZapTill's price; the cloud checks the rest), or nothing
 *  when the form left them as they were. */
const ownToSend = (draft: Record<OwnKey, string>, before: OwnPrices | undefined): Record<OwnKey, string | null> | undefined => {
  const out = Object.fromEntries(OWN_PRICES.map(([k]) => [k, draft[k].trim() || null])) as Record<OwnKey, string | null>;
  const same = (k: OwnKey) => (out[k] === null ? before?.[k] === undefined : Number(out[k]!.replace(/[, ]/g, "")) === before?.[k]);
  return OWN_PRICES.every(([k]) => same(k)) ? undefined : out;
};
const METHOD: Record<string, string> = { mpesa: "M-Pesa", bank: "Bank", cash: "Cash", other: "Other" };
const today = () => new Date(Date.now() + 3 * 3600_000).toISOString().slice(0, 10);

// A624 (owner, 2026-11-25): the billing page as a per-branch × per-feature matrix. There is no business-wide premium switch
// any more — a branch's own plan is the only gate. An add-on takes effect only on a branch with an ACTIVE cloud
// subscription, so a branch with no cloud shows its add-ons amber (set, not in effect) and the editor can't add new ones.
const INACTIVE_CLOUD = new Set(["off", "locked", "not_interested"]);
const cloudActive = (b: BranchRow): boolean => !!b.plan && !b.plan.web_off && !INACTIVE_CLOUD.has(b.standing?.state ?? "");
const hasFeat = (b: BranchRow, key: string): boolean => b.package || b.premium.includes(key);
/** The branch's cloud subscription in a few words — the matrix's leading column; every add-on depends on it. */
const cloudCell = (b: BranchRow): { text: string; tone: Tone } => {
  if (!b.plan) return { text: "No cloud", tone: "muted" };
  if (b.plan.web_off) return { text: "Disabled", tone: "bad" };
  return expiryText(b.standing) ?? { text: b.plan.paid_until ? `Paid to ${trialDate(b.plan.paid_until)}` : "On a plan", tone: "ok" };
};

export default function BranchBillingCard({ clientId, req, isSuper, onChanged }: { clientId: string; req: Req; isSuper: boolean; onChanged?: () => void }) {
  const [view, setView] = useState<View | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [edit, setEdit] = useState<{ branch_id: string; period: string; amount: string; premium: string[]; package: boolean; web_off: boolean; own: Record<OwnKey, string> } | null>(null);
  const [ticked, setTicked] = useState<string[]>([]);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [payAmount, setPayAmount] = useState("");
  const [method, setMethod] = useState("mpesa");
  const [reference, setReference] = useState("");
  const [paidAt, setPaidAt] = useState(today());
  const [note, setNote] = useState("");
  const [adjOpen, setAdjOpen] = useState(false);
  const [adjAmount, setAdjAmount] = useState("");
  const [adjReason, setAdjReason] = useState("");

  const adopt = useCallback((v: View) => {
    setView(v);
    // the branches owing by default: unpaid, locked or not interested
    setTicked(v.branches.filter((b) => b.plan && ["unpaid", "locked", "not_interested"].includes(b.standing?.state ?? "")).map((b) => b.branch_id));
  }, []);
  const load = useCallback(() => { req("GET", `/clients/${clientId}/cloud-plan`).then(adopt).catch((e) => setError(e.message)); }, [clientId, req, adopt]);
  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    if (!view?.per_branch || !ticked.length) { setPreview(null); return; }
    let live = true;
    const t = setTimeout(() => {
      req("POST", `/clients/${clientId}/cloud-plan/branch-payments/preview`, { branch_ids: ticked })
        .then((p: Preview) => { if (live) { setPreview(p); setPayAmount(String(p.expected)); } })
        .catch(() => { if (live) setPreview(null); });
    }, 250);
    return () => { live = false; clearTimeout(t); };
  }, [view, ticked, clientId, req]);

  const run = async (fn: () => Promise<any>, done: (v: any) => string) => {
    setBusy(true); setError(null); setNotice(null);
    try { const v = await fn(); adopt(v); setNotice(done(v)); onChanged?.(); } catch (e: any) { setError(e.message); } finally { setBusy(false); }
  };

  if (!view) return <div style={S.card}><div style={{ fontSize: 12, color: error ? C.danger : C.muted }}>{error ?? "Loading the branches' plans…"}</div></div>;
  const field = (title: string, el: React.ReactNode) => (
    <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 11, color: C.muted, minWidth: 120, flex: 1 }}>{title}{el}</label>
  );
  // A617 (owner, 2026-11-01: a current client's new branches "do not pay for now"): the free-Themes deal, and its end.
  const endThemesDeal = async () => {
    setBusy(true); setError(null); setNotice(null);
    try {
      await req("PATCH", `/clients/${clientId}/features/themes_free`, { enabled: false, notes: "A617: the free-Themes deal ended" });
      setNotice("Deal ended: new branches start without Themes. Branches already on it keep Themes at 0 until you edit them.");
      load(); onChanged?.();
    } catch (e: any) { setError(e.message); } finally { setBusy(false); }
  };
  const themesDeal = view.themes_free ? (
    <div data-testid="themes-free-deal" style={{ fontSize: 12, color: C.muted, margin: "8px 0", display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
      <span>Free Themes (a client from before per-branch billing): its new branches start with Themes at KES 0.</span>
      {isSuper && <button data-testid="themes-free-end" disabled={busy} onClick={endThemesDeal}
        style={{ ...S.btn, ...S.btnGhost, fontSize: 11, opacity: busy ? 0.5 : 1 }}>End the deal</button>}
    </div>
  ) : null;

  if (!view.per_branch) {
    return (
      <div style={S.card} data-testid="branch-billing">
        <div style={{ fontSize: 13, fontWeight: 600 }}>Per-branch features &amp; billing</div>
        <div style={{ fontSize: 12, color: C.muted, margin: "8px 0" }}>
          This client pays for Cloud / web access as one business. <b style={{ color: C.text }}>Analytics, Attendance and Themes</b> are
          chosen and priced <b style={{ color: C.text }}>per branch</b> — switch this client to per-branch billing to set them. Each branch
          then has its own plan, add-ons and paid-until; a branch that does not pay is cut off on its own (its POS stop syncing, nobody sees
          its data) and the owner gets one invoice for the branches due. A single-location client is simply one row.
        </div>
        {themesDeal}
        {isSuper && (
          <button data-testid="branches-start" disabled={busy || !view.plan} title={view.plan ? undefined : "Set the cloud plan first (Record payment above)"}
            onClick={() => run(() => req("POST", `/clients/${clientId}/cloud-plan/branches/start`), () => "Set up per-branch: every branch starts on the business's plan and paid-until; now pick each branch's add-ons and prices.")}
            style={{ ...S.btn, ...S.btnPrimary, opacity: busy || !view.plan ? 0.5 : 1 }}>Set up per-branch features</button>
        )}
        {notice && <div style={{ fontSize: 12, color: "#34e5a0", marginTop: 8 }}>{notice}</div>}
        {error && <div style={{ fontSize: 12, color: C.danger, marginTop: 8 }}>{error}</div>}
      </div>
    );
  }

  const saveBranch = () => edit && run(() => req("PUT", `/clients/${clientId}/cloud-plan/branches/${edit.branch_id}`, {
    period: edit.period, amount: Number(edit.amount), premium: edit.premium, package: edit.package, web_off: edit.web_off,
    own_prices: ownToSend(edit.own, view.branches.find((b) => b.branch_id === edit.branch_id)?.own_prices),   // A617
  }), (v) => { setEdit(null); return v?.notice ?? "Branch plan saved."; });
  const onOwnPrice = (b: BranchRow) => Object.keys(b.own_prices ?? {}).length > 0;   // A617
  // A624: the branch being edited, and whether its premium add-ons are locked (no active cloud to run them on).
  const editBranch = edit ? view.branches.find((b) => b.branch_id === edit.branch_id) ?? null : null;
  const premiumLocked = !!editBranch && !cloudActive(editBranch);
  // A626 Phase 2b: apply the client's held credit to its open invoices now.
  const allocateWallet = async () => {
    setBusy(true); setError(null); setNotice(null);
    try {
      const v = await req("POST", `/cloud-billing/clients/${clientId}/credit/allocate`);
      setNotice(v.settled?.length ? `Allocated — paid ${v.settled.join(", ")}; credit left ${kes(v.wallet)}.` : `No open invoice the credit covers yet. Credit left ${kes(v.wallet)}.`);
      load(); onChanged?.();
    } catch (e: any) { setError(e.message); } finally { setBusy(false); }
  };
  // A626 follow-on: a super admin adds (goodwill, correction) or removes (refund paid out-of-band) wallet credit. The
  // response is { balance }, not a View, so this refreshes via load() rather than the `run` helper (which re-adopts a View).
  const adjustCredit = async (sign: 1 | -1) => {
    const amt = Math.round(Number(adjAmount) * 100) / 100;
    if (!(amt > 0)) { setError("Enter an amount to add or remove."); return; }
    if (!adjReason.trim()) { setError("Enter a reason for the adjustment."); return; }
    setBusy(true); setError(null); setNotice(null);
    try {
      const v = await req("POST", `/cloud-billing/clients/${clientId}/credit/adjust`, { delta: sign * amt, reason: adjReason.trim() });
      setNotice(`Wallet ${sign > 0 ? "credited" : "debited"} ${kes(amt)} — balance ${kes(v.balance)}.`);
      setAdjAmount(""); setAdjReason(""); setAdjOpen(false);
      load(); onChanged?.();
    } catch (e: any) { setError(e.message); } finally { setBusy(false); }
  };

  return (
    <div style={S.card} data-testid="branch-billing">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 12, flexWrap: "wrap" }}>
        <div style={{ fontSize: 13, fontWeight: 600 }}>Cloud per branch</div>
        <div style={{ fontSize: 11, color: C.muted }}>
          A month: Cloud {kes(view.prices.cloud)} · Analytics {kes(view.prices.analytics)} · Attendance {kes(view.prices.attendance)} · Themes {kes(view.prices.themes)} · Premium package {kes(view.prices.package)}
        </div>
      </div>
      {/* A626: the Paybill account number the client pays with — matched to a payment on ZapTill's billing Paybill. */}
      <div data-testid="branch-billing-code" style={{ fontSize: 12, color: C.muted, marginTop: 6 }}>
        Paybill account code: <b style={{ fontFamily: "monospace", color: C.text }}>{view.billing_code ?? "—"}</b> <span style={{ fontSize: 11 }}>— the client pays ZapTill's Paybill with this as the account number.</span>
      </div>
      {(view.credit_balance ?? 0) > 0 && (
        <div data-testid="branch-billing-credit" style={{ fontSize: 12, color: C.muted, marginTop: 4, display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
          Account credit: <b style={{ fontFamily: "monospace", color: TONE.ok }}>{kes(view.credit_balance ?? 0)}</b>
          <span style={{ fontSize: 11 }}>held from a payment, applies to the next invoice automatically.</span>
          {isSuper && <button data-testid="branch-billing-allocate" disabled={busy} onClick={allocateWallet} style={{ ...S.btn, ...S.btnGhost, fontSize: 11, opacity: busy ? 0.5 : 1 }}>Allocate now</button>}
        </div>
      )}
      {isSuper && (
        <div data-testid="branch-billing-adjust" style={{ marginTop: 6 }}>
          {!adjOpen
            ? <button data-testid="adjust-open" disabled={busy} onClick={() => { setAdjOpen(true); setError(null); setNotice(null); }} style={{ ...S.btn, ...S.btnGhost, fontSize: 11 }}>Adjust credit…</button>
            : <div style={{ display: "flex", gap: 8, alignItems: "flex-end", flexWrap: "wrap", padding: "8px 10px", border: `1px solid ${C.border}`, borderRadius: 10, marginTop: 4 }}>
                {field("Amount (KES)", <input data-testid="adjust-amount" style={{ ...S.input, width: 110 }} inputMode="numeric" value={adjAmount} onChange={(e) => setAdjAmount(e.target.value)} />)}
                {field("Reason", <input data-testid="adjust-reason" style={S.input} value={adjReason} onChange={(e) => setAdjReason(e.target.value)} placeholder="e.g. goodwill, correction, refund paid" />)}
                <button data-testid="adjust-add" disabled={busy} onClick={() => adjustCredit(1)} style={{ ...S.btn, ...S.btnPrimary, fontSize: 11, opacity: busy ? 0.5 : 1 }}>Add credit</button>
                <button data-testid="adjust-remove" disabled={busy} onClick={() => adjustCredit(-1)} style={{ ...S.btn, ...S.btnGhost, fontSize: 11, opacity: busy ? 0.5 : 1 }}>Remove / refund</button>
                <button disabled={busy} onClick={() => { setAdjOpen(false); setError(null); }} style={{ ...S.btn, ...S.btnGhost, fontSize: 11 }}>Cancel</button>
              </div>}
        </div>
      )}
      {themesDeal}
      {notice && <div style={{ fontSize: 12, color: "#34e5a0", margin: "8px 0" }}>{notice}</div>}
      {error && <div style={{ fontSize: 12, color: C.danger, margin: "8px 0" }}>{error}</div>}

      <div className="sp-table-wrap" style={{ marginTop: 10 }}><table style={S.table} data-testid="branch-plans">
        <thead><tr>{["Branch", "Cloud", "Analytics", "Attendance", "Themes", "Per period", ""].map((h) => (
          <th key={h} style={{ ...S.th, textAlign: h === "Branch" || h === "Cloud" || h === "" ? "left" : "center" }}>{h}</th>
        ))}</tr></thead>
        <tbody>{view.branches.map((b) => {
          const cloud = cloudCell(b);
          const active = cloudActive(b);
          return (
            <tr key={b.branch_id}>
              <td style={{ ...S.td, fontWeight: 600 }}>{b.name}{b.is_main ? " ★" : ""}
                {b.package && <span title="Premium package — Cloud and every add-on at the bundle price"
                  style={{ marginLeft: 6, fontSize: 10, color: TONE.ok, border: `1px solid ${C.border}`, borderRadius: 6, padding: "0 4px" }}>package</span>}
                {onOwnPrice(b) && <span data-testid={`branch-own-price-${b.branch_id}`} title={OWN_PRICES.filter(([k]) => b.own_prices?.[k] !== undefined).map(([k, n]) => `${n} ${kes(b.own_prices?.[k])}`).join(" · ")}
                  style={{ marginLeft: 6, fontSize: 10, color: C.muted, border: `1px solid ${C.border}`, borderRadius: 6, padding: "0 4px" }}>own price</span>}</td>
              <td style={{ ...S.td, fontSize: 12, color: TONE[cloud.tone] }}>{cloud.text}</td>
              {PREMIUM.map(([k]) => {
                const on = hasFeat(b, k);
                return <td key={k} style={{ ...S.td, textAlign: "center", fontSize: 13 }}
                  title={!on ? "Not on this branch" : active ? "On" : "Set, but not in effect — this branch has no active cloud"}>
                  {!on ? <span style={{ color: C.muted }}>—</span> : <span style={{ color: active ? TONE.ok : TONE.warn }}>✓</span>}
                </td>;
              })}
              <td style={{ ...S.td, textAlign: "center", fontFamily: "monospace", fontSize: 12 }}>{kes(b.period_total)}</td>
              <td style={S.td}>{isSuper && (
                <button data-testid={`branch-edit-${b.branch_id}`} style={{ ...S.btn, ...S.btnGhost, fontSize: 11 }}
                  onClick={() => setEdit({ branch_id: b.branch_id, period: b.plan?.period ?? view.plan?.period ?? "monthly", amount: String(b.plan?.amount ?? view.prices.cloud),
                    premium: b.plan?.premium ?? [], package: !!b.plan?.package, web_off: !!b.plan?.web_off, own: ownDraft(b.own_prices) })}>Edit</button>
              )}</td>
            </tr>
          );
        })}</tbody>
        <tfoot><tr style={{ borderTop: `2px solid ${C.border}` }}>
          <td style={{ ...S.td, fontWeight: 600 }}>Totals</td>
          <td style={{ ...S.td, fontSize: 12, color: C.muted }}>{view.branches.filter(cloudActive).length} on cloud</td>
          {PREMIUM.map(([k]) => <td key={k} style={{ ...S.td, textAlign: "center", fontSize: 12, fontWeight: 600 }} title={`Branches with ${PREMIUM.find((p) => p[0] === k)?.[1]}`}>{view.branches.filter((b) => hasFeat(b, k)).length}</td>)}
          <td style={{ ...S.td, textAlign: "center", fontFamily: "monospace", fontSize: 12, fontWeight: 600 }} title="Total billed per period across the branches">{kes(view.branches.reduce((s, b) => s + (b.period_total ?? 0), 0))}</td>
          <td style={S.td}></td>
        </tr></tfoot>
      </table></div>

      {edit && (
        <div data-testid="branch-edit" style={{ marginTop: 12, padding: 12, borderRadius: 12, border: `1px solid ${C.border}` }}>
          <div style={{ fontSize: 12, fontWeight: 600, marginBottom: 8 }}>{view.branches.find((b) => b.branch_id === edit.branch_id)?.name}</div>
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "flex-end" }}>
            {field("Period", <select style={S.input} value={edit.period} onChange={(e) => setEdit({ ...edit, period: e.target.value })}>
              {view.defaults.periods.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
            </select>)}
            {field("Cloud, per period (KES)", <input style={S.input} inputMode="numeric" value={edit.amount} onChange={(e) => setEdit({ ...edit, amount: e.target.value })} />)}
          </div>
          <div style={{ display: "flex", gap: 14, flexWrap: "wrap", marginTop: 10, fontSize: 12 }}>
            <label style={{ opacity: premiumLocked ? 0.5 : 1 }}><input type="checkbox" disabled={premiumLocked} checked={edit.package} onChange={(e) => setEdit({ ...edit, package: e.target.checked })} /> Premium package (Cloud and every premium item)</label>
            {PREMIUM.map(([k, n]) => (
              <label key={k} style={{ opacity: premiumLocked || edit.package ? 0.5 : 1 }}>
                <input type="checkbox" disabled={premiumLocked || edit.package} checked={edit.package || edit.premium.includes(k)}
                  onChange={(e) => setEdit({ ...edit, premium: e.target.checked ? [...edit.premium, k] : edit.premium.filter((x) => x !== k) })} /> {n}
              </label>
            ))}
            <label style={{ color: C.danger }}><input type="checkbox" checked={edit.web_off} onChange={(e) => setEdit({ ...edit, web_off: e.target.checked })} /> Disable this branch now</label>
          </div>
          {premiumLocked && <div data-testid="branch-premium-locked" style={{ fontSize: 11, color: TONE.warn, marginTop: 6 }}>This branch has no active cloud subscription — put it on the cloud (record a payment, or clear "Disable") before adding premium add-ons.</div>}
          {/* A617: this branch's own monthly price for an add-on or the package; blank = ZapTill's price (the placeholder). */}
          <div style={{ fontSize: 12, fontWeight: 600, margin: "12px 0 6px" }}>Own prices, a month (optional)</div>
          <div data-testid="branch-own-prices" style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "flex-end" }}>
            {OWN_PRICES.map(([k, n]) => <span key={k} style={{ display: "contents" }}>{field(`${n} (KES)`, <input data-testid={`branch-own-${k}`} style={S.input} inputMode="numeric"
              placeholder={String(view.prices[k])} value={edit.own[k]} onChange={(e) => setEdit({ ...edit, own: { ...edit.own, [k]: e.target.value } })} />)}</span>)}
          </div>
          <div style={{ fontSize: 11, color: C.muted, marginTop: 6 }}>Leave a price blank for ZapTill's price; 0 gives it free. The invoice shows the price that applies.</div>
          <div style={{ fontSize: 11, color: C.muted, marginTop: 6 }}>Premium is per branch — there is no business-wide switch; a branch needs an active cloud subscription for its add-ons to take effect. Disable cuts the branch off at once: its POS stop syncing and nobody sees its data.</div>
          <div style={{ display: "flex", gap: 8, marginTop: 10, flexWrap: "wrap" }}>
            <button data-testid="branch-save" disabled={busy || !edit.amount} onClick={saveBranch} style={{ ...S.btn, ...S.btnPrimary, opacity: busy ? 0.5 : 1 }}>Save</button>
            <button onClick={() => setEdit(null)} style={{ ...S.btn, ...S.btnGhost }}>Cancel</button>
            {/* branch-billing-clock-drift: put a separately-billed branch back on the business clock (clears its own paid-until → inherits). */}
            {editBranch?.plan?.paid_until != null && (
              <button data-testid="branch-inherit" disabled={busy}
                title="Clear this branch's own paid-until so its cloud access follows the business's Web access expiry (renew it there, not here)."
                onClick={() => run(() => req("POST", `/clients/${clientId}/cloud-plan/branches/${edit.branch_id}/inherit`),
                  () => { setEdit(null); return "This branch now bills with the business — its cloud access follows the business clock."; })}
                style={{ ...S.btn, ...S.btnGhost, opacity: busy ? 0.5 : 1 }}>Bill with the business</button>
            )}
          </div>
        </div>
      )}

      <div style={{ fontSize: 12, fontWeight: 600, margin: "18px 0 8px" }}>Record payment for branches</div>
      <div style={{ display: "flex", gap: 14, flexWrap: "wrap", fontSize: 12 }}>
        {view.branches.filter((b) => b.plan).map((b) => (
          <label key={b.branch_id}><input type="checkbox" data-testid={`pay-branch-${b.branch_id}`} checked={ticked.includes(b.branch_id)} disabled={!isSuper}
            onChange={(e) => setTicked(e.target.checked ? [...ticked, b.branch_id] : ticked.filter((x) => x !== b.branch_id))} /> {b.name}</label>
        ))}
      </div>
      {preview && (
        <div data-testid="branch-pay-covers" style={{ fontSize: 12, color: "#34e5a0", marginTop: 8 }}>
          Expected {kes(preview.expected)} — {preview.branches.map((p) => `${p.name}: ${trialDate(p.from)} – ${trialDate(p.until)}${p.fresh ? " (afresh; its locked time not charged)" : ""}`).join(" · ")}
        </div>
      )}
      <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "flex-end", marginTop: 10 }}>
        {field("Amount paid (KES)", <input data-testid="branch-pay-amount" disabled={!isSuper} style={S.input} inputMode="numeric" value={payAmount} onChange={(e) => setPayAmount(e.target.value)} />)}
        {field("Method", <select disabled={!isSuper} style={S.input} value={method} onChange={(e) => setMethod(e.target.value)}>
          {view.defaults.methods.map((m) => <option key={m} value={m}>{METHOD[m] ?? m}</option>)}
        </select>)}
        {field(method === "mpesa" ? "M-Pesa code" : "Reference", <input disabled={!isSuper} style={S.input} placeholder={method === "mpesa" ? "e.g. SJK4H7Q2LM" : "optional"} value={reference} onChange={(e) => setReference(e.target.value)} />)}
        {field("Paid on", <input type="date" disabled={!isSuper} style={S.input} value={paidAt} max={today()} onChange={(e) => setPaidAt(e.target.value)} />)}
        {field("Note (optional)", <input disabled={!isSuper} style={S.input} value={note} onChange={(e) => setNote(e.target.value)} />)}
        {isSuper
          ? <button data-testid="branch-pay-record" disabled={busy || !ticked.length || !payAmount || (method === "mpesa" && !reference.trim())}
              onClick={() => run(() => req("POST", `/clients/${clientId}/cloud-plan/branch-payments`, {
                branch_ids: ticked, amount: Number(payAmount), method, reference: reference.trim() || null,
                paid_at: paidAt ? new Date(`${paidAt}T12:00:00+03:00`).toISOString() : null, note: note.trim() || null,
              }), (v) => { setReference(""); setNote(""); return `Payment recorded — ${(v.paid_branches ?? []).map((x: any) => `${x.name} paid until ${trialDate(x.until)}`).join("; ")}${v.invoice_number ? `; invoice ${v.invoice_number} (paid)` : ""}${(v.not_charged ?? []).length ? `; ${v.not_charged.join(", ")} closed, not charged` : ""}.`; })}
              style={{ ...S.btn, ...S.btnPrimary, opacity: busy || !ticked.length || !payAmount ? 0.5 : 1 }}>Record payment</button>
          : <span style={{ fontSize: 11, color: C.muted }}>Super admin only</span>}
      </div>
      <div style={{ fontSize: 11, color: C.muted, marginTop: 12 }}>
        Each branch has its own due date and 7 unpaid days. The owner gets one invoice for the branches due the same day. A branch that does not pay is cut off on its own; the others carry on.
      </div>

      {/* A624: the cloud payments and notices — one history for the whole client (this card is the only billing surface now). */}
      <div style={{ fontSize: 12, fontWeight: 600, margin: "18px 0 8px" }}>Payments &amp; reminders</div>
      {view.payments?.length ? (
        <div className="sp-table-wrap"><table style={S.table} data-testid="branch-payments-history">
          <thead><tr>{["Paid on", "Amount", "Method", "Branches", "Paid until"].map((h) => <th key={h} style={S.th}>{h}</th>)}</tr></thead>
          <tbody>{view.payments.slice(0, 12).map((p) => {
            const names = (p.branch_ids ?? []).map((bid) => view.branches.find((b) => b.branch_id === bid)?.name ?? "—").join(", ");
            return (
              <tr key={p.id}>
                <td style={{ ...S.td, fontSize: 12 }}>{trialDate(p.paid_at)}</td>
                <td style={{ ...S.td, fontFamily: "monospace" }}>{kes(p.amount)}</td>
                <td style={{ ...S.td, fontSize: 12 }}>{METHOD[p.method] ?? p.method}{p.reference ? ` · ${p.reference}` : ""}</td>
                <td style={{ ...S.td, fontSize: 12 }}>{names || "—"}</td>
                <td style={{ ...S.td, fontSize: 12 }}><b>{trialDate(p.paid_until_after)}</b></td>
              </tr>
            );
          })}</tbody>
        </table></div>
      ) : <div style={{ fontSize: 12, color: C.muted }}>No cloud payments recorded yet.</div>}
      {view.reminders?.length ? (
        <div data-testid="branch-reminders" style={{ fontSize: 11, color: C.muted, marginTop: 10 }}>
          Notices sent: {view.reminders.map((r) => `${milestoneText(r.milestone)} (${trialDate(r.sent_at)})`).join(" · ")}
        </div>
      ) : null}
    </div>
  );
}
