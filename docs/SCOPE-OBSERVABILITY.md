# SCOPE — Observability: metrics, traces, and crash reporting

**Status:** DRAFT for owner review — 2026-12-09. No code started. Lands on `dev` first; the cloud pieces deploy with the server, the device pieces ship in the next desktop/Android builds.
**One-line summary:** ZapTill already has a strong *proactive alerting* layer (the watchdog) and *point-in-time* fleet views — but every signal is an event or a snapshot, nothing is a **time series**, there is no **central exception/log search**, no **external probe**, and the branch-server and mobile tiers are largely **black boxes**. This scope turns the signals the system already computes into trends, adds exception + crash reporting, and watches the cloud from outside.

---

## 1. What already exists — do NOT rebuild

ZapTill is **not** starting from "emails and Telegram only." The existing layer is good and must be kept:

| Capability | Where | State |
|---|---|---|
| Proactive watchdog, ~18 rules (not-syncing, parked rows, M-Pesa callback, sign-in brute-force, day-not-closed, old tills, eTIMS…) | `apps/server/src/lib/watchdogRules.ts` | BUILT |
| Server-health rules — p95 latency, event-loop lag, DB ping, 5xx burst | `watchdogRules.ts:412-445` (`LoadSample`, `serverOverload`, `errorBurst`) | BUILT — **but only to fire a boolean alert; the numbers are discarded** |
| Alert dedupe + reminder + resolve, critical→email / rest→digest | `watchdog_alerts` (migration 116), `planRun` (`watchdogRules.ts:707`), `lib/adminAlertPolicy.ts` | BUILT |
| Fleet health snapshot (silent / behind / schema / version) | `apps/dashboard/src/pages/FleetPage.tsx` | BUILT — point-in-time only |
| Per-device fleet telemetry (last_seen, last_sync, schema, version, session_lost) | `user_devices` (written by `routes/sync.ts`) | BUILT |
| Per-till live status (push channel, last ring, each topic's last change, errors) | `liveSync.ts:566` (`liveStatus`), the Tech page | BUILT — local to each till |
| Pull a specific till's log on demand (A533 doorbell) | `logPull.ts`, `log_request` in `liveSync.ts:467-474` | BUILT |

**The point:** the hard part (collecting the signals) is largely done. The gap is that they are thrown away after they fire, scattered per-surface, and invisible as trends.

---

## 2. The gap

1. **No time series.** `serverOverload` computes p95 every 10 min and keeps only "overloaded: yes/no." You cannot see latency creeping up, error-rate trend, or load by hour/day.
2. **No sync-lag as a continuous metric.** The watchdog knows "not synced for 2 h" (binary, `SYNC_STALE_MIN`). It cannot show a till drifting from 2 min → 20 min → 2 h — so you catch a degrading till late.
3. **No central exception/log search.** `errorBurst` counts 5xx, then a human reads Render logs. Till logs are pulled one device at a time. No stack traces, no release tagging, no "follow one sale across devices."
4. **No external probe.** The watchdog runs *inside* the cloud — a full Render/cloud outage silences the very thing meant to alert you.
5. **The branch-server and mobile tiers are black boxes.** A branch server's queue depth, SQLite size, peer count, and last-cloud-contact are invisible centrally unless you pull its log. The Android app has **no crash/ANR reporting** (the session-on-kill bug was diagnosed by hand over `chrome://inspect`).

---

## 3. Principles

- **Measure what users feel, not what's easy.** The headline SLI for this business is **sync lag** — "are sales reaching the cloud, and how fast." Sign-in latency and checkout latency are next. Infra metrics (CPU, memory) are supporting, not headline.
- **Define SLOs, then alert on burn — not arbitrary thresholds.** A number without a target is noise. Proposed starting SLOs in §5.
- **Alert on symptoms, page only on SLO burn.** ZapTill already learned this (the "a quiet till isn't a broken till" fix, `watchdogRules.ts:224-329`) — keep that discipline as metrics grow, or alert fatigue sets in.
- **Privacy is a precondition, not a cleanup.** Anything shipped off-box (exceptions, logs, RUM) must scrub PII **before send** — customer data, and the owner's own contact details are private (standing rule). Configure scrubbing up front; a leak is not fixable after the fact.
- **Set retention + cost from day one.** High-resolution for days, downsampled for months; name the budget before turning on a firehose.

---

## 4. The build — slices, each shippable on its own

### Slice A — Persist the metrics you already compute + sync-lag SLI *(highest leverage, cheapest)*
Store `LoadSample` (p95, loop lag, DB ping, request count) each run instead of discarding it, and compute a **per-device sync-lag** series (now − last order/seq reached the cloud). A `metrics` table in Postgres, or a push to a hosted time-series backend.
*Done when:* latency, error-rate and fleet sync-lag are charted over time (admin portal or Grafana), and a till drifting is visible at minutes, not hours.

### Slice B — External uptime probe + synthetic checkout canary *(small)*
An outside monitor hits `/health` (so a full cloud outage still pages you). A canary exercises the **real** path every few minutes — create a test order, confirm idempotent dedup, void it — and alerts if it breaks or slows.
*Done when:* a cloud-down and a broken-checkout both alert from outside the cloud, before a client calls.

### Slice C — Exception tracking on the server *(small–medium)*
Sentry-style capture on the Express cloud with release tagging and `beforeSend` PII scrubbing. Replaces "10 5xx → go read Render logs" with one grouped, traced view.
*Done when:* a server exception is one click to stack trace + release + affected businesses, with no PII in the payload.

### Slice D — Mobile crash/ANR + RUM *(medium)*
Crash/ANR reporting on the Android app (the session-on-kill class of bug would have surfaced without a device), and Real User Monitoring on the dashboard / owner phone (page load + API latency **as the user experiences it**, not just server-side p95). PII-scrubbed. **Per decision §8.3, ship the crash/ANR half first; RUM is deferred until allow-list scrubbing is proven in the exception path.**
*Done when:* an Android crash is visible centrally with release + device context (crash half); RUM follows once scrubbing is proven.

### Slice E — Structured logs + a correlation id, in one searchable place *(medium)*
A request/trace id that flows cloud → branch server → till, structured JSON logs shipped to one searchable store (builds on `logPull`'s existing plumbing). Lets you follow **one sale end-to-end across devices** — the thing that makes the replay/idempotency edge cases diagnosable.
*Done when:* one sale's whole journey (till buffer → branch server → cloud dedup) is one search by its idempotency key.

### Slice F — Branch-server health beacon + fleet trend dashboard *(medium)*
Each branch server reports a light heartbeat (queue depth, SQLite size, peer count, last cloud contact, push-channel uptime). Lift `FleetPage` from snapshot to trend using the per-device rows already collected.
*Done when:* the branch tier is no longer a black box, and fleet sync-lag / buffer depth / channel uptime are trends.

**Recommended first cut:** A + B + C — they build almost entirely on signals that already exist and cover the biggest blind spots (no trends, no external watch, no exception search). D–F follow with the device builds.

---

## 5. Starting SLOs — adopted 2026-12-09 as v1, provisional (ratify after 2–4 weeks of live data)

- **Sales reach the cloud:** p95 sync lag < 60 s while a branch is online (branch-server relay) / best-effort offline.
- **Sign-in:** p95 < 1.5 s online; offline PIN resolves < 1 s.
- **Cloud API availability:** 99.9% monthly on `/health` from an external probe.
- **Checkout canary:** succeeds 99.5% of runs; p95 < 2 s.
Alert thresholds derive from **burn against these**, not fixed numbers.

---

## 6. Privacy & cost

- Scrub before send on every off-box channel (exceptions, logs, RUM): no customer PII, no card/PIN material, no owner contact details. Allow-list fields rather than block-list.
- Retention: high-resolution metrics ~14 days, downsampled ~13 months; logs ~30 days; exceptions ~90 days. Confirm against the chosen backend's free/paid tier.

---

## 7. Stack options (pragmatic, given Render + Supabase + GitHub Actions)

- **In-house:** a `metrics` table in Postgres + charts in the admin portal (there is already a dashboard and a dataviz capability). Lowest new-vendor surface; you own the data.
- **Hosted:** Grafana Cloud (metrics + logs, free tier) + Sentry (exceptions + mobile crash, free tier) + an external uptime monitor. Faster to stand up, less to maintain, a vendor to vet for the PII rule.
- **Recommended:** persist metrics **in-house** (Slice A, no PII, you own it) + **Sentry** for exceptions/crashes (Slice C/D, with scrubbing) + a cheap **external uptime** monitor (Slice B). Revisit a full hosted metrics stack only if the in-house charts can't keep up.

---

## 8. Decisions — settled 2026-12-09 (architect recommendation; owner may revisit)

1. **Metrics in-house; exceptions/crash to Sentry; uptime external.** Metrics carry no PII and the admin portal already charts data, so **metrics live in a Postgres `metrics` table with admin-portal charts** — owned, cheapest, no vendor. **Sentry** takes exceptions + mobile crashes (grouping + release-tagging is the whole value there). The uptime probe is **external by definition**. Rejected: a full hosted metrics stack (Grafana) — revisit only if in-house charts can't keep up.
2. **Adopt the §5 SLO targets as v1 — provisional, ratify after 2–4 weeks of real data.** You cannot know whether 60 s sync-lag is the right line until you see the live distribution; set it now, calibrate once the series exists. Alert thresholds derive from burn against these.
3. **Off-box is allowed for exceptions and mobile crashes only, under a strict allow-list; RUM is deferred; metrics + logs stay self-hosted.** Send only known-safe fields (error type, stack, release, device id, route) — never request bodies, customer rows, card/PIN material, or owner contact details. Allow-list, not block-list, enforced in `beforeSend`. **RUM waits** until that scrubbing is proven in the exception path (RUM most easily leaks URLs/identifiers). This gates the vendor choice: Sentry (or equivalent) is approved for Slices C and the crash half of D, with a data-processing review before go-live.

---

## 9. Out of scope

- Replacing the watchdog — it stays; metrics complement it.
- Business intelligence / sales analytics dashboards (a separate product surface — the data exists, but it's not system monitoring).
- The reliability (not observability) items — the LAN server→peer doorbell, the idempotency hardening, `node_tabs` replication, finishing Till Stage 3, the server handover — tracked in `docs/RELIABILITY-BACKLOG.md`.
