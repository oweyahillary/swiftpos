/**
 * server.notices.email — what every client email shares (multilingual phase 5 part A): the frame around the sections
 * (jobs/ownerEmails.ts emailShell), the times and durations the emails write, a name nobody typed. English here; Arabic
 * and Kiswahili in messages/server/notices.{ar,sw}.ts. The cloud fills these in in each recipient's language
 * (lib/noticeLanguage.ts); words hold no HTML — the builders escape them.
 */
import { defineWords } from '../../define';

export const NOTICE_EMAIL_WORDS = defineWords('server.notices.email', {
  openZapTill: 'Open ZapTill →',
  footer: 'Sent by ZapTill · {business} · Choose which emails you get in Settings › Report Scheduler.',
  footerInvoice: 'Sent by ZapTill · {business} · This is your ZapTill cloud invoice.',
  footerReceipt: 'Sent by ZapTill · {business} · This is your ZapTill cloud receipt.',
  kindAlert: 'Alert',
  /** "5 h", "1 d 3 h" (ownerEmails.ts hoursLabel). */
  hours: '{hours} h',
  days: '{days} d',
  daysHours: '{days} d {hours} h',
  longTime: 'a long time',
  unknown: 'Unknown',
});
