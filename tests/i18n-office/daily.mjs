// The back office's daily area — the screens whose words are moved (multilingual phase 4, tests/i18n-office.test.mjs).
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
  'apps/dashboard/src/pages/OverviewPage.tsx': { sets: ['OFFICE_COMMON_WORDS', 'DAILY_OVERVIEW_WORDS', 'DAILY_PARTS_WORDS'], page: true },
  'apps/dashboard/src/pages/overview/OverviewPhone.tsx': { sets: ['DAILY_OVERVIEW_WORDS', 'DAILY_WHEN_WORDS'] },
  'apps/dashboard/src/pages/overview/PeriodPicker.tsx': { sets: ['OFFICE_COMMON_WORDS', 'DAILY_OVERVIEW_WORDS'] },
  'apps/dashboard/src/pages/overview/PumpMonitorPhone.tsx': { sets: ['DAILY_OVERVIEW_WORDS'] },
  'apps/dashboard/src/pages/OrdersPage.tsx': { sets: ['OFFICE_COMMON_WORDS', 'DAILY_ORDERS_WORDS', 'DAILY_PRINTING_WORDS'], page: true },
  'apps/dashboard/src/pages/expenses/ExpensesPage.tsx': { sets: ['OFFICE_COMMON_WORDS', 'DAILY_EXPENSES_WORDS'], page: true },
  'apps/dashboard/src/pages/ShiftReportsPage.tsx': { sets: ['OFFICE_COMMON_WORDS', 'DAILY_SHIFTS_WORDS'], page: true },
  'apps/dashboard/src/pages/OpenShiftsPage.tsx': { sets: ['OFFICE_COMMON_WORDS', 'DAILY_SHIFTS_WORDS', 'DAILY_PRINTING_WORDS'], page: true },
  'apps/dashboard/src/pages/TillsDaysPage.tsx': { sets: ['DAILY_SHIFTS_WORDS'], page: true },
  'apps/dashboard/src/components/ShiftConfirmations.tsx': { sets: ['OFFICE_COMMON_WORDS', 'DAILY_SHIFTS_WORDS'] },
  'apps/dashboard/src/components/CountedCloseModal.tsx': { sets: ['OFFICE_COMMON_WORDS', 'DAILY_SHIFTS_WORDS'] },
  'apps/dashboard/src/components/ExpectedCashBreakdown.tsx': { sets: ['DAILY_SHIFTS_WORDS'] },
  'apps/dashboard/src/components/TillsAndDays.tsx': { sets: ['OFFICE_COMMON_WORDS', 'DAILY_TILLS_WORDS'] },
  'apps/dashboard/src/components/SupplierAccount.tsx': { sets: ['OFFICE_COMMON_WORDS', 'DAILY_SUPPLIER_WORDS'] },
  'apps/dashboard/src/components/OrderItems.tsx': { sets: ['DAILY_ORDERS_WORDS'] },
  'apps/dashboard/src/components/ParkingLivePanel.tsx': { sets: ['OFFICE_COMMON_WORDS', 'DAILY_OVERVIEW_WORDS'] },
  'apps/dashboard/src/components/CommandPalette.tsx': { sets: ['DAILY_PARTS_WORDS', 'DAILY_COMMAND_WORDS'] },
  'apps/dashboard/src/components/BranchSelector.tsx': { sets: ['DAILY_PARTS_WORDS'] },
  'apps/dashboard/src/components/BranchPicker.tsx': { sets: ['OFFICE_COMMON_WORDS', 'DAILY_PARTS_WORDS'] },
  'apps/dashboard/src/components/ErrorBoundary.tsx': { sets: ['DAILY_PARTS_WORDS'] },
  'apps/dashboard/src/components/DownloadExcelButton.tsx': { sets: ['DAILY_PARTS_WORDS'] },
  'apps/dashboard/src/components/ReleaseBadge.tsx': { sets: ['DAILY_PARTS_WORDS'] },
  'apps/dashboard/src/components/CloudTrialNotice.tsx': { sets: ['DAILY_PARTS_WORDS'] },
  'apps/dashboard/src/components/CloudPausedScreen.tsx': { sets: ['DAILY_PARTS_WORDS'] },
  'apps/dashboard/src/components/ConfirmModal.tsx': { sets: ['OFFICE_COMMON_WORDS', 'DAILY_PARTS_WORDS'] },
  'apps/dashboard/src/components/EmailAlertsSection.tsx': { sets: ['DAILY_PARTS_WORDS'] },
  'apps/dashboard/src/components/RowMore.tsx': { sets: ['DAILY_PARTS_WORDS'] },
  'apps/dashboard/src/components/Toast.tsx': { sets: ['DAILY_PARTS_WORDS'] },
  'apps/desktop/src/renderer/pages/ManagerPage.tsx': { sets: ['OFFICE_COMMON_WORDS', 'DAILY_MGR_OVERVIEW_WORDS', 'DAILY_MGR_SALES_WORDS', 'DAILY_EXPENSES_WORDS'], page: true },
  'apps/desktop/src/renderer/pages/DayCloseTab.tsx': { sets: ['DAILY_DAY_CLOSE_WORDS', 'DAILY_SHIFTS_WORDS'], page: true },
  'apps/desktop/src/renderer/pages/BranchCloseTab.tsx': { sets: ['OFFICE_COMMON_WORDS', 'DAILY_BRANCH_CLOSE_WORDS', 'DAILY_SHIFTS_WORDS', 'SHIFT_WORDS'], page: true },
  'apps/desktop/src/renderer/components/ConfirmShiftModal.tsx': { sets: ['DAILY_SHIFTS_WORDS'] },
  'apps/desktop/src/renderer/components/ExpenseTypesPanel.tsx': { sets: ['OFFICE_COMMON_WORDS', 'DAILY_EXPENSES_WORDS'] },
  'apps/desktop/src/renderer/components/RecordExpenseForm.tsx': { sets: ['OFFICE_COMMON_WORDS', 'DAILY_EXPENSES_WORDS'] },
  'apps/desktop/src/renderer/components/ReportRangeBar.tsx': { sets: ['DAILY_DAY_CLOSE_WORDS'] },
  'apps/desktop/src/renderer/components/TillChangesNotice.tsx': { sets: ['DAILY_DAY_CLOSE_WORDS'] },
};

/** Shown but not words to translate on this area's screens: brand names, codes, values the code compares or stores. */
export const NOT_WORDS = [
  // keys the code compares (keyboard), toast kinds
  'Escape', 'Enter', 'ArrowDown', 'ArrowUp', 'success', 'error',
  // a link placeholder, and the brand with its version number (the manager's top bar)
  'https://…', 'ZapTill v',
];
