import type { ApiSuccess, CreateRoleInput, RoleDto, UpdateRoleInput } from '@jb/contracts';
import { baseApi } from './baseApi';

export const rolesApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    listRoles: build.query<RoleDto[], void>({
      query: () => '/roles',
      transformResponse: (r: ApiSuccess<RoleDto[]>) => r.data,
      providesTags: [{ type: 'Role', id: 'LIST' }],
    }),
    createRole: build.mutation<RoleDto, CreateRoleInput>({
      query: (body) => ({ url: '/roles', method: 'POST', body }),
      transformResponse: (r: ApiSuccess<RoleDto>) => r.data,
      invalidatesTags: [
        { type: 'Role', id: 'LIST' },
        { type: 'Audit', id: 'LIST' },
      ],
    }),
    updateRole: build.mutation<RoleDto, { id: string; body: UpdateRoleInput }>({
      query: ({ id, body }) => ({ url: `/roles/${id}`, method: 'PATCH', body }),
      transformResponse: (r: ApiSuccess<RoleDto>) => r.data,
      invalidatesTags: [
        { type: 'Role', id: 'LIST' },
        { type: 'Audit', id: 'LIST' },
      ],
    }),
    deleteRole: build.mutation<null, string>({
      query: (id) => ({ url: `/roles/${id}`, method: 'DELETE' }),
      invalidatesTags: [
        { type: 'Role', id: 'LIST' },
        { type: 'Audit', id: 'LIST' },
      ],
    }),
  }),
});

export const {
  useListRolesQuery,
  useCreateRoleMutation,
  useUpdateRoleMutation,
  useDeleteRoleMutation,
} = rolesApi;
