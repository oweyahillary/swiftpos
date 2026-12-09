# SCOPE — Branch-server handover: promote a till to server without re-pinning

**Status:** DRAFT for owner review — 2026-12-09. No code started. Lands on `dev` (app pinned to dev-api); no prod / v2.0.0 tag until the owner calls it ready (`dev-until-production-ready`).
**One-line summary:** today a desktop peer already holds the whole branch (full replica), so failover is nearly a role flip — but promoting it forces **every other till to re-pin a brand-new TLS cert** and a human to hand-copy the branch secret. This scope removes that: the branch-server **identity** becomes a cloud-attested, branch-level fact, and a portal **decommission** is the one-server gate. Promotion becomes a portal click + an automatic re-pin.

---

## 1. The problem (why promotion is not already one-tap)

A desktop till joined to a server is a **hot replica** — it already pulls and persists every other device's orders/shifts/days/floats/expenses via `POST /node/since` ("so the whole branch lives on every till", `apps/desktop/src/main/nodeIngest.ts:1313-1427`), the full branch roster with wrapped PIN hashes (`branchStaff.ts:46-66`), and the full catalogue. So on the **data** axis, promotion needs nothing — the standby is always warm.

The friction is entirely **identity and trust**. The server identity is **per-device**:

- Each node mints its **own** TLS cert + security code locally on first `startNodeServer()` (`apps/desktop/src/main/nodeServer.ts:960-968`), served at `GET /node/tls`.
- Peers **pin** that fingerprint; `nodeFollow` (A501) follows only the **same** cert to a new address — never a new machine.
- The branch secret `node_secret` is minted on the node and **hand-copied** to peers (`deviceConfig.ts:289-307`).
- Android tablets that print through the server pin the cert too, in the Keystore `branch.server` link (`apps/android/src/shop/branchServer.ts:25-26`).

So when a different machine becomes the server it presents a **fresh** cert, and every till (and tablet) must re-pin, plus someone re-distributes the secret. That is the "lot of sweat" this scope removes.

The promote lever itself already exists — `tech:promoteToNode` (`apps/desktop/src/main/ipc/tech.ts:98-141`): fresh roster pull, `device_role='node'`, clear `node_url`, stop pinning, `startNodeServer()`, `ensureNodeSecret`. Only `startNodeServer()` was not already running. Demotion also exists — joining a server flips a former server to `till` (`ipc/join.ts:217,232,241`).

---

## 2. What already exists — do NOT re-scope

The cloud is **already** the one-server authority, and the handover window the owner's "decommission" idea needs is **already built**:

| Capability | Where | State |
|---|---|---|
| One-server-per-branch, cloud-enforced | `user_devices_one_server_per_branch` unique index; `confirmServingRole` (`apps/server/src/lib/deviceRole.ts:92-98,146`) | BUILT |
| Handover window (clear incumbent, let a new device take the role) | `role_change_allowed_until`, `role_confirmed_at`, `role_conflict_at/_with` (`deviceRole.ts:117-170`) | BUILT — opened from the dashboard today |
| Split-brain guard: refuse promotion while the current node is reachable on the LAN (A22) | `ipc/tech.ts:98-141` | BUILT |
| Outbox/cursor re-arm when the server changes | `resetOutboxCursors` / `rearmNodeOutbox` / `noteNodeTarget` (`nodeIngest.ts:760-816`) | BUILT |
| Fail-closed on an unconfirmed/conflicting server (refuse the roster, keep selling) | `deviceRole.ts:18-27`, `isConfirmedBranchServer` (`deviceRole.ts:198-221`) | BUILT |

**"Decommission the old server in the portal" = the owner-facing way to clear the incumbent and open `role_change_allowed_until`.** Server-side this is ~70% present; the missing parts are the portal control, a client that *requires* it, cloud-attested cert identity, and a clean self-demote.

---

## 3. The approach — three composed gates, not one

The owner's decommission gate is the right **primary** gate but does not, alone, seal every two-server path. Use three gates that compose:

1. **Cloud decommission (owner, portal).** Authoritative one-server record; covers the **dead-server** case (crashed / stolen / won't boot) — the portal does not need the old box alive. Make `promoteToNode` **require an open handover window**, so a promotion with no decommission is refused outright.
2. **Keep the A22 LAN guard.** It refuses promotion while the current node is still reachable on the LAN — exactly the **partitioned-but-alive** case the portal gate misses (branch internet down, old box still serving tills on the LAN; owner decommissions remotely but the old box never hears it).
3. **Decommissioned node self-demotes on reconnect (NEW).** When the old box reconnects and finds its role cleared, it must stop `nodeServer`, flip to `till`, and kill its beacon — rather than keep serving and fighting. This is the piece that neutralises a late-returning zombie.

With all three, the cloud, the LAN, and the old box itself agree there is exactly one server.

---

## 4. The identity fix — cloud-attested branch fingerprint (recommended), escrow deferred

Make the branch-server fingerprint a **cloud-attested, branch-level fact**, so a promoted node's fresh cert is adopted automatically instead of being re-pinned by hand.

- **Cloud:** add a branch record holding the current server cert **fingerprint** + a generation counter. Set when a server confirms its role (extend `confirmServingRole`); cleared/rotated on portal decommission.
- **Promote path:** after the promoted node mints its cert, it **publishes the fingerprint** to that branch record. The portal-decommission flow guarantees the cloud is reachable at promotion time, so this always succeeds for a planned upgrade.
- **Peer re-pin becomes automatic:** when a peer meets a beacon whose fingerprint doesn't match its pin, it checks the cloud's attested fingerprint for the branch; if the beacon matches, it auto-re-pins. Trust shifts from blind TOFU to **cloud-attested** TOFU.
- **Fallback = today's behaviour:** if the cloud is unreachable, the peer does **not** auto-accept a new cert (keeps the manual path). A bug here can never silently trust a wrong cert, and can never lock a branch out worse than today.
- **Kill the hand-copied secret too:** make `node_secret` a branch credential the promoted node fetches from the cloud (`ensureNodeSecret` → pull if the branch already holds one), removing the manual secret distribution (`deviceConfig.ts:289-307`).

**Deferred: private-key escrow.** Escrow (store the branch cert's private key wrapped in the cloud; the promoted node presents the **same** cert so pins never change) is the only design that also covers **server-dead *and* internet-dead at once**. It adds real crypto surface (a TLS private key at rest + an unwrap path). Recommendation: ship the fingerprint approach first; add escrow later only if branches routinely lose server + internet together. **Owner decision — §7.1.**

---

## 5. The build — slices, each headless-testable; device-verify needs the rig

### Slice A — Self-demote + require-decommission (the safety core) — *small–medium*
Make `promoteToNode` refuse unless a handover window is open for the branch (gate 1), keep the A22 LAN guard (gate 2), and add the reconnect **self-demote** state machine (gate 3): a node whose cloud role is cleared stops `nodeServer`, flips to `till`, stops the beacon.
*Done when:* a decommissioned-then-reconnected old box stands itself down; a promotion with no open window is refused.

### Slice B — Cloud-attested branch fingerprint — *medium*
Branch fingerprint record + generation counter; publish on role-confirm; peer adoption decision as **one pure function** (`matches pinned? / matches cloud-attested? / refuse`), cloud-down fallback = today. Mirrors the `tillBuffer` / `branchTabs classify` discipline (pure, unit-tested).
*Done when:* a promoted node's fresh cert is auto-adopted by a peer with the cloud up; is refused with the cloud down.

### Slice C — Branch `node_secret` from the cloud — *small*
`ensureNodeSecret` pulls the branch secret when one already exists, so promotion needs no hand-copy.
*Done when:* a promoted node authenticates peers with no manual secret step.

### Slice D — Portal decommission control — *small–medium (admin UI)*
Dashboard control that clears the incumbent and opens the handover window (drives the already-built `role_change_allowed_until`). Shows which device holds the role and the last-confirmed time.
*Done when:* an owner decommissions a server from the portal and promotes a till end-to-end.

### Slice E — Tablet cert refresh on handover — *small*
A tablet's Keystore `branch.server` cert goes stale after a handover; server-printing breaks until it refreshes. The tablet must re-fetch / re-join on a fingerprint change (`branchServer.ts:25-26`).
*Done when:* a joined tablet keeps printing through the server across a handover.

**Recommended cut for "handover done":** A + B + C + D. E rides with it (don't ship a handover that silently breaks tablet printing).

---

## 6. File seams

- **Trust core (rewrite, pure where possible):** `apps/desktop/src/main/nodeServer.ts` (cert mint `:960-968`, `/node/tls`), `serverBeacon.ts` (fingerprint in the beacon), the peer adoption decision (new pure module), `nodeFollow` (A501).
- **Promote / demote / gates:** `apps/desktop/src/main/ipc/tech.ts:98-141` (promote), `ipc/join.ts:217-241` (demote), `deviceConfig.ts:289-307` (`ensureNodeSecret`).
- **Cloud authority:** `apps/server/src/lib/deviceRole.ts:92-170` (`confirmServingRole`, handover window), the new branch-fingerprint record + the portal endpoint.
- **Outbox re-arm:** `nodeIngest.ts:760-816`.
- **Tablet:** `apps/android/src/shop/branchServer.ts:25-26` (ServerLink cert refresh).

---

## 7. Decisions — settled 2026-12-09 (architect recommendation; owner may revisit)

1. **DECIDED: cloud-attested fingerprint now; private-key escrow deferred.** It covers every planned portal-driven promotion (the cloud is reachable at promotion by definition), with no TLS private key at rest. Escrow is reconsidered only if "branch server dead **and** internet dead at once" proves to be a real, recurring case.
2. **DECIDED: yes — `promoteToNode` hard-refuses without an open handover window.** The portal decommission becomes the authoritative gate, composed with (not replacing) the A22 LAN-reachability guard. Belt and suspenders.
3. **OPEN — owner factual input needed (not an architect call): the test rig.** Handover cannot be verified on one machine; it needs a desktop server + at least one peer till (ideally two tills + a tablet) on a LAN — the SCOPE-TILL-STAGE-3 §7 rig. Confirm the hardware exists before any Slice-B device test. Headless tests of the pure decision logic do not need it.

---

## 8. Out of scope

- Multi-branch / central fleet orchestration of servers.
- Private-key escrow (deferred — §4 / §7.1).
- Android tablets serving as a branch server (tablets are always role `till`; unchanged here).
- Anything touching the idempotency/dedup path — the cloud `(business_id, idempotency_key)` index remains the sole dedup authority, so handover is **data-safe by construction**: it does not matter which machine relays sales. The one related hazard — a `409 ORDER_NUMBER_CONFLICT` that the Android replay can't self-heal — only arises from **cloning** a till's identity, never from in-place promotion, which keeps the device's own `terminal_code`. Tracked separately.
