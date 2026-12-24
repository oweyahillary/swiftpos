/**
 * accountEmails.ts — the emails about a person's own sign-in, in their language (multilingual phase 5 part A): the
 * password reset code (lib/passwordReset.ts) and the sign-in code (lib/loginOtp.ts). Pure, so a test reads exactly what
 * is sent. English reads exactly as before; Arabic lays out right to left. The words: server.notices.account.
 */
import { NOTICE_ACCOUNT_WORDS } from '@zaptill/core/words/server/notices/account';
import { wordsIn, emailSides, escText, sayHtml } from './noticeWords';

/** "Hi Amina," / "Hi," — the name as typed, without markup. */
export function greeting(name: string | null | undefined, lang = 'en'): string {
  const w = wordsIn(NOTICE_ACCOUNT_WORDS, lang);
  const clean = name ? String(name).replace(/[<>&]/g, '') : '';
  return clean ? escText(w('hiName', { name: clean })) : escText(w('hi'));
}

/** The code email: 'reset' (a password reset) or 'code' (a sign-in code). */
export function accountCodeEmail(kind: 'reset' | 'code', code: string, name: string | null | undefined, minutes: number, lang = 'en'): { subject: string; html: string } {
  const w = wordsIn(NOTICE_ACCOUNT_WORDS, lang);
  const sd = emailSides(lang);
  const html = `<div${sd.attrs} style="font-family:system-ui,sans-serif;font-size:15px;color:#0f172a">
  <p>${greeting(name, lang)}</p>
  <p>${escText(w(kind === 'reset' ? 'resetAsked' : 'codeIs'))}</p>
  <p dir="ltr" style="font-size:30px;font-weight:700;letter-spacing:6px;margin:12px 0">${code}</p>
  <p>${sayHtml(w, kind === 'reset' ? 'resetWorks' : 'codeWorks', { minutes })}</p>
</div>`;
  return { subject: w(kind === 'reset' ? 'resetSubject' : 'codeSubject', { code }), html: lang === 'en' ? html.replace(' dir="ltr"', '') : html };
}
