/**
 * AttendanceDevicesPanel — A599: on the Tech page of the BRANCH SERVER, the attendance devices (ZKTeco) it pulls punches
 * from. Shown ONLY when this PC is the branch server and the business's 'attendance' flag is on — main answers
 * { visible: false } otherwise and nothing at all is drawn (not greyed out).
 *
 * Per device (the list the cloud keeps): the last contact, the serial, the last error, the clock against this PC's (a
 * warning past 60 s, with "Set device time"), "Test connection", and "Remove". "Pull now" runs the job at once
 * (main/attendanceSync.ts). The comm key never reaches this screen.
 *
 * Desktop (owner, 2026-12-16): the technician also ADDS the branch's device here (name + LAN address + port + comm key) so
 * a client need never open the web portal — the cloud (POST /node/devices) forces poll_mode 'branch_server', read over the
 * shop LAN with no public address. A branch has one device (A614); the add form shows only when there is none. The web
 * portal (Attendance → Devices) still manages devices too.
 *
 * It also SHOWS, read-only, a device that is read by the CLOUD over the internet (poll_mode 'cloud_direct', 214) — the
 * branch server never pulls it, so it is absent from the list above, but the technician should still see its health. No
 * controls here (such a device is tested / pulled / removed on the web portal); its presence hides the add form (A614).
 */
import { useEffect, useState } from 'react';
import { posApi } from '../lib/posApi';
import type { AttendanceDevicesStatus, AttendanceDeviceCheck, AttendanceCloudDevices } from '../lib/posApi';
import { ago } from './BranchSyncPanel';

export default function AttendanceDevicesPanel() {
  const [s, setS] = useState<AttendanceDevicesStatus | null>(null);
  const [cloud, setCloud] = useState<AttendanceCloudDevices | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [checks, setChecks] = useState<Record<string, AttendanceDeviceCheck>>({});
  const [note, setNote] = useState<string | null>(null);
  // Desktop (owner, 2026-12-16): the technician adds the branch's LAN device here — no web portal, no public address.
  const [form, setForm] = useState({ name: '', ip: '', port: '4370', comm_key: '' });

  const load = () => {
    posApi.attendance.status().then(setS).catch(() => setS(null));
    posApi.attendance.cloudDevices().then(setCloud).catch(() => setCloud(null));
  };
  useEffect(() => {
    let alive = true;
    const go = () => {
      posApi.attendance.status().then((x) => { if (alive) setS(x); }).catch(() => { if (alive) setS(null); });
      posApi.attendance.cloudDevices().then((x) => { if (alive) setCloud(x); }).catch(() => { if (alive) setCloud(null); });
    };
    void go();
    const t = setInterval(go, 15_000);
    return () => { alive = false; clearInterval(t); };
  }, []);

  if (!s || !s.visible) return null;
  const st = s.status;
  // A device read by the cloud over the internet (cloud_direct, 214): read-only health; its presence hides the add form (A614).
  const cloudDevices = cloud && cloud.visible ? cloud.devices : [];
  const hasCloud = cloudDevices.length > 0;

  const run = async (key: string, fn: () => Promise<void>) => {
    setBusy(key); setNote(null);
    try { await fn(); } catch (e: any) { setNote(e?.message ?? String(e)); } finally { setBusy(null); void load(); }
  };
  const test = (id: string) => run(`test:${id}`, async () => { const r = await posApi.attendance.test(id); setChecks((c) => ({ ...c, [id]: r })); });
  const setTime = (id: string) => run(`time:${id}`, async () => { const r = await posApi.attendance.setTime(id); setChecks((c) => ({ ...c, [id]: r })); });
  const add = () => run('add', async () => {
    const name = form.name.trim(), ip = form.ip.trim();
    if (!name || !ip) { setNote('Give the device a name and its address on the shop network (for example 192.168.1.201).'); return; }
    const port = form.port.trim() ? Number(form.port) : undefined;
    const comm_key = form.comm_key.trim() ? Number(form.comm_key) : undefined;
    const r = await posApi.attendance.addDevice({ name, ip, port, comm_key });
    if (!r.ok) { setNote(r.error ?? 'The device could not be added.'); return; }
    setForm({ name: '', ip: '', port: '4370', comm_key: '' });
    setNote('Device added — reading it now. Use “Test connection” to check the shop network can reach it.');
  });
  const removeDevice = (id: string, name: string) => run(`remove:${id}`, async () => {
    if (!window.confirm(`Remove ${name}? Punches already sent to the cloud are kept. A branch has one attendance device, so removing it lets you add another in its place.`)) return;
    const r = await posApi.attendance.removeDevice(id);
    if (!r.ok) { setNote(r.error ?? 'The device could not be removed.'); return; }
    setChecks({}); setNote('Device removed.');
  });
  const pull = () => run('pull', async () => {
    const r = await posApi.attendance.pullNow();
    if (!r.ran) setNote(r.error ?? (r.skipped === 'offline' ? 'The cloud cannot be reached right now.' : r.skipped === 'cloud_off' ? 'The cloud says attendance is off for this business.' : 'Nothing was pulled.'));
    else {
      const sent = r.devices.reduce((n, d) => n + d.sent, 0);
      const bad = r.devices.filter((d) => !d.ok).length;
      setNote(`${r.devices.length} device(s) asked, ${sent} new punch(es) sent${bad ? `, ${bad} with a problem (see below)` : ''}.`);
    }
  });

  return (
    <div className="mt-3 text-[11px]" data-testid="attendance-devices">
      <div className="flex items-center justify-between mb-1">
        <div className="text-gray-300 font-semibold">Attendance device</div>
        <button onClick={pull} disabled={!!busy} data-testid="attendance-pull"
          className="px-2 py-1 rounded bg-[#1e293b] text-gray-200 disabled:opacity-50">{busy === 'pull' ? 'Pulling…' : 'Pull now'}</button>
      </div>
      <p className="text-gray-400" data-testid="attendance-last-run">
        Last pull: {st.lastRunAt ? `${new Date(st.lastRunAt).toLocaleString()} (${ago(st.lastRunAt)})${st.lastRunOk === false && st.lastError ? ` — ${st.lastError}` : ''}` : 'not yet'}
        {` · every ${Math.round(st.everyS / 60)} min`}
        {st.waitUntil ? ` · asked again at ${new Date(st.waitUntil).toLocaleTimeString()}` : ''}
      </p>
      {note && <p className="text-amber-300 mt-0.5" data-testid="attendance-note">{note}</p>}
      {st.devices.length === 0 && !hasCloud && (
        <div className="mt-2 border border-[#1e293b] rounded p-2" data-testid="attendance-add">
          <p className="text-gray-400 mb-1">No attendance device for this branch yet. Add it here — it is read over the shop network, so you never open a public address on the router.</p>
          <div className="grid grid-cols-2 gap-1">
            <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Name (Front door)"
              className="px-2 py-1 rounded bg-[#0b1220] border border-[#1e293b] text-gray-100" data-testid="attendance-add-name" />
            <input value={form.ip} onChange={(e) => setForm({ ...form, ip: e.target.value })} placeholder="Address on the shop network (192.168.1.201)"
              className="px-2 py-1 rounded bg-[#0b1220] border border-[#1e293b] text-gray-100" data-testid="attendance-add-ip" />
            <input value={form.port} onChange={(e) => setForm({ ...form, port: e.target.value })} placeholder="Port (4370)" inputMode="numeric"
              className="px-2 py-1 rounded bg-[#0b1220] border border-[#1e293b] text-gray-100" data-testid="attendance-add-port" />
            <input value={form.comm_key} onChange={(e) => setForm({ ...form, comm_key: e.target.value })} placeholder="Comm key (0 if none)" inputMode="numeric"
              className="px-2 py-1 rounded bg-[#0b1220] border border-[#1e293b] text-gray-100" data-testid="attendance-add-key" />
          </div>
          <div className="mt-1 flex items-center justify-between">
            <span className="text-gray-500">The device must be on the same network as this branch server.</span>
            <button onClick={add} disabled={!!busy} data-testid="attendance-add-save"
              className="px-2 py-1 rounded bg-action-600 text-white disabled:opacity-50">{busy === 'add' ? 'Adding…' : 'Add device'}</button>
          </div>
        </div>
      )}
      {st.devices.map((d) => {
        const c = checks[d.id];
        const drift = c?.ok && typeof c.driftS === 'number' ? c.driftS : d.driftS;
        const driftBad = typeof drift === 'number' && Math.abs(drift) > st.driftWarnS;
        return (
          <div key={d.id} className="mt-2 border border-[#1e293b] rounded p-2" data-testid={`attendance-device-${d.id}`}>
            <div className="flex items-center justify-between">
              <div className="text-gray-200">{d.name} <span className="text-gray-500 font-mono">{d.ip}:{d.port}</span></div>
              <div className="flex gap-1">
                <button onClick={() => test(d.id)} disabled={!!busy} className="px-2 py-0.5 rounded bg-[#1e293b] text-gray-200 disabled:opacity-50">
                  {busy === `test:${d.id}` ? 'Testing…' : 'Test connection'}
                </button>
                <button onClick={() => removeDevice(d.id, d.name)} disabled={!!busy} data-testid={`attendance-remove-${d.id}`}
                  className="px-2 py-0.5 rounded bg-[#1e293b] text-amber-300 disabled:opacity-50">{busy === `remove:${d.id}` ? 'Removing…' : 'Remove'}</button>
              </div>
            </div>
            <p className="text-gray-400 mt-0.5">
              Serial: <span className="font-mono">{d.serial ?? 'not read yet'}</span>
              {d.model ? ` · ${d.model}` : ''}{d.firmware ? ` · ${d.firmware}` : ''}
              {` · last contact: ${d.lastContactAt ? `${new Date(d.lastContactAt).toLocaleString()} (${ago(d.lastContactAt)})` : 'never'}`}
            </p>
            <p className="text-gray-500 mt-0.5">
              {d.usersOnDevice !== null ? `${d.usersOnDevice} user(s) on the device · ` : ''}
              {d.punchesOnDevice !== null ? `${d.punchesOnDevice} punch(es) on the device · ` : ''}
              {d.lastSentAt ? `last punches sent ${ago(d.lastSentAt)}` : 'no punches sent yet'}
            </p>
            {d.lastError && <p className="text-amber-300 mt-0.5" data-testid="attendance-device-error">{d.lastError}</p>}
            {c && !c.ok && c.error && <p className="text-amber-300 mt-0.5">Test failed: {c.error}</p>}
            {c && c.ok && (
              <p className="text-action-300 mt-0.5">
                Connected · serial {c.serial} · device clock {c.deviceTime?.replace('T', ' ')} (this PC {c.pcTime?.replace('T', ' ')})
              </p>
            )}
            {driftBad && (
              <div className="mt-1 flex items-center justify-between text-amber-300" data-testid="attendance-drift">
                <span>The device clock is {Math.abs(drift!)} s {drift! > 0 ? 'ahead of' : 'behind'} this PC — punch times will be wrong.</span>
                <button onClick={() => setTime(d.id)} disabled={!!busy} data-testid="attendance-set-time"
                  className="px-2 py-0.5 rounded bg-amber-600 text-white disabled:opacity-50">{busy === `time:${d.id}` ? 'Setting…' : 'Set device time'}</button>
              </div>
            )}
          </div>
        );
      })}
      {hasCloud && (
        <div className="mt-3" data-testid="attendance-cloud-devices">
          <div className="text-gray-300 font-semibold mb-1">Read over the internet</div>
          <p className="text-gray-500 mb-1">
            This branch's device is read by the cloud over the internet (set up with a public address on the web portal). The
            branch server does not read it, so there is nothing to test or pull here — manage it on the web portal (Attendance → Devices).
          </p>
          {cloudDevices.map((d) => {
            const driftBad = typeof d.clock_drift_s === 'number' && Math.abs(d.clock_drift_s) > st.driftWarnS;
            return (
              <div key={d.id} className="mt-1 border border-[#1e293b] rounded p-2" data-testid={`attendance-cloud-${d.id}`}>
                <div className="text-gray-200">{d.name}{d.ip ? <span className="text-gray-500 font-mono"> {d.ip}</span> : null}</div>
                <p className="text-gray-400 mt-0.5">
                  Serial: <span className="font-mono">{d.serial ?? 'not read yet'}</span>
                  {d.model ? ` · ${d.model}` : ''}{d.firmware ? ` · ${d.firmware}` : ''}
                  {` · last read by the cloud: ${d.last_pull_at ? `${new Date(d.last_pull_at).toLocaleString()} (${ago(d.last_pull_at)})` : 'not yet'}`}
                </p>
                <p className="text-gray-500 mt-0.5">
                  {d.users_on_device !== null ? `${d.users_on_device} user(s) on the device · ` : ''}
                  {d.punches_on_device !== null ? `${d.punches_on_device} punch(es) on the device` : 'no punch count yet'}
                </p>
                {driftBad && <p className="text-amber-300 mt-0.5" data-testid="attendance-cloud-drift">The device clock is {Math.abs(d.clock_drift_s!)} s off — set it from the web portal.</p>}
                {d.last_error && <p className="text-amber-300 mt-0.5" data-testid="attendance-cloud-error">{d.last_error}{d.last_error_at ? ` (${ago(d.last_error_at)})` : ''}</p>}
              </div>
            );
          })}
        </div>
      )}
      {!hasCloud && (
        <p className="text-gray-500 mt-2">A branch has one attendance device. Add or remove it here, or on the web portal (Attendance → Devices) — either way it is read over the shop network, with no public address.</p>
      )}
    </div>
  );
}
