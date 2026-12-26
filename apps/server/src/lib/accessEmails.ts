/**
 * accessEmails.ts — the emails about who may sign in to a client's business, in the recipient's language (multilingual
 * phase 5 follow-up): the invitation to a partner given web dashboard access (routes/staff.ts, A550) and the notice to the
 * OLD address when ZapTill support changes the owner's sign-in email (routes/admin.ts, A495). Pure, so a test reads exactly
 * what is sent. English reads as before; Arabic lays out right to left, the address and the email left to right inside it.
 * The words: server.notices.access.
 */
import { NOTICE_ACCESS_WORDS } from '@zaptill/core/words/server/notices/access';
import { wordsIn, emailSides, esc, escText, sayHtml } from './noticeWords';

/** The sign-in page's button, named as the page shows it — the sign-in page stays English in every language. */
export const FORGOT_PASSWORD_BUTTON = 'Forgot password?';

/** A value that must read left to right inside another language's sentence (an address, an email) — English: as before. */
const ltr = (lang: string, html: string) => (lang === 'en' ? html : `<span dir="ltr">${html}</span>`);

/**
 * The partner's invitation: where to sign in and how to set a password (the A402 emailed code — no link that could be
 * forwarded). The email address goes in the fragment (#), never the query: a fragment is not sent to servers, so it stays
 * out of web logs.
 */
export function partnerInviteEmail(o: { to: string; name: string | null; businessName: string | null; address: string; lang?: string }): { subject: string; html: string } {
  const lang = o.lang ?? 'en';
  const w = wordsIn(NOTICE_ACCESS_WORDS, lang);
  const sd = emailSides(lang);
  const business = o.businessName || w('yourBusiness');
  const setUp = `${o.address}/login#set_password=1&email=${encodeURIComponent(o.to)}`;
  const link = ltr(lang, `<a href="${esc(setUp)}">${esc(o.address)}</a>`);
  const html = `<div${sd.attrs} style="font-family:system-ui,sans-serif;font-size:15px;color:#0f172a">
  <p>${o.name ? sayHtml(w, 'hiName', { name: o.name }) : escText(w('hi'))}</p>
  <p>${sayHtml(w, 'inviteGiven', { business: { html: `<b>${esc(business)}</b>` } })}</p>
  <p>${sayHtml(w, 'inviteStep1', { address: { html: link }, button: { html: `<b>${escText(FORGOT_PASSWORD_BUTTON)}</b>` } })}<br>
     ${escText(w('inviteStep2'))}<br>
     ${escText(w('inviteStep3'))}</p>
  <p>${escText(w('inviteOtp'))}</p>
  <p>${escText(w('inviteIgnore'))}</p>
</div>`;
  return { subject: w('inviteSubject', { business }), html };
}

/** What ZapTill has always stripped from a name or address put into this notice (A495). */
const strip = (v: unknown) => String(v ?? '').replace(/[<>&"]/g, '');

/** To the OLD address when ZapTill support changes the owner's sign-in email: a takeover by email change is never silent. */
export function ownerEmailChangedEmail(o: { businessName: string | null; newEmail: string; lang?: string }): { subject: string; html: string } {
  const lang = o.lang ?? 'en';
  const w = wordsIn(NOTICE_ACCESS_WORDS, lang);
  const sd = emailSides(lang);
  const html = `<div${sd.attrs} style="font-family:system-ui,sans-serif;font-size:15px;color:#0f172a">
  <p>${escText(w('hi'))}</p>
  <p>${sayHtml(w, 'emailChangedBody', { business: { html: `<b>${strip(o.businessName)}</b>` }, email: { html: ltr(lang, `<b>${strip(o.newEmail)}</b>`) } })}</p>
  <p>${escText(w('emailChangedCall'))}</p></div>`;
  return { subject: w('emailChangedSubject'), html };
}
