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

## Tests

`tests/attendance-a599.test.mjs` → section **G. roaming (A628)**: the reconcile never removes for a branch mismatch (only
on leaving); a home-branch change does not delete the old slot but a renumber/deactivation does; the enrol endpoint queues
onto another branch, leaves a stranger's slot alone (`SLOT_BUSY`), and refuses no-device / inactive / cross-branch; the
report's `daily_branch`/`away`/`branches`; and the dashboard helpers + page markers.

## State

Built on **dev** 2026-12-14. No migration. Device builds unaffected (desktop/Android ship on their own tags). Cloud ships
on a dev→main merge — **held** per the owner: *"merge will happen when testing is done unless it's causing issues in
main."* Hold the attendance 214 cloud-direct work on dev too until the owner's testing is done.
