// The back office's setup area — the screens whose words are moved (multilingual phase 4, tests/i18n-office.test.mjs).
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
  'apps/dashboard/src/pages/settings/PetrolSettingsPage.tsx': { sets: ['OFFICE_COMMON_WORDS', 'SETUP_PETROL_WORDS'], page: true },
  'apps/dashboard/src/pages/settings/RestaurantSettingsPage.tsx': { sets: ['OFFICE_COMMON_WORDS', 'SETUP_RESTAURANT_WORDS'], page: true },
  'apps/dashboard/src/pages/settings/ParkingSettingsPage.tsx': { sets: ['OFFICE_COMMON_WORDS', 'SETUP_PARKING_WORDS'], page: true },
  'apps/dashboard/src/pages/settings/MinimartSettingsPage.tsx': { sets: ['OFFICE_COMMON_WORDS', 'TERMS_WORDS', 'SETUP_MINIMART_WORDS'], page: true },
  'apps/dashboard/src/pages/settings/MpesaStkSettings.tsx': { sets: ['OFFICE_COMMON_WORDS', 'SETUP_MPESA_STK_WORDS'], page: true },
  'apps/dashboard/src/pages/settings/MpesaNotificationsSettings.tsx': { sets: ['OFFICE_COMMON_WORDS', 'SETUP_MPESA_NOTIFY_WORDS'], page: true },
  'apps/dashboard/src/pages/settings/EtimsSettingsPage.tsx': { sets: ['OFFICE_COMMON_WORDS', 'SETUP_ETIMS_WORDS'], page: true },
  'apps/dashboard/src/pages/settings/WebhooksTab.tsx': { sets: ['OFFICE_COMMON_WORDS', 'SETUP_WEBHOOKS_WORDS'], page: true },
  'apps/dashboard/src/pages/settings/ReportSchedulerTab.tsx': { sets: ['OFFICE_COMMON_WORDS', 'SETUP_REPORT_SCHEDULER_WORDS'] },
  'apps/dashboard/src/pages/settings/LossAlertsTab.tsx': { sets: ['OFFICE_COMMON_WORDS', 'SETUP_LOSS_ALERTS_WORDS'], page: true },
  'apps/dashboard/src/pages/settings/VoidRefundRulesTab.tsx': { sets: ['OFFICE_COMMON_WORDS', 'SETUP_VOID_REFUND_WORDS'], page: true },
  'apps/dashboard/src/pages/settings/PlatformPrices.tsx': { sets: ['SETUP_PLATFORM_PRICES_WORDS'] },
  'apps/dashboard/src/pages/settings/BranchPaymentMethods.tsx': { sets: ['SETUP_BRANCH_PAYMENTS_WORDS'] },
  'apps/dashboard/src/pages/PaymentMethodsPage.tsx': { sets: ['OFFICE_COMMON_WORDS', 'SETUP_PAYMENT_METHODS_WORDS'], page: true },
  'apps/dashboard/src/pages/BranchesPage.tsx': { sets: ['OFFICE_COMMON_WORDS', 'SETUP_BRANCHES_WORDS'], page: true },
  'apps/dashboard/src/pages/BranchDetailPage.tsx': { sets: ['OFFICE_COMMON_WORDS', 'SETUP_BRANCHES_WORDS'], page: true },
  'apps/dashboard/src/pages/FleetPage.tsx': { sets: ['OFFICE_COMMON_WORDS', 'SETUP_FLEET_WORDS'], page: true },
  'apps/dashboard/src/pages/HelpPage.tsx': { sets: ['SETUP_HELP_WORDS'], page: true },
  'apps/desktop/src/renderer/components/SettingsPanel.tsx': { sets: ['OFFICE_COMMON_WORDS', 'SETUP_DESKTOP_SETTINGS_WORDS'], page: true },
  'apps/desktop/src/renderer/components/CustomerScreenPanel.tsx': { sets: ['SETUP_CUSTOMER_SCREEN_WORDS'] },
  // The desktop Settings tab's sub-panels (components inside SettingsPanel, which turns the page) and the desktop Help screen
  // (an overlay page of its own, over the PIN pad, the POS or the manager screens).
  'apps/desktop/src/renderer/components/ReversalRulesPanel.tsx': { sets: ['OFFICE_COMMON_WORDS', 'SETUP_VOID_REFUND_WORDS', 'SETUP_DESKTOP_REVERSAL_WORDS'] },
  'apps/desktop/src/renderer/components/MpesaPanel.tsx': { sets: ['OFFICE_COMMON_WORDS', 'SETUP_DESKTOP_MPESA_WORDS'] },
  'apps/desktop/src/renderer/components/CategoryLayoutPanel.tsx': { sets: ['SETTINGS_BRANCH_WORDS', 'SETUP_DESKTOP_POS_LAYOUT_WORDS'] },
  'apps/desktop/src/renderer/components/OnscreenKeyboardPanel.tsx': { sets: ['SETUP_DESKTOP_POS_LAYOUT_WORDS'] },
  'apps/desktop/src/renderer/components/BranchPaymentMethodsPanel.tsx': { sets: ['SETUP_BRANCH_PAYMENTS_WORDS', 'SETUP_DESKTOP_PAYMENTS_WORDS'] },
  'apps/desktop/src/renderer/components/PaymentMethodsPanel.tsx': { sets: ['OFFICE_COMMON_WORDS', 'SETUP_DESKTOP_PAYMENTS_WORDS'] },
  'apps/desktop/src/renderer/components/HelpScreen.tsx': { sets: ['OFFICE_COMMON_WORDS', 'SETUP_HELP_WORDS'], page: true },
};

/** Shown but not words to translate on this area's screens: brand names, codes, values the code compares or stores. */
export const NOT_WORDS = [
  // Key names compared in key handlers.
  'Enter', 'Escape',
  // M-Pesa transaction types sent to Safaricom (codes, not words).
  'CustomerBuyGoodsOnline', 'CustomerPayBillOnline',
  // KRA's system's own name.
  'KRA eTIMS',
  // Example values in fields: a webhook address, an e-mail.
  'https://your-server.com/webhook', 'owner@example.com',
  // Stored names the code compares (a parking zone, a restaurant section); shown translated, matched in English.
  'Main', 'Main Hall',
  // A brand name.
  'WhatsApp',
];
