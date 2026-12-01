import { Route, Routes } from 'react-router-dom';
import { LoginPage } from '@/pages/auth/LoginPage';
import { AuditLogPage } from '@/pages/audit/AuditLogPage';
import { ComingSoonPage } from '@/pages/ComingSoonPage';
import { DashboardPage } from '@/pages/DashboardPage';
import { RolesPage } from '@/pages/roles/RolesPage';
import { MasterListPage } from '@/pages/setup/MasterListPage';
import { SettingsPage } from '@/pages/setup/SettingsPage';
import { SetupHubPage } from '@/pages/setup/SetupHubPage';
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
      <Route path="setup" element={<SetupHubPage />} />
      <Route path="setup/settings" element={<SettingsPage />} />
      <Route path="setup/:resource" element={<MasterListPage />} />
      <Route path="*" element={<ComingSoonPage />} />
    </Route>
  </Routes>
);
