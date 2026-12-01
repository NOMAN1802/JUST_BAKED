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
      <Route path="setup" element={<SetupHubPage />} />
      <Route path="setup/settings" element={<SettingsPage />} />
      <Route path="setup/:resource" element={<MasterListPage />} />
      <Route path="*" element={<ComingSoonPage />} />
    </Route>
  </Routes>
);
