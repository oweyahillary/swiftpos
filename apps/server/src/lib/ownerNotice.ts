/**
 * ownerNotice.ts — A522: one in-app notification to the business owner, best-effort.
 *
 * Owner, 2026-10-17: "check if anything will break or fail to respond because a till has not responded, I know not all
 * tills will run 24/7". When the cloud acts without a till (a drawer closed on the web, a day closed as abandoned) and the
 * till later sends something that does not agree — its own count, sales made after the close — the owner is told, once,
 * in the notifications list. Never throws: a notice that could not be written must not fail the sale or the sync behind it.
 */
import { supabase } from './supabase';
import { resolveOwnerUserId } from './ownerBusiness';

export async function notifyOwner(businessId: string, branchId: string | null, type: string, title: string, message: string,
  link = '/dashboard/shifts'): Promise<void> {
  try {
    // A631: the owner's row is their public.users.id — NOT businesses.owner_id, which is an auth.users id. The two differ
    // for every real client (both onboarding paths give the users row its own uuid), so writing owner_id here violated the
    // notifications.user_id → public.users FK and the row was silently dropped: the owner's bell stayed empty while the
    // email went out. resolveOwnerUserId maps the owner to their users row the same way sign-in does (A451/A490).
    const ownerUid = await resolveOwnerUserId(businessId);
    if (!ownerUid) { console.warn(`[ownerNotice] owner users row not resolved for ${businessId} — in-app notice skipped`); return; }
    const { error } = await supabase.from('notifications').insert({
      business_id: businessId, branch_id: branchId, user_id: ownerUid, type, title: title.slice(0, 200), message: message.slice(0, 1000), link,
    });
    if (error) console.error('[ownerNotice] not written:', error.message);
  } catch (e) {
    console.error('[ownerNotice] not written:', (e as Error)?.message ?? e);
  }
}

/** A money figure as the notices write it: "KES 1,250". */
export function kes(n: number | string | null | undefined, currency = 'KES'): string {
  const v = Math.round(Number(n ?? 0) * 100) / 100;
  return `${currency} ${v.toLocaleString('en-KE')}`;
}
