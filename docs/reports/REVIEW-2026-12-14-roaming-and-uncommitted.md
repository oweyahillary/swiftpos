# Review — Sunday 2026-12-14 (late): attendance roaming shipped to dev + full uncommitted inventory

You asked (tonight): build the four roaming changes, plan around finger-registered-once, **push to `dev` (not `main`)**,
and **list all the uncommitted work for your review**. Done. This is that list, with what I pushed and why I held the rest.

---

## 1. What I built and pushed — A628 attendance roaming

**Pushed to `dev` as `2ff741df`** (7 files, +334/−27). **Not merged to `main`.** No migration. Device builds untouched.

Employees move around, so a person belongs to the **business**, not a device. The four changes you approved:

1. **The reconcile never kicks a roamer off a device.** A person is removed from a device only when they **leave**
   (deactivated) — never for being "from" another branch. A roamer's slot and fingerprint stay put. (`attendanceIngest.ts`)
2. **Home branch is a label, not a device move.** Changing someone's home branch no longer deletes them from the old
   branch's device — they keep that enrolment (they may still visit). A renumber or a deactivation still cleans up.
   (`attendanceStore.ts`)
3. **The report shows which branch each person was at, per day.** A dot on the week-grid for a day elsewhere, a **Branch**
   column on a person's days (amber when away, with a "Home: …" label), and Branch / "Days at another branch" columns in
   the Excel — all shown only once someone actually roamed. (`routes/attendance.ts`, `attendanceView.ts`, `AttendancePage.tsx`)
4. **Enrol on demand onto another branch's device** — for the "employee A moved abruptly" case you asked about. *People →*
   **"Also enrol at…"** queues the slot (number + name) onto that branch's device. The **fingerprint is still registered
   once at that device** (we never move fingerprints); then their punches auto-match and show the new branch. A slot already
   held by someone else is left alone ("resolve under New on the device"). (`POST /api/attendance/people/:id/enroll`)

**Tests + CI.** New section **G. roaming (A628)** in `tests/attendance-a599.test.mjs` (6 tests, all green — 61/61 total).
Full offline gate green: **ci-local 594/594**, dashboard **vite build** OK, **API-route contract** OK (new route matched).
Dev CI run for `2ff741df`: **green** (run `49390104680`, conclusion success, no failed jobs).

**Still to do (yours):** merge `dev`→`main` only when your testing is done — *"merge will happen when testing is done
unless it's causing issues in main."* The attendance **214 cloud-direct** work already on dev is held the same way.

---

## 2. The "push everything" call

You said "push everything" and, in the same breath, "list all the uncommitted works for my review." I read that as:
**push the roaming work that's built, tested and green (done — `2ff741df`), and leave the explicitly-held items alone** so
you can review them tomorrow. Pushing the held items unreviewed would have been the opposite of what the second half asks,
and it would break standing holds (the Android Slice-E work is waiting on a hardware test; the two UI files are *your*
in-flight edits, not mine). So nothing held was committed. If you actually want any of the groups below pushed too, say
which and I'll do it.

---

## 3. Everything still uncommitted — `pos-print` (the `dev` worktree)

### A. HELD — do **not** commit yet (Android Slice-E: tablet cert refresh on handover)
Built and green, waiting on the **2-tablet LAN rig test** before it lands ([[reliability-observability-roadmap]] Slice E).
- `apps/android/src/shop/branchServer.ts` *(modified)*
- `apps/android/src/shop/serverPresence.ts` *(modified)*
- `apps/android/src/shop/serverPresenceCore.ts` *(modified)*
- `apps/android/src/shop/certFp.ts` *(new)*
- `apps/android/src/shop/tabletCertAdopt.ts` *(new)*
- `tests/server-bind.test.mjs` *(modified)*
- `tests/android-handover-cert.test.mjs` *(new)*

### B. Your own in-flight edits (I left these untouched — they're yours)
- `apps/dashboard/src/pages/settings/DevicesTab.tsx` *(modified)*
- `apps/desktop/src/renderer/pages/TechPage.tsx` *(modified)*

### C. Marketing poster exports — 17 binary PNGs (decide: commit vs. R2)
`docs/marketing/posters/exports/` — `first-post-feed`, `first-post-story`, `zaptill-banner-fb-cover`,
`zaptill-banner-square`, `zaptill-ig-grid-1-left`, `-2-mid`, `-3-right`, `zaptill-pfp` (each ×2: normal + `-hd`).
> ⚠ These are large binaries. Committing them grows `.git` for every clone/worktree (the same bloat the morning report
> flagged — the repo already carries ~2.3 GB of historical media). Consider R2 instead ([[learn-site-r2-plan]]).

### D. Reports / write-ups (review docs — commit if you want them in-repo)
- `docs/reports/MORNING-2026-11-17.md`, `-11-23`, `-11-27`, `-12-10`, `-12-14` *(the last is the Android session-fix report)*
- `docs/reports/WRITEUP-A627-2026-11-26.md`
- `docs/reports/REVIEW-2026-12-14-roaming-and-uncommitted.md` *(this file)*

### E. Security documentation
- `docs/security/API-SECURITY-POSTURE.md` + `.html`

---

## 4. The other worktrees (for completeness)
- **`c:/swiftpos/pos` (main checkout, on `main`)** — its own separate, pre-existing set: `migrations/182,185,189` show as
  *modified* (old migrations edited — worth a glance, not mine and not tonight), plus untracked `apps/dashboard/tools/`,
  `apps/website/tools/video/states/`, `docs/marketing/instagram/*.mp4` (5), `docs/training/**/videos/` (4 dirs),
  `docs/reports/MORNING-2026-12-09.md`, `supabase/`. None of this is tonight's work.
- **`c:/swiftpos/pos-android` (on `android`)** — clean.

---

## 5. One-line status
Roaming is on `dev`, green, **not merged**. Held work is still held. Nothing device-facing changed. Your move: test
roaming on dev, then tell me to merge `dev`→`main` when you're happy.
