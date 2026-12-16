// IPC: the branch attendance report on the desktop POS (owner, 2026-12-16). Registered from ipcHandlers.ts.
//
// Owner: "a simple report for the branch attendance, not all stores, gated to partners and owners or anyone with the access
// rights; on the desktop app it is gated with the licence." The report is built on the cloud from the device's punches
// (routes/attendance.ts /report), so it is online only — the manager's own PIN sign-in reads it (attendance.view), for THIS
// POS's branch alone. The cloud lets a desktop PIN sign-in reach /report and /access (lib/attendanceSurface.ts), like the
// monthly pack (ipc/monthly.ts); the licence gate and the nav gate are in the renderer (ManagerPage / managerNav).
import { assertPayload } from '../ipcValidate';
import { signedInCan } from '../tillAccess';
import { OFFLINE_SESSION_MESSAGE, NO_CONNECTION_MESSAGE } from '../offlineSession';
import { getAttendanceFlag } from '../deviceConfig';
import { type IpcShared } from './shared';

export function registerAttendanceReportHandlers(ctx: IpcShared) {
  const { handle, manageFetch, transferBranch } = ctx;

  const OFFLINE = 'Attendance needs a connection — it is built on the cloud from the device\'s punches.';
  const REFUSED = 'Your role does not open attendance.';
  const answer = async (fn: () => Promise<any>) => {
    try { return { ok: true, data: await fn() }; }
    catch (e: any) {
      const offline = e?.message === NO_CONNECTION_MESSAGE || e?.message === OFFLINE_SESSION_MESSAGE;
      const error = offline ? OFFLINE : (e?.status === 403 && !e?.code ? REFUSED : (e?.message ?? OFFLINE));
      return { ok: false, error, code: offline ? 'offline' : (e?.code ?? null), status: e?.status ?? null };
    }
  };
  const DATE = /^\d{4}-\d{2}-\d{2}$/;

  handle('attendanceReport:get', async (_e, payload) => {
    const p = assertPayload<{ from: string; to: string }>({ from: { t: 'string', min: 10 }, to: { t: 'string', min: 10 } }, payload);
    if (!getAttendanceFlag()) return { ok: false, error: 'Attendance is not turned on for this business.', code: 'ATTENDANCE_OFF' };
    if (!signedInCan('attendance.view')) return { ok: false, error: REFUSED };
    if (!DATE.test(p.from) || !DATE.test(p.to)) return { ok: false, error: 'Pick a date range.' };
    // "not all stores": always this POS's own branch.
    const branch = transferBranch();
    if (!branch) return { ok: false, error: 'This POS is not bound to a branch.' };
    const q = `from=${encodeURIComponent(p.from)}&to=${encodeURIComponent(p.to)}&branch_id=${encodeURIComponent(branch)}`;
    const r = await answer(() => manageFetch(`/api/attendance/report?${q}`, 'GET'));
    return r.ok ? { ...r, branch_id: branch } : r;
  });
}
