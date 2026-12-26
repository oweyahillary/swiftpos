// The back office's people area — the screens whose words are moved (multilingual phase 4, tests/i18n-office.test.mjs).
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
  'apps/dashboard/src/pages/ApprovalsPage.tsx': { sets: ['OFFICE_COMMON_WORDS', 'PEOPLE_APPROVALS_WORDS'], page: true },
  'apps/dashboard/src/pages/customers/CreditAccountsPage.tsx': { sets: ['OFFICE_COMMON_WORDS', 'PEOPLE_CREDIT_WORDS'], page: true },
  'apps/dashboard/src/pages/crm/CustomersPage.tsx': { sets: ['OFFICE_COMMON_WORDS', 'PEOPLE_CUSTOMERS_WORDS', 'PEOPLE_CREDIT_WORDS'], page: true },
  'apps/dashboard/src/components/CreditSalesToConfirm.tsx': { sets: ['OFFICE_COMMON_WORDS', 'PEOPLE_CREDIT_WORDS'] },
  'apps/dashboard/src/components/CreditBranchPanels.tsx': { sets: ['OFFICE_COMMON_WORDS', 'PEOPLE_CREDIT_WORDS'] },
  'apps/dashboard/src/components/GiveCreditPicker.tsx': { sets: ['OFFICE_COMMON_WORDS', 'PEOPLE_CREDIT_WORDS'] },
  'apps/dashboard/src/components/CreditLimitEditor.tsx': { sets: ['OFFICE_COMMON_WORDS', 'PEOPLE_CREDIT_WORDS'] },
  'apps/dashboard/src/components/CreditHistoryPanel.tsx': { sets: ['PEOPLE_CREDIT_WORDS'] },
  'apps/desktop/src/renderer/components/CreditSalesTab.tsx': { sets: ['OFFICE_COMMON_WORDS', 'PEOPLE_CREDIT_WORDS'], page: true },
  'apps/dashboard/src/pages/OffersPage.tsx': { sets: ['OFFICE_COMMON_WORDS', 'PEOPLE_OFFERS_WORDS'], page: true },
  'apps/desktop/src/renderer/screens/OffersScreen.tsx': { sets: ['OFFICE_COMMON_WORDS', 'PEOPLE_OFFERS_WORDS'], page: true },
  'apps/dashboard/src/pages/DiscountsPage.tsx': { sets: ['OFFICE_COMMON_WORDS', 'PEOPLE_DISCOUNTS_WORDS'], page: true },
  'apps/dashboard/src/pages/PromotionsPage.tsx': { sets: ['OFFICE_COMMON_WORDS', 'PEOPLE_PROMOTIONS_WORDS', 'TERMS_WORDS'], page: true },
  'apps/dashboard/src/pages/ReservationsPage.tsx': { sets: ['OFFICE_COMMON_WORDS', 'PEOPLE_RESERVATIONS_WORDS'], page: true },
  'apps/dashboard/src/pages/attendance/AttendancePage.tsx': { sets: ['OFFICE_COMMON_WORDS', 'PEOPLE_ATTENDANCE_WORDS', 'DAILY_WHEN_WORDS'], page: true },
  'apps/desktop/src/renderer/pages/AttendanceReportPage.tsx': { sets: ['OFFICE_COMMON_WORDS', 'PEOPLE_ATTENDANCE_WORDS'], page: true },
};

/** Shown but not words to translate on this area's screens: brand names, codes, values the code compares or stores. */
export const NOT_WORDS = [
  // The loyalty tiers' stored names (the cloud's), compared to pick a colour; shown through their words.
  'Bronze', 'Silver', 'Gold',
  // A key name compared in a key handler.
  'Enter',
  // The desktop attendance printout's column (printables stay English).
  '<th class="n">Pay</th>',
];
