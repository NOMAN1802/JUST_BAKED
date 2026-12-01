import { zodResolver } from '@hookform/resolvers/zod';
import { Eye, EyeOff, LockKeyhole } from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { loginSchema, type LoginInput } from '@jb/contracts';
import { Button, TextField } from '@jb/ui';
import { setSession } from '@/features/auth/authSlice';
import { useAppDispatch, useAppSelector } from '@/hooks/store';
import { errorMessage } from '@/lib/apiError';
import { useLoginMutation } from '@/services/authApi';

export const LoginPage = () => {
  const dispatch = useAppDispatch();
  const navigate = useNavigate();
  const location = useLocation();
  const { status, signedOutReason } = useAppSelector((s) => s.auth);
  const [login, { isLoading, error }] = useLoginMutation();
  const [showPassword, setShowPassword] = useState(false);
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<LoginInput>({
    resolver: zodResolver(loginSchema),
    defaultValues: { login: '', password: '' },
  });

  const from = (location.state as { from?: string } | null)?.from;
  const target = from && from !== '/login' ? from : '/';

  // After sign-in this also sends the user back to the page they asked for.
  if (status === 'authenticated') return <Navigate to={target} replace />;

  const onSubmit = handleSubmit(async (values) => {
    const result = await login(values)
      .unwrap()
      .catch(() => null);
    if (!result) return;
    dispatch(setSession(result));
    navigate(target, { replace: true });
  });

  return (
    <div className="grid min-h-screen lg:grid-cols-2">
      <aside className="relative hidden overflow-hidden bg-gradient-to-br from-brand-dark via-brand to-amber-500 p-12 text-white lg:flex lg:flex-col lg:justify-between">
        <div className="flex items-center gap-3">
          <span className="inline-flex h-11 w-11 items-center justify-center rounded-xl bg-white/15 text-lg font-bold">
            JB
          </span>
          <span className="text-xl font-bold tracking-tight">Just Baked</span>
        </div>
        <div className="max-w-md space-y-4">
          <h1 className="text-4xl leading-tight font-bold">
            From market to margin, in one system.
          </h1>
          <p className="text-white/80">
            Purchases, stock, recipes, production and real food cost for the Restaurant, Bakery,
            Catering and Frozen Food kitchens.
          </p>
        </div>
        <p className="text-sm text-white/60">Supply Management System</p>
        <div className="pointer-events-none absolute -right-24 -bottom-24 h-96 w-96 rounded-full bg-white/10" />
      </aside>

      <main className="flex items-center justify-center p-6">
        <form onSubmit={onSubmit} className="w-full max-w-sm space-y-6" noValidate>
          <div className="space-y-2">
            <span className="inline-flex h-11 w-11 items-center justify-center rounded-xl bg-brand-light text-brand lg:hidden">
              <LockKeyhole className="h-5 w-5" />
            </span>
            <h2 className="text-2xl font-bold text-slate-900">Sign in</h2>
            <p className="text-sm text-slate-500">
              Use the username or email your administrator gave you.
            </p>
          </div>

          {(error || signedOutReason) && (
            <div
              role="alert"
              className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700"
            >
              {error ? errorMessage(error, 'Could not sign in') : signedOutReason}
            </div>
          )}

          <TextField
            label="Username or email"
            autoComplete="username"
            autoFocus
            className="h-12"
            error={errors.login?.message}
            {...register('login')}
          />
          <div className="relative">
            <TextField
              label="Password"
              type={showPassword ? 'text' : 'password'}
              autoComplete="current-password"
              className="h-12 pr-11"
              error={errors.password?.message}
              {...register('password')}
            />
            <button
              type="button"
              onClick={() => setShowPassword((v) => !v)}
              className="absolute top-[34px] right-2 rounded-md p-2 text-slate-400 hover:text-slate-700"
              aria-label={showPassword ? 'Hide password' : 'Show password'}
            >
              {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>

          <Button type="submit" size="lg" className="w-full" loading={isLoading}>
            Sign in
          </Button>
          <p className="text-center text-xs text-slate-400">
            Forgot your password? Ask your administrator to reset it.
          </p>
        </form>
      </main>
    </div>
  );
};
