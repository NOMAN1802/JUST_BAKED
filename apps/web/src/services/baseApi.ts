import {
  createApi,
  fetchBaseQuery,
  type BaseQueryFn,
  type FetchArgs,
  type FetchBaseQueryError,
} from '@reduxjs/toolkit/query/react';
import { clearSession, setSession, type AuthState } from '@/features/auth/authSlice';
import { refreshSession } from './session';

const rawBaseQuery = fetchBaseQuery({
  baseUrl: import.meta.env.VITE_API_BASE_URL ?? '/api/v1',
  credentials: 'include',
  prepareHeaders: (headers, { getState }) => {
    const token = (getState() as { auth: AuthState }).auth.accessToken;
    if (token) headers.set('authorization', `Bearer ${token}`);
    return headers;
  },
});

const isAuthCall = (args: string | FetchArgs) => {
  const url = typeof args === 'string' ? args : args.url;
  return url.startsWith('/auth/login') || url.startsWith('/auth/refresh');
};

/** On a 401, refresh the session once and retry; if that fails, sign the user out. */
const baseQueryWithReauth: BaseQueryFn<string | FetchArgs, unknown, FetchBaseQueryError> = async (
  args,
  api,
  extra,
) => {
  let result = await rawBaseQuery(args, api, extra);
  if (result.error?.status !== 401 || isAuthCall(args)) return result;

  const refreshed = await refreshSession();
  if (refreshed.ok) {
    api.dispatch(setSession(refreshed.data));
    result = await rawBaseQuery(args, api, extra);
  } else {
    api.dispatch(clearSession({ reason: refreshed.message }));
  }
  return result;
};

/** Single RTK Query API. Feature modules add endpoints with `baseApi.injectEndpoints`. */
export const baseApi = createApi({
  reducerPath: 'api',
  baseQuery: baseQueryWithReauth,
  tagTypes: [
    'User',
    'Role',
    'Audit',
    'Org',
    'Master',
    'Settings',
    'Branding',
    'Purchase',
    'Adjustment',
    'Stock',
    'Approvals',
    'Notifications',
    'Recipe',
    'Production',
    'Finished',
    'Oil',
    'Leftover',
    'Costing',
    'Sales',
  ],
  endpoints: () => ({}),
});
