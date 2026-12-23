// The public price list, decided by the owner on 2026-12-23. Per branch, per day (a month = 30 days):
//   Online      KES 150 a day (KES 4,500 a month)
//   Themes      KES 150 a day (KES 4,500 a month)
//   Analytics   KES 150 a day (KES 4,500 a month)
//   Attendance  KES 100 a day (KES 3,000 a month)
//   All 4       KES 400 a day (KES 12,000 a month) — saves KES 150 a day against KES 550 bought one by one ("stick to save")
// Every price on the site is read from here, so changing a number is a one-line edit. Quoted by the day so they read
// as small, everyday amounts, and BILLED MONTHLY. The setup (points of sale, install, products, training) stays a
// tailored quote: it varies by place, so it is not listed.

export const DAYS_IN_MONTH = 30;

export type Plan = {
  id: 'online' | 'themes' | 'analytics' | 'attendance';
  name: string;
  perDay: number;
  /** A one-line promise, in an owner's words. */
  line: string;
  /** What the branch gets. */
  gets: string[];
  /** Needs Online first (it runs in the cloud). */
  needsOnline: boolean;
  /** The colour family it wears on the site. */
  tone: 'teal' | 'violet' | 'sun' | 'coral';
};

export const PLANS: Plan[] = [
  {
    id: 'online',
    name: 'Online',
    perDay: 150,
    line: 'Your business on your phone, wherever you are.',
    gets: [
      'The web dashboard for every branch, on your phone',
      'Sales, stock and every drawer backed up in the cloud',
      'The daily summary by email before you sleep',
      'Stock, offers, product photos and variants',
      'Manage your points of sale from anywhere',
    ],
    needsOnline: false,
    tone: 'teal',
  },
  {
    id: 'themes',
    name: 'Themes',
    perDay: 150,
    line: 'Your brand on every screen and every receipt.',
    gets: [
      'Your logo and brand colours on the point of sale',
      'The same look on the web point of sale and dashboard',
      'Your logo and offers on the customer screen',
      'Set per branch, so each one can wear its own look',
    ],
    needsOnline: true,
    tone: 'violet',
  },
  {
    id: 'analytics',
    name: 'Analytics',
    perDay: 150,
    line: 'It reads your sales and tells you what to do next.',
    gets: [
      'What to order before the weekend, and how much',
      'What is about to run out, before it does',
      'What sells together, and what barely moves',
      'Whose voids and discounts are worth a look',
      'Money owed to you for too long, by name',
    ],
    needsOnline: true,
    tone: 'sun',
  },
  {
    id: 'attendance',
    name: 'Attendance',
    perDay: 100,
    line: 'Who came, when, and for how long. No paper register.',
    gets: [
      'Clock-in on a fingerprint device at the branch',
      'Every member of staff, cooks and guards included',
      'Hours worked by week or month, as clear charts',
      'Unlimited staff: one price for the branch',
    ],
    needsOnline: true,
    tone: 'coral',
  },
];

export const perMonth = (perDay: number) => perDay * DAYS_IN_MONTH;
export const kes = (n: number) => `KES ${n.toLocaleString('en-KE')}`;
export const ONLINE = PLANS[0];

/** The four bought one by one, per day: what the bundle is measured against. */
export const allSeparately = PLANS.reduce((s, p) => s + p.perDay, 0);

/** All four for one branch, for less than adding them up. */
export const BUNDLE = {
  name: 'All 4, one branch',
  perDay: 400,
  line: 'Online, Themes, Analytics and Attendance together.',
};
