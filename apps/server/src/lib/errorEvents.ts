/**
 * errorEvents.ts — in-house error details (docs/SCOPE-OBSERVABILITY.md), the I/O part.
 *
 * recordError() is called best-effort from the server's global error handler (apps/server/src/index.ts) when a
 * request ends in a genuine 5xx fault. It fingerprints the error (errorEventsCore, pure) and UPSERTs it into
 * public.error_events (migration 211) through the record_error_event RPC, which increments the count atomically —
 * so one failing route counts up on a single row instead of flooding the table. pruneErrors() drops old rows the
 * way pruneMetrics does. readErrors() is what the admin System page's "Recent errors" panel reads.
 *
 * It NEVER throws into the request path and tolerates the table/RPC being absent (a deploy before migration 211):
 * the first "does not exist" latches it off until the next restart, so it neither crashes nor spams the log.
 */
import { supabase } from './supabase';
import { buildErrorFields, type ErrorInput } from './errorEventsCore';

/** Kept a month — long enough to see a fault recur, short enough to stay tiny. */
export const ERROR_RETAIN_DAYS = 30;

/** Once the table/RPC is found missing, stop trying until the process restarts (a redeploy after the migration). */
let unavailable = false;

/** Test seam — forget the "unavailable" latch. */
export function _resetErrorEvents(): void { unavailable = false; }

const isMissing = (msg: string): boolean =>
  /record_error_event|error_events|does not exist|could not find|schema cache|PGRST20\d/i.test(msg);

/** Context the server knows about a fault but the pure fingerprint doesn't: which release it ran, which business hit it. */
export interface ErrorContext {
  /** The commit the server runs (buildInfo().commit), or null when unknown. */
  release?: string | null;
  /** The authenticated business the failing request belonged to, or null (an unauthenticated request). */
  businessId?: string | null;
}

/**
 * Keep one caught 5xx error. Best-effort: any failure is swallowed (logged once, or latched off if the table/RPC
 * is not there yet). Never awaited by the request — call it as `void recordError(...)`.
 *
 * Two steps: record_error_event (211) upserts+increments the fault row; then record_error_context (213) enriches it
 * with the running release and the affected business. The second runs ONLY if the first stored the row, so a fault
 * storm (DB down) is still one failed call per request, and an older cloud without migration 213 simply skips it.
 */
export async function recordError(input: ErrorInput, ctx: ErrorContext = {}, now = Date.now()): Promise<void> {
  if (unavailable) return;
  try {
    const f = buildErrorFields(input);
    const at = new Date(now).toISOString();
    const { error } = await supabase.rpc('record_error_event', {
      p_fingerprint: f.fingerprint,
      p_message: f.message,
      p_stack: f.stack,
      p_path: f.path,
      p_method: f.method,
      p_status: f.status,
      p_at: at,
    });
    if (error) {
      if (isMissing(error.message)) unavailable = true;   // migration 211 not applied yet — quietly stop
      else console.error('[errors] record failed:', error.message);
      return;   // the row isn't there to enrich
    }
    // 213: enrich with release + affected business. Best-effort and independent — a cloud without 213 (or an unknown
    // release and no business) simply has nothing to add. Never latches `unavailable` (211 is what the panel needs).
    if (ctx.release || ctx.businessId) {
      const { error: ctxErr } = await supabase.rpc('record_error_context', {
        p_fingerprint: f.fingerprint,
        p_release: ctx.release ?? null,
        p_business_id: ctx.businessId ?? null,
        p_at: at,
      });
      if (ctxErr && !isMissing(ctxErr.message)) console.error('[errors] context failed:', ctxErr.message);
    }
  } catch (e) {
    console.error('[errors] record failed:', (e as Error).message);
  }
}

/** Drop errors not seen in `days`. Indexed on last_seen; never throws. */
export async function pruneErrors(days = ERROR_RETAIN_DAYS, now = Date.now()): Promise<void> {
  if (unavailable) return;
  try {
    const cutoff = new Date(now - days * 86_400_000).toISOString();
    const { error } = await supabase.from('error_events').delete().lt('last_seen', cutoff);
    if (error && !isMissing(error.message)) console.error('[errors] prune failed:', error.message);
  } catch (e) {
    console.error('[errors] prune failed:', (e as Error).message);
  }
}

export interface ErrorEventRow {
  fingerprint: string;
  first_seen: string;
  last_seen: string;
  count: number;
  message: string;
  stack: string | null;
  path: string | null;
  method: string | null;
  status: number | null;
  first_release: string | null;   // 213: the commit the fault was first seen on
  last_release: string | null;    // 213: the commit at the most recent occurrence
  business_ids: string[];         // 213: the affected businesses (capped, deduped)
}

const COLS = 'fingerprint, first_seen, last_seen, count, message, stack, path, method, status, first_release, last_release, business_ids';

/** The most-recently-seen faults first. Throws on a real DB error so the route can answer 503. */
export async function readErrors(opts: { limit?: number } = {}): Promise<ErrorEventRow[]> {
  const limit = Math.min(Math.max(opts.limit ?? 100, 1), 500);
  const { data, error } = await supabase
    .from('error_events')
    .select(COLS)
    .order('last_seen', { ascending: false })
    .limit(limit);
  if (error) throw error;
  // business_ids is jsonb; normalise a null/absent column (a cloud before 213) to [] so the reader never sees null.
  return (data ?? []).map((r: any) => ({ ...r, business_ids: Array.isArray(r.business_ids) ? r.business_ids : [] })) as ErrorEventRow[];
}
