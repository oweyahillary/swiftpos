/**
 * App.tsx — root routing with a single AuthProvider.
 *
 * Providers + layout are eager (needed for the shell); every PAGE is loaded
 * lazily via React.lazy so each route ships as its own chunk. A visitor to /pos
 * downloads only the POS chunk — not the owner dashboard or reports.
 */

import { lazy, Suspense } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider }        from './context/AuthContext';
import { BusinessProvider }    from './context/BusinessContext';
import ThemeLayer              from './components/ThemeLayer';
import { BranchProvider }      from './context/BranchContext';
import { PermissionsProvider } from './context/PermissionsContext';
import { POSAuthProvider }     from './context/POSAuthContext';
import { DashboardLanguages, PosLanguages } from './context/LanguageProviders';   // multilingual
import ErrorBoundary           from './components/ErrorBoundary';
import CloudPausedScreen       from './components/CloudPausedScreen';   // A584: the paused cloud covers every page
import ProtectedRoute          from './components/ProtectedRoute';
import OpenShiftsPage         from './pages/OpenShiftsPage';
import FleetPage              from './pages/FleetPage';

// ── Lazily-loaded pages (each becomes its own on-demand chunk) ───────────────
const LoginPage               = lazy(() => import('./pages/LoginPage'));
const TillsDaysPage           = lazy(() => import('./pages/TillsDaysPage'));   // A523
const HelpPage                = lazy(() => import('./pages/HelpPage'));   // 0.6.35 (A384)
const OnboardingPage          = lazy(() => import('./pages/OnboardingPage'));
const ForcePasswordChangePage = lazy(() => import('./pages/ForcePasswordChangePage'));
const OverviewPage            = lazy(() => import('./pages/OverviewPage'));
const CategoriesPage          = lazy(() => import('./pages/products/CategoriesPage'));
const MenusPage               = lazy(() => import('./pages/products/MenusPage'));   // A537
const ProductsPage            = lazy(() => import('./pages/products/ProductsPage'));
const LabelsPage              = lazy(() => import('./pages/products/LabelsPage'));   // A571
const POSPage                 = lazy(() => import('./pages/pos/POSPage'));
const POSEntryPage            = lazy(() => import('./pages/pos/POSEntryPage'));
const InventoryPage           = lazy(() => import('./pages/inventory/InventoryPage'));
// Settings › three sections (register A133). Container pages default-export;
// their child route wrappers are named exports pulled via the {default} shim so
// each still ships as its own lazy chunk.
const UsersAccessPage     = lazy(() => import('./pages/settings/UsersAccessPage'));
const StaffMembersRoute   = lazy(() => import('./pages/settings/UsersAccessPage').then(m => ({ default: m.StaffMembersRoute })));
const RolesRoute          = lazy(() => import('./pages/settings/UsersAccessPage').then(m => ({ default: m.RolesRoute })));
const SignInSecurityRoute = lazy(() => import('./pages/settings/UsersAccessPage').then(m => ({ default: m.SignInSecurityRoute })));   // A391
const DevicesPrintersPage = lazy(() => import('./pages/settings/DevicesPrintersPage'));
const DevicesRoute        = lazy(() => import('./pages/settings/DevicesPrintersPage').then(m => ({ default: m.DevicesRoute })));
const KitchenDisplayRoute = lazy(() => import('./pages/settings/KitchenDisplayTab'));
const BusinessPage        = lazy(() => import('./pages/settings/BusinessPage'));
const BusinessProfileTab  = lazy(() => import('./pages/settings/BusinessProfileTab'));
const BrandingTab         = lazy(() => import('./pages/settings/BrandingTab'));
const VoidRefundRulesTab  = lazy(() => import('./pages/settings/VoidRefundRulesTab'));
const VerticalSetupRoute  = lazy(() => import('./pages/settings/BusinessPage').then(m => ({ default: m.VerticalSetupRoute })));
const IntegrationsIndexRoute = lazy(() => import('./pages/settings/BusinessPage').then(m => ({ default: m.IntegrationsIndexRoute })));   // A620
const MpesaRoute          = lazy(() => import('./pages/settings/BusinessPage').then(m => ({ default: m.MpesaRoute })));
const WebhooksRoute       = lazy(() => import('./pages/settings/BusinessPage').then(m => ({ default: m.WebhooksRoute })));
const PosOptionsTab       = lazy(() => import('./pages/settings/OwnerControls').then(m => ({ default: m.PosOptionsTab })));     // A491
const ReportsPage             = lazy(() => import('./pages/ReportsPage'));
const AnalyticsPage           = lazy(() => import('./pages/analytics/AnalyticsPage'));   // A549
const AttendancePage          = lazy(() => import('./pages/attendance/AttendancePage'));   // A599 (premium: the 'attendance' flag)
const WatchListPage           = lazy(() => import('./pages/WatchListPage'));   // A576
const LossAlertsTab           = lazy(() => import('./pages/settings/LossAlertsTab'));   // A576
const CreditApproversTab       = lazy(() => import('./pages/settings/CreditApproversTab'));   // A585
const ScaleLabelsTab          = lazy(() => import('./pages/settings/ScaleLabelsTab'));   // A577
const ShiftReportsPage        = lazy(() => import('./pages/ShiftReportsPage'));
const OrdersPage              = lazy(() => import('./pages/OrdersPage'));
const KDSPage                 = lazy(() => import('./pages/kds/KDSPage'));
const CustomerDisplayWebPage = lazy(() => import('./pages/pos/CustomerDisplayWebPage'));   // A606
const CustomersPage           = lazy(() => import('./pages/crm/CustomersPage'));
const CreditAccountsPage      = lazy(() => import('./pages/customers/CreditAccountsPage'));
const TableTurnoverPage       = lazy(() => import('./pages/pos/TableTurnoverPage'));
const DiscountsPage           = lazy(() => import('./pages/DiscountsPage'));
const PaymentMethodsPage      = lazy(() => import('./pages/PaymentMethodsPage'));
const PromotionsPage          = lazy(() => import('./pages/PromotionsPage'));
const OffersPage              = lazy(() => import('./pages/OffersPage'));   // A445
const ApprovalsPage           = lazy(() => import('./pages/ApprovalsPage'));   // A448
const CombosPage              = lazy(() => import('./pages/products/CombosPage'));
const ReservationsPage        = lazy(() => import('./pages/ReservationsPage'));
const QRMenuPage              = lazy(() => import('./pages/QRMenuPage'));
const BranchesPage            = lazy(() => import('./pages/BranchesPage'));
const BranchDetailPage        = lazy(() => import('./pages/BranchDetailPage'));
const SuppliersPage           = lazy(() => import('./pages/stock/SuppliersPage'));
const PurchaseOrdersPage      = lazy(() => import('./pages/stock/PurchaseOrdersPage'));
const StockTransfersPage      = lazy(() => import('./pages/stock/StockTransfersPage'));
const OtherBranchesPage       = lazy(() => import('./pages/stock/OtherBranchesPage'));   // A564
const StockCountsPage         = lazy(() => import('./pages/stock/StockCountsPage'));   // A394
const WastagePage             = lazy(() => import('./pages/stock/WastagePage'));       // A399
const ExpiryPage              = lazy(() => import('./pages/stock/ExpiryPage'));        // A413
const IngredientsPage         = lazy(() => import('./pages/stock/IngredientsPage'));
const PrintersPage            = lazy(() => import('./pages/settings/PrintersPage'));
const StationsPage            = lazy(() => import('./pages/settings/StationsPage'));
const ExpensesPage            = lazy(() => import('./pages/expenses/ExpensesPage'));
const EtimsSettingsPage       = lazy(() => import('./pages/settings/EtimsSettingsPage'));
const DashboardLayout         = lazy(() => import('./components/DashboardLayout'));

function PageLoader() {
  return (
    <div style={{
      minHeight: '100vh', display: 'flex', alignItems: 'center',
      justifyContent: 'center', background: '#0a0f1a', color: '#64748b',
      fontSize: 14,
    }}>
      Loading…
    </div>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <BusinessProvider>
        <ThemeLayer />
        <BranchProvider>
          <BrowserRouter>
            <CloudPausedScreen />
            <Suspense fallback={<PageLoader />}>
            <Routes>

              {/* ── Public routes (no auth) ─────────────────────────── */}
              <Route path="/kds"         element={<KDSPage />} />
              {/* A606: the web POS's customer screen — it only listens to the POS window (BroadcastChannel), fetches nothing. */}
              <Route path="/customer-display" element={<CustomerDisplayWebPage />} />
              <Route path="/menu/:slug"  element={<QRMenuPage />} />
              {/* 0.6.35 (A384): "What to do when" — open to anyone (a locked-out cashier needs it most). */}
              <Route path="/help"        element={<HelpPage />} />

              {/* ── POS surface — cashier PIN auth ──────────────────── */}
              <Route path="/pos/*" element={
                <ErrorBoundary>
                  <PosLanguages>
                  <POSAuthProvider>
                    <POSEntryPage />
                  </POSAuthProvider>
                  </PosLanguages>
                </ErrorBoundary>
              } />

              {/* ── A608 (owner, 2026-10-29, "yes to all"): the web manager portal is retired — managers sign in to the web
                  dashboard by email and password (and sell with Open POS). An old link or bookmark goes to the dashboard;
                  signed out, its guard (ProtectedRoute) sends them to /login. ─────────────────────────────────────── */}
              <Route path="/manager/*" element={<Navigate to="/dashboard" replace />} />

              {/* ── Owner dashboard — Supabase session ──────────────── */}
              <Route path="*" element={
                <ErrorBoundary>
                  <DashboardLanguages>
                  <PermissionsProvider>
                  <Routes>
                    <Route path="/login"           element={<LoginPage />} />
                    <Route path="/onboarding"      element={<ProtectedRoute><OnboardingPage /></ProtectedRoute>} />
                    <Route path="/change-password" element={<ProtectedRoute><ForcePasswordChangePage /></ProtectedRoute>} />

                    <Route path="/dashboard" element={<ProtectedRoute><DashboardLayout /></ProtectedRoute>}>
                      <Route index                             element={<OverviewPage />} />
                      <Route path="categories"                element={<CategoriesPage />} />
                      <Route path="menus"                     element={<MenusPage />} />
                      <Route path="products"                  element={<ProductsPage />} />
                      <Route path="products/labels"           element={<LabelsPage />} />
                      <Route path="pos"                       element={<POSPage />} />
                      <Route path="inventory"                 element={<InventoryPage />} />
                      <Route path="reports"                   element={<ReportsPage />} />
                      <Route path="analytics"                 element={<AnalyticsPage />} />
                      <Route path="attendance"                element={<AttendancePage />} />
                      <Route path="watch-list"                element={<WatchListPage />} />
                      <Route path="shift-reports"             element={<ShiftReportsPage />} />
                      <Route path="orders"                    element={<OrdersPage />} />
                      <Route path="open-drawers"              element={<OpenShiftsPage />} />
                      <Route path="tills-days"                element={<TillsDaysPage />} />
                      <Route path="terminals"                 element={<Navigate to="/dashboard/settings/devices/terminals" replace />} />
                      <Route path="customers"                 element={<CustomersPage currency="KES" />} />
                      <Route path="customers/credit"          element={<CreditAccountsPage />} />
                      <Route path="turnover"                  element={<TableTurnoverPage />} />
                      <Route path="discounts"                 element={<DiscountsPage />} />
                      <Route path="payment-methods"           element={<Navigate to="/dashboard/settings/business/payments" replace />} />
                      <Route path="promotions"                element={<PromotionsPage />} />
                      <Route path="offers"                    element={<OffersPage />} />
                      <Route path="approvals"                 element={<ApprovalsPage />} />
                      <Route path="combos"                    element={<CombosPage />} />
                      <Route path="reservations"              element={<ReservationsPage />} />
                      <Route path="expenses"                  element={<ExpensesPage />} />
                      <Route path="branches"                  element={<Navigate to="/dashboard/settings/business/branches" replace />} />
                      <Route path="branches/:id"              element={<BranchDetailPage />} />
                      {/* ── Settings — three sections, each a tabbed page (A133) ── */}
                      <Route path="settings" element={<Navigate to="/dashboard/settings/users/staff" replace />} />

                      <Route path="settings/users" element={<UsersAccessPage />}>
                        <Route index          element={<Navigate to="staff" replace />} />
                        <Route path="staff"   element={<StaffMembersRoute />} />
                        <Route path="roles"   element={<RolesRoute />} />
                        <Route path="security" element={<SignInSecurityRoute />} />
                      </Route>

                      <Route path="settings/devices" element={<DevicesPrintersPage />}>
                        <Route index            element={<Navigate to="terminals" replace />} />
                        <Route path="terminals" element={<FleetPage />} />
                        <Route path="devices"   element={<DevicesRoute />} />
                        <Route path="printers"  element={<PrintersPage />} />
                        <Route path="stations"  element={<StationsPage />} />
                        <Route path="kitchen-display" element={<KitchenDisplayRoute />} />
                      </Route>

                      <Route path="settings/business" element={<BusinessPage />}>
                        <Route index               element={<Navigate to="profile" replace />} />
                        <Route path="profile"      element={<BusinessProfileTab />} />
                        <Route path="branding"     element={<BrandingTab />} />
                        <Route path="branches"     element={<BranchesPage />} />
                        <Route path="tax"          element={<Navigate to="/dashboard/settings/business/integrations/kra" replace />} />   {/* A620: moved */}
                        <Route path="payments"     element={<PaymentMethodsPage />} />
                        <Route path="voids-refunds" element={<VoidRefundRulesTab />} />
                        <Route path="pos-options"  element={<PosOptionsTab />} />
                        <Route path="loss-alerts"  element={<LossAlertsTab />} />
                        <Route path="credit-approvals" element={<CreditApproversTab />} />
                        <Route path="scale-labels" element={<ScaleLabelsTab />} />
                        <Route path="setup"        element={<VerticalSetupRoute />} />
                        {/* A620: Integrations — M-Pesa, KRA eTIMS, Webhooks (each its own page in the left menu) */}
                        <Route path="integrations"          element={<IntegrationsIndexRoute />} />
                        <Route path="integrations/mpesa"    element={<MpesaRoute />} />
                        <Route path="integrations/kra"      element={<EtimsSettingsPage />} />
                        <Route path="integrations/webhooks" element={<WebhooksRoute />} />
                      </Route>

                      {/* back-compat: old deep links redirect into the new sections */}
                      <Route path="settings/restaurant" element={<Navigate to="/dashboard/settings/business/setup" replace />} />
                      <Route path="settings/minimart"   element={<Navigate to="/dashboard/settings/business/setup" replace />} />
                      <Route path="settings/parking"    element={<Navigate to="/dashboard/settings/business/setup" replace />} />
                      <Route path="settings/petrol"     element={<Navigate to="/dashboard/settings/business/setup" replace />} />
                      <Route path="settings/etims"      element={<Navigate to="/dashboard/settings/business/integrations/kra" replace />} />
                      <Route path="printers"            element={<Navigate to="/dashboard/settings/devices/printers" replace />} />
                      <Route path="stations"            element={<Navigate to="/dashboard/settings/devices/stations" replace />} />
                      <Route path="stock/ingredients"         element={<IngredientsPage />} />
                      <Route path="stock/purchase-orders"     element={<PurchaseOrdersPage />} />
                      <Route path="stock/transfers"           element={<StockTransfersPage />} />
                      <Route path="stock/other-branches"      element={<OtherBranchesPage />} />
                      <Route path="stock/counts"              element={<StockCountsPage />} />
                      <Route path="stock/wastage"             element={<WastagePage />} />
                      <Route path="stock/expiry"              element={<ExpiryPage />} />
                      <Route path="stock/suppliers"           element={<SuppliersPage />} />
                    </Route>

                    <Route path="*" element={<Navigate to="/login" replace />} />
                  </Routes>
                </PermissionsProvider>
                </DashboardLanguages>
                </ErrorBoundary>
              } />

            </Routes>
            </Suspense>
          </BrowserRouter>
        </BranchProvider>
      </BusinessProvider>
    </AuthProvider>
  );
}
