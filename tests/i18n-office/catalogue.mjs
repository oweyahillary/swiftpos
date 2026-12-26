// The back office's catalogue area — the screens whose words are moved (multilingual phase 4, tests/i18n-office.test.mjs).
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
  'apps/dashboard/src/components/Expiry.tsx': { sets: ['CATALOGUE_EXPIRY_WORDS', 'OFFICE_COMMON_WORDS'] },
  'apps/dashboard/src/components/OtherBranchesPanel.tsx': { sets: ['CATALOGUE_BRANCHES_WORDS', 'OFFICE_COMMON_WORDS'] },
  'apps/dashboard/src/components/StockCounts.tsx': { sets: ['CATALOGUE_COUNTS_WORDS', 'OFFICE_COMMON_WORDS'] },
  'apps/dashboard/src/components/Wastage.tsx': { sets: ['CATALOGUE_WASTAGE_WORDS', 'OFFICE_COMMON_WORDS'] },
  'apps/dashboard/src/pages/QRMenuPage.tsx': { sets: ['CATALOGUE_QRMENU_WORDS'], page: true },
  'apps/dashboard/src/pages/inventory/AdjustmentModal.tsx': { sets: ['CATALOGUE_INVENTORY_WORDS', 'OFFICE_COMMON_WORDS'] },
  'apps/dashboard/src/pages/inventory/InventoryPage.tsx': { sets: ['CATALOGUE_INVENTORY_WORDS', 'OFFICE_COMMON_WORDS', 'TERMS_WORDS'], page: true },
  'apps/dashboard/src/pages/inventory/MovementsDrawer.tsx': { sets: ['CATALOGUE_INVENTORY_WORDS'] },
  'apps/dashboard/src/pages/products/BulkImageUpload.tsx': { sets: ['CATALOGUE_BULK_WORDS'] },
  'apps/dashboard/src/pages/products/BulkPriceEditor.tsx': { sets: ['CATALOGUE_BULK_WORDS', 'OFFICE_COMMON_WORDS'] },
  'apps/dashboard/src/pages/products/BulkProductImport.tsx': { sets: ['CATALOGUE_BULK_WORDS', 'OFFICE_COMMON_WORDS'] },
  'apps/dashboard/src/pages/products/CategoriesPage.tsx': { sets: ['CATALOGUE_MENUS_WORDS', 'OFFICE_COMMON_WORDS', 'TERMS_WORDS'], page: true },
  'apps/dashboard/src/pages/products/CombosPage.tsx': { sets: ['CATALOGUE_COMBOS_WORDS', 'OFFICE_COMMON_WORDS', 'TERMS_WORDS'], page: true },
  'apps/dashboard/src/pages/products/GenerateBarcodes.tsx': { sets: ['TERMS_WORDS', 'CATALOGUE_PRODUCTS_WORDS', 'OFFICE_COMMON_WORDS', 'CATALOGUE_NUMBERING_WORDS'] },
  'apps/dashboard/src/pages/products/LabelsPage.tsx': { sets: ['CATALOGUE_LABELS_WORDS', 'OFFICE_COMMON_WORDS', 'CATALOGUE_NUMBERING_WORDS'], page: true },
  'apps/dashboard/src/pages/products/MenuHoursEditor.tsx': { sets: ['CATALOGUE_MENUS_WORDS', 'OFFICE_COMMON_WORDS', 'CATALOGUE_HOURS_WORDS'] },
  'apps/dashboard/src/pages/products/MenuUpload.tsx': { sets: ['CATALOGUE_BULK_WORDS', 'OFFICE_COMMON_WORDS', 'CATALOGUE_PRODUCTS_WORDS'] },
  'apps/dashboard/src/pages/products/MenusPage.tsx': { sets: ['CATALOGUE_MENUS_WORDS', 'OFFICE_COMMON_WORDS', 'TERMS_WORDS', 'CATALOGUE_HOURS_WORDS'], page: true },
  'apps/dashboard/src/pages/products/PlatformPriceFields.tsx': { sets: ['CATALOGUE_PRODUCTS_WORDS', 'OFFICE_COMMON_WORDS'] },
  'apps/dashboard/src/pages/products/ProductsPage.tsx': { sets: ['CATALOGUE_PRODUCTS_WORDS', 'OFFICE_COMMON_WORDS', 'TERMS_WORDS'], page: true },
  'apps/dashboard/src/pages/products/ProductsPhone.tsx': { sets: ['CATALOGUE_PRODUCTS_WORDS', 'OFFICE_COMMON_WORDS'] },
  'apps/dashboard/src/pages/products/RecipeDrawer.tsx': { sets: ['CATALOGUE_RECIPE_WORDS', 'OFFICE_COMMON_WORDS'] },
  'apps/dashboard/src/pages/products/VariantsDrawer.tsx': { sets: ['CATALOGUE_RECIPE_WORDS', 'OFFICE_COMMON_WORDS'] },
  'apps/dashboard/src/pages/stock/BulkIngredientImport.tsx': { sets: ['CATALOGUE_BULK_WORDS'] },
  'apps/dashboard/src/pages/stock/ExpiryPage.tsx': { sets: [], page: true },
  'apps/dashboard/src/pages/stock/IngredientsPage.tsx': { sets: ['CATALOGUE_INGREDIENTS_WORDS', 'OFFICE_COMMON_WORDS'], page: true },
  'apps/dashboard/src/pages/stock/OtherBranchesPage.tsx': { sets: ['CATALOGUE_BRANCHES_WORDS'], page: true },
  'apps/dashboard/src/pages/stock/PurchaseOrdersPage.tsx': { sets: ['CATALOGUE_PURCHASES_WORDS', 'OFFICE_COMMON_WORDS'], page: true },
  'apps/dashboard/src/pages/stock/StockCountsPage.tsx': { sets: [], page: true },
  'apps/dashboard/src/pages/stock/StockTransfersPage.tsx': { sets: ['CATALOGUE_TRANSFERS_WORDS', 'OFFICE_COMMON_WORDS', 'TERMS_WORDS'], page: true },
  'apps/dashboard/src/pages/stock/SuppliersPage.tsx': { sets: ['CATALOGUE_SUPPLIERS_WORDS', 'OFFICE_COMMON_WORDS'], page: true },
  'apps/dashboard/src/pages/stock/WastagePage.tsx': { sets: [], page: true },
  'apps/desktop/src/renderer/components/BranchStockTab.tsx': { sets: ['CATALOGUE_BRANCHES_WORDS', 'OFFICE_COMMON_WORDS'], page: true },
  'apps/desktop/src/renderer/components/LabelsTab.tsx': { sets: ['CATALOGUE_LABELS_WORDS', 'OFFICE_COMMON_WORDS', 'TERMS_WORDS'], page: true },
  'apps/desktop/src/renderer/components/TillWastage.tsx': { sets: ['CATALOGUE_WASTAGE_WORDS'], page: true },
  'apps/desktop/src/renderer/components/TransfersTab.tsx': { sets: ['CATALOGUE_TRANSFERS_WORDS', 'OFFICE_COMMON_WORDS'], page: true },
  'apps/desktop/src/renderer/pages/ManageTabs.tsx': { sets: ['TERMS_WORDS', 'CATALOGUE_MANAGE_WORDS', 'OFFICE_COMMON_WORDS'], page: true },
  'apps/desktop/src/renderer/pages/MenuWorkbench.tsx': { sets: ['CATALOGUE_WORKBENCH_WORDS', 'OFFICE_COMMON_WORDS', 'TERMS_WORDS'], page: true },
};

/** Shown but not words to translate on this area's screens: brand names, codes, values the code compares or stores. */
export const NOT_WORDS = [
  // Key names compared in key handlers.
  'Enter', 'Escape',
  // A label sheet's stored paper size, compared when it is picked (shown through its word).
  'Letter',
  // An example address in the supplier form's e-mail field.
  'supplier@example.com',
];
