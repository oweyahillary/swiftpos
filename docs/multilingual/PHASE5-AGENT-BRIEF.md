# Phase 5: client-facing server text in the client's language (agent brief)

Worktree `C:\swiftpos\pos-i18n`, branch `feature/multilingual`. Phases 1–4 are on dev. Read `docs/SCOPE-MULTILINGUAL.md`
and `docs/multilingual/PHASE4-AGENT-BRIEF.md` first: phase 5 follows the same engine, word lists and catalogue
rules (`defineWords`, `messages/{ar,sw}`, Arabic 6 plural forms, placeholders only English's, `Catalogue` type
refuses a missing key).

Scope (owner, 2026-12-24): only what a **client** (owner, manager, cashier) reads. ZapTill's own admin/billing alerts
to ZapTill staff, logs, and technical errors stay English.

## Parts

| Part | What | Agent |
|---|---|---|
| A | The server knows each person's language: migration **217** (per-user office language, per-business fallback = `default_language`), written when a person taps the language toggle (dashboard + desktop manager office surface; POS taps are NOT the office language). Then **owner emails** (daily summary, low stock, monthly pack, owner alerts, loss alerts, cloud-plan reminders to the client, password reset, sign-in code, account lock) and **in-app notifications** written for clients, in the recipient's language. Arabic emails `dir="rtl"`. | A |
| B | **Client-facing errors by code.** The screens translate an error by its `code`, falling back to the server's English. Find the errors owners/cashiers actually meet (sale, payment, shift, stock, credit, approvals, PIN/sign-in, plan paused, "only the owner…", limits): about 100. Give each a stable `code` where it has none (do not change the English `error` text), and add the words. Wire the shared error display on web dashboard, web POS / Shop POS and desktop so it says `code` in the current language. Technical errors (500s, bad requests, DB) stay English. | B |
| C | **Text the server writes onto screens**: analytics recommendations and "what sells together" sentences, loss-alert kind names and hints, stock-move reasons, close-branch warnings from the desktop main process. Prefer sending a code + values and saying it on the client. | after A or B |

## File ownership (no overlap)

- **A**: `migrations/217_*.sql` (+ entry in `scripts/schema-pending.json` only if it creates functions), `apps/server/src/jobs/**`,
  `apps/server/src/lib/{mailer,ownerEmails,ownerNotice,alertNotify,alertFormat,cloudPlanEmail,passwordReset,loginOtp,accountLockNotice}.ts`,
  notification-writing code, `packages/core/src/words/server/notices/**`, `packages/core/src/messages/server/notices.{ar,sw}.ts`,
  the language-save call in `packages/ui/src/i18n.tsx` / dashboard `LanguageProviders.tsx` / desktop `TillLanguages.tsx`, and the server route that stores it.
- **B**: `packages/core/src/words/server/errors/**`, `packages/core/src/messages/server/errors.{ar,sw}.ts`, the shared error-display
  helpers on each app, and **only adding `code:` fields** in `apps/server/src/routes/**` (never edit other lines there; A's notification lines are A's).
- Both register their sets in `packages/core/src/words/server/index.ts` (create it once; append only your own line) and the
  catalogue combiners `packages/core/src/messages/server/{ar,sw}.ts` (append only your own spread). Wire `messages/{ar,sw}.ts` and the
  `Catalogue` type to include server keys the same way phase 4 did for office keys.

## Rules

- Never commit, push, build installers, or apply migrations. Write the migration; the owner applies it.
- Never use the word "till" in user-visible text (any language). Use "POS".
- Every business type; both POS (desktop + web/Android) where a POS is involved.
- Rewrite, don't patch. Keep English identical where a test pins it, or move the pin to the word key + word list (as phase 4 did).
- Done = `node apps/server/node_modules/typescript/bin/tsc --noEmit -p` clean for packages/core, apps/server, apps/dashboard,
  apps/desktop; `node apps/server/node_modules/typescript/bin/tsc -p packages/core` (builds dist for tests); `tests/i18n-foundation`,
  `i18n-office`, `i18n-surfaces` green; a new test `tests/i18n-server-<part>.test.mjs` (every word in ar/sw, the wiring is in place,
  a mutation fails it); every test that pins your files updated; also run the `scripts/test-*.mjs` steps listed in
  `.github/workflows/ci.yml` (ci-local skips them).
- Report: files changed, words added, tests updated, what stays English and why, what still fails.
