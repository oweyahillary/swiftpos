# A628 — Attendance: people roam between branches (home branch is a label, not a device binding)

**Owner, 2026-12-14.** *"Before merging, we should not restrict employees to a specific device — employees can move
around. What attendance should do: in the report add a column of the device branch, so we can know this employee was in
this branch on this date. … Enrollment should be any-branch, not restricted; where your name appears at first, that's
your branch."* And: *"Can we trigger enrollment [if] employee A is moved to another branch abruptly?"*

Attendance (A599, premium per branch A624) already treats a person as a person of the **business**, not of a device:
`attendance_people.attendance_no` is unique **per business**, matching is business-wide, and every punch stores the
**device's** branch (`clock_events.branch_id` = where the punch physically happened). The only thing that bound a person
to one branch was the device-reconcile rule, which auto-**removed** anyone whose home branch differed from the device's
branch. A628 removes that binding and surfaces where each person actually was.

> No migration. `attendance_people.branch_id` is already nullable (the home-branch label) and `clock_events.branch_id`
> already carries the device's branch. A628 is pure logic + report + UI.

## What changed

1. **The reconcile never kicks a roamer off a device** — `apps/server/src/lib/attendanceIngest.ts` (`ingestDeviceState`).
   - `want` (auto-enrolled) is still a device's own **home** people — a device is not pre-loaded with the whole business.
   - `retired` (queued for `delete_user`) is now **only people who have LEFT** (`!active`), never a branch mismatch. Because
     the people list is read business-wide, a person who leaves is removed from **every** branch's device at its next poll;
     a person who merely roams is left in place — their slot, and the fingerprint on it, is never auto-deleted.

2. **A home-branch change is a relabel, not a device move** — `apps/server/src/lib/attendanceStore.ts`
   (`queuePersonOnDevices`). The old slot is deleted only on a **renumber** (the old number is nobody's now) or a
   **deactivation** — never on a branch change. A reassignment writes them onto the new home branch's device and leaves the
   old enrolment intact (they may still visit).

3. **The report shows the device branch per day** — `apps/server/src/routes/attendance.ts` `GET /report` +
   `apps/dashboard/src/lib/attendanceView.ts` + `AttendancePage.tsx`.
   - Each person row gains `daily_branch` (date → the branch id the day's punches came from) and `away` (the days away from
     their home branch); the response gains `branches` (id → name for every branch it refers to, so the page need not know
     them all). A person's detail days each gain `branches: [{id, name, punches}]`.
   - Dashboard: a dot on a week-grid cell for a day at another branch (+ legend), a **Branch** column on a person's day
     list (amber when away from home, with a "Home: …" label on the header), a **Days at another branch** column and a
     per-day **Branch** column in the Excel — all shown only once someone actually roamed (`hasRoaming`).

4. **Enrol on demand onto another branch's device** — `POST /api/attendance/people/:id/enroll { branch_id }`
   (`attendance.devices` right). Queues a `write_user` (number + name) for that branch's device, so when an employee is
   moved abruptly the manager adds them to the new branch from the web — no need to touch the device's menu. On the page:
   **"Also enrol at…"** on each active person in *People and device numbers*.
   - **The fingerprint is never moved** (by design — "fingerprints never leave the device", `zkteco.ts`). After the slot is
     created the employee **registers their finger once** at that device (≈20 s); then punches auto-match by their
     business-wide number and the report shows the new branch. Because of change 1 they stay enrolled at both branches, so a
     repeat visit needs no re-trigger.
   - Safe: a slot already held by someone else on that device is **left alone** (`SLOT_BUSY`) — resolve it under *New on the
     device*. A branch with no device → `NO_DEVICE`; an inactive person → `PERSON_INACTIVE`; a branch that is not yours →
     `BRANCH_SCOPE`; a branch not paying for Attendance → `ATTENDANCE_OFF`.

5. **Bring in a whole device of pre-enrolled people in one click** — `POST /api/attendance/device-users/import`
   (`attendance.devices` right) + `importDeviceUsers` in `apps/server/src/lib/attendanceStore.ts` + a **"Bring in all N"**
   button in *New on the device* (`AttendancePage.tsx`, `NewOnDevicePanel`).
   - The problem it solves: a client's ZKTeco device often arrives with 40–60 staff already enrolled (number + finger). The
     one-by-one *New on the device* link flow is a chore at that scale. **Bring in all** makes every new device user an
     **attendance-only** person at once, keeping the device's **name and number**, at the **device's branch** (their home
     label). The client then links only the few who sign into the POS to their staff record.
   - Each imported person **claims their slot** so future punches match with **no device write** — recorded as a *done*
     `write_user` (`overwrite: true`). The device already holds that exact user (we read them from its own snapshot), so
     40–60 real writes would be pointless no-ops. Existing punches under each number are **assigned** to the new person,
     exactly as linking one does.
   - **Skipped and reported** (not an error): a device **admin** (privilege ≠ 0), a **non-numeric** id, a user with **no
     name** on the device. **Never touched:** a number already someone's (it is not "new on the device"), so no one is ever
     duplicated or overwritten. Honours per-branch billing and the caller's branch scope (a manager brings in only their own
     branch, even on "all"); an optional `device_id` narrows it to one device.

## Tests

`tests/attendance-a599.test.mjs` → section **G. roaming (A628)**: the reconcile never removes for a branch mismatch (only
on leaving); a home-branch change does not delete the old slot but a renumber/deactivation does; the enrol endpoint queues
onto another branch, leaves a stranger's slot alone (`SLOT_BUSY`), and refuses no-device / inactive / cross-branch; the
report's `daily_branch`/`away`/`branches`; and the dashboard helpers + page markers.

Section **H. bulk import (A628)**: *Bring in all* makes every new numeric/named/normal device user an attendance-only
person (name + number kept), claims each slot (a *done* `write_user`, so a future punch matches), and assigns history; a
device admin / nameless / non-numeric user is skipped and reported; a taken number is never duplicated; nothing new →
`imported: 0`; a branch-scoped manager asking for "all" touches only their branch and needs the `attendance.devices` right.

## State

Roaming (changes 1–4) built + committed on **dev** 2026-12-14 (`2ff741df`). The bulk-import follow-up (change 5) built
2026-12-15, same batch, **no migration**. Device builds unaffected (desktop/Android ship on their own tags). Cloud ships
on a dev→main merge — **held** per the owner: *"merge will happen when testing is done unless it's causing issues in
main."* Hold the attendance 214 cloud-direct work on dev too until the owner's testing is done.
