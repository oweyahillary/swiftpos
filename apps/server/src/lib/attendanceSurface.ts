/**
 * attendanceSurface.ts — A599 + desktop (owner, 2026-12-16): which attendance routes a manager's PIN sign-in on a DESKTOP
 * POS may reach.
 *
 * The attendance report is built in the cloud and is normally a web-portal surface (requireWebSurface). The owner asked
 * for a simple branch attendance report ON the desktop POS, for the owner, a partner, or anyone with attendance.view. A POS
 * person signs in by PIN (surface 'desktop', pinSignIn true), so — exactly like the monthly pack (routes/reports-monthly.ts
 * tillPersonOrWeb) — we let that session through to the TWO READ endpoints only (GET /report, GET /access). Their own
 * attendance.view is still checked per route and the report is their own branch.
 *
 * Everything else on the attendance router (punch edits, devices, people) stays web-portal-only. A till's OWN device token
 * (isTill) names no person and carries every permission, so it is never let in — a stolen one must not read the books.
 *
 * Pure (no express, no supabase) so the test runs the real rule.
 */
export interface SurfaceReq { surface?: string | null; pinSignIn?: boolean; isTill?: boolean; method?: string; path?: string }

export function desktopMayReadAttendance(req: SurfaceReq): boolean {
  const desktopPerson = req.surface === 'desktop' && req.pinSignIn === true && req.isTill !== true;
  if (!desktopPerson) return false;
  if (String(req.method ?? '').toUpperCase() !== 'GET') return false;
  const path = String(req.path ?? '').replace(/\/+$/, '');
  return path === '/report' || path === '/access';
}
