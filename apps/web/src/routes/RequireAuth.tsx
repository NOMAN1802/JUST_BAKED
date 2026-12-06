import { Loader2 } from 'lucide-react';
import { useEffect, type ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { restoreSession } from '@/features/auth/authSlice';
import { useAppDispatch, useAppSelector } from '@/hooks/store';

export const FullPageLoader = () => (
  <div className="flex h-screen items-center justify-center text-fg-subtle">
    <Loader2 className="h-6 w-6 animate-spin" aria-label="Loading" />
  </div>
);

/** Resumes the session on first load, then sends signed-out users to the login page. */
export const RequireAuth = ({ children }: { children: ReactNode }) => {
  const status = useAppSelector((s) => s.auth.status);
  const dispatch = useAppDispatch();
  const location = useLocation();

  useEffect(() => {
    if (status === 'unknown') void dispatch(restoreSession());
  }, [status, dispatch]);

  if (status === 'unknown' || status === 'restoring') return <FullPageLoader />;
  if (status === 'anonymous')
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  return <>{children}</>;
};
