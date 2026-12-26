// The back office's reports area — the screens whose words are moved (multilingual phase 4, tests/i18n-office.test.mjs).
//
// One entry per moved screen file (path from the repo root) → the word lists it reads with useWords (by their export
// name, e.g. 'OFFICE_COMMON_WORDS', 'DAILY_OVERVIEW_WORDS'). The suite then checks, for each:
//   - it reads every list named here (useWords(<NAME>)),
//   - no English is left showing (scripts/i18n/find-screen-text.cjs), except NOT_WORDS below,
//   - a PAGE (pages: true) calls usePageLanguage() — it turns the page right to left in Arabic; a component used inside
//     a page (a tab, a modal) leaves that to its page.
//
// Example:
//   'apps/dashboard/src/pages/OverviewPage.tsx': { sets: ['OFFICE_COMMON_WORDS', 'DAILY_OVERVIEW_WORDS', 'DAILY_WHEN_WORDS'], page: true },
export const SCREENS = {
  'apps/dashboard/src/pages/ReportsPage.tsx': { sets: ['OFFICE_COMMON_WORDS', 'REPORTS_PAGE_WORDS', 'TERMS_WORDS'], page: true },
  'apps/dashboard/src/pages/reports/ReportsPhone.tsx': { sets: ['REPORTS_PHONE_WORDS'] },
  'apps/dashboard/src/pages/reports/MonthlyPackTab.tsx': { sets: ['OFFICE_COMMON_WORDS', 'REPORTS_MONTHLY_WORDS'] },
  'apps/dashboard/src/pages/reports/MpesaStatementTab.tsx': { sets: ['OFFICE_COMMON_WORDS', 'REPORTS_MPESA_WORDS'] },
  'apps/dashboard/src/pages/reports/MpesaUnmatchedTab.tsx': { sets: ['OFFICE_COMMON_WORDS', 'REPORTS_MPESA_WORDS'] },
  'apps/dashboard/src/pages/analytics/AnalyticsPage.tsx': { sets: ['OFFICE_COMMON_WORDS', 'REPORTS_ANALYTICS_WORDS', 'REPORTS_CHARTS_WORDS'], page: true },
  'apps/dashboard/src/pages/analytics/areas.tsx': { sets: ['OFFICE_COMMON_WORDS', 'REPORTS_AREAS_WORDS', 'REPORTS_CHARTS_WORDS'] },
  'apps/dashboard/src/pages/analytics/charts.tsx': { sets: ['OFFICE_COMMON_WORDS', 'REPORTS_CHARTS_WORDS'] },
  'apps/dashboard/src/pages/analytics/together.tsx': { sets: ['REPORTS_AREAS_WORDS'] },
  'apps/dashboard/src/pages/WatchListPage.tsx': { sets: ['OFFICE_COMMON_WORDS', 'REPORTS_WATCH_WORDS'], page: true },
  'apps/dashboard/src/pages/pos/TableTurnoverPage.tsx': { sets: ['OFFICE_COMMON_WORDS', 'REPORTS_TURNOVER_WORDS'], page: true },
  'apps/desktop/src/renderer/components/MonthlyPackTab.tsx': { sets: ['OFFICE_COMMON_WORDS', 'REPORTS_MONTHLY_WORDS'], page: true },
};

/** Shown but not words to translate on this area's screens: brand names, codes, values the code compares or stores. */
export const NOT_WORDS = [
];
