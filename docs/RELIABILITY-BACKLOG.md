# Reliability backlog

Running list of reliability / availability work surfaced in the architecture review of 2026-12-09. Not a commitment to build — a prioritised record so nothing is lost. Each item names the verified gap and the file seam.

Priority axes: **reliability** (keeps working / correct through failures) and **fast data availability** (reads fast, propagation fast, failover fast).

| # | Item | Axis | Size | The gap (verified) | Seam |
|---|---|---|---|---|---|
| 1 | **Finish Till Stage 3 — tablet as a true peer** | both | large | The tablet offline-PIN path is built (`offlinePin.ts`, `branchPin.ts`), but its read model is a thin GET cache (`offlineReads.ts`), it holds no other till's data, and can't be a standby. `/node/reference` + `/node/since` on the tablet close this. | `docs/SCOPE-TILL-STAGE-3.md` |
| 2 | **Branch server → peer LAN doorbell** | fast availability | medium | The cloud→branch-server doorbell is instant (`liveSync.ts:460`), but the server→peer leg is **poll-only** — 20 s for changes (`PEER_POLL_MS`), 15–30 s for sales replication (`index.ts:537`). A LAN push from the server's `live_log` would cut cross-till visibility to near-instant. | `liveSync.ts` (`serveLiveLog`), `index.ts:537-553` |
| 3 | **Idempotency crack — batch atomicity** | reliability | small | In a replay batch, an order that acks `retry` while its void (sent next, parent not yet on cloud) gets `404 → failed` strands the reversal. Coerce a dependent to `retry` when its parent didn't ack `ok` this pass. | `replay.ts:49-56`, `tillBuffer.ts:140-157` |
| 4 | **Idempotency crack — 409 renumber on Android** | reliability | small | `409 ORDER_NUMBER_CONFLICT` can't self-heal on Android (`ackFromStatus` maps 409→`failed`; `cloudSender` resends the same number). Latent today; goes live if two devices share a `terminal_code` (cloning a till). Handle 409 by re-numbering. | `replay.ts:75-79`, `orders.ts:1257` |
| 5 | **Replicate shared open tabs (`node_tabs`)** | reliability | medium | Sales are replicated to every peer, but open tables / held tabs are node-authoritative and read **live, never mirrored** (`nodeServer.ts:681-690`). A promoted server comes up with no open tabs — lost floor orders in a restaurant. Snapshot to peers or cloud. | `nodeServer.ts`, `nodeTabs` |
| 6 | **Server handover without re-pinning** | reliability | large | Promotion forces every till to re-pin a fresh cert + hand-copy the secret. Cloud-attested branch fingerprint + portal decommission gate + self-demote. | `docs/SCOPE-SERVER-HANDOVER.md` |
| 7 | **Observability — metrics, traces, crash reporting** | both | large | Signals exist but are event-only / point-in-time; no time series, no exception search, no external probe, mobile + branch tiers are black boxes. | `docs/SCOPE-OBSERVABILITY.md` |

**Suggested order:** 3 + 4 (small correctness fixes, fold into the handover hardening pass) → 2 (fast-availability, high value, medium) → 1 (biggest reliability win, already scoped) → 5, 6, 7 as their own slices.
