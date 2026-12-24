/**
 * /api/me/office-language — the language the signed-in person reads the back office in (multilingual phase 5 part A,
 * migration 217). The web dashboard (and the owner phone) and the desktop manager screens send it when the person taps
 * the back-office language toggle; the cloud then writes that person's emails and in-app notifications in it
 * (lib/noticeLanguage.ts). The POS's own toggle never comes here: a cashier's POS language is the POS's, not the office's.
 *
 *   GET  → { language: 'en' | '<the second language>' | null }   the saved choice in force (null: none) — a new device
 *                                                                 starts in it
 *   PUT  { language } → { ok, language, stored }                  only English or the business's second language
 *
 * Anyone signed in, for THEMSELVES only (no id in the path). The owner signed in with their own account is stored on
 * their users row (resolveOwnerUserId), as every owner notice is addressed.
 */
import { safeRouter } from '../middleware/asyncHandler';
import { requireAuth } from '../middleware/auth';
import { supabase } from '../lib/supabase';
import { resolveOwnerUserId } from '../lib/ownerBusiness';
import { saveOfficeLanguage, readOfficeLanguage } from '../lib/noticeLanguage';

const router = safeRouter();
router.use(requireAuth);

/** The caller's users row in this business: their own id, or — the owner's own sign-in — the owner's row. */
async function personOf(req: any): Promise<string | null> {
  const id = req.userId ? String(req.userId) : null;
  if (id) {
    const { data } = await supabase.from('users').select('id').eq('id', id).eq('business_id', req.businessId).maybeSingle();
    if ((data as { id?: string } | null)?.id) return id;
  }
  return req.isOwner ? resolveOwnerUserId(req.businessId) : null;
}

router.get('/', async (req: any, res) => {
  const person = await personOf(req);
  res.json({ language: person ? await readOfficeLanguage(req.businessId, person) : null });
});

router.put('/', async (req: any, res) => {
  if (req.isTill && !req.userId) { res.status(400).json({ error: 'No signed-in person.', code: 'NO_PERSON' }); return; }
  const person = await personOf(req);
  if (!person) { res.status(400).json({ error: 'No signed-in person.', code: 'NO_PERSON' }); return; }
  const r = await saveOfficeLanguage(req.businessId, person, req.body?.language);
  if ('error' in r) { res.status(r.status).json({ error: r.error, code: r.code }); return; }
  res.json({ ok: true, language: r.language, stored: r.stored });
});

export default router;
