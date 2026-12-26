/**
 * DevicesTab — Owner interface for managing registered cashier devices.
 *
 * Shows pending approval requests prominently at the top, then approved
 * and rejected devices below. Owner can approve, reject, or revoke any device.
 *
 * Access: Settings → Devices (owner only)
 */

import { useState, useEffect, useCallback } from 'react';
import { deviceLabelShown } from '../../lib/posTerminal';   // 0.6.37: old "SwiftPOS till" reads ZapTill
import { api } from '../../lib/api';
import Pager, { usePageSize } from '../../components/Pager';   // A475
import { paginate } from '@zaptill/core/paginate';
import ConfirmModal, { useConfirm } from '../../components/ConfirmModal';
import Toast from '../../components/Toast';
import { useToast } from '../../hooks/useToast';
import { dateShort, dateTime, relative } from '../../lib/format';
import { useWords } from '@zaptill/ui/i18n';   // multilingual phase 4
import { DAILY_WHEN_WORDS } from '@zaptill/core/words/office/daily/when';   // how long ago, in the page's language
import type { WordOf } from '@zaptill/core/words/define';
import { OFFICE_COMMON_WORDS } from '@zaptill/core/words/office/common';
import { SETTINGS_DEVICES_WORDS } from '@zaptill/core/words/office/settings/devices';

type DeviceWord = WordOf<typeof SETTINGS_DEVICES_WORDS>;
/** The status and device-role values stay as stored; only what is shown is a word. */
const FILTER_WORD: Record<'all' | 'approved' | 'pending' | 'rejected', DeviceWord> = {
  all: 'filterAll', approved: 'filterApproved', pending: 'filterPending', rejected: 'filterRejected',
};
const EMPTY_WORD: Record<'approved' | 'pending' | 'rejected', DeviceWord> = { approved: 'noApproved', pending: 'noPending', rejected: 'noRejected' };
const ROLE_WORD: Record<string, DeviceWord> = { till: 'roleTill', node: 'roleNode', office: 'roleOffice' };

interface DeviceUser {
  id:    string;
  name:  string;
  email: string;
  roles: { name: string } | null;
}

interface Device {
  id:           string;
  fingerprint:  string;
  device_label: string | null;
  ip_address:   string | null;
  status:       'pending' | 'approved' | 'rejected';
  requested_at: string;
  reviewed_at:  string | null;
  last_seen_at: string | null;
  // A71: device detail the owner can now see
  branch_name:   string | null;
  device_role:   string | null;   // 'till' | 'node' | 'office'
  terminal_code: string | null;
  app_version:   string | null;
  created_at:    string | null;
  last_sync_at:  string | null;   // A72: for the "not synced" staleness badge
  device_id:     string | null;   // A415: a till's own id — a till names no person (users is null)
  users:        DeviceUser | null;
}

// A71: "last active" is a real timestamp (dateTime), not just "2h ago" — lib/format (A471).

const STATUS_BADGE: Record<Device['status'], string> = {
  pending:  'bg-amber-500/15 text-amber-400 border-amber-500/30',
  approved: 'bg-green-500/15  text-green-400  border-green-500/30',
  rejected: 'bg-red-500/15   text-red-400   border-red-500/30',
};

export default function DevicesTab() {
  const w = useWords(SETTINGS_DEVICES_WORDS);
  const ago = useWords(DAILY_WHEN_WORDS);
  const c = useWords(OFFICE_COMMON_WORDS);
  const [devices, setDevices]       = useState<Device[]>([]);
  const [loading, setLoading]       = useState(true);
  const [filter, setFilter]         = useState<'all' | Device['status']>('all');
  const [registrationOn, setRegistrationOn] = useState(false);
  const [toggling, setToggling]     = useState(false);

  const { toast, showToast }        = useToast();
  const [confirmState, showConfirm, closeConfirm] = useConfirm();
  const [editingId, setEditingId]   = useState<string | null>(null);   // A72: device being renamed
  const [editValue, setEditValue]   = useState('');

  // A72: give a device a chosen name. Persists — registration never overwrites it.
  async function saveLabel(device: Device) {
    const label = editValue.trim();
    if (!label) { showToast(w('enterName'), 'error'); return; }
    try {
      await api.patch(`/api/devices/${device.id}/label`, { label });
      setDevices(prev => prev.map(d => d.id === device.id ? { ...d, device_label: label } : d));
      setEditingId(null);
      showToast(w('renamed'), 'success');
    } catch (e: any) { showToast(e.message ?? w('renameFailed'), 'error'); }
  }

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [devData, settings] = await Promise.all([
        api.get<Device[]>('/api/devices'),
        api.get<{ key: string; value: string }[]>('/api/business/settings'),
      ]);
      setDevices(devData ?? []);
      const setting = (settings ?? []).find(s => s.key === 'require_device_registration');
      setRegistrationOn(setting?.value === 'true');
    } catch (e: any) {
      showToast(e.message ?? w('loadFailed'), 'error');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  async function toggleRegistration() {
    setToggling(true);
    try {
      const newVal = !registrationOn;
      await api.post('/api/business/settings', {
        key:   'require_device_registration',
        value: String(newVal),
      });
      setRegistrationOn(newVal);
      showToast(newVal ? w('registrationOn') : w('registrationOff'), 'success');
    } catch (e: any) {
      showToast(e.message ?? w('updateFailed'), 'error');
    } finally {
      setToggling(false);
    }
  }

  async function approve(device: Device) {
    try {
      await api.patch(`/api/devices/${device.id}/approve`, {});
      showToast(w('approvedName', { name: device.users?.name ?? w('device') }), 'success');
      load();
    } catch (e: any) {
      showToast(e.message ?? w('approveFailed'), 'error');
    }
  }

  async function reject(device: Device) {
    showConfirm({
      title:        w('rejectTitle'),
      message:      w('rejectMessage', { name: device.users?.name ?? w('thisStaff') }),
      intent:       'warning',
      confirmLabel: w('reject'),
      onConfirm:    async () => {
        await api.patch(`/api/devices/${device.id}/reject`, {});
        showToast(w('rejectedToast'), 'success');
        load();
      },
    });
  }

  async function revoke(device: Device) {
    showConfirm({
      title:        w('revokeTitle'),
      message:      w('revokeMessage', { name: device.users?.name ?? w('thisStaff') }),
      intent:       'destructive',
      confirmLabel: w('revoke'),
      onConfirm:    async () => {
        await api.delete(`/api/devices/${device.id}`);
        showToast(w('revokedToast'), 'success');
        load();
      },
    });
  }

  const pending  = devices.filter(d => d.status === 'pending');
  const filtered = filter === 'all' ? devices : devices.filter(d => d.status === filter);
  // A475: the devices in pages (25 / 50 / 100, remembered in this browser); the pending ones above are all of them.
  // Another status filter → page 1; an approve, revoke or rename keeps the page (clamped).
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = usePageSize('swiftpos.pageSize.devices');
  useEffect(() => { setPage(1); }, [filter]);
  const paged = paginate(filtered, page, pageSize);
  useEffect(() => { if (paged.page !== page) setPage(paged.page); }, [paged.page, page]);

  return (
    <div className="space-y-6 max-w-2xl">
      <Toast toast={toast} />
      <ConfirmModal state={confirmState} onClose={closeConfirm} />

      {/* ── Toggle ─────────────────────────────────────────────────────────── */}
      <div className="bg-gray-900 border border-gray-800 rounded-xl p-5 flex items-start justify-between gap-4">
        <div>
          <h3 className="text-white font-semibold text-sm">{w('requireTitle')}</h3>
          <p className="text-gray-500 text-xs mt-1 max-w-sm">
            {w('requireExplain')}
          </p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={registrationOn}
          disabled={toggling}
          onClick={toggleRegistration}
          className={`relative inline-flex h-6 w-11 flex-shrink-0 rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none disabled:opacity-50 ${
            registrationOn ? 'bg-swift-strong' : 'bg-gray-700'
          }`}
        >
          <span
            className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition duration-200 ease-in-out ${
              registrationOn ? 'translate-x-5 rtl:-translate-x-5' : 'translate-x-0'
            }`}
          />
        </button>
      </div>

      {/* ── Pending banner ─────────────────────────────────────────────────── */}
      {pending.length > 0 && (
        <div className="bg-amber-500/10 border border-amber-500/30 rounded-xl p-4 space-y-3">
          <div className="flex items-center gap-2">
            <span className="text-amber-400 text-sm font-semibold">
              {w('waitingN', { count: pending.length })}
            </span>
          </div>
          {pending.map(d => (
            <div key={d.id} className="flex flex-col gap-2 py-2 border-t border-amber-500/20 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
              <div className="min-w-0">
                <p className="text-white text-sm font-medium truncate">
                  {d.users?.name ?? w('unknownStaff')} · {deviceLabelShown(d.device_label) ?? w('unknownDevice')}
                </p>
                <p className="text-amber-400/70 text-xs mt-0.5 truncate">
                  {d.users?.roles?.name} · <span dir="ltr">{d.ip_address ?? ''}</span>{d.ip_address ? '' : w('unknownIp')} · {relative(d.requested_at, Date.now(), ago)}
                </p>
              </div>
              <div className="flex gap-2 flex-shrink-0">
                <button
                  onClick={() => reject(d)}
                  className="px-3 py-1.5 text-xs font-medium text-gray-400 hover:text-white border border-gray-700 hover:border-gray-600 rounded-lg transition-colors"
                >
                  {w('reject')}
                </button>
                <button
                  onClick={() => approve(d)}
                  className="px-3 py-1.5 text-xs font-semibold text-gray-950 bg-swift hover:bg-swift-light rounded-lg transition-colors"
                >
                  {w('approve')}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* ── Filter tabs ─────────────────────────────────────────────────────── */}
      <div className="flex flex-wrap gap-2 border-b border-gray-800 pb-px">
        {(['all', 'approved', 'pending', 'rejected'] as const).map(f => (
          <button
            key={f}
            onClick={() => setFilter(f)}
            className={`px-3 py-2 text-sm font-medium capitalize transition-colors border-b-2 -mb-px ${
              filter === f
                ? 'text-white border-swift'
                : 'text-gray-500 border-transparent hover:text-gray-300'
            }`}
          >
            {w(FILTER_WORD[f])}
            {f !== 'all' && (
              <span className="ms-1.5 text-xs text-gray-600">
                ({devices.filter(d => d.status === f).length})
              </span>
            )}
          </button>
        ))}
      </div>

      {/* ── Device list ─────────────────────────────────────────────────────── */}
      {loading ? (
        <div className="space-y-3">
          {[1, 2, 3].map(i => (
            <div key={i} className="bg-gray-900 border border-gray-800 rounded-xl p-4 animate-pulse">
              <div className="h-4 bg-gray-800 rounded w-48 mb-2" />
              <div className="h-3 bg-gray-800 rounded w-32" />
            </div>
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="text-center py-12 text-gray-600 text-sm">
          {filter === 'all' ? w('noDevices') : w(EMPTY_WORD[filter])}
        </div>
      ) : (
        <div className="space-y-2">
          {paged.items.map(d => (
            <div
              key={d.id}
              className="bg-gray-900 border border-gray-800 rounded-xl p-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:gap-4"
            >
              {/* Icon + info — one row on its own so the actions can drop below it on a phone */}
              <div className="flex items-start gap-4 min-w-0 sm:flex-1 sm:items-center">
              {/* Device icon */}
              <div className="w-9 h-9 rounded-lg bg-gray-800 flex items-center justify-center flex-shrink-0 text-gray-500 text-base">
                {(d.device_label ?? '').includes('iPhone') || (d.device_label ?? '').includes('iPad')
                  ? '📱' : (d.device_label ?? '').includes('Android') ? '📱' : '💻'}
              </div>

              {/* Info */}
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-white text-sm font-medium">
                    {d.users?.name ?? (d.device_id ? 'POS' : w('unknown'))}
                  </span>
                  <span className="text-gray-600 text-xs">·</span>
                  {editingId === d.id ? (
                    <span className="inline-flex items-center gap-1">
                      <input
                        value={editValue}
                        onChange={e => setEditValue(e.target.value)}
                        maxLength={60}
                        autoFocus
                        onKeyDown={e => { if (e.key === 'Enter') saveLabel(d); if (e.key === 'Escape') setEditingId(null); }}
                        className="bg-gray-800 border border-gray-700 rounded px-1.5 py-0.5 text-xs text-white w-44"
                        placeholder={w('egFrontPos')}
                      />
                      <button onClick={() => saveLabel(d)} className="text-swift-text hover:text-swift-text-hover text-xs font-medium">{c('save')}</button>
                      <button onClick={() => setEditingId(null)} className="text-gray-500 hover:text-gray-300 text-xs">✕</button>
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1">
                      <span className="text-gray-400 text-xs">{deviceLabelShown(d.device_label) ?? w('unnamed')}</span>
                      <button
                        onClick={() => { setEditingId(d.id); setEditValue(d.device_label ?? ''); }}
                        className="text-gray-600 hover:text-gray-300 text-xs"
                        title={w('renameHint')}
                      >✎</button>
                    </span>
                  )}
                  <span className={`text-xs px-2 py-0.5 rounded-full border font-medium capitalize ${STATUS_BADGE[d.status]}`}>
                    {w(FILTER_WORD[d.status])}
                  </span>
                  {/* A72: staleness — a till that hasn't synced in over a day is the one to worry about */}
                  {d.status === 'approved' && d.last_sync_at &&
                    (Date.now() - new Date(d.last_sync_at).getTime()) > 24 * 60 * 60 * 1000 && (
                    <span className="text-xs px-2 py-0.5 rounded-full border font-medium bg-amber-500/15 text-amber-400 border-amber-500/30">
                      {w('notSynced', { when: relative(d.last_sync_at, Date.now(), ago) })}
                    </span>
                  )}
                </div>
                <p className="text-gray-600 text-xs mt-0.5">
                  {d.users?.roles?.name ?? (d.device_id ? w('signsInAsItself') : c('staff'))}
                  {d.ip_address && <> · <span dir="ltr">{d.ip_address}</span></>}
                  {d.status === 'pending'  && ` · ${w('requested', { when: relative(d.requested_at, Date.now(), ago) })}`}
                  {d.status === 'approved' && ` · ${w('lastSeen', { when: relative(d.last_seen_at, Date.now(), ago) })}`}
                  {d.status === 'rejected' && ` · ${w('rejectedWhen', { when: relative(d.reviewed_at, Date.now(), ago) })}`}
                </p>
                {/* A71: device detail — branch, role, absolute last-active, version, enrolled */}
                <div className="text-gray-500 text-xs mt-1 flex flex-wrap gap-x-3 gap-y-0.5">
                  {d.branch_name    && <span>📍 {d.branch_name}</span>}
                  {d.device_role    && <span className="capitalize">{ROLE_WORD[d.device_role] ? w(ROLE_WORD[d.device_role]) : d.device_role}</span>}
                  {d.terminal_code  && <span>{w('terminal', { code: d.terminal_code })}</span>}
                  {d.status === 'approved' && <span>{w('lastActive', { when: dateTime(d.last_seen_at, w('never')) })}</span>}
                  {d.app_version    && <span dir="ltr">v{d.app_version}</span>}
                  {d.created_at     && <span>{w('enrolled', { date: dateShort(d.created_at) })}</span>}
                </div>
              </div>
              </div>

              {/* Actions — full-width row under the info on a phone, pinned right on a wider screen */}
              <div className="flex gap-2 flex-shrink-0">
                {d.status === 'pending' && (
                  <>
                    <button onClick={() => reject(d)}
                      className="px-3 py-1.5 text-xs font-medium text-gray-400 hover:text-white border border-gray-700 hover:border-gray-600 rounded-lg transition-colors">
                      {w('reject')}
                    </button>
                    <button onClick={() => approve(d)}
                      className="px-3 py-1.5 text-xs font-semibold text-gray-950 bg-swift hover:bg-swift-light rounded-lg transition-colors">
                      {w('approve')}
                    </button>
                  </>
                )}
                {d.status === 'approved' && (
                  <button onClick={() => revoke(d)}
                    className="px-3 py-1.5 text-xs font-medium text-red-400 hover:text-red-300 border border-red-500/30 hover:border-red-500/50 rounded-lg transition-colors">
                    {w('revoke')}
                  </button>
                )}
                {d.status === 'rejected' && (
                  <button onClick={() => approve(d)}
                    className="px-3 py-1.5 text-xs font-medium text-gray-400 hover:text-white border border-gray-700 hover:border-gray-600 rounded-lg transition-colors">
                    {w('approve')}
                  </button>
                )}
              </div>
            </div>
          ))}
          <Pager paged={paged} noun={w('pagerNoun')} onPage={setPage} onSize={n => { setPageSize(n); setPage(1); }} />
        </div>
      )}
    </div>
  );
}
