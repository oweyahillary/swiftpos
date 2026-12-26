# ZapTill — API Security Posture

*How the ZapTill cloud server addresses the common API security mistakes. Last reviewed: 2026-12-07.*

**Scope:** the cloud API (`apps/server`, Express + Supabase/Postgres) that every POS, the web dashboard and the mobile app talk to. The ten headings below are the common "API security mistakes" categories (they map to the OWASP API Security Top 10 themes). Each says the risk, how ZapTill handles it, and where in the code it lives, so a claim can be checked rather than taken on trust.

---

## Summary

| # | Area | Status | Core mechanism |
|---|------|--------|----------------|
| 1 | Frontend (don't trust the client) | ✅ Handled | Server recomputes all money; no secrets in the client bundle |
| 2 | Access control | ✅ Strong | Signed JWT + live revocation + fine-grained rights + per-branch scoping |
| 3 | Business logic abuse | ✅ Handled | Server-side price authority; idempotent replay; authenticated M-Pesa callbacks |
| 4 | External APIs | ✅ Handled | Server-to-server, fixed hosts, secrets in env, AES-256-GCM at rest |
| 5 | SSRF | ✅ Handled | Webhook URL allow-guard + no-redirect + timeout + HMAC |
| 6 | Sensitive data | ✅ Handled | bcrypt hashes, short-lived tokens, HTTPS, no stack-trace leaks, at-rest encryption |
| 7 | Input validation | ✅ Handled | Zod schemas; parameterised DB access (no SQL injection); body-size cap |
| 8 | Rate limiting | ✅ Handled | Three tuned limiters; IP-keyed brute-force protection; real client IP |
| 9 | API inventory | ✅ Handled | Permission catalogue + CI guards; boot-blocking env guard; audit register |
| 10 | Configuration | ✅ Handled | helmet, CORS allow-list, fail-to-boot on missing secrets, consistent errors |

---

## 1. Frontend — don't trust the client

**Risk:** putting business logic or secrets in the client, and trusting values the client sends.

**ZapTill:** the client holds only a short-lived signed token and the **public** Supabase anon key — the `JWT_SECRET` and the Supabase service key live only on the server and never ship in a bundle. Every price, discount and total a till submits is **recomputed on the server** before anything is saved, so a tampered client cannot set its own prices. On Android the webview runs under a locked-down Content-Security-Policy.

**Where:** `recomputeOrderTotals` in `apps/server/src/routes/orders.ts`; token verification in `apps/server/src/middleware/auth.ts`.

## 2. Access control *(strongest area)*

**Risk:** the #1 real-world API flaw — broken object/function-level authorization (reading or changing data you shouldn't).

**ZapTill:**
- Every request carries a JWT, verified locally with no network round-trip (`middleware/auth.ts`).
- **Live revocation, not wait-for-expiry:** each request re-checks the account's `status` and a `permissions_version`. Deactivate a staff member or change their rights and their existing token stops working within ~1 ms — it does not keep working until the 15-minute token expires.
- **Fine-grained permissions** (`middleware/rbac.ts`): routes gate on specific keys (`menu.edit`, `shifts.cash_out`, …), never one all-or-nothing switch.
- **Every query is scoped to the caller's `business_id` and `branch_id`.** Staff are locked to their own branch; passing a different branch id in a parameter is ignored (`branchScope` / `assertBranchAccess`). This closes the object-level access flaw and it is **fail-closed** — a user with no branch sees nothing, never everything.
- Additional guards: a POS/till token cannot write dashboard data (terminal-write guard, **enforced** — see below); a leaked kitchen-display token can read only its own branch's tickets; multi-shop partners see only their own branches.

**Where:** `apps/server/src/middleware/auth.ts`, `apps/server/src/middleware/rbac.ts`.

## 3. Business logic abuse

**Risk:** abusing valid endpoints — forged prices, replayed actions, fake payment confirmations.

**ZapTill:** the server is the money authority (§1). Offline sales **replay with an idempotency id**, so a retried sale books once, not twice. The highest-value target — the M-Pesa "payment confirmed" callback — is authenticated by a **secret token embedded in the callback URL, matched by SHA-256, plus a Safaricom IP allow-list**, so a stranger who guesses the callback URL cannot POST a forged "paid" and settle orders.

**Where:** `apps/server/src/routes/mpesa.ts`, `apps/server/src/lib/c2b.ts`, `apps/server/src/routes/orders.ts`.

## 4. External APIs

**Risk:** leaking credentials to, or being redirected by, third-party services.

**ZapTill:** all third-party calls are **server-to-server to fixed, env-configured hosts** — Daraja/M-Pesa (`api.safaricom.co.ke`), Cloudinary, GitHub Releases, email. Credentials live in server environment variables, never in the client, and the sensitive ones (M-Pesa consumer secret/passkey, eTIMS key) are **encrypted at rest with AES-256-GCM** (`APP_ENCRYPTION_KEY`; the encrypt helper fails closed if the key is absent). A user cannot point these calls at a host of their choosing.

**Where:** `apps/server/src/routes/mpesa.ts`, `apps/server/src/lib/etims/`, `render.yaml` (`APP_ENCRYPTION_KEY`).

## 5. SSRF (Server-Side Request Forgery)

**Risk:** a user-supplied URL that makes the server fetch internal/private resources.

**ZapTill:** the only place a customer-supplied URL is fetched is outbound **webhooks**, and it is explicitly guarded: `assertSafeWebhookUrl()` blocks internal/private addresses, `redirect: 'error'` stops a public URL bouncing to an internal one, requests carry a 10-second timeout, and payloads are HMAC-signed so the receiver can verify authenticity.

**Where:** `apps/server/src/lib/webhooks.ts`.

## 6. Sensitive data

**Risk:** exposing credentials, tokens or PII in storage, logs, URLs or error output.

**ZapTill:** PINs and passwords are **bcrypt-hashed** (`$2b`), never stored or logged in clear. Tokens are short-lived (15-minute access, 30-day refresh). All traffic is HTTPS. The global error handler **never leaks stack traces in production**, and `/health` hides version/environment outside development to avoid fingerprinting. Third-party secrets are encrypted at rest (§4). Personal data is never placed in URLs or query strings.

**Where:** `apps/server/src/index.ts` (error handler, `/health`), bcrypt throughout auth, `APP_ENCRYPTION_KEY` (at rest).

## 7. Input validation

**Risk:** malformed or malicious input — injection, oversized payloads, type confusion.

**ZapTill:** request bodies are parsed through **Zod schemas** (`middleware/validate.ts`); invalid input gets a structured 400, not a crash. All database access goes through the Supabase client with **parameterised queries**, so there is no string-built SQL and **SQL injection is not reachable**. Request bodies are **size-capped** (1 MB default, a larger explicit cap only on the bulk sales-history endpoint) to prevent oversized-payload denial of service.

**Where:** `apps/server/src/middleware/validate.ts`, `apps/server/src/index.ts` (body limits).

## 8. Rate limiting

**Risk:** brute-force on login, scraping, runaway clients.

**ZapTill:** three tuned limiters (`index.ts`):
- a **tight brute-force limiter on login / PIN**, keyed by source IP (so one NAT'd branch is not treated as a single attacker, and a client-supplied header cannot be rotated to dodge it, and only *failed* attempts count);
- a separate per-till **renewal limiter** (so a till retrying a refused renewal cannot exhaust the shop's login budget);
- a generous **general API limiter** per device/session as a runaway-client safety net.

`trust proxy` is set in production so the limiter keys on the real client IP behind Render, not the load-balancer.

**Where:** `apps/server/src/index.ts`, `apps/server/src/lib/limiterKeys.ts`, `apps/server/src/lib/authLimits.ts`.

## 9. API inventory

**Risk:** forgotten, undocumented or ungoverned endpoints.

**ZapTill:** routes are centrally registered, and a **permission catalogue with CI guards** means the build fails if a route references a permission key that does not exist, or if the audit register drifts out of step. Every till-facing permission is checked against a policy in CI. The boot-time **env guard** reports every missing required secret at once and refuses to start without them. So the API surface is known and cannot silently grow an ungoverned door.

**Where:** `apps/server/src/lib/permissionCatalogue.ts`, `apps/server/src/lib/envGuard.ts`, `docs/AUDIT-REGISTER.md`.

## 10. Configuration

**Risk:** insecure defaults — permissive CORS, missing headers, leaked internals, dev secrets in prod.

**ZapTill:** `helmet` security headers tuned for a JSON API; a **CORS allow-list** (never `*`); an env guard that **refuses to boot without the required secrets** and will not fall back to dev defaults (including an explicitly-provisioned Ed25519 tech-signing keypair and admin JWT secret); explicit body-size limits; a single consistent `{ error }` handler; and a schema-drift check so a half-applied migration is visible rather than silently serving broken writes. `MPESA_ENVIRONMENT=production` is pinned explicitly (unset would quietly run against the sandbox with the callback IP allow-list disabled).

**Where:** `apps/server/src/index.ts`, `render.yaml`, `apps/server/src/lib/envGuard.ts`, `apps/server/src/lib/apiHeaders.ts`.

---

## Enforcement status of the two defence-in-depth flags

Two access-control guards ship with an on/off flag so they can be proven safe before enforcing. Their **real production status as of this review**:

| Flag | Status in prod | Notes |
|------|----------------|-------|
| `TERMINAL_WRITE_ENFORCE` | **ENFORCED (true)** | Pinned `"true"` in `render.yaml`; turned on 2026-10-19 after a clean trading period of dry-run logs. A POS/till token attempting a dashboard write is refused `403 TERMINAL_WRITE_FORBIDDEN`. |
| `TILL_SCOPE_ENFORCE` | **Dry-run (unset), deliberately** | Not set in `render.yaml` or `.env.example`. Kept unset on purpose: a till legitimately reads some data (e.g. staff names) under its own sign-in that the enforced scope would refuse. It logs "would refuse" lines; the fine-grained permission gates and the (enforced) terminal-write guard do the real blocking underneath. |

## Honest notes (so nothing is over-claimed)

- **Authorization is enforced in the application layer, not by database RLS.** The server connects with the Supabase service-role key, which bypasses row-level security by design — the server itself is the authorization boundary, applying the per-request business/branch scoping in §2 on every call. The accurate statement is *"access control is enforced on every request in the application layer,"* not *"by database RLS."*
- `TILL_SCOPE_ENFORCE` is a **belt-and-braces** guard that is intentionally still in dry-run. The layers beneath it (per-business/branch scoping, permission gates, the enforced terminal-write guard) are the primary control and are live.
- To independently confirm the two flags in the running service, read them in the Render dashboard (Environment) for `swiftpos-server` — `render.yaml` and the audit register are the repo's record of intent and match the last deploy.
