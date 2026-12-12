/**
 * errorEventsCore.ts — in-house error details (docs/SCOPE-OBSERVABILITY.md), the PURE part.
 *
 * The server already counts 5xx responses for the burst alert (watchdogCounters.recordServerError) and keeps the
 * five newest paths in memory — enough to say "something is failing", not enough to say WHAT. This turns one caught
 * error into the fields we keep durably (public.error_events, migration 211): a stable FINGERPRINT so the same fault
 * collapses to one row that counts up (one failing route cannot flood the table), plus a sample message, a truncated
 * stack, the path, the method and the status.
 *
 * PRIVACY (the reason this is in-house, not a third-party error service): only the message, stack, path, method and
 * status are ever kept — never a request body, header, token, cookie or query string. The path is taken without its
 * query. The stack is truncated. No I/O here: the offline test drives these functions directly.
 */

export interface ErrorInput {
  message: string;
  stack?: string | null;
  /** The request path. Any query string is dropped here, so a token in `?t=…` is never stored. */
  path?: string | null;
  method?: string | null;
  status?: number | null;
}

export interface ErrorFields {
  fingerprint: string;
  message: string;
  /** The normalized message — volatile ids/numbers folded out — kept for the fingerprint and shown as a subtitle. */
  normalized: string;
  stack: string | null;
  path: string | null;
  method: string | null;
  status: number | null;
}

const MESSAGE_MAX = 500;
const STACK_MAX = 4000;

/** Fold the volatile parts of a message (ids, numbers, hex, quoted values) to placeholders so "order 123 failed"
 *  and "order 456 failed" are ONE fingerprint. Whitespace is collapsed and the result trimmed. */
export function normalizeMessage(message: string): string {
  return String(message ?? '')
    .replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, '<uuid>')   // uuids
    .replace(/\b0x[0-9a-f]+\b/gi, '<hex>')
    .replace(/\b[0-9a-f]{12,}\b/gi, '<hex>')                                                // long hex ids / hashes
    .replace(/"[^"]*"|'[^']*'/g, '<str>')                                                   // quoted values
    .replace(/\b\d[\d.,]*\b/g, '<n>')                                                       // numbers
    .replace(/\s+/g, ' ')
    .trim();
}

/** Drop a path's query (no tokens, no PII) and fold id-like segments, so /api/orders/<uuid> and /api/orders/42 share
 *  a fingerprint with every other order id. */
export function normalizePath(path: string | null | undefined): string | null {
  if (!path) return null;
  const clean = String(path).split('?')[0].split('#')[0];
  if (!clean) return null;
  return clean
    .split('/')
    .map((seg) => {
      if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(seg)) return ':id';
      if (/^\d+$/.test(seg)) return ':id';
      if (/^[0-9a-f]{12,}$/i.test(seg)) return ':id';
      return seg;
    })
    .join('/') || '/';
}

/** A small, stable, dependency-free hash (FNV-1a, 32-bit) as 8 hex chars — a dedup key, not a cryptographic digest. */
export function hash(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

/** Everything about an error we keep, derived purely from the input — the same input always yields the same row. */
export function buildErrorFields(input: ErrorInput): ErrorFields {
  const message = String(input.message ?? '').slice(0, MESSAGE_MAX);
  const normalized = normalizeMessage(message);
  const path = normalizePath(input.path);
  const method = input.method ? String(input.method).toUpperCase().slice(0, 10) : null;
  const status = typeof input.status === 'number' && Number.isFinite(input.status) ? Math.trunc(input.status) : null;
  const stack = input.stack ? String(input.stack).slice(0, STACK_MAX) : null;
  const fingerprint = hash([method ?? '', path ?? '', status ?? '', normalized].join('|'));
  return { fingerprint, message, normalized, stack, path, method, status };
}
