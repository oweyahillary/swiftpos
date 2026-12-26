// The back office's settings area — the screens whose words are moved (multilingual phase 4, tests/i18n-office.test.mjs).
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
  'apps/dashboard/src/pages/SettingsPage.tsx': { sets: ['OFFICE_COMMON_WORDS', 'SETTINGS_PAGE_WORDS'], page: true },
  'apps/dashboard/src/pages/settings/BrandingTab.tsx': { sets: ['OFFICE_COMMON_WORDS', 'SETTINGS_BRANDING_WORDS'], page: true },
  'apps/dashboard/src/pages/settings/PrintersPage.tsx': { sets: ['OFFICE_COMMON_WORDS', 'SETTINGS_PRINTERS_WORDS'], page: true },
  'apps/dashboard/src/pages/settings/StaffTab.tsx': { sets: ['OFFICE_COMMON_WORDS', 'SETTINGS_STAFF_WORDS'] },
  'apps/dashboard/src/pages/settings/DevicesTab.tsx': { sets: ['OFFICE_COMMON_WORDS', 'SETTINGS_DEVICES_WORDS', 'DAILY_WHEN_WORDS'] },
  'apps/dashboard/src/pages/settings/RolesTab.tsx': { sets: ['OFFICE_COMMON_WORDS', 'SETTINGS_ROLES_WORDS'] },
  'apps/dashboard/src/pages/settings/BusinessProfileTab.tsx': { sets: ['OFFICE_COMMON_WORDS', 'SETTINGS_PERMISSIONS_WORDS', 'SETTINGS_PROFILE_WORDS', 'SETTINGS_SECTIONS_WORDS'], page: true },
  'apps/dashboard/src/pages/settings/OwnerControls.tsx': { sets: ['OFFICE_COMMON_WORDS', 'SETTINGS_POS_OPTIONS_WORDS'], page: true },
  'apps/dashboard/src/pages/settings/StationsPage.tsx': { sets: ['OFFICE_COMMON_WORDS', 'SETTINGS_STATIONS_WORDS'], page: true },
  'apps/dashboard/src/pages/settings/CustomerScreenSection.tsx': { sets: ['OFFICE_COMMON_WORDS', 'SETTINGS_CUSTOMER_SCREEN_WORDS'] },
  'apps/dashboard/src/pages/settings/BulkItemCodeModal.tsx': { sets: ['OFFICE_COMMON_WORDS', 'SETTINGS_ITEM_CODES_WORDS'] },
  'apps/dashboard/src/pages/settings/ScaleLabelsTab.tsx': { sets: ['OFFICE_COMMON_WORDS', 'SETTINGS_SCALE_LABELS_WORDS'], page: true },
  'apps/dashboard/src/pages/settings/FloorPlanTab.tsx': { sets: ['OFFICE_COMMON_WORDS', 'SETTINGS_FLOOR_PLAN_WORDS'] },
  'apps/dashboard/src/pages/settings/KitchenDisplayTab.tsx': { sets: ['OFFICE_COMMON_WORDS', 'SETTINGS_KITCHEN_WORDS'], page: true },
  'apps/dashboard/src/pages/settings/KitchenTicketSettings.tsx': { sets: ['OFFICE_COMMON_WORDS', 'SETTINGS_KITCHEN_WORDS'] },
  'apps/dashboard/src/pages/settings/CreditApproversTab.tsx': { sets: ['OFFICE_COMMON_WORDS', 'SETTINGS_CREDIT_WORDS'], page: true },
  'apps/dashboard/src/pages/settings/BranchReceiptOverrides.tsx': { sets: ['OFFICE_COMMON_WORDS', 'SETTINGS_BRANCH_WORDS'] },
  'apps/dashboard/src/pages/settings/SettingsSection.tsx': { sets: ['SETTINGS_SECTIONS_WORDS'] },
  'apps/dashboard/src/pages/settings/SettingsPhone.tsx': { sets: ['SETTINGS_SECTIONS_WORDS'] },
  'apps/dashboard/src/pages/settings/UsersAccessPage.tsx': { sets: ['SETTINGS_SECTIONS_WORDS'], page: true },
  'apps/dashboard/src/pages/settings/BusinessPage.tsx': { sets: ['SETTINGS_SECTIONS_WORDS', 'TERMS_WORDS'], page: true },
  'apps/dashboard/src/pages/settings/DevicesPrintersPage.tsx': { sets: ['SETTINGS_SECTIONS_WORDS'], page: true },
  'apps/dashboard/src/components/SignInSecurity.tsx': { sets: ['OFFICE_COMMON_WORDS', 'SETTINGS_ACCOUNT_WORDS'] },
  'apps/dashboard/src/components/ChangePassword.tsx': { sets: ['OFFICE_COMMON_WORDS', 'SETTINGS_ACCOUNT_WORDS'] },
  'apps/dashboard/src/components/PermissionPicker.tsx': { sets: ['SETTINGS_PERMISSIONS_WORDS', 'SETTINGS_PICKER_WORDS'] },
  'apps/desktop/src/renderer/screens/PrintersScreen.tsx': { sets: ['SETTINGS_PRINTING_WORDS'], page: true },
  'apps/desktop/src/renderer/pages/PrintersTab.tsx': { sets: ['SETTINGS_PRINTING_WORDS'], page: true },
  'apps/desktop/src/renderer/pages/BrandingEditor.tsx': { sets: ['SETTINGS_TECH_BRANDING_WORDS'] },
};

/** Shown but not words to translate on this area's screens: brand names, codes, values the code compares or stores. */
export const NOT_WORDS = [
  // Key names compared in key handlers.
  'Enter', 'Escape',
  // Example e-mail addresses in sign-in fields.
  'owner@example.com', 'staff@example.com',
  // The item-code upload's column names (the CSV header stays English).
  'kra_item_class_code', 'tax_type',
  // The kitchen display's path, typed into a browser.
  '/kds',
  // A logo placeholder's initials in the lock-screen preview.
  'SP',
  // The scale label's price line (a unit and a sign, between numbers).
  '/kg =',
  // A desktop test print's paper (printouts follow the printout language; this test sheet stays English).
  '<div style="font-family:\'Courier New\',monospace;font-size:12px;color:#000;line-height:1.55;">',
  '<p style="text-align:center;font-size:17px;font-weight:bold;">TEST PRINT</p>',
  '<p style="text-align:center;">If the paper stops here, the height is correct.</p></div>',
];
