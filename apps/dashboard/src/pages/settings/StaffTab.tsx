import { useEffect, useState } from 'react';
import { api } from '../../lib/api';
import { useBackDismiss } from '../../hooks/useBackDismiss';
import { useBranch } from '../../context/BranchContext';
import { useBusiness } from '../../context/BusinessContext';   // A573
import ConfirmModal, { useConfirm } from '../../components/ConfirmModal';
import Pager, { usePageSize } from '../../components/Pager';   // A475
import { paginate } from '@zaptill/core/paginate';
import { expandKeys, isBackOffice, OPEN_BEFORE_A490 } from '@zaptill/core/permissions';   // A490
import PermissionPicker, { usePermissionCatalogue, keyDifferences, type CatalogueKey, type CatalogueGroup } from '../../components/PermissionPicker';
import EmailAlertsSection from '../../components/EmailAlertsSection';   // A627 W3
import { approvalPinOn } from '@zaptill/core/posFeatures';   // A562
import { staffSignIn, emailHint, pinLabel, isGeneralManagerRole } from '../../lib/staffSignIn';   // A608

interface Branch { id: string; name: string; }
/** A490: a role as GET /api/staff/roles answers it — its FINE keys, whether it is the owner's, whether this user may give it. */
interface Role {
  id: string; name: string;
  keys?: string[];
  is_owner_role?: boolean;
  assignable?: boolean;
}
interface StaffMember {
  id: string; name: string; email: string | null; phone: string | null; status: string;
  hourly_rate: number | null;
  roles: { id: string; name: string } | null;
  user_branches: { branch_id: string; branches: { id: string; name: string } }[];
  user_permissions?: { permission_id: string; granted: boolean }[];
  /** A490: the person's own rights — a key given (true) or taken away (false) on top of their role's. */
  override_keys?: Record<string, boolean> | null;
  /** The cloud's: they have an approval (override) PIN set (never the PIN). */
  can_authorize?: boolean;
  /** A562: the row of whoever is signed in (the owner's own account, for the owner). */
  is_self?: boolean;
  /** A595: the cloud masked this row's e-mail and phone (07•• ••• 678) — the caller lacks staff.contacts. Shown read-only,
   *  never sent back. */
  contacts_masked?: boolean;
}

interface Props {
  branches: Branch[];
  /** A391: the owner may reset a back-office person's sign-in code (lost phone → emailed codes). */
  canResetSignIn?: boolean;
  /** A490: add, edit, deactivate — staff.edit (the manager portal passes it; the owner always may). */
  canEdit?: boolean;
  /** A550: the owner gives, re-sends and takes away web dashboard access (partner login) — the owner's dashboard only. */
  webAccess?: boolean;
  /** A603 / A608: "Partner" in the Role list — the owner's alone (a partner or a manager never makes one). */
  partners?: boolean;
  /** A595: does the signed-in person hold this key — for the parts of staff.edit (staff.pins, staff.access, staff.pay).
   *  Not given: everything (the owner's dashboard before A550). */
  can?: (key: string) => boolean;
}

/** A595: what this person may change on a staff card — the parts of staff.edit, as the cloud checks them. */
export interface StaffRights { edit: boolean; pins: boolean; access: boolean; pay: boolean }
export function staffRights(canEdit: boolean, can: (key: string) => boolean = () => true): StaffRights {
  return { edit: canEdit, pins: canEdit && can('staff.pins'), access: canEdit && can('staff.access'), pay: can('staff.pay') };
}

/** A595: a value the cloud masked (it never sends the real one back). */
export const isMaskedValue = (v: unknown): boolean => typeof v === 'string' && v.includes('•');

/** A550: GET /api/staff/web-access — each person's web dashboard access. */
type WebAccessState = { status: 'invited' | 'active' | 'revoked'; granted_at: string; activated_at: string | null; revoked_at: string | null };
const WEB_STATUS: Record<WebAccessState['status'], { label: string; cls: string }> = {
  invited: { label: 'Web: invited',  cls: 'bg-amber-500/15 text-amber-300' },
  active:  { label: 'Web: active',   cls: 'bg-swift/15 text-swift-text' },
  revoked: { label: 'Web: revoked',  cls: 'bg-gray-700 text-gray-400' },
};

/** A490: a role's keys as a set ('*' for the owner's role). */
export function roleKeySet(role: Role | undefined): Set<string> {
  if (!role) return new Set();
  if (role.is_owner_role) return new Set(['*']);
  return expandKeys(role.keys ?? []);
}

/** A490: the keys a person holds — their role's, with their own overrides applied. */
export function personKeys(role: Role | undefined, overrides: Record<string, boolean> | null | undefined): Set<string> {
  const held = roleKeySet(role);
  if (held.has('*')) return held;
  for (const [k, on] of Object.entries(overrides ?? {})) { if (on === true) held.add(k); else if (on === false) held.delete(k); }
  return held;
}

/** A490: back office (sign-in codes apply, the reset is offered) — by the keys they hold, never by the role's name.
 *  The keys every role was given by migration 134 (OPEN_BEFORE_A490: staff.view, sales.history_all, …) do not count,
 *  as in lib/posRouting.ts — they would make every cashier "back office". */
export function needsSignInCode(role: Role | undefined, overrides: Record<string, boolean> | null | undefined): boolean {
  return backOfficeKeys(personKeys(role, overrides));
}
/** A490 / A608: these keys go beyond the shop floor (the keys every role was given by migration 134 aside). */
export function backOfficeKeys(keys: ReadonlySet<string>): boolean {
  const held = new Set(keys);
  for (const k of OPEN_BEFORE_A490) held.delete(k);
  return isBackOffice(held);
}

const STATUS_COLORS: Record<string, string> = {
  active:   'bg-green-500/15 text-green-400',
  inactive: 'bg-gray-700 text-gray-500',
};

export default function StaffTab({ branches, canResetSignIn, canEdit = true, webAccess = false, partners = false, can }: Props) {
  const rights = staffRights(canEdit, can);   // A595
  const { activeBranchId } = useBranch();
  const [confirmState, showConfirm, closeConfirm] = useConfirm();
  const [staff, setStaff] = useState<StaffMember[]>([]);
  const [roles, setRoles] = useState<Role[]>([]);        // the roles this user may give (assignable)
  const [allRoles, setAllRoles] = useState<Role[]>([]);  // every role — to read a person's keys
  const catalogue = usePermissionCatalogue(api, useBusiness().business?.type);   // A573: a shop's words
  const [loading, setLoading] = useState(true);
  const [listError, setListError] = useState('');   // A506: a refused load / deactivate / activate is said
  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState<StaffMember | null>(null);
  const [page, setPage] = useState(1);   // A475
  const [pageSize, setPageSize] = usePageSize('swiftpos.pageSize.staff');
  const [web, setWeb] = useState<Record<string, WebAccessState>>({});   // A550
  const [webNote, setWebNote] = useState('');
  const [approvalPin, setApprovalPin] = useState(false);   // A562: the admin portal's 'approval_pin' switch
  // A608 part 3: whose web access this user gives / resends / takes away — the owner anyone's; a partner who edits staff
  // only someone on a role they may give (within their keys, lib/roleCeiling.ts — the cloud's `assignable`), never their
  // own, never a General Manager (a partner: the owner's). Presentation only — the cloud decides (lib/webAccessGivers.ts),
  // the branches too.
  const mayGiveWeb = (p: StaffMember): boolean => partners
    || (!p.is_self && !isGeneralManagerRole(p.roles?.name) && roles.some(r => r.id === p.roles?.id));

  const fetchAll = async () => {
    try {
      const [staffData, rolesData, webData, flags] = await Promise.all([
        api.get<StaffMember[]>(activeBranchId ? `/api/staff?branch_id=${activeBranchId}` : '/api/staff'),
        api.get<Role[]>('/api/staff/roles'),
        webAccess ? api.get<Record<string, WebAccessState>>('/api/staff/web-access').catch(() => ({})) : Promise.resolve({}),
        // A562: a separate approval PIN is offered only when ZapTill has switched it on for this business (admin portal).
        api.get<Record<string, boolean>>('/api/flags').catch(() => ({} as Record<string, boolean>)),
      ]);
      setWeb(webData ?? {});
      setApprovalPin(approvalPinOn(flags));
      setStaff(staffData ?? []);
      // A340 / A490: the cloud marks the roles THIS user may hand out (`assignable` — never a role with more than they
      // hold, never the owner's). No role names are listed here any more.
      setAllRoles(rolesData ?? []);
      setRoles((rolesData ?? []).filter(r => r.assignable !== false && !r.is_owner_role));
      setListError('');
    } catch (err: any) { console.error(err); setListError(err?.message ?? 'Could not load the staff'); }   // A506
    finally { setLoading(false); }
  };

  useEffect(() => { fetchAll(); }, [activeBranchId]);

  const deactivate = async (id: string) => {
    showConfirm({
      title: 'Deactivate staff member?',
      message: 'They will lose access immediately. You can reactivate them later.',
      intent: 'warning',
      confirmLabel: 'Deactivate',
      onConfirm: async () => {
        // A506: the cloud refuses some (A494: a peer, someone holding more, another branch) — say so.
        try { await api.delete(`/api/staff/${id}`); fetchAll(); }
        catch (e: any) { setListError(e?.message ?? 'Could not deactivate'); }
      },
    });
  };

  const resetSignIn = (s: StaffMember) => {
    showConfirm({
      title: `Reset ${s.name}'s sign-in code?`,
      message: 'They will get their sign-in code by email next time, instead of from an authenticator app (use this for a lost phone).',
      intent: 'warning',
      confirmLabel: 'Reset',
      onConfirm: async () => {
        try { await api.post(`/api/staff/${s.id}/reset-otp`, {}); }
        catch (e: any) { setListError(e?.message ?? 'Could not reset the sign-in code'); }   // A506
      },
    });
  };

  // A550: web dashboard access — they sign in at this business's address with their email and a password they set.
  const giveWeb = (s: StaffMember, again: boolean) => {
    showConfirm({
      title: again ? `Send ${s.name} the invitation again?` : `Give ${s.name} web dashboard access?`,
      message: again
        ? `A new invitation goes to ${s.email}.`
        : `${s.name} will sign in to this dashboard with ${s.email} and a password they set (the invitation says how), plus a one-time code each time. They see and do only what their role allows — never what is yours alone.`,
      intent: 'warning',
      confirmLabel: again ? 'Send again' : 'Give access',
      onConfirm: async () => {
        setWebNote(''); setListError('');
        try {
          const r = await api.post<{ emailed?: boolean; warning?: string }>(`/api/staff/${s.id}/web-access`, {});
          setWebNote(r?.warning ?? `Invitation sent to ${s.email}.`);
          fetchAll();
        } catch (e: any) { setListError(e?.message ?? 'Could not give web dashboard access'); }
      },
    });
  };
  const revokeWeb = (s: StaffMember) => {
    showConfirm({
      title: `Take away ${s.name}'s web dashboard access?`,
      message: 'They are signed out of the dashboard everywhere at once. Their PIN on the points of sale is not changed.',
      intent: 'warning',
      confirmLabel: 'Revoke',
      onConfirm: async () => {
        setWebNote(''); setListError('');
        try { await api.delete(`/api/staff/${s.id}/web-access`); setWebNote(`${s.name} no longer has web dashboard access.`); fetchAll(); }
        catch (e: any) { setListError(e?.message ?? 'Could not revoke web dashboard access'); }
      },
    });
  };

  const activate = async (id: string) => {
    try { await api.patch(`/api/staff/${id}`, { status: 'active' }); fetchAll(); }
    catch (e: any) { setListError(e?.message ?? 'Could not activate'); }   // A506
  };

  // A475: the staff in pages (25 / 50 / 100, remembered in this browser); the active count is over everyone. Another
  // branch → page 1; an edit, deactivate or activate keeps the page (clamped).
  useEffect(() => { setPage(1); }, [activeBranchId]);
  const paged = paginate(staff, page, pageSize);
  useEffect(() => { if (paged.page !== page) setPage(paged.page); }, [paged.page, page]);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h2 className="text-white font-semibold text-lg">Staff Members</h2>
          <p className="text-gray-500 text-sm">{staff.filter(s => s.status === 'active').length} active</p>
        </div>
        {canEdit && (
        <button onClick={() => { setEditing(null); setShowModal(true); }}
          className="px-4 py-2 bg-swift hover:bg-swift-light text-gray-950 text-sm font-semibold rounded-xl transition-colors">
          + Add Staff
        </button>
        )}
      </div>

      {listError && <p className="text-sm text-red-400" data-testid="staff-error">{listError}</p>}
      {webNote && <p className="text-sm text-gray-300" data-testid="web-access-note">{webNote}</p>}
      {loading ? (
        <div className="text-gray-500 text-sm py-10 text-center">Loading…</div>
      ) : staff.length === 0 ? (
        <div className="text-gray-600 text-sm py-10 text-center">No staff members yet</div>
      ) : (
        <div className="space-y-2">
          {paged.items.map(s => {
            const branchNames = s.user_branches?.map(b => b.branches?.name).filter(Boolean) ?? [];
            const overrideCount = s.override_keys ? Object.keys(s.override_keys).length : (s.user_permissions?.length ?? 0);
            const role = allRoles.find(r => r.id === s.roles?.id);
            return (
              <div key={s.id} className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 bg-gray-800/50 border border-gray-700 rounded-xl px-4 py-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-9 h-9 rounded-full bg-gray-700 flex items-center justify-center text-white font-semibold text-sm flex-shrink-0">
                    {s.name.charAt(0).toUpperCase()}
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-white text-sm font-medium">{s.name}</span>
                      {s.roles && (
                        <span className="text-xs px-2 py-0.5 rounded-full bg-blue-500/15 text-blue-300 font-medium capitalize">
                          {s.roles.name}
                        </span>
                      )}
                      {/* A562: the owner's role on someone who is not the signed-in owner — a second owner account (every
                          right, every branch). Said, so the owner can give them another role or deactivate them. */}
                      {role?.is_owner_role && !s.is_self && (
                        <span data-testid="second-owner" title="On the owner's role (every right, every branch) but not the account you sign in with. If they are not the owner, Edit and choose another role."
                          className="text-xs px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-300">
                          Not your sign-in account
                        </span>
                      )}
                      {overrideCount > 0 && (
                        <span className="text-xs px-2 py-0.5 rounded-full bg-purple-500/15 text-purple-300">
                          {overrideCount} custom right{overrideCount !== 1 ? 's' : ''}
                        </span>
                      )}
                      <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${STATUS_COLORS[s.status] ?? 'bg-gray-700 text-gray-500'}`}>
                        {s.status}
                      </span>
                      {/* A603: who the partners are — web dashboard access given and not taken away (the owner's view) */}
                      {webAccess && isPartnerAccess(web[s.id]) && (
                        <span data-testid="staff-partner" title="Signs in to this web dashboard with a password"
                          className="text-xs px-2 py-0.5 rounded-full bg-swift/15 text-swift-text font-medium">
                          Partner
                        </span>
                      )}
                      {webAccess && web[s.id] && (
                        <span data-testid="web-access-status" className={`text-xs px-2 py-0.5 rounded-full font-medium ${WEB_STATUS[web[s.id].status]?.cls ?? ''}`}>
                          {WEB_STATUS[web[s.id].status]?.label ?? web[s.id].status}
                        </span>
                      )}
                    </div>
                    <p className="text-gray-500 text-xs mt-0.5 truncate">
                      {s.email ?? s.phone ?? 'PIN only'} · {branchNames.length ? branchNames.join(', ') : 'All branches'}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2 flex-wrap">
                  {/* A550: web dashboard access — the owner's; never for the owner's own role, someone inactive or without email */}
                  {webAccess && s.status === 'active' && s.email && !role?.is_owner_role && mayGiveWeb(s) && (() => {
                    const w = web[s.id];
                    const live = w && w.status !== 'revoked';
                    return (
                      <>
                        <button onClick={() => giveWeb(s, !!live)} data-testid={live ? 'web-access-resend' : 'web-access-give'}
                          className="text-xs text-gray-400 hover:text-white px-3 py-1.5 rounded-lg hover:bg-gray-700 transition-colors">
                          {live ? 'Resend invite' : 'Give web access'}
                        </button>
                        {live && (
                          <button onClick={() => revokeWeb(s)} data-testid="web-access-revoke"
                            className="text-xs text-red-400 hover:text-red-300 px-3 py-1.5 rounded-lg hover:bg-red-500/10 transition-colors">
                            Revoke web access
                          </button>
                        )}
                      </>
                    );
                  })()}
                  {/* A562: never on your own row — your own sign-in code is under My sign-in. */}
                  {canResetSignIn && s.status === 'active' && needsSignInCode(role, s.override_keys) && !s.is_self && (
                    <button onClick={() => resetSignIn(s)} data-testid="reset-signin"
                      className="text-xs text-gray-400 hover:text-white px-3 py-1.5 rounded-lg hover:bg-gray-700 transition-colors">
                      Reset sign-in code
                    </button>
                  )}
                  {/* A595: staff.pay alone opens a person to set their pay rate (and nothing else). */}
                  {(canEdit || rights.pay) && <button onClick={() => { setEditing(s); setShowModal(true); }} data-testid="staff-edit"
                    className="text-xs text-gray-400 hover:text-white px-3 py-1.5 rounded-lg hover:bg-gray-700 transition-colors">
                    Edit
                  </button>}
                  {!canEdit ? null : s.status === 'active' ? (
                    // A562: nobody deactivates themselves (the cloud refuses SELF_DEACTIVATE) — said, not offered.
                    <button onClick={() => deactivate(s.id)} disabled={!!s.is_self} data-testid="staff-deactivate"
                      title={s.is_self ? 'You cannot deactivate yourself' : undefined}
                      className="text-xs text-red-400 hover:text-red-300 px-3 py-1.5 rounded-lg hover:bg-red-500/10 transition-colors disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-transparent disabled:hover:text-red-400">
                      Deactivate
                    </button>
                  ) : (
                    <button onClick={() => activate(s.id)}
                      className="text-xs text-swift-text hover:text-swift-text-hover px-3 py-1.5 rounded-lg hover:bg-swift/10 transition-colors">
                      Activate
                    </button>
                  )}
                </div>
              </div>
            );
          })}
          <Pager paged={paged} noun="staff" onPage={setPage} onSize={n => { setPageSize(n); setPage(1); }} />
        </div>
      )}

      {showModal && (
        <StaffModal
          editing={editing}
          roles={roles}
          allRoles={allRoles}
          catalogue={catalogue}
          branches={branches}
          approvalPin={approvalPin}
          rights={rights}
          web={webAccess && editing && mayGiveWeb(editing) ? web[editing.id] ?? null : undefined}
          partnerOption={partners && !editing}
          invites={webAccess}
          ownerView={partners}
          onRefresh={fetchAll}
          onWebGive={(again) => editing && giveWeb(editing, again)}
          onWebRevoke={() => editing && revokeWeb(editing)}
          onClose={() => setShowModal(false)}
          onSaved={(note) => { setShowModal(false); setWebNote(note ?? ''); fetchAll(); }}
        />
      )}
      <ConfirmModal state={confirmState} onClose={closeConfirm} />
    </div>
  );
}

/** A506: the same branches, in any order. */
export function sameSet(a: readonly string[], b: readonly string[]): boolean {
  const A = new Set(a.filter(Boolean)), B = new Set(b.filter(Boolean));
  return A.size === B.size && [...A].every((x) => B.has(x));
}

/** A506: the same own rights (a key given or taken away) — nothing set and {} are the same. */
export function sameOverrides(a: Record<string, boolean> | null | undefined, b: Record<string, boolean> | null | undefined): boolean {
  const ea = Object.entries(a ?? {}), eb = b ?? {};
  return ea.length === Object.keys(eb).length && ea.every(([k, v]) => eb[k] === v);
}

// ── Staff Modal ───────────────────────────────────────────────────────────────
interface ModalProps {
  editing: StaffMember | null;
  roles: Role[];
  allRoles: Role[];
  catalogue: { keys: CatalogueKey[]; groups: CatalogueGroup[] };
  branches: Branch[];
  /** A562: the admin portal's 'approval_pin' switch — off, no approval PIN is offered (one already set may be removed). */
  approvalPin: boolean;
  /** A595: which parts of the card this user may change. */
  rights: StaffRights;
  /** A550: this person's web dashboard access — undefined when this user does not give it (only the owner does). */
  web?: WebAccessState | null;
  onWebGive: (again: boolean) => void;
  onWebRevoke: () => void;
  /** A603: "Partner" in the Role list — only on the owner's dashboard (`partners`), only when adding someone. */
  partnerOption?: boolean;
  /** A603: reload the list (a partner who could not be fully added). */
  onRefresh?: () => void;
  /** A608: adding a Partner, General Manager or Manager sends the web dashboard invitation in the same step — whoever gives
   *  web access (webAccess: the owner, and from part 3 a partner who edits staff). */
  invites?: boolean;
  /** A608 part 3: the owner's dashboard — a partner who edits staff invites too, but never a General Manager (a partner). */
  ownerView?: boolean;
  onClose: () => void;
  onSaved: (note?: string) => void;
}

/** A562: the role a new person starts on — Cashier when this user may give it, else the first role they may give. Never
 *  the owner's role (the list given here has none). */
export function defaultRoleId(roles: readonly Role[]): string {
  const ok = roles.filter(r => !r.is_owner_role && r.assignable !== false);
  return (ok.find(r => r.name.trim().toLowerCase() === 'cashier') ?? ok[0])?.id ?? '';
}

/**
 * A562 (owner, 2026-10-22: "the user role should reflect the exact role the user is assigned when editing"): the role
 * picker of the edit form. It always shows the person's OWN role — the picker listed only the roles this user may give,
 * so the owner's role (or one beyond this user) had no option and the browser showed the first one ("Accountant"), and
 * touching it really changed the role. Locked (shown, not changeable) for the owner's own account and for a role this user
 * may not give; a second account on the owner's role may be moved to another role by the owner.
 */
export function rolePicker(editing: Pick<StaffMember, 'roles' | 'is_self'> | null, roles: readonly Role[], allRoles: readonly Role[]): {
  options: Role[]; locked: boolean; note: string;
} {
  if (!editing?.roles?.id) return { options: [...roles], locked: false, note: '' };
  const current: Role = allRoles.find(r => r.id === editing.roles!.id) ?? { id: editing.roles.id, name: editing.roles.name };
  const givable = roles.some(r => r.id === current.id);
  const options = givable ? [...roles] : [current, ...roles];
  if (current.is_owner_role && editing.is_self) return { options: [current], locked: true, note: 'Owner — the owner\'s role can\'t be changed here.' };
  if (current.is_owner_role) return { options, locked: false, note: 'The owner\'s role: every right, every branch. If they are not the owner, choose another role.' };
  if (!givable) return { options: [current], locked: true, note: 'You can\'t change this person\'s role.' };
  return { options, locked: false, note: '' };
}

const field = 'w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-swift';

// ── A603: "Partner" in the Role list (owner, 2026-10-28: "We are missing partners here on this list") ────────────────
// Not a role of its own: the cloud gives a partner the business's General Manager role (every permission) and web
// dashboard access in one step (POST /api/staff with partner: true — the same grant as "Give web access"). Offered on the
// owner's dashboard only (webAccess); the cloud refuses it from anyone else.
export const PARTNER_VALUE = '__partner__';
export const PARTNER_HINT = 'Full rights like the owner at the branches you tick, and a password sign-in to this web dashboard. Never the owner\'s own settings.';
/** The Role list with "Partner" in its place by name — only when this user may add one. */
export function withPartnerOption<R extends { id: string; name: string }>(options: readonly R[], show: boolean): Array<R | { id: string; name: string }> {
  if (!show) return [...options];
  const out: Array<R | { id: string; name: string }> = [...options];
  const at = out.findIndex(r => r.name.localeCompare('Partner', undefined, { sensitivity: 'base' }) > 0);
  out.splice(at < 0 ? out.length : at, 0, { id: PARTNER_VALUE, name: 'Partner' });
  return out;
}
/** A partner on the list: web dashboard access given and not taken away. */
export function isPartnerAccess(w: { status?: string } | null | undefined): boolean {
  return !!w && (w.status === 'invited' || w.status === 'active');
}

// A423: an email followed by password-type PINs reads to the browser as a sign-in form, and it filled in the OWNER's
// saved email and password. Every email here is autoComplete="off" and every PIN "new-password" — the form starts empty.
// A562: one column of plain steps — name and role, email, PIN, (approval PIN when switched on), branches, hourly rate,
// permissions, web dashboard access.
function StaffModal({ editing, roles, allRoles, catalogue, branches, approvalPin, rights, web, onWebGive, onWebRevoke, partnerOption = false, onRefresh, invites: invitesProp = false, ownerView = false, onClose, onSaved }: ModalProps) {
  // Android hardware back closes the card (like Cancel). Mounted only while open, so active is always true here. Inert on web/desktop.
  useBackDismiss(onClose, true);
  // A595: staff.pay without staff.edit — the card opens to set the pay rate only.
  const payOnly = !!editing && !rights.edit && rights.pay;
  // A595: the cloud masked their e-mail and phone (no staff.contacts) — shown as sent, read-only, never sent back.
  const masked = !!editing && (editing.contacts_masked === true || isMaskedValue(editing.email) || isMaskedValue(editing.phone));
  const [hourlyRate, setHourlyRate] = useState(editing?.hourly_rate != null ? String(editing.hourly_rate) : '');
  const [name, setName] = useState(editing?.name ?? '');
  const [email, setEmail] = useState(editing?.email ?? '');
  const [phone, setPhone] = useState(editing?.phone ?? '');
  // A562: an edit starts on the person's own role, a new person on Cashier (never the owner's role).
  const [roleId, setRoleId] = useState(editing?.roles?.id ?? defaultRoleId(roles));
  // A603: "Partner" in the list when the owner adds someone; picked, the cloud gives the General Manager role and web access.
  const basePicker = rolePicker(editing, roles, allRoles);
  const picker = { ...basePicker, options: withPartnerOption(basePicker.options, partnerOption && !editing) };
  const isPartner = partnerOption && !editing && roleId === PARTNER_VALUE;
  const [pin, setPin] = useState('');
  const [overridePin, setOverridePin] = useState('');
  const [clearOverride, setClearOverride] = useState(false);
  const [selectedBranches, setSelectedBranches] = useState<string[]>(
    editing?.user_branches?.map(b => b.branch_id) ??
    (branches.length > 0 ? [branches[0].id] : [])  // default to first branch (main) for new staff
  );
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [showBranchDropdown, setShowBranchDropdown] = useState(false);

  // Close dropdown when clicking outside
  useEffect(() => {
    if (!showBranchDropdown) return;
    const handler = () => setShowBranchDropdown(false);
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [showBranchDropdown]);

  // A490: the person's rights by KEY — pre-filled from the role's keys, with their own overrides applied. What differs
  // from the role is saved as override_keys ({ key: true } given, { key: false } taken away).
  const roleById = (rid: string) => allRoles.find(r => r.id === rid) ?? roles.find(r => r.id === rid);
  const [effectiveKeys, setEffectiveKeys] = useState<Set<string>>(() => personKeys(roleById(roleId), editing?.override_keys));
  const roleBaseline = roleKeySet(roleById(roleId));
  const allKeys = catalogue.keys.map(k => k.key);
  const diff = keyDifferences(effectiveKeys, roleBaseline, allKeys);
  const diffCount = diff.added.length + diff.removed.length;
  // A506: an override PIN approves voids and refunds — only for someone who will hold sales.void or sales.refund.
  // A514: the business supervisor PIN is retired — this per-person APPROVAL PIN is how the owner or a manager makes
  // someone an approver: of voids, refunds, sales on account (customers.credit) or drawers / cash out (shifts.confirm).
  // The cloud's rule is the same list (routes/staff.ts APPROVAL_PIN_KEYS). A518: an approver's SIGN-IN PIN approves as it
  // is; this approval PIN is optional — a second PIN for someone who would rather not type their sign-in PIN in front of
  // cashiers. A562: offered only when the admin portal's 'approval_pin' switch is on for this business.
  const mayApprove = effectiveKeys.has('*') || ['sales.void', 'sales.refund', 'customers.credit', 'shifts.confirm', 'shifts.approve_payout', 'sales.approve_kitchen_void'].some(k => effectiveKeys.has(k));   // A595: the approval parts
  const hasApprovalPin = !!editing?.can_authorize;
  // A562: the owner's own e-mail is how they sign in — ZapTill support changes it (the cloud refuses OWNER_SIGNIN_EMAIL).
  const ownSignInEmail = !!editing?.is_self && !!roleById(editing?.roles?.id ?? '')?.is_owner_role;
  // A608 (owner, 2026-10-29: "For top management let it be email only, they access the dashboard … PIN on the web strictly
  // remains for cashiers. On the desktop app the PIN remains for managers."): the card shows what this person's sign-in
  // needs (lib/staffSignIn.ts) — Partner / General Manager: email only; back office (a Manager): email and a PIN for the
  // desktop POS; everyone else: a PIN, email optional. By their keys as ticked, the signal the web POS sign-in reads.
  const signIn = staffSignIn({ partner: isPartner, roleName: roleById(roleId)?.name, ownerRole: !!roleById(roleId)?.is_owner_role,
    backOffice: backOfficeKeys(effectiveKeys) });
  // Email only — when the web invitation goes with adding them (the owner's dashboard), or on their card later. Someone
  // else adding a General Manager gives a PIN as before (only the owner gives web access, A550).
  // A608 part 3: someone other than the owner never sends a General Manager's invitation (that makes a partner).
  const invites = invitesProp && (ownerView || signIn !== 'web');
  const webOnly = signIn === 'web' && (!!editing || invites);
  // A608: adding a Partner, General Manager or Manager on the owner's dashboard sends the web invitation in the same step.
  const sendsInvite = !editing && invites && signIn !== 'pin';

  // When the role changes, start again from the new role's keys.
  const handleRoleChange = (newRoleId: string) => {
    setRoleId(newRoleId);
    setEffectiveKeys(roleKeySet(roleById(newRoleId)));
  };

  const handleSave = async () => {
    if (!name.trim()) { setError('Name is required'); return; }
    if (!roleId) { setError('Role is required'); return; }
    // A603: a partner signs in to the web dashboard with their email; a POS PIN is optional for them.
    if (isPartner && !email.trim().includes('@')) { setError('A partner needs an email address — it is how they sign in to the web dashboard.'); return; }
    // A608: managers sign in to the web dashboard with their email — required for them as for a partner.
    if (!editing && signIn !== 'pin' && !email.trim().includes('@')) { setError('An email address is required — it is how they sign in to the web dashboard.'); return; }
    if (!editing && !webOnly && !pin) { setError('PIN is required'); return; }

    // A595: staff.pay alone — the pay rate and nothing else (the cloud refuses any other field without staff.edit).
    if (payOnly && editing) {
      setLoading(true); setError('');
      try {
        await api.patch(`/api/staff/${editing.id}`, { hourly_rate: hourlyRate ? Number(hourlyRate) : null });
        onSaved();
      } catch (err: any) { setError(err.message ?? 'Failed to save'); }
      finally { setLoading(false); }
      return;
    }

    // A490: what differs from the role, by key.
    const override_keys: Record<string, boolean> = {};
    if (!roleBaseline.has('*')) {
      for (const k of diff.added) override_keys[k] = true;
      for (const k of diff.removed) override_keys[k] = false;
    }

    // Override (approval) PIN payload: '' clears (revoke), a value sets/replaces, omit = keep. A506/A514: only for someone
    // who will be able to approve (the cloud refuses it otherwise — OVERRIDE_PIN_NO_AUTHORITY). A562: a new one only while
    // the switch is on (the cloud refuses it otherwise — APPROVAL_PIN_OFF); removing one is always allowed.
    // A595: setting or removing one is staff.pins.
    const overrideField: { override_pin?: string } =
      !rights.pins ? {}
      : clearOverride ? { override_pin: '' }
      : approvalPin && overridePin && mayApprove ? { override_pin: overridePin }
      : {};

    // A494: an empty branch list is left out, never sent as [] — the cloud refuses [] from a manager (it used to mean
    // "every branch"); left out, an edit keeps the person's branches and a new person gets the manager's own branch.
    // A506: an EDIT sends what changed and nothing else. The cloud reads a field sent as a change: role_id or
    // override_keys sent unchanged made a manager's edit of their own name "You cannot change your own role, permissions
    // or branches" (OWN_ACCESS); an unchanged e-mail made an edit of a peer's name PEER_CREDENTIALS; an unchanged branch
    // list naming a second branch was "You can only assign staff to your own branch". The owner clearing every branch
    // ("All branches") still sends [] — it is a change.
    const branchField: { branch_ids?: string[] } = editing
      ? (sameSet(selectedBranches, editing.user_branches?.map(b => b.branch_id) ?? []) ? {} : { branch_ids: selectedBranches })
      : selectedBranches.length ? { branch_ids: selectedBranches } : {};
    // A595: a person's own rights are staff.access — without it they are never sent (the cloud keeps them as they are).
    // `parts: true`: these keys are exactly what is meant (a part left unticked under a ticked parent stays off).
    const keysChanged = rights.access && (!editing || !sameOverrides(override_keys, editing.override_keys));
    const keysField: { override_keys?: Record<string, boolean>; parts?: true } = keysChanged ? { override_keys, parts: true } : {};
    const roleChanged = !editing || roleId !== (editing.roles?.id ?? '');
    // A595: a masked e-mail is never sent back (the cloud ignores it anyway).
    const emailChanged = !masked && (!editing || email.trim() !== (editing.email ?? '')) && !isMaskedValue(email);
    // A595: the pay rate is staff.pay — without it, never sent.
    const payField: { hourly_rate?: number | null } = rights.pay ? { hourly_rate: hourlyRate ? Number(hourlyRate) : null } : {};
    // A595: a sign-in PIN on an edit is staff.pins (adding someone brings their first PIN with it).
    const pinField: { pin?: string } = pin && (!editing || rights.pins) ? { pin } : {};

    setLoading(true); setError('');
    try {
      if (isPartner) {
        // A603: one call — the person, the General Manager role, their branches and web dashboard access, or nothing.
        const r = await api.post<{ warning?: string }>('/api/staff', { name, email: email.trim(), phone: phone || undefined, partner: true,
          ...pinField, ...branchField, ...overrideField });
        onSaved(r?.warning ?? `${name} was added as a partner. Invitation sent to ${email.trim()}.`);
        return;
      }
      if (editing) {
        await api.patch(`/api/staff/${editing.id}`, {
          ...payField,
          name,
          ...(emailChanged ? { email: email.trim() } : {}),   // A506: '' clears it (the cloud stores null)
          ...(roleChanged ? { role_id: roleId } : {}),
          ...pinField,
          ...overrideField,
          ...branchField,
          ...keysField,
        });
      } else if (sendsInvite) {
        // A608: one call — the person and web dashboard access, or nothing (as for a partner, A603).
        const r = await api.post<{ warning?: string }>('/api/staff', { name, email: email.trim(), phone: phone || undefined, role_id: roleId,
          web_access: true, ...pinField, ...branchField, ...keysField, ...(webOnly ? {} : { ...overrideField, ...payField }) });   // A608: the rate typed is saved
        onSaved(r?.warning ?? `${name} was added. Invitation to the web dashboard sent to ${email.trim()}.`);
        return;
      } else {
        await api.post('/api/staff', { name, email: email.trim() || undefined, phone: phone || undefined, role_id: roleId, ...pinField, ...branchField, ...keysField, ...overrideField, ...payField });   // A608: the rate typed is saved
      }
      onSaved();
    } catch (err: any) {
      setError(err.message ?? 'Failed to save');
      if (isPartner && err?.code === 'PARTNER_HALF_MADE') onRefresh?.();   // A603: they are on the list — show them
      if (err?.code === 'STAFF_HALF_MADE') onRefresh?.();   // A608: the same, for a General Manager or Manager
    } finally { setLoading(false); }
  };

  return (
    <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-4">
      <div className="bg-gray-900 border border-gray-700 rounded-2xl w-full max-w-2xl p-6 space-y-5 max-h-[92vh] overflow-y-auto">
        <h2 className="text-white font-semibold text-lg">{editing ? 'Edit Staff Member' : 'Add Staff Member'}</h2>

        {/* A608: no choice between a PIN sign-in and an e-mail invite any more — the role decides what the card asks (lib/staffSignIn.ts). */}

        {/* Name and role — one row */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-sm text-gray-400 mb-1">Full name</label>
            <input value={name} onChange={e => setName(e.target.value)} readOnly={payOnly} className={`${field} read-only:opacity-60`} />
          </div>
          <div>
            <label className="block text-sm text-gray-400 mb-1">Role</label>
            <select value={roleId} onChange={e => handleRoleChange(e.target.value)} disabled={picker.locked || payOnly} data-testid="staff-role"
              title={picker.locked ? picker.note : undefined}
              className={`${field} capitalize disabled:opacity-60 disabled:cursor-not-allowed`}>
              {picker.options.map(r => <option key={r.id} value={r.id}>{r.name}</option>)}
            </select>
            {picker.note && <p className="text-xs text-gray-500 mt-1" data-testid="staff-role-note">{picker.note}</p>}
            {isPartner && <p className="text-xs text-gray-500 mt-1" data-testid="staff-partner-hint">{PARTNER_HINT}</p>}
          </div>
        </div>
        {payOnly && (
          <p className="text-xs text-gray-500" data-testid="staff-pay-only">Your role sets pay rates only — the rest of this card is changed by someone who edits staff.</p>
        )}

        {/* Email — what it is for */}
        {editing && !payOnly && (
          <div>
            <label className="block text-sm text-gray-400 mb-1">
              Email <span className="text-amber-400 text-xs ml-1">— used for sign-in</span>
            </label>
            <input type="email" value={email} onChange={e => setEmail(e.target.value)}
              name="staff-email" autoComplete="off" readOnly={ownSignInEmail || masked} data-testid="staff-email"
              placeholder={masked ? '' : 'staff@example.com'}
              className={`${field} read-only:opacity-60`} />
            {ownSignInEmail && <p className="text-xs text-gray-600 mt-1">Your own sign-in email — ZapTill support changes it for you.</p>}
            {/* A595: without staff.contacts the cloud sends the e-mail and phone masked. */}
            {masked && !ownSignInEmail && (
              <p className="text-xs text-gray-600 mt-1" data-testid="staff-contacts-masked">
                {editing.phone ? `Phone ${editing.phone}. ` : ''}Contact details are hidden for your role — the owner or someone who may see staff contacts changes them.
              </p>
            )}
          </div>
        )}
        {!editing && (
          <div>
            <label className="block text-sm text-gray-400 mb-1">
              Email <span className="text-amber-400 text-xs ml-1" data-testid="staff-email-need">{isPartner ? '— required for a partner' : signIn !== 'pin' ? '— required, their web dashboard sign-in' : '— used for sign-in'}</span>
            </label>
            <input type="email" value={email} onChange={e => setEmail(e.target.value)}
              name="staff-email" autoComplete="off" required={signIn !== 'pin'} data-testid="staff-new-email"
              placeholder="staff@example.com"
              className={field} />
            <p className="text-xs text-gray-600 mt-1" data-testid="staff-email-hint">{emailHint(signIn, invites)}</p>
          </div>
        )}

        {/* PIN and phone. A595: changing a PIN is staff.pins; adding someone brings their first one. A608: no PIN for a
            Partner or General Manager (email only); a Manager's is for the desktop POS — the web POS refuses it. */}
        {!webOnly && (!editing || rights.pins) && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3" data-testid="staff-pin">
            <div>
              <label className="block text-sm text-gray-400 mb-1">{pinLabel(signIn, !!editing)}</label>
              <input type="password" value={pin} onChange={e => setPin(e.target.value)}
                name="staff-pin" autoComplete="new-password"
                maxLength={6} placeholder="••••"
                className={field} />
              {signIn === 'web_pin' && <p className="text-xs text-gray-600 mt-1" data-testid="staff-pin-desktop">On the web they sign in with their email and password, not this PIN.</p>}
            </div>
            {!editing && (
              <div>
                <label className="block text-sm text-gray-400 mb-1">Phone (optional)</label>
                <input value={phone} onChange={e => setPhone(e.target.value)} className={field} />
              </div>
            )}
          </div>
        )}
        {!editing && webOnly && (
          <div className="sm:max-w-[50%]" data-testid="staff-phone">
            <label className="block text-sm text-gray-400 mb-1">Phone (optional)</label>
            <input value={phone} onChange={e => setPhone(e.target.value)} className={field} />
          </div>
        )}

        {/* A562: the approval PIN — only when ZapTill switched it on for this business. A608: never for email-only people. */}
        {approvalPin && rights.pins && !webOnly && (
          <div data-testid="approval-pin">
            <label className="block text-sm text-gray-400 mb-1">
              {/* A518 (owner, 2026-10-16: "rather than them having to remember 2 pins"): the sign-in PIN already approves
                  (lib/approver.ts findApprover); this one is optional. */}
              Approval PIN (optional)
            </label>
            <input
              type="password"
              inputMode="numeric"
              name="staff-override-pin"
              autoComplete="new-password"
              value={overridePin}
              onChange={e => { setOverridePin(e.target.value.replace(/\D/g, '')); setClearOverride(false); }}
              maxLength={6}
              disabled={clearOverride || !mayApprove}
              placeholder={!mayApprove ? 'Give them a right to approve first (void, refund, credit or drawers)' : editing && hasApprovalPin ? '•••• (leave blank to keep)' : '4–6 digits'}
              className={`${field} disabled:opacity-40 tracking-widest`}
            />
            <p className="text-xs text-gray-600 mt-1">
              A second PIN for approving, so they need not type their sign-in PIN in front of cashiers.
              {editing && hasApprovalPin && (
                <button type="button"
                  onClick={() => { setClearOverride(c => !c); setOverridePin(''); }}
                  className={`ml-2 underline ${clearOverride ? 'text-amber-400' : 'text-gray-500 hover:text-gray-300'}`}>
                  {clearOverride ? 'Will remove the approval PIN — undo' : 'Remove the approval PIN'}
                </button>
              )}
            </p>
          </div>
        )}
        {/* A562: switched off, a PIN set before still approves — the owner can take it away here. */}
        {(!approvalPin || webOnly) && editing && hasApprovalPin && rights.pins && (   /* A608: and for someone email-only */
          <p className="text-xs text-gray-500" data-testid="approval-pin-left">
            They still have an approval PIN from before (it works until removed; managers otherwise approve with their sign-in PIN).
            <button type="button" onClick={() => setClearOverride(c => !c)}
              className={`ml-2 underline ${clearOverride ? 'text-amber-400' : 'text-gray-500 hover:text-gray-300'}`}>
              {clearOverride ? 'Will remove it — undo' : 'Remove it'}
            </button>
          </p>
        )}

        {/* Branch access — dropdown */}
        {branches.length > 0 && !payOnly && (
          <div>
            <label className="block text-sm text-gray-400 mb-1">Branch access</label>

            {/* Dropdown trigger */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setShowBranchDropdown(prev => !prev)}
                className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-sm text-left flex items-center justify-between focus:outline-none focus:border-swift hover:border-gray-500 transition-colors"
              >
                <span className={selectedBranches.length === 0 ? 'text-gray-500' : 'text-white'}>
                  {selectedBranches.length === 0
                    ? 'Select branches…'
                    : branches.filter(b => selectedBranches.includes(b.id)).map(b => b.name).join(', ')}
                </span>
                <span className="text-gray-500 text-xs ml-2">▾</span>
              </button>

              {showBranchDropdown && (
                <div
                  className="absolute z-50 mt-1 w-full bg-gray-800 border border-gray-700 rounded-lg shadow-xl overflow-hidden"
                  onMouseDown={e => e.stopPropagation()}
                >
                  {branches.map(b => {
                    const selected = selectedBranches.includes(b.id);
                    return (
                      <button
                        key={b.id}
                        type="button"
                        onClick={() => {
                          setSelectedBranches(prev =>
                            prev.includes(b.id) ? prev.filter(id => id !== b.id) : [...prev, b.id]
                          );
                        }}
                        className="w-full flex items-center justify-between px-3 py-2.5 text-sm hover:bg-gray-700 transition-colors"
                      >
                        <span className={selected ? 'text-white' : 'text-gray-400'}>{b.name}</span>
                        {selected && <span className="text-green-400 text-xs font-bold">✓</span>}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {selectedBranches.length === 0 && (
              <p className="text-yellow-500/70 text-xs mt-1">⚠ No branch selected — staff will access all branches</p>
            )}
          </div>
        )}

        {/* Hourly rate — A595: staff.pay */}
        {/* A608: no hourly rate for a Partner or General Manager */}
        {rights.pay && !webOnly && (
        <div data-testid="staff-pay">
          <label className="block text-sm text-gray-400 mb-1">Hourly rate (optional)</label>
          <div className="relative sm:max-w-[50%]">
            <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500 text-sm">KES</span>
            <input type="number" min="0" step="0.5"
              value={hourlyRate} onChange={e => setHourlyRate(e.target.value)}
              placeholder="e.g. 250"
              className="w-full bg-gray-800 border border-gray-700 rounded-lg pl-12 pr-3 py-2 text-white text-sm placeholder-gray-600 focus:outline-none focus:border-swift"
            />
          </div>
          <p className="text-xs text-gray-600 mt-1">Used for labour cost % in the SPLH report.</p>
        </div>
        )}

        {/* A490: this person's rights, key by key — pre-filled from the role; what differs from it is marked.
            A595: only with staff.access (a person's own rights). */}
        {/* A608: adding someone email-only — their role's rights, as for a partner */}
        {rights.access && !isPartner && !(webOnly && !editing) && (
        <div data-testid="staff-rights">
          <div className="flex items-start justify-between gap-3 mb-3">
            <div className="min-w-0">
              <p className="text-white text-sm font-medium">This person's permissions</p>
              <p className="text-gray-500 text-xs">Pre-filled from their role. Tick or untick to give or take away a single permission for this person only.</p>
            </div>
            <span className="text-xs text-gray-500 flex-shrink-0 text-right" data-testid="staff-diff">
              {diffCount === 0 ? 'Same as the role' : `${diffCount} differ${diffCount === 1 ? 's' : ''} from the role`}
              {diffCount > 0 && <button type="button" onClick={() => setEffectiveKeys(new Set(roleBaseline))}
                className="block ml-auto mt-0.5 underline text-gray-400 hover:text-white">Reset to the role</button>}
            </span>
          </div>
          <PermissionPicker keys={catalogue.keys} groups={catalogue.groups} checked={effectiveKeys}
            onChange={setEffectiveKeys} baseline={roleBaseline} idPrefix="staff" />
        </div>
        )}

        {/* A550: web dashboard access — the owner's to give; never on the owner's role, an inactive person or no email. */}
        {web !== undefined && editing && !payOnly && (
          <div data-testid="staff-web-access" className="flex items-center justify-between gap-3 flex-wrap border-t border-gray-800 pt-4">
            <div className="min-w-0">
              <p className="text-white text-sm font-medium">Web dashboard access</p>
              <p className="text-gray-500 text-xs">
                {roleById(editing.roles?.id ?? '')?.is_owner_role ? 'The owner\'s role signs in as the owner.'
                  : editing.status !== 'active' ? 'Activate them first.'
                  : !editing.email ? 'Add an email address first.'
                  : web && web.status !== 'revoked' ? (web.status === 'active' ? 'They sign in with their email and password.' : 'Invited — not signed in yet.')
                  : 'They sign in to this dashboard with their email and a password, and see only what their role allows.'}
              </p>
            </div>
            {!roleById(editing.roles?.id ?? '')?.is_owner_role && editing.status === 'active' && !!editing.email && (
              <div className="flex items-center gap-2">
                <button type="button" onClick={() => onWebGive(!!web && web.status !== 'revoked')}
                  className="text-xs text-gray-400 hover:text-white px-3 py-1.5 rounded-lg hover:bg-gray-700 transition-colors">
                  {web && web.status !== 'revoked' ? 'Resend invite' : 'Give web access'}
                </button>
                {web && web.status !== 'revoked' && (
                  <button type="button" onClick={onWebRevoke}
                    className="text-xs text-red-400 hover:text-red-300 px-3 py-1.5 rounded-lg hover:bg-red-500/10 transition-colors">
                    Revoke
                  </button>
                )}
              </div>
            )}
          </div>
        )}

        {/* A627 W3: which alert e-mails this person receives — OFF overrides the automatic include, no rights touched. */}
        {editing && !payOnly && (
          <div data-testid="staff-email-alerts" className="border-t border-gray-800 pt-4">
            <p className="text-white text-sm font-medium">Email alerts</p>
            <p className="text-gray-500 text-xs mb-3">Which alert e-mails this person receives. Turn one off to stop it for them without changing their rights.</p>
            <EmailAlertsSection path={`/api/staff/${editing.id}/notification-prefs`} canEdit={rights.edit} />
          </div>
        )}

        {error && <p className="text-red-400 text-sm">{error}</p>}

        <div className="flex gap-3">
          <button onClick={onClose}
            className="flex-1 bg-gray-800 hover:bg-gray-700 text-white rounded-xl py-2.5 text-sm font-medium transition-colors">
            Cancel
          </button>
          <button onClick={handleSave} disabled={loading}
            className="flex-1 bg-swift hover:bg-swift-light disabled:opacity-50 text-gray-950 rounded-xl py-2.5 text-sm font-semibold transition-colors">
            {loading ? 'Saving…' : editing ? 'Save Changes' : isPartner ? 'Add Partner' : sendsInvite ? 'Add and send invite' : 'Add Staff'}
          </button>
        </div>
      </div>
    </div>
  );
}
