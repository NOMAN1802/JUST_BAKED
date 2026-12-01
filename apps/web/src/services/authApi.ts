import type {
  ApiSuccess,
  AuthUser,
  ChangePasswordInput,
  LoginInput,
  LoginResult,
} from '@jb/contracts';
import { baseApi } from './baseApi';

export const authApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    login: build.mutation<LoginResult, LoginInput>({
      query: (body) => ({ url: '/auth/login', method: 'POST', body }),
      transformResponse: (r: ApiSuccess<LoginResult>) => r.data,
    }),
    logout: build.mutation<null, void>({
      query: () => ({ url: '/auth/logout', method: 'POST' }),
    }),
    me: build.query<AuthUser, void>({
      query: () => '/auth/me',
      transformResponse: (r: ApiSuccess<AuthUser>) => r.data,
    }),
    changePassword: build.mutation<null, ChangePasswordInput>({
      query: (body) => ({ url: '/auth/change-password', method: 'POST', body }),
    }),
  }),
});

export const { useLoginMutation, useLogoutMutation, useChangePasswordMutation } = authApi;
