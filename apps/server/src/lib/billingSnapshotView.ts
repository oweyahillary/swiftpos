/**
 * billingSnapshotView.ts — #5a, the admin System page's cloud-billing snapshot (docs/SCOPE-OBSERVABILITY.md §4).
 * PURE shaping behind the headline tiles: how many cloud businesses there are, how they split (paying / trial /
 * lapsed / desktop-only), and an ESTIMATED monthly recurring figure. The route (billingSnapshotAdmin.ts) maps each
 * business's cloud facts (lib/cloudPlan.ts governedFacts + cloudStanding) into the inputs here; this folds them.
 *
 * HONESTY (the MRR is an ESTIMATE, labelled as such):
 *   - It counts money that is CURRENTLY within a paid window: a per-branch business (A624, migration 182) contributes
 *     the monthly-equivalent of each of its own-dated branch plans that is paid now and not web-off; a business billed
 *     as one contributes its plan's monthly-equivalent while its paid-until is still ahead.
 *   - A 'custom' end-date plan has no fixed period, so it CANNOT be turned into a monthly figure honestly — it is
 *     excluded from the estimate and counted in `customExcluded` instead of guessed at.
 *   - Amounts are assumed KES (the cloud's only currency — CLOUD_MONTHLY_KES). A non-KES plan, if one ever exists,
 *     would be summed as if KES; the route and the tile say "est. KES".
 */

/** The cloud plan periods (mirrors cloudPlan.PLAN_PERIODS; kept here so this module stays pure and dependency-free). */
export const PERIOD_MONTHS: Record<string, number> = { monthly: 1, '3_months': 3, '6_months': 6, '12_months': 12 };

/**
 * One plan's amount as a per-month figure, or null when it cannot be derived honestly: a non-finite/≤0 amount, a
 * 'custom' end-date plan (no fixed period), or an unknown period. Pure.
 */
export function monthlyEquivalent(amount: number | string | null | undefined, period: string | null | undefined): number | null {
  const a = Number(amount);
  if (!Number.isFinite(a) || a <= 0) return null;
  const months = period ? PERIOD_MONTHS[period] : undefined;
  if (!months) return null;   // 'custom' or unknown → not monthly-derivable
  return a / months;
}

export interface SnapshotBranch {
  amount: number | string | null;
  period: string | null;
  /** The branch's own paid-until (migration 182). A branch billed separately carries its own date; null means it
   *  inherits its business's clock, so it is NOT counted here (the business-level plan covers it). */
  paidUntil: string | null;
  webOff: boolean;
}

export interface SnapshotFact {
  businessId: string;
  /** businesses.status === 'suspended' — a hard off-switch; excluded entirely. */
  suspended?: boolean;
  /** From cloudStanding: the cloud refuses this business's syncs now (locked / ended). */
  syncRefused: boolean;
  trial: boolean;
  desktopOnly: boolean;
  /** The business-level plan (used only when the business is NOT billed per branch). */
  plan: { amount: number | string | null; period: string | null } | null;
  /** businesses.web_access_expires_at — the business-level paid-until. */
  paidUntil: string | null;
  /** The business's branch plans (empty when billed as one). */
  branches: SnapshotBranch[];
}

export interface BillingSnapshot {
  /** Cloud businesses considered (governed, not suspended). */
  businesses: number;
  paying: number;
  trial: number;
  /** Locked / ended, or a per-branch business with no branch paid now. */
  lapsed: number;
  desktopOnly: number;
  /** Estimated monthly recurring, in KES, rounded. */
  mrrKes: number;
  /** Businesses billed per branch (migration 182). */
  perBranchBusinesses: number;
  /** Branch plans currently within a paid window — the per-branch basis of the estimate. */
  paidBranches: number;
  /** Plans/branches on a custom end date, excluded from the estimate (the honesty caveat). */
  customExcluded: number;
}

const paidNow = (paidUntil: string | null | undefined, webOff: boolean, now: number): boolean => {
  if (webOff) return false;
  const t = Date.parse(String(paidUntil ?? ''));
  return Number.isFinite(t) && t > now;
};

/** One plan's contribution: a monthly figure, or a flag that it is a custom (un-derivable) plan. */
function contribute(amount: number | string | null, period: string | null): { mrr: number; custom: boolean } {
  if (period === 'custom') return { mrr: 0, custom: true };
  return { mrr: monthlyEquivalent(amount, period) ?? 0, custom: false };
}

/**
 * Fold the per-business facts into the snapshot. Pure. The counts are mutually exclusive per business; the MRR is a
 * separate sum over currently-paid plans (so a per-branch business counts each paid branch, and no business is
 * double-counted). See the module header for the estimate's honesty caveats.
 */
export function buildBillingSnapshot(facts: readonly SnapshotFact[], now: number): BillingSnapshot {
  let businesses = 0, paying = 0, trial = 0, lapsed = 0, desktopOnly = 0;
  let mrr = 0, perBranchBusinesses = 0, paidBranches = 0, customExcluded = 0;

  for (const f of facts) {
    if (f.suspended) continue;
    businesses += 1;

    const ownDated = (f.branches ?? []).filter((b) => b.paidUntil != null);   // separately billed branches
    const paidOwn = ownDated.filter((b) => paidNow(b.paidUntil, b.webOff, now));

    if (ownDated.length) {
      // Billed per branch: the branches carry the money; the business-level plan is not added (no double count).
      perBranchBusinesses += 1;
      paidBranches += paidOwn.length;
      for (const b of paidOwn) { const c = contribute(b.amount, b.period); mrr += c.mrr; if (c.custom) customExcluded += 1; }
    } else if (f.plan && paidNow(f.paidUntil, false, now)) {
      const c = contribute(f.plan.amount, f.plan.period); mrr += c.mrr; if (c.custom) customExcluded += 1;
    }

    // Category (mutually exclusive). A per-branch business is "paying" iff at least one of its branches is paid now.
    if (ownDated.length) {
      if (paidOwn.length) paying += 1; else lapsed += 1;
    } else if (f.syncRefused) {
      lapsed += 1;
    } else if (f.desktopOnly) {
      desktopOnly += 1;
    } else if (f.trial) {
      trial += 1;
    } else {
      paying += 1;
    }
  }

  return { businesses, paying, trial, lapsed, desktopOnly, mrrKes: Math.round(mrr), perBranchBusinesses, paidBranches, customExcluded };
}
