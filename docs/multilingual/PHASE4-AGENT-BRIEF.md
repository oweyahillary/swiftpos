# Phase 4 — translating the back office: the brief every area follows

Owner, 2026-12-24: "build phase 4, translate the back office". Part 1 (the groundwork) is built; parts 2–6 move each
back-office screen's words into word lists, with Arabic and Kiswahili, and make the screen lay out right to left in
Arabic. Read `docs/SCOPE-MULTILINGUAL.md` §5.4b first (10 minutes). This brief is the how.

Worktree: `C:\swiftpos\pos-i18n` (branch `feature/multilingual`). Six areas run side by side, each owning its own files
(table at the end). **Touch only the files your area owns.** Never `git commit`, `git push`, build an installer, run
`scripts/ci-local.mjs`, or build `packages/core/dist` — the coordinator does those once every area is done.

## 1. The pattern (one screen)

1. Make a word list beside your area's index, one file per screen (or per few small screens):

   `packages/core/src/words/office/<area>/<screen>.ts`
   ```ts
   /** office.<area>.<screen> — <what screen, both apps if both>. English here; Arabic and Kiswahili in messages/office/<area>.{ar,sw}.ts. */
   import { defineWords } from '../../define';
   export const <AREA>_<SCREEN>_WORDS = defineWords('office.<area>.<screen>', {
     title: 'Expenses',
     recordExpense: 'Record expense',
     spentOn: 'Spent on {date}',
     receipts: { one: '{count} receipt', other: '{count} receipts' },
   });
   ```
   Keys are short camelCase names for the meaning. Placeholders `{name}` for anything the code fills in (amounts, names,
   dates, counts). A count that changes the noun is a plural (`one` / `other` in English).

2. Register it in `packages/core/src/words/office/<area>/index.ts`:
   ```ts
   import { <AREA>_<SCREEN>_WORDS } from './<screen>';
   export const <AREA>_SETS = [<AREA>_<SCREEN>_WORDS, …] as const satisfies readonly WordSet[];
   ```

3. Translate every key in `packages/core/src/messages/office/<area>.ar.ts` and `<area>.sw.ts` under the full key
   (`'office.<area>.<screen>.<key>'`). The compiler refuses a missing or unknown key. An English plural needs:
   - Arabic all six forms: `{ zero, one, two, few, many, other }` (e.g. `{ zero: 'لا إيصالات', one: 'إيصال واحد', two: 'إيصالان', few: '{count} إيصالات', many: '{count} إيصالًا', other: '{count} إيصال' }`),
   - Kiswahili `{ one, other }`.
   A translation may use only the placeholders English uses.

4. In the screen:
   ```tsx
   import { useWords, usePageLanguage } from '@zaptill/ui/i18n';
   import { OFFICE_COMMON_WORDS } from '@zaptill/core/words/office/common';
   import { <AREA>_<SCREEN>_WORDS } from '@zaptill/core/words/office/<area>/<screen>';
   …
   export default function ExpensesPage() {
     usePageLanguage();                       // a PAGE only (a route, or a desktop manager tab) — not a modal or a small component
     const w = useWords(<AREA>_<SCREEN>_WORDS);
     const c = useWords(OFFICE_COMMON_WORDS);  // Save, Cancel, Loading…, Today, Total … — use these before adding your own
     …
     <h1>{w('title')}</h1>
     <button>{c('save')}</button>
     <p>{w('spentOn', { date: fmtDate(d) })}</p>
     <p>{w('receipts', { count: n })}</p>
   ```
   A helper outside a component that returns words takes a `say` argument (or returns a key the screen says) — see
   `packages/core/src/businessTerms.ts` (`businessTerms(type, say)`) and `words/define.ts` (`sayWith`, `inEnglish`).

5. List the screen in `tests/i18n-office/<area>.mjs`:
   ```js
   export const SCREENS = {
     'apps/dashboard/src/pages/expenses/ExpensesPage.tsx': { sets: ['OFFICE_COMMON_WORDS', '<AREA>_<SCREEN>_WORDS'], page: true },
     'apps/dashboard/src/pages/expenses/ExpenseModal.tsx': { sets: ['<AREA>_<SCREEN>_WORDS'] },
   };
   ```
   `page: true` for a route page or a desktop manager tab (it must call `usePageLanguage()`); leave it out for a modal or
   a component inside a page. `NOT_WORDS` in that file: text that shows but is not a word to translate (a brand, a code).

6. Check: `node scripts/i18n/find-screen-text.cjs <file>` lists English still showing (ignore CSS classes, ids and
   identity comparisons). Then `node tests/i18n-office.test.mjs` and `node tests/i18n-surfaces.test.mjs` must pass.

## 2. Rules

**What stays English** (never translate these — the code, the database or other people's tools read them):
- values the code compares, stores or sends: statuses (`'open'`, `'paid'`), reasons recorded with a void/refund/wastage,
  keys, ids, enum values, `option value=`. Translate only what is SHOWN for them: keep the stored English as the value and
  show `w(KEY_OF[value])`.
- CSV / Excel export headers and file names (accountants' tools read them), and printables (a print-only Z-report view).
- what the server sends (error messages from the API, notification titles): show it as it came.
- brand and product names: ZapTill, M-Pesa, KRA, eTIMS, WhatsApp; business names, staff names, product names (product
  names have their own second name — phase 3).
- the word "till" never appears in what anyone sees — "POS" or "point of sale" (scripts/check-no-till-wording.mjs).

**Business type**: a page that already reads `businessTerms(type)` for Menu / Products, Departments / Groups … passes
`useWords(TERMS_WORDS)` as the second argument where the words are only SHOWN (`businessTerms(type, useWords(TERMS_WORDS))`).
Never break a comparison that uses the English value.

**Right to left** (the page mirrors when Arabic is on — your classes must allow it), on every file you touch:
- `ml-`/`mr-` → `ms-`/`me-`; `pl-`/`pr-` → `ps-`/`pe-`; `left-`/`right-` → `start-`/`end-`; `text-left`/`text-right` →
  `text-start`/`text-end`; `border-l`/`border-r` → `border-s`/`border-e`; `rounded-l`/`rounded-r` → `rounded-s`/`rounded-e`;
  `space-x-*` on a row that must mirror → `gap-*`. Inline styles: `marginInlineStart`, `insetInlineEnd`.
- an arrow or chevron that points "forward" gets `rtl:rotate-180`; a slide-in from the left gets its `rtl:` mirror.
- amounts, phone numbers, codes, dates in digits sit in `dir="ltr"` (a span) so they never reverse inside Arabic text.
  Western digits (0–9) always.
- charts: leave the chart library alone; translate its labels and legends.

**Words**:
- Use `OFFICE_COMMON_WORDS` (packages/core/src/words/office/common.ts) for the everyday words before adding your own.
  Do not edit common.ts, nav.ts or messages/office/base.* — they are shared. A word you need that is not there goes in
  your own list.
- Arabic: Modern Standard Arabic, plain and short, as a shop owner would read it (the client is a Yemeni restaurant in
  Kenya). Kiswahili: standard Kenyan business Kiswahili; keep "POS", "M-Pesa", "KES". Both are drafts for the client's
  reviewers — say so in the file header (as the other catalogue files do).
- Keep the English exactly as it reads today (no rewording while moving).

**Type check** (only the errors in YOUR files matter — another area may be mid-edit):
```
node apps/server/node_modules/typescript/bin/tsc --noEmit -p packages/core
cd apps/dashboard && node ../server/node_modules/typescript/bin/tsc --noEmit -p .
cd apps/desktop   && node ../server/node_modules/typescript/bin/tsc --noEmit -p tsconfig.json
```

**Done** means: every file you own shows no English (find-screen-text clean apart from classes/identity), every page is
listed with `page: true` and calls `usePageLanguage()`, both test suites pass, your files type-check. Report: the files
changed, how many words, and anything deliberately left English and why.

## 3. Who owns what

A file belongs to exactly one area. A component not listed belongs to **daily**. Ask the coordinator before touching
anything else.

| Area | Web dashboard (`apps/dashboard/src/`) | Desktop manager (`apps/desktop/src/renderer/`) |
|---|---|---|
| **daily** | `pages/OverviewPage.tsx`, `pages/overview/**`, `pages/OrdersPage.tsx`, `pages/orderRefund.ts`, `pages/expenses/**`, `pages/ShiftReportsPage.tsx`, `pages/OpenShiftsPage.tsx`, `pages/TillsDaysPage.tsx`, `components/` ShiftConfirmations, CountedCloseModal, ExpectedCashBreakdown, OrderItems, CommandPalette, BranchSelector, BranchPicker, ErrorBoundary, DownloadExcelButton, ReleaseBadge, CloudTrialNotice, ParkingLivePanel, and every `components/` file no other area lists | `pages/ManagerPage.tsx` (the whole file: Overview, Orders, Current shift, Shift report, Expenses, Item Mix, Stock and Prices tabs — not the shell, which part 1 did), `pages/DayCloseTab.tsx`, `pages/BranchCloseTab.tsx`, `components/` ConfirmShiftModal, ExpenseTypesPanel, RecordExpenseForm, ReportRangeBar, TillChangesNotice |
| **reports** | `pages/ReportsPage.tsx`, `pages/reports/**`, `pages/analytics/**`, `pages/WatchListPage.tsx`, the table-turnover page | `components/MonthlyPackTab.tsx` |
| **catalogue** | `pages/products/**` (SecondNameField is done — leave it), `pages/inventory/**`, `pages/stock/**`, `pages/QRMenuPage.tsx`, `components/` StockCounts, Expiry, Wastage, OtherBranchesPanel | `pages/MenuWorkbench.tsx`, `pages/ManageTabs.tsx` (the whole file: Menu, Staff, Receipt text, Combos, Import), `components/` BranchStockTab, LabelsTab, TillWastage, TransfersTab |
| **people** | `pages/attendance/**`, `pages/crm/**`, `pages/customers/**`, `pages/OffersPage.tsx`, `pages/DiscountsPage.tsx`, `pages/PromotionsPage.tsx`, `pages/ApprovalsPage.tsx`, `pages/ReservationsPage.tsx`, `components/` CreditSalesToConfirm, CreditBranchPanels, GiveCreditPicker, CreditLimitEditor, CreditHistoryPanel | `pages/AttendanceReportPage.tsx`, `components/CreditSalesTab.tsx`, `screens/OffersScreen.tsx` |
| **settings** | `pages/SettingsPage.tsx`, `pages/settings/` BrandingTab, PrintersPage, StaffTab, DevicesTab, RolesTab, BusinessProfileTab, OwnerControls, StationsPage, CustomerScreenSection, BulkItemCodeModal, ScaleLabelsTab, FloorPlanTab, KitchenDisplayTab, KitchenTicketSettings, CreditApproversTab, BranchReceiptOverrides, SettingsSection, SettingsPhone, UsersAccessPage, BusinessPage, DevicesPrintersPage, `components/` SignInSecurity, ChangePassword, PermissionPicker | `screens/PrintersScreen.tsx`, `pages/PrintersTab.tsx`, `pages/BrandingEditor.tsx` |
| **setup** | `pages/settings/` PetrolSettingsPage, RestaurantSettingsPage, ParkingSettingsPage, MinimartSettingsPage, MpesaStkSettings, MpesaNotificationsSettings, EtimsSettingsPage, WebhooksTab, ReportSchedulerTab, LossAlertsTab, VoidRefundRulesTab, PlatformPrices, BranchPaymentMethods, `pages/PaymentMethodsPage.tsx`, `pages/BranchesPage.tsx`, `pages/BranchDetailPage.tsx`, `pages/FleetPage.tsx`, `pages/HelpPage.tsx` | `components/SettingsPanel.tsx`, `components/CustomerScreenPanel.tsx` |

Stays English (nobody touches): `pages/LoginPage.tsx`, `pages/OnboardingPage.tsx`, `pages/ForcePasswordChangePage.tsx`,
`components/ForgotPassword.tsx`, `components/OtpCodeStep.tsx`, `pages/kds/**`, `pages/pos/**` (the POS — phase 2b),
`apps/admin/**`, `apps/desktop/src/renderer/pages/TechPage.tsx`, `pages/settings/LanguagesSection.tsx` and
`BusinessNamesSection.tsx` (already translated).
