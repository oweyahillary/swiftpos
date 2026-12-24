/**
 * A506: the error the web POS / manager portal shows for a refused cloud call (posApi).
 *
 * The cloud's own words are kept (`error`), with its `code` and the HTTP `status` carried on the Error so a screen can
 * tell a refusal apart (SELF_APPROVAL, PIN_LOCKED, OWNER_ONLY …). A permission refusal from requirePermission answers
 * `{ error: 'Forbidden', detail: 'Missing permission: menu.costs' }` — the person saw the bare word "Forbidden"; they
 * now read that they lack a permission, and which.
 *
 * Multilingual phase 5: the message is said in the language of the screen showing (the speaker the app hands in —
 * lib/api.ts gives @zaptill/ui/serverErrors sayError); `english` keeps the words as they came. Without a speaker (a
 * test, a page not translated) the message is the English.
 */
export type PosError = Error & { code?: string; status?: number; detail?: string; english?: string };

type Speaker = (english: string, code?: string | null) => string;
let speak: Speaker = (english) => english;

/** The app's one speaker for the cloud's refusals (lib/api.ts, at start). */
export function speakErrorsWith(speaker: Speaker): void { speak = speaker; }

/** Words for a person, in the screen's language (the cloud's refusal, or the screens' own: "Could not reach the cloud …"). */
export function sayRefusal(english: string, code?: string | null): string {
  try { return speak(english, code); } catch { return english; }
}

export function posError(json: unknown, status: number): PosError {
  const body = (json && typeof json === 'object' ? json : {}) as { error?: unknown; code?: unknown; detail?: unknown };
  const error = typeof body.error === 'string' && body.error ? body.error : `Request failed: ${status}`;
  const detail = typeof body.detail === 'string' ? body.detail : undefined;
  const missing = detail?.match(/^Missing permission: (.+)$/)?.[1];
  const message = error === 'Forbidden'
    ? (missing ? `You don't have permission to do this (${missing}). Ask the owner.` : detail || 'You don\'t have permission to do this.')
    : error;
  const code = typeof body.code === 'string' ? body.code : undefined;
  const err = new Error(sayRefusal(message, code)) as PosError;
  err.english = message;
  if (code) err.code = code;
  err.status = status;
  if (detail) err.detail = detail;
  return err;
}
