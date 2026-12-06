/**
 * cloudBillingC2b.ts — A626 Phase 1: the addresses Safaricom calls for ZapTill's cloud-billing Paybill.
 *
 * Mounted at /cloud-billing/c2b (routes/index.ts) → /api/cloud-billing/c2b/{confirm,validate}/:token. Distinct from A621's
 * /api/payments/c2b/... so the two C2B systems never collide. No sign-in — the secret token in the path is the proof (only
 * its SHA-256 is stored). Always answers { ResultCode: 0, Accepted } at once; the payment's money has already moved.
 *
 * Phase 1 records the payment raw (deduped on the M-Pesa code). Matching it to a client and allocating it is Phase 2.
 */
import { safeRouter } from '../middleware/asyncHandler';
import { ACCEPTED, looksLikeToken, hashC2bToken, parseConfirmation } from '../lib/c2b';
import { reversalOf } from '../lib/cloudBilling';
import { billingTokenMatches, keepReceipt, receiptByTransId, setReceiptStatus } from '../lib/cloudBillingStore';
import { allocate, emailBillingReceipt, reverseReceipt } from '../lib/cloudBillingAllocate';

const router = safeRouter();

/** A reversal Safaricom pushed down the confirm URL: undo the matching kept payment. Idempotent; a no-op when we never
 *  recorded the original (no money was applied) or it is already reversed. */
async function receiveBillingReversal(rev: { originalTransId: string | null; transId: string | null }): Promise<void> {
  if (!rev.originalTransId) return;
  const rc = await receiptByTransId(rev.originalTransId);
  if (!rc || rc.status === 'reversed') return;
  await reverseReceipt(rc, `Reversed (M-Pesa ${rev.transId ?? rev.originalTransId})`, 'cloud-billing');
}

// Returns a short, PII-free outcome word for the log (no MSISDN; the M-Pesa code + amount are a receipt, not personal data)
// so the server's logs say plainly what became of each callback — the only window on whether Safaricom reaches this pipe.
async function receiveBillingPayment(token: string, body: unknown): Promise<string> {
  if (!looksLikeToken(token)) return 'ignored: token not a valid shape';
  if (!(await billingTokenMatches(hashC2bToken(token)))) return 'ignored: token is not ours';   // still answer Accepted
  const reversal = reversalOf(body);
  if (reversal) { await receiveBillingReversal(reversal); return `reversal of ${reversal.originalTransId ?? '?'}`; }   // never income
  const payment = parseConfirmation(body);
  if (!payment) return 'ignored: body is not a payment';
  if ((await keepReceipt(payment)) !== 'new') return `duplicate ${payment.transId} (already recorded)`;   // once per M-Pesa code
  // A626 Phase 2b: a matched payment is applied to the client's bill at once — web access, the open invoice(s), a trial —
  // and the remainder goes to the wallet. An unmatched one is left for the admin to assign.
  const rc = await receiptByTransId(payment.transId);
  if (!rc?.business_id) return `kept ${payment.transId} KES ${payment.amount} ref ${payment.billRef ?? '-'} — unmatched`;
  const result = await allocate(rc.business_id, { amount: Number(rc.amount), reference: payment.transId, paidAt: new Date().toISOString(), receiptId: rc.id, by: 'cloud-billing' });
  await setReceiptStatus(rc.id, result.openedAccess ? 'allocated' : 'matched');
  void emailBillingReceipt(rc.business_id, Number(rc.amount), payment.transId, result);   // fire-and-forget: Safaricom must not wait on the email
  return `kept ${payment.transId} KES ${payment.amount} ref ${payment.billRef ?? '-'} — matched ${rc.business_id}`;
}

// Safaricom's validation — accept everything (External Validation is a later application; A626 §5). Logged so an external-
// validation call (one that would mean Safaricom is reaching this pipe but on the other URL) is visible, not a silent guess.
router.post('/validate/:token', async (_req, res) => { console.log('[cloud-billing] A626: validate callback reached the server'); res.json(ACCEPTED); });

// Safaricom's confirmation — record the payment, then always answer Accepted (even if anything above threw). The one line
// it logs is the only proof the callback reached us: no line after a test means Safaricom never called this URL.
router.post('/confirm/:token', async (req, res) => {
  try {
    const outcome = await receiveBillingPayment(String(req.params.token), req.body);
    console.log(`[cloud-billing] A626: confirm callback → ${outcome}`);
  } catch (e: any) {
    console.warn(`[cloud-billing] A626: confirm callback threw: ${String(e?.message ?? e).slice(0, 200)}`);   // answer stays Accepted
  }
  res.json(ACCEPTED);
});

export default router;
