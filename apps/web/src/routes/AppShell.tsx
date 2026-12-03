import { useMemo, useState } from 'react';
import { Outlet, useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { ShellLayout } from '@jb/ui';
import { clearSession } from '@/features/auth/authSlice';
import { useAppDispatch } from '@/hooks/store';
import { usePermissions } from '@/hooks/usePermissions';
import { NotificationBell } from '@/components/NotificationBell';
import { ChangePasswordModal } from '@/pages/account/ChangePasswordModal';
import { useLogoutMutation } from '@/services/authApi';
import { useGetBrandingQuery } from '@/services/settingsApi';
import { baseApi } from '@/services/baseApi';
import { RequirePermission } from './RequirePermission';
import { visibleNavigation } from './navigation';

export const AppShell = () => {
  const { user, allows } = usePermissions();
  const dispatch = useAppDispatch();
  const navigate = useNavigate();
  const [logout] = useLogoutMutation();
  const { data: branding } = useGetBrandingQuery();
  const [changingPassword, setChangingPassword] = useState(false);
  const items = useMemo(() => visibleNavigation(allows), [allows]);

  const signOut = async () => {
    await logout()
      .unwrap()
      .catch(() => undefined);
    // Go to the login page without a "return to" path, so the next person starts on the Dashboard.
    navigate('/login', { replace: true });
    dispatch(clearSession());
    dispatch(baseApi.util.resetApiState());
    toast.success('Signed out');
  };

  return (
    <ShellLayout
      sidebar={{
        brand: branding?.companyName ?? 'Just Baked',
        brandMark: 'JB',
        logoUrl: branding?.logo ?? undefined,
        items,
      }}
      topbar={{
        bell: <NotificationBell />,
        userName: user?.name,
        userRole: user?.role.name,
        userMenu: [
          { label: 'Change password', onClick: () => setChangingPassword(true) },
          { label: 'Sign out', onClick: () => void signOut(), danger: true },
        ],
      }}
    >
      <RequirePermission>
        <Outlet />
      </RequirePermission>
      <ChangePasswordModal open={changingPassword} onClose={() => setChangingPassword(false)} />
    </ShellLayout>
  );
};
