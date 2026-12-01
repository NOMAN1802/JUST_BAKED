import type {
  ApiSuccess,
  CreateUserInput,
  PageMeta,
  ResetPasswordInput,
  UpdateUserInput,
  UserDto,
  UserListQuery,
} from '@jb/contracts';
import { baseApi } from './baseApi';

export const usersApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    listUsers: build.query<{ data: UserDto[]; meta: PageMeta }, UserListQuery>({
      query: (params) => ({ url: '/users', params }),
      transformResponse: (r: ApiSuccess<UserDto[]>) => ({ data: r.data, meta: r.meta! }),
      providesTags: (res) => [
        { type: 'User', id: 'LIST' },
        ...(res?.data ?? []).map((u) => ({ type: 'User' as const, id: u.id })),
      ],
    }),
    createUser: build.mutation<UserDto, CreateUserInput>({
      query: (body) => ({ url: '/users', method: 'POST', body }),
      transformResponse: (r: ApiSuccess<UserDto>) => r.data,
      invalidatesTags: [
        { type: 'User', id: 'LIST' },
        { type: 'Role', id: 'LIST' },
        { type: 'Audit', id: 'LIST' },
      ],
    }),
    updateUser: build.mutation<UserDto, { id: string; body: UpdateUserInput }>({
      query: ({ id, body }) => ({ url: `/users/${id}`, method: 'PATCH', body }),
      transformResponse: (r: ApiSuccess<UserDto>) => r.data,
      invalidatesTags: (_r, _e, { id }) => [
        { type: 'User', id },
        { type: 'User', id: 'LIST' },
        { type: 'Role', id: 'LIST' },
        { type: 'Audit', id: 'LIST' },
      ],
    }),
    resetPassword: build.mutation<null, { id: string; body: ResetPasswordInput }>({
      query: ({ id, body }) => ({ url: `/users/${id}/reset-password`, method: 'POST', body }),
      invalidatesTags: (_r, _e, { id }) => [
        { type: 'User', id },
        { type: 'Audit', id: 'LIST' },
      ],
    }),
    unlockUser: build.mutation<null, string>({
      query: (id) => ({ url: `/users/${id}/unlock`, method: 'POST' }),
      invalidatesTags: (_r, _e, id) => [
        { type: 'User', id },
        { type: 'Audit', id: 'LIST' },
      ],
    }),
  }),
});

export const {
  useListUsersQuery,
  useCreateUserMutation,
  useUpdateUserMutation,
  useResetPasswordMutation,
  useUnlockUserMutation,
} = usersApi;
