import type {
  ApiSuccess,
  ImportResult,
  MasterListQuery,
  MasterResourceKey,
  PageMeta,
} from '@jb/contracts';
import { baseApi } from './baseApi';

/** Any master-data row as the generic screens see it. */
export type MasterRow = { id: string; active: boolean } & Record<string, unknown>;

const tag = (resource: MasterResourceKey) => ({ type: 'Master' as const, id: resource });

export const masterApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    listMaster: build.query<
      { data: MasterRow[]; meta: PageMeta },
      { resource: MasterResourceKey; params?: MasterListQuery }
    >({
      query: ({ resource, params }) => ({ url: `/master/${resource}`, params }),
      transformResponse: (r: ApiSuccess<MasterRow[]>) => ({ data: r.data, meta: r.meta! }),
      providesTags: (_r, _e, { resource }) => [tag(resource)],
    }),
    createMaster: build.mutation<MasterRow, { resource: MasterResourceKey; body: unknown }>({
      query: ({ resource, body }) => ({ url: `/master/${resource}`, method: 'POST', body }),
      transformResponse: (r: ApiSuccess<MasterRow>) => r.data,
      // Other lists show this one's names (e.g. materials show categories), so refresh them all.
      invalidatesTags: ['Master', { type: 'Audit', id: 'LIST' }, 'Org'],
    }),
    updateMaster: build.mutation<
      MasterRow,
      { resource: MasterResourceKey; id: string; body: unknown }
    >({
      query: ({ resource, id, body }) => ({
        url: `/master/${resource}/${id}`,
        method: 'PATCH',
        body,
      }),
      transformResponse: (r: ApiSuccess<MasterRow>) => r.data,
      invalidatesTags: ['Master', { type: 'Audit', id: 'LIST' }, 'Org'],
    }),
    deleteMaster: build.mutation<null, { resource: MasterResourceKey; id: string }>({
      query: ({ resource, id }) => ({ url: `/master/${resource}/${id}`, method: 'DELETE' }),
      invalidatesTags: ['Master', { type: 'Audit', id: 'LIST' }, 'Org'],
    }),
    importMaster: build.mutation<
      ImportResult,
      { resource: MasterResourceKey; file: File; dryRun: boolean }
    >({
      query: ({ resource, file, dryRun }) => ({
        url: `/master/${resource}/import`,
        method: 'POST',
        params: { dryRun },
        body: file,
        headers: { 'Content-Type': 'application/octet-stream' },
      }),
      transformResponse: (r: ApiSuccess<ImportResult>) => r.data,
      invalidatesTags: (_r, _e, { dryRun }) =>
        dryRun ? [] : ['Master', { type: 'Audit', id: 'LIST' }, 'Org'],
    }),
  }),
});

export const {
  useListMasterQuery,
  useCreateMasterMutation,
  useUpdateMasterMutation,
  useDeleteMasterMutation,
  useImportMasterMutation,
} = masterApi;
