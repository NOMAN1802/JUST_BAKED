import { Route, Routes } from 'react-router-dom';
import { LoginPage } from '@/pages/auth/LoginPage';
import { AuditLogPage } from '@/pages/audit/AuditLogPage';
import { ComingSoonPage } from '@/pages/ComingSoonPage';
import { DashboardPage } from '@/pages/DashboardPage';
import { RolesPage } from '@/pages/roles/RolesPage';
import { MasterListPage } from '@/pages/setup/MasterListPage';
import { SettingsPage } from '@/pages/setup/SettingsPage';
import { SetupHubPage } from '@/pages/setup/SetupHubPage';
import { ApprovalsPage } from '@/pages/approvals/ApprovalsPage';
import { PurchaseDetailPage } from '@/pages/purchases/PurchaseDetailPage';
import { PurchaseFormPage } from '@/pages/purchases/PurchaseFormPage';
import { PurchasesPage } from '@/pages/purchases/PurchasesPage';
import { AdjustmentDetailPage } from '@/pages/stock/AdjustmentDetailPage';
import { AdjustmentFormPage } from '@/pages/stock/AdjustmentFormPage';
import { AdjustmentsPage } from '@/pages/stock/AdjustmentsPage';
import { DailySheetPage } from '@/pages/stock/DailySheetPage';
import { LiveStockPage } from '@/pages/stock/LiveStockPage';
import { OpeningStockPage } from '@/pages/stock/OpeningStockPage';
import { UsersPage } from '@/pages/users/UsersPage';
import { FinishedDailySheetPage } from '@/pages/finished/FinishedDailySheetPage';
import { FinishedStockPage } from '@/pages/finished/FinishedStockPage';
import { ProductionDetailPage } from '@/pages/production/ProductionDetailPage';
import { ProductionFormPage } from '@/pages/production/ProductionFormPage';
import { ProductionPage } from '@/pages/production/ProductionPage';
import { RecipeDetailPage } from '@/pages/recipes/RecipeDetailPage';
import { RecipeFormPage } from '@/pages/recipes/RecipeFormPage';
import { RecipesPage } from '@/pages/recipes/RecipesPage';
import { LeftoverDetailPage } from '@/pages/leftovers/LeftoverDetailPage';
import { LeftoverFormPage } from '@/pages/leftovers/LeftoverFormPage';
import { LeftoversPage } from '@/pages/leftovers/LeftoversPage';
import { OilBatchDetailPage } from '@/pages/oil/OilBatchDetailPage';
import { OilBatchFormPage } from '@/pages/oil/OilBatchFormPage';
import { OilBatchesPage } from '@/pages/oil/OilBatchesPage';
import { CostBreakdownPage } from '@/pages/costing/CostBreakdownPage';
import { MonthEndPage } from '@/pages/costing/MonthEndPage';
import { VariancePage } from '@/pages/costing/VariancePage';
import { SalesImportPage } from '@/pages/sales/SalesImportPage';
import { ReportsPage } from '@/pages/ReportsPage';
import { ManualSalesPage, SalesMappingPage } from '@/pages/sales/SalesMappingPages';
import { SalesRunDetailPage, SalesRunsPage } from '@/pages/sales/SalesRunsPage';
import { AppShell } from '@/routes/AppShell';
import { RequireAuth } from '@/routes/RequireAuth';

export const App = () => (
  <Routes>
    <Route path="/login" element={<LoginPage />} />
    <Route
      element={
        <RequireAuth>
          <AppShell />
        </RequireAuth>
      }
    >
      <Route index element={<DashboardPage />} />
      <Route path="users" element={<UsersPage />} />
      <Route path="roles" element={<RolesPage />} />
      <Route path="audit" element={<AuditLogPage />} />
      <Route path="approvals" element={<ApprovalsPage />} />
      <Route path="purchases" element={<PurchasesPage />} />
      <Route path="purchases/new" element={<PurchaseFormPage key="new" />} />
      <Route path="purchases/:id" element={<PurchaseDetailPage />} />
      <Route path="purchases/:id/edit" element={<PurchaseFormPage key="edit" />} />
      <Route path="stock/live" element={<LiveStockPage />} />
      <Route path="stock/daily" element={<DailySheetPage />} />
      <Route path="stock/opening" element={<OpeningStockPage />} />
      <Route path="stock/damage" element={<AdjustmentsPage key="damage" type="damage" />} />
      <Route
        path="stock/damage/new"
        element={<AdjustmentFormPage key="damage-new" type="damage" />}
      />
      <Route path="stock/damage/:id" element={<AdjustmentDetailPage type="damage" />} />
      <Route
        path="stock/damage/:id/edit"
        element={<AdjustmentFormPage key="damage-edit" type="damage" />}
      />
      <Route path="stock/count" element={<AdjustmentsPage key="count" type="count" />} />
      <Route path="stock/count/new" element={<AdjustmentFormPage key="count-new" type="count" />} />
      <Route path="stock/count/:id" element={<AdjustmentDetailPage type="count" />} />
      <Route
        path="stock/count/:id/edit"
        element={<AdjustmentFormPage key="count-edit" type="count" />}
      />
      <Route path="recipes" element={<RecipesPage />} />
      <Route path="recipes/new" element={<RecipeFormPage key="new" />} />
      <Route path="recipes/:id" element={<RecipeDetailPage />} />
      <Route path="recipes/:id/edit" element={<RecipeFormPage key="edit" />} />
      <Route path="production" element={<ProductionPage />} />
      <Route path="production/new" element={<ProductionFormPage key="new" />} />
      <Route path="production/:id" element={<ProductionDetailPage />} />
      <Route path="production/:id/edit" element={<ProductionFormPage key="edit" />} />
      <Route path="oil-batches" element={<OilBatchesPage />} />
      <Route path="oil-batches/new" element={<OilBatchFormPage key="new" />} />
      <Route path="oil-batches/:id" element={<OilBatchDetailPage />} />
      <Route path="oil-batches/:id/edit" element={<OilBatchFormPage key="edit" />} />
      <Route path="leftovers" element={<LeftoversPage />} />
      <Route path="leftovers/new" element={<LeftoverFormPage />} />
      <Route path="leftovers/:id" element={<LeftoverDetailPage />} />
      <Route path="sales/runs" element={<SalesRunsPage />} />
      <Route path="sales/runs/:id" element={<SalesRunDetailPage />} />
      <Route path="sales/import" element={<SalesImportPage />} />
      <Route path="sales/mapping" element={<SalesMappingPage />} />
      <Route path="sales/manual" element={<ManualSalesPage />} />
      <Route path="reports" element={<ReportsPage />} />
      <Route path="costing" element={<CostBreakdownPage />} />
      <Route path="costing/variance" element={<VariancePage />} />
      <Route path="costing/month-end" element={<MonthEndPage />} />
      <Route path="finished-stock" element={<FinishedStockPage />} />
      <Route path="finished-stock/daily" element={<FinishedDailySheetPage />} />
      <Route path="setup" element={<SetupHubPage />} />
      <Route path="setup/settings" element={<SettingsPage />} />
      <Route path="setup/:resource" element={<MasterListPage />} />
      <Route path="*" element={<ComingSoonPage />} />
    </Route>
  </Routes>
);
