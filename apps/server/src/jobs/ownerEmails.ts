/**
 * ownerEmails.ts — A476: the HTML (and subject lines) of the owner's extra emails and of the daily email's new
 * sections. Pure: every function takes plain data and returns a string, so a test reads exactly what is sent.
 *
 * Every name a person typed (business, branch, till, cashier, product, reason, description) goes through esc() —
 * an email client renders HTML, and a till named "<img src=x onerror=…>" must arrive as text. Subject lines are plain
 * text: subjectSafe() drops line breaks (a header cannot be split) and caps the length.
 *
 * The look is the daily email's (dark card, green section headers) so the owner reads one family of emails.
 *
 * Multilingual phase 5 (part A): every builder takes the recipient's language (`lang`, default English — the email exactly
 * as before). The words are the lists in @zaptill/core/words/server/notices (alerts, email), said by lib/noticeWords.ts;
 * an Arabic email is laid out right to left (dir="rtl" on the page, the columns' alignment mirrored, figures kept left to
 * right). The callers send one email per language (lib/noticeLanguage.ts sendInLanguages).
 */
import { NOTICE_ALERT_WORDS } from '@zaptill/core/words/server/notices/alerts';
import { NOTICE_EMAIL_WORDS } from '@zaptill/core/words/server/notices/email';
import { esc, escText, sayHtml, emailSides, wordsIn, noticeDate, type EmailSides } from '../lib/noticeWords';

export { esc };

export const subjectSafe = (s: string): string => String(s ?? '').replace(/[\r\n\t]+/g, ' ').replace(/\s{2,}/g, ' ').trim().slice(0, 180);

export const money = (n: number): string => Number(n || 0).toLocaleString('en-KE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const whole = (n: number): string => Math.round(Number(n || 0)).toLocaleString('en-KE');

const alertWords = (lang: string) => wordsIn(NOTICE_ALERT_WORDS, lang);
const emailWords = (lang: string) => wordsIn(NOTICE_EMAIL_WORDS, lang);

/** In a right-to-left email, a figure or a code keeps its own order ("+1,250.00", "KES 3,500.00"). Nothing in English. */
export const ltr = (s: EmailSides): string => (s.dir === 'rtl' ? ' dir="ltr"' : '');

/** "14 Oct 21:05" in East Africa Time (UTC+3, no daylight saving). '—' for nothing. Another language: its own month name. */
export function eatLabel(iso: string | null | undefined, lang = 'en'): string {
  const t = iso ? Date.parse(iso) : NaN;
  if (!Number.isFinite(t)) return '—';
  if (lang !== 'en') return noticeDate(lang, new Date(t), 'stamp');
  const d = new Date(t + 3 * 3_600_000);
  const mon = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][d.getUTCMonth()];
  return `${d.getUTCDate()} ${mon} ${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`;
}

/** "5 h", "1 d 3 h" */
export function hoursLabel(h: number | null | undefined, lang = 'en'): string {
  const w = emailWords(lang);
  if (h === null || h === undefined || !Number.isFinite(h)) return w('longTime');
  const H = Math.max(1, Math.floor(h));
  if (H < 24) return w('hours', { hours: H });
  return H % 24 ? w('daysHours', { days: Math.floor(H / 24), hours: H % 24 }) : w('days', { days: Math.floor(H / 24) });
}

const DASH = () => process.env.DASHBOARD_URL ?? 'https://app.zaptill.co.ke';

// ── building blocks in the daily email's look ────────────────────────────────

const TH = 'padding:10px 0;font-size:11px;color:#4b5563;';
const TD = 'padding:10px 0;font-size:13px;';

type Align = 'left' | 'center' | 'right';
/** A column's alignment on this email's sides: "left" is where a line starts — the right, in Arabic. */
const side = (a: Align, s: EmailSides): string => (a === 'center' ? 'center' : a === 'left' ? s.start : s.end);

/** A section's green heading (plain words; escaped here). */
export function sectionHeader(title: string): string {
  return `
    <tr><td style="padding:28px 0 12px;">
      <p style="margin:0;font-size:13px;font-weight:600;color:#22c55e;text-transform:uppercase;letter-spacing:0.08em;">${esc(title)}</p>
    </td></tr>`;
}

function card(inner: string): string {
  return `
  <tr><td style="background:#111;border:1px solid #1a1a1a;border-radius:12px;padding:4px 20px;">
    <table width="100%" cellpadding="0" cellspacing="0">${inner}</table>
  </td></tr>`;
}

function table(headers: { label: string; align?: Align }[], rows: string[][], s: EmailSides, aligns?: Align[]): string {
  const head = `<tr style="border-bottom:1px solid #222;">${headers.map((h) => `<td style="${TH}text-align:${side(h.align ?? 'left', s)};">${esc(h.label)}</td>`).join('')}</tr>`;
  const body = rows.map((r) => `<tr style="border-bottom:1px solid #1a1a1a;">${r.map((c, i) =>
    `<td style="${TD}color:${i === 0 ? '#fff' : '#9ca3af'};text-align:${side((aligns ?? [])[i] ?? headers[i]?.align ?? 'left', s)};padding-${s.end}:6px;">${c}</td>`).join('')}</tr>`).join('');
  return head + body;
}

/** A line of text inside a card: `html` is already HTML (words through escText / sayHtml). */
const note = (html: string, color = '#6b7280'): string =>
  `<tr><td colspan="9" style="padding:16px 0;font-size:13px;color:${color};">${html}</td></tr>`;

/**
 * The whole email around some sections, in the daily email's look. `lang`: the recipient's — the frame's words and the
 * page's direction. `footer`: in place of the scheduler line (the invoice, the receipt).
 */
export function emailShell(opts: {
  businessName: string; kind: string; banner: string; bannerSub?: string; body: string; cta?: { href: string; label: string };
  footer?: string; lang?: string;
}): string {
  const lang = opts.lang ?? 'en';
  const s = emailSides(lang);
  const w = emailWords(lang);
  const cta = opts.cta ?? { href: `${DASH()}/dashboard/reports`, label: w('openZapTill') };
  const footer = opts.footer ?? w('footer', { business: opts.businessName });
  return `
<!DOCTYPE html>
<html${s.attrs}>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1.0">
</head>
<body style="margin:0;padding:0;background:#0a0a0a;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;"${s.attrs}>
<table width="100%" cellpadding="0" cellspacing="0" style="background:#0a0a0a;padding:40px 20px;">
<tr><td align="center">
<table width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;"${s.attrs}>
  <tr><td style="padding-bottom:24px;">
    <p style="margin:0;font-size:22px;font-weight:700;color:#22c55e;">ZapTill</p>
    <p style="margin:4px 0 0;font-size:12px;color:#6b7280;">${esc(opts.businessName)} · ${esc(opts.kind)}</p>
  </td></tr>
  <tr><td style="background:#111;border:1px solid #1a1a1a;border-radius:12px;padding:20px 24px;">
    <p style="margin:0;font-size:16px;font-weight:600;color:#fff;">${esc(opts.banner)}</p>
    ${opts.bannerSub ? `<p style="margin:4px 0 0;font-size:13px;color:#6b7280;">${esc(opts.bannerSub)}</p>` : ''}
  </td></tr>
  ${opts.body}
  <tr><td style="padding-top:28px;text-align:center;">
    <a href="${esc(cta.href)}" style="display:inline-block;background:#22c55e;color:#000;font-weight:700;font-size:14px;padding:14px 32px;border-radius:8px;text-decoration:none;">${esc(cta.label)}</a>
  </td></tr>
  <tr><td style="padding-top:32px;text-align:center;">
    <p style="margin:0;font-size:11px;color:#374151;">${esc(footer)}</p>
  </td></tr>
</table>
</td></tr>
</table>
</body>
</html>`;
}

// ── open / unconfirmed tills ─────────────────────────────────────────────────

export interface OpenTillLine {
  branch: string;
  till: string;
  cashier: string;
  openedAt: string;
  state: 'open' | 'awaiting_confirm';
  older: boolean;
  expectedCash: number | null;
}

function openTillRows(lines: OpenTillLine[], currency: string, withBranch: boolean, lang: string): string[][] {
  const w = alertWords(lang);
  const s = emailSides(lang);
  return lines.map((l) => {
    const status = l.state === 'open'
      ? (l.older ? `<span style="color:#f97316;font-weight:600;">${sayHtml(w, 'openSince', { at: eatLabel(l.openedAt, lang) })}</span>` : escText(w('open')))
      : `<span style="color:#f59e0b;">${escText(w('closedNotConfirmed'))}</span>`;
    const row = [
      esc(l.till),
      esc(l.cashier),
      esc(eatLabel(l.openedAt, lang)),
      status,
      l.expectedCash === null ? '—' : s.dir === 'rtl' ? `<span dir="ltr">${esc(currency)} ${money(l.expectedCash)}</span>` : `${esc(currency)} ${money(l.expectedCash)}`,
    ];
    return withBranch ? [esc(l.branch), ...row] : row;
  });
}

const openHeaders = (lang: string) => {
  const w = alertWords(lang);
  return [{ label: w('headPos') }, { label: w('headCashier') }, { label: w('headOpened') }, { label: w('headStatus') }, { label: w('headExpectedCash'), align: 'right' as const }];
};

/** The daily email's "Tills not closed or confirmed" section — or the ✓ line when every till is done. */
export function openTillsSection(lines: OpenTillLine[], currency: string, lang = 'en'): string {
  const w = alertWords(lang);
  if (!lines.length) {
    return sectionHeader(w('sectionPos')) + card(note(escText(w('allClosed')), '#22c55e'));
  }
  // grouped by branch: a branch heading row, then its tills
  const byBranch = new Map<string, OpenTillLine[]>();
  for (const l of lines) byBranch.set(l.branch, [...(byBranch.get(l.branch) ?? []), l]);
  let inner = '';
  for (const [branch, list] of byBranch) {
    inner += `<tr><td colspan="5" style="padding:14px 0 4px;font-size:12px;font-weight:600;color:#e5e7eb;">${sayHtml(w, 'branchNotDone', { branch, count: list.length })}</td></tr>`;
    inner += table(openHeaders(lang), openTillRows(list, currency, false, lang), emailSides(lang));
  }
  return sectionHeader(w('notClosedTitle', { count: lines.length })) + card(inner);
}

export interface BranchTillsEmail { subject: string; html: string }

/** The branch managers' email (always sent when a branch has a till not closed / not confirmed). */
export function branchOpenTillsEmail(opts: {
  businessName: string; branchName: string; slot: 'evening' | 'morning'; lines: OpenTillLine[]; currency: string; lang?: string;
}): BranchTillsEmail {
  const lang = opts.lang ?? 'en';
  const w = alertWords(lang);
  const pos = w('posCount', { count: opts.lines.length });
  const subject = opts.slot === 'morning'
    ? w('branchSubjectMorning', { pos, branch: opts.branchName })
    : w('branchSubjectEvening', { pos, branch: opts.branchName });
  const body = sectionHeader(opts.slot === 'morning' ? w('stillOpenSection') : w('toCloseSection'))
    + card(table(openHeaders(lang), openTillRows(opts.lines, opts.currency, false, lang), emailSides(lang)));
  const html = emailShell({
    businessName: opts.businessName,
    kind: w('kindBranchPos', { branch: opts.branchName }),
    banner: w('branchBanner', { branch: opts.branchName, pos }),
    bannerSub: opts.slot === 'morning' ? w('branchSubMorning') : w('branchSubEvening'),
    body,
    cta: { href: `${DASH()}/manager`, label: w('openManagerView') },
    lang,
  });
  return { subject: subjectSafe(subject), html };
}

// ── the daily email's other new sections ─────────────────────────────────────

export interface VarianceLine { branch: string; till: string; cashier: string; expected: number | null; counted: number | null; difference: number; reason: string | null }

export function variancesSection(lines: VarianceLine[], currency: string, lang = 'en'): string {
  if (!lines.length) return '';
  const w = alertWords(lang);
  const s = emailSides(lang);
  const rows = lines.map((v) => [
    `${esc(v.cashier)}<br><span style="font-size:11px;color:#6b7280;">${esc(v.branch)} · ${esc(v.till)}</span>`,
    v.expected === null ? '—' : money(v.expected),
    v.counted === null ? '—' : money(v.counted),
    `<span style="color:${v.difference < 0 ? '#ef4444' : '#f59e0b'};font-weight:600;"${ltr(s)}>${v.difference > 0 ? '+' : ''}${money(v.difference)}</span>`
      + (v.reason ? `<br><span style="font-size:11px;color:#6b7280;">${esc(v.reason)}</span>` : ''),
  ]);
  return sectionHeader(w('variancesTitle', { currency })) + card(table(
    [{ label: w('headShift') }, { label: w('headExpected'), align: 'right' }, { label: w('headCounted'), align: 'right' }, { label: w('headDifference'), align: 'right' }], rows, s));
}

export interface ReversalLine { kind: 'void' | 'refund'; orderNumber: string; branch: string; cashier: string; amount: number; reason: string | null; at: string | null }

const reversalLabel = (r: { kind: 'void' | 'refund'; orderNumber: string }, lang: string): string =>
  sayHtml(alertWords(lang), r.kind === 'void' ? 'voidOrder' : 'refundOrder', { number: r.orderNumber });

export function voidsRefundsSection(lines: ReversalLine[], totals: { voids: number; voidValue: number; refunds: number; refundValue: number }, currency: string, lang = 'en'): string {
  if (!lines.length && !totals.voids && !totals.refunds) return '';
  const w = alertWords(lang);
  const rows = lines.map((r) => [
    `${reversalLabel(r, lang)}<br><span style="font-size:11px;color:#6b7280;">${esc(r.branch)} · ${esc(eatLabel(r.at, lang))}</span>`,
    esc(r.cashier),
    esc(r.reason ?? '—'),
    `<span style="color:#f97316;font-weight:600;">${money(r.amount)}</span>`,
  ]);
  const sum = `<tr><td colspan="4" style="padding:12px 0 6px;font-size:13px;color:#e5e7eb;">${escText(w('voidsCount', { count: totals.voids }))} · ${esc(currency)} ${money(totals.voidValue)}
    &nbsp;&nbsp;|&nbsp;&nbsp; ${escText(w('refundsCount', { count: totals.refunds }))} · ${esc(currency)} ${money(totals.refundValue)}</td></tr>`;
  return sectionHeader(w('voidsRefundsTitle')) + card(sum + (rows.length ? table(
    [{ label: w('headOrder') }, { label: w('headBy') }, { label: w('headReason') }, { label: w('headAmount'), align: 'right' }], rows, emailSides(lang)) : ''));
}

export interface SyncLine { branch: string; till: string; lastSyncAt: string | null; hours: number | null; refused: boolean }

export function notSyncingSection(lines: SyncLine[], lang = 'en'): string {
  if (!lines.length) return '';
  const w = alertWords(lang);
  const rows = lines.map((s) => [
    esc(s.till),
    esc(s.branch),
    s.refused ? `<span style="color:#ef4444;font-weight:600;">${escText(w('signedOutRejoin'))}</span>`
      : `<span style="color:#f97316;">${sayHtml(w, 'notSyncedFor', { time: hoursLabel(s.hours, lang) })}</span>`,
    esc(eatLabel(s.lastSyncAt, lang)),
  ]);
  return sectionHeader(w('notSyncingTitle', { count: lines.length })) + card(table(
    [{ label: w('headPos') }, { label: w('headBranch') }, { label: w('headState') }, { label: w('headLastSync'), align: 'right' }], rows, emailSides(lang)));
}

export interface ExpenseLine { branch: string; description: string; category: string; method: string; amount: number }

export function expensesSection(lines: ExpenseLine[], total: number, count: number, currency: string, lang = 'en'): string {
  if (!count) return '';
  const w = alertWords(lang);
  const rows = lines.map((e) => [
    `${esc(e.description)}<br><span style="font-size:11px;color:#6b7280;">${esc(e.branch)} · ${esc(e.category)}</span>`,
    esc(e.method),
    money(e.amount),
  ]);
  const more = count > lines.length ? note(sayHtml(w, 'moreInExpenses', { count: count - lines.length })) : '';
  return sectionHeader(w('expensesTitle', { count, currency, amount: money(total) })) + card(table(
    [{ label: w('headExpense') }, { label: w('headPaidBy'), align: 'center' }, { label: w('headAmount'), align: 'right' }], rows, emailSides(lang), ['left', 'center', 'right']) + more);
}

// ── alerts ───────────────────────────────────────────────────────────────────

export interface AlertEmail { subject: string; html: string }

/** An alert's one card: the POS in bold, its branch, then the lines (already HTML). */
const alertCard = (till: string, branchName: string, lines: string) => card(`<tr><td style="padding:14px 0;font-size:13px;color:#e5e7eb;line-height:1.5;">
    <strong style="color:#fff;">${esc(till)}</strong> · ${esc(branchName)}<br>${lines}</td></tr>`);

export function notSyncingAlertEmail(opts: {
  businessName: string; branchName: string; till: string; kind: 'stale' | 'refused'; hours: number | null; lastSyncAt: string | null; reason?: string | null; lang?: string;
}): AlertEmail {
  const lang = opts.lang ?? 'en';
  const w = alertWords(lang);
  const where = opts.branchName || opts.businessName;
  const time = hoursLabel(opts.hours, lang);
  const subject = opts.kind === 'refused'
    ? w('refusedSubject', { pos: opts.till, where })
    : w('staleSubject', { pos: opts.till, time, where });
  const lines = opts.kind === 'refused'
    ? (opts.reason ? sayHtml(w, 'refusedBodyWhy', { reason: opts.reason }) : escText(w('refusedBody')))
    : sayHtml(w, 'staleBody', { at: eatLabel(opts.lastSyncAt, lang), time });
  const body = sectionHeader(w('posNotSyncing')) + alertCard(opts.till, opts.branchName, lines);
  return {
    subject: subjectSafe(subject),
    html: emailShell({ businessName: opts.businessName, kind: emailWords(lang)('kindAlert'), banner: subjectSafe(subject).replace(/^⚠ /, ''), body,
      cta: { href: `${DASH()}/dashboard/settings/devices/terminals`, label: w('openFleet') }, lang }),
  };
}

/** A477: another computer seems to hold a till's data (an outdated sign-in key, or the key from a machine not on record). */
export function tillSecurityAlertEmail(opts: { businessName: string; branchName: string; till: string; reason: string | null; at: string | null; lang?: string }): AlertEmail {
  const lang = opts.lang ?? 'en';
  const w = alertWords(lang);
  const where = opts.branchName || opts.businessName;
  const subject = w('securitySubject', { pos: opts.till, where });
  const at = eatLabel(opts.at, lang);
  const lines = opts.reason ? sayHtml(w, 'securityBodyWhy', { reason: opts.reason, at }) : sayHtml(w, 'securityBody', { at });
  const body = sectionHeader(w('securitySection')) + alertCard(opts.till, opts.branchName, lines);
  return {
    subject: subjectSafe(subject),
    html: emailShell({ businessName: opts.businessName, kind: emailWords(lang)('kindAlert'), banner: subjectSafe(subject).replace(/^⚠ /, ''), body,
      cta: { href: `${DASH()}/dashboard/settings/devices/terminals`, label: w('openFleet') }, lang }),
  };
}

export interface BigReversalAlertLine extends ReversalLine { approvedBy?: string | null }

export function bigReversalAlertEmail(opts: { businessName: string; currency: string; threshold: number; lines: BigReversalAlertLine[]; lang?: string }): AlertEmail {
  const lang = opts.lang ?? 'en';
  const w = alertWords(lang);
  const n = opts.lines.length;
  const one = opts.lines[0];
  const subject = n === 1
    ? w(one.kind === 'void' ? 'bigVoidSubject' : 'bigRefundSubject', { currency: opts.currency, amount: whole(one.amount), number: one.orderNumber, where: one.branch || opts.businessName })
    : w('bigManySubject', { count: n, business: opts.businessName });
  const rows = opts.lines.map((r) => [
    `${reversalLabel(r, lang)}<br><span style="font-size:11px;color:#6b7280;">${esc(r.branch)} · ${esc(eatLabel(r.at, lang))}</span>`,
    esc(r.cashier) + (r.approvedBy ? `<br><span style="font-size:11px;color:#6b7280;">${sayHtml(w, 'approvedBy', { name: r.approvedBy })}</span>` : ''),
    esc(r.reason ?? '—'),
    `<span style="color:#f97316;font-weight:600;">${money(r.amount)}</span>`,
  ]);
  const body = sectionHeader(w('atOrAbove', { currency: opts.currency, amount: whole(opts.threshold) })) + card(table(
    [{ label: w('headOrder') }, { label: w('headBy') }, { label: w('headReason') }, { label: w('headAmountIn', { currency: opts.currency }), align: 'right' }], rows, emailSides(lang)));
  return {
    subject: subjectSafe(subject),
    html: emailShell({ businessName: opts.businessName, kind: emailWords(lang)('kindAlert'), banner: subjectSafe(subject).replace(/^⚠ /, ''), body,
      cta: { href: `${DASH()}/dashboard/reports`, label: w('openVoidsReport') }, lang }),
  };
}

export function varianceAlertEmail(opts: { businessName: string; currency: string; threshold: number; lines: (VarianceLine & { confirmedBy?: string | null })[]; lang?: string }): AlertEmail {
  const lang = opts.lang ?? 'en';
  const w = alertWords(lang);
  const n = opts.lines.length;
  const one = opts.lines[0];
  const subject = n === 1
    ? w(one.difference < 0 ? 'cashShortSubject' : 'cashOverSubject', { currency: opts.currency, amount: whole(Math.abs(one.difference)), name: one.cashier, where: one.branch || opts.businessName })
    : w('varianceManySubject', { count: n, business: opts.businessName });
  const body = variancesSection(opts.lines, opts.currency, lang)
    + (opts.lines.some((l) => l.confirmedBy)
      ? card(`<tr><td style="padding:10px 0;font-size:12px;color:#6b7280;">${sayHtml(w, 'confirmedBy', { names: [...new Set(opts.lines.map((l) => l.confirmedBy).filter(Boolean))].join(', ') })}</td></tr>`)
      : '');
  return {
    subject: subjectSafe(subject),
    html: emailShell({ businessName: opts.businessName, kind: emailWords(lang)('kindAlert'), banner: subjectSafe(subject).replace(/^⚠ /, ''),
      bannerSub: w('varianceSub', { currency: opts.currency, amount: whole(opts.threshold) }), body, lang }),
  };
}

// ── the weekly summary ───────────────────────────────────────────────────────

export interface WeekFigures {
  sales: number; orders: number; avg: number; voids: number; voidValue: number;
  expenses: number; varianceShifts: number; varianceNet: number;
  topItems: { name: string; qty: number; revenue: number }[];
}

function change(cur: number, prev: number, lang: string): string {
  if (!prev) return cur ? `<span style="color:#6b7280;">${escText(alertWords(lang)('changeNew'))}</span>` : '<span style="color:#6b7280;">—</span>';
  const pct = Math.round(((cur - prev) / Math.abs(prev)) * 100);
  const color = pct > 0 ? '#22c55e' : pct < 0 ? '#ef4444' : '#6b7280';
  return `<span style="color:${color};"${ltr(emailSides(lang))}>${pct > 0 ? '+' : ''}${pct}%</span>`;
}

export function weeklySummaryEmail(opts: {
  businessName: string; currency: string; thisFrom: string; thisTo: string; cur: WeekFigures; prev: WeekFigures; lang?: string;
}): AlertEmail {
  const lang = opts.lang ?? 'en';
  const w = alertWords(lang);
  const s = emailSides(lang);
  const c = opts.currency;
  const { cur, prev } = opts;
  const line = (label: string, a: string, b: string, ch: string) => [esc(label), a, b, ch];
  const rows = [
    line(w('rowSales'), `${esc(c)} ${money(cur.sales)}`, money(prev.sales), change(cur.sales, prev.sales, lang)),
    line(w('rowOrders'), String(cur.orders), String(prev.orders), change(cur.orders, prev.orders, lang)),
    line(w('rowAverage'), money(cur.avg), money(prev.avg), change(cur.avg, prev.avg, lang)),
    line(w('rowVoids'), `${cur.voids} · ${money(cur.voidValue)}`, `${prev.voids} · ${money(prev.voidValue)}`, change(cur.voidValue, prev.voidValue, lang)),
    line(w('rowExpenses'), money(cur.expenses), money(prev.expenses), change(cur.expenses, prev.expenses, lang)),
    line(w('rowCashDifferences'), `${escText(w('shiftsCount', { count: cur.varianceShifts }))} · ${money(cur.varianceNet)}`,
      `${prev.varianceShifts} · ${money(prev.varianceNet)}`, ''),
  ];
  const top = cur.topItems.length
    ? table([{ label: '#' }, { label: w('headItem') }, { label: w('headQty'), align: 'center' }, { label: w('headRevenue'), align: 'right' }],
      cur.topItems.map((p, i) => [String(i + 1), esc(p.name), String(Math.round(p.qty * 100) / 100), money(p.revenue)]), s, ['left', 'left', 'center', 'right'])
    : note(escText(w('noSalesLastWeek')));
  const body = sectionHeader(w('weekAgainstWeek')) + card(table(
    [{ label: '' }, { label: w('headLastWeek'), align: 'right' }, { label: w('headWeekBefore'), align: 'right' }, { label: w('headChange'), align: 'right' }], rows, s))
    + sectionHeader(w('topItemsLastWeek')) + card(top);
  const subject = w('weeklySubject', { business: opts.businessName, from: opts.thisFrom, to: opts.thisTo });
  return {
    subject: subjectSafe(subject),
    html: emailShell({ businessName: opts.businessName, kind: w('kindWeekly'), banner: w('weekOf', { from: opts.thisFrom, to: opts.thisTo }),
      bannerSub: prev.sales
        ? w('weeklySubChange', { currency: c, amount: money(cur.sales), pct: Math.round(((cur.sales - prev.sales) / Math.abs(prev.sales)) * 100) })
        : w('weeklySubNone', { currency: c, amount: money(cur.sales) }),
      body, lang }),
  };
}

// ── A576: loss-prevention alerts in the daily email ──────────────────────────

/**
 * The day's "worth a look" lines (already ranked and capped at 10 by lib/lossAlertRules.ts emailLines), each with its
 * link to the list behind it. Plain words — a warning for investigation, never an accusation. '' when there are none.
 * The lines are the alerts' own sentences (lib/lossAlertRules.ts — multilingual phase 5 part C), shown as they are.
 */
export function lossAlertsSection(lines: Array<{ message: string; link: string | null }>, lang = 'en'): string {
  if (!lines.length) return '';
  const w = alertWords(lang);
  const rows = lines.map((l) => [
    `${esc(l.message)}${l.link ? `<br><a href="${esc(DASH() + l.link)}" style="font-size:11px;color:#22c55e;text-decoration:none;">${escText(w('seeList'))}</a>` : ''}`,
  ]);
  return sectionHeader(w('worthALook')) + card(table([{ label: w('forInvestigation') }], rows, emailSides(lang)))
    + `<tr><td style="padding:8px 0 0;font-size:11px;color:#6b7280;">${escText(w('lossFooter'))}</td></tr>`;
}
