import type { ReactNode } from 'react';
import { useLocation } from 'react-router-dom';
import { usePermissions } from '@/hooks/usePermissions';
import { ForbiddenPage } from '@/pages/ForbiddenPage';
import { linkForPath } from './navigation';

/** Shows "no access" for screens the user's role cannot open. The API enforces this too. */
export const RequirePermission = ({ children }: { children: ReactNode }) => {
  const { pathname } = useLocation();
  const { allows } = usePermissions();
  const link = linkForPath(pathname);
  if (link && !allows(link)) return <ForbiddenPage />;
  return <>{children}</>;
};
