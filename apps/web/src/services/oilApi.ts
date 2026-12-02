import type {
  ApiSuccess,
  LeftoverDto,
  LeftoverInput,
  LeftoverListQuery,
  LeftoverOptionsDto,
  LeftoverSummaryDto,
  MaterialReturnInput,
  OilBatchDto,
  OilBatchInput,
  OilBatchListQuery,
  OilBatchSummaryDto,
  OilCloseInput,
  OilOptionsDto,
  PageMeta,
  ProductionDto,
} from '@jb/contracts';
import { baseApi } from './baseApi';

const after = [
  'Oil',
  'Leftover',
  'Production',
  'Finished',
  'Stock',
  'Approvals',
  'Notifications',
  { type: 'Audit' as const, id: 'LIST' },
] as const;

/** FR-OIL oil batches, FR-LFT leftovers and material returns. */
export const oilApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    oilOptions: build.query<OilOptionsDto, void>({
      query: () => '/oil-batches/options',
      transformResponse: (r: ApiSuccess<OilOptionsDto>) => r.data,
      providesTags: ['Oil', 'Stock'],
    }),
    listOilBatches: build.query<{ data: OilBatchSummaryDto[]; meta: PageMeta }, OilBatchListQuery>({
      query: (params) => ({ url: '/oil-batches', params }),
      transformResponse: (r: ApiSuccess<OilBatchSummaryDto[]>) => ({ data: r.data, meta: r.meta! }),
      providesTags: ['Oil'],
    }),
    getOilBatch: build.query<OilBatchDto, string>({
      query: (id) => `/oil-batches/${id}`,
      transformResponse: (r: ApiSuccess<OilBatchDto>) => r.data,
      providesTags: ['Oil'],
    }),
    saveOilBatch: build.mutation<OilBatchDto, { id?: string; body: OilBatchInput }>({
      query: ({ id, body }) => ({
        url: id ? `/oil-batches/${id}` : '/oil-batches',
        method: id ? 'PUT' : 'POST',
        body,
      }),
      transformResponse: (r: ApiSuccess<OilBatchDto>) => r.data,
      invalidatesTags: [...after],
    }),
    oilAction: build.mutation<
      OilBatchDto & { message?: string },
      { id: string; path: string; body?: unknown }
    >({
      query: ({ id, path, body }) => ({
        url: `/oil-batches/${id}/${path}`,
        method: 'POST',
        body: body ?? {},
      }),
      transformResponse: (r: ApiSuccess<OilBatchDto>) => ({ ...r.data, message: r.message }),
      invalidatesTags: [...after],
    }),
    closeOilBatch: build.mutation<
      OilBatchDto & { message?: string },
      { id: string; body: OilCloseInput }
    >({
      query: ({ id, body }) => ({ url: `/oil-batches/${id}/close`, method: 'POST', body }),
      transformResponse: (r: ApiSuccess<OilBatchDto>) => ({ ...r.data, message: r.message }),
      invalidatesTags: [...after],
    }),
    deleteOilBatch: build.mutation<null, string>({
      query: (id) => ({ url: `/oil-batches/${id}`, method: 'DELETE' }),
      invalidatesTags: [...after],
    }),

    leftoverOptions: build.query<LeftoverOptionsDto, void>({
      query: () => '/leftovers/options',
      transformResponse: (r: ApiSuccess<LeftoverOptionsDto>) => r.data,
      providesTags: ['Leftover', 'Finished'],
    }),
    listLeftovers: build.query<{ data: LeftoverDto[]; meta: PageMeta }, LeftoverListQuery>({
      query: (params) => ({ url: '/leftovers', params }),
      transformResponse: (r: ApiSuccess<LeftoverDto[]>) => ({ data: r.data, meta: r.meta! }),
      providesTags: ['Leftover'],
    }),
    leftoverSummary: build.query<LeftoverSummaryDto, { from?: string; to?: string }>({
      query: (params) => ({ url: '/leftovers/summary', params }),
      transformResponse: (r: ApiSuccess<LeftoverSummaryDto>) => r.data,
      providesTags: ['Leftover'],
    }),
    getLeftover: build.query<LeftoverDto, string>({
      query: (id) => `/leftovers/${id}`,
      transformResponse: (r: ApiSuccess<LeftoverDto>) => r.data,
      providesTags: ['Leftover'],
    }),
    saveLeftover: build.mutation<LeftoverDto & { message?: string }, LeftoverInput>({
      query: (body) => ({ url: '/leftovers', method: 'POST', body }),
      transformResponse: (r: ApiSuccess<LeftoverDto>) => ({ ...r.data, message: r.message }),
      invalidatesTags: [...after],
    }),
    leftoverAction: build.mutation<
      LeftoverDto,
      { id: string; action: 'approve' | 'reject'; reason?: string }
    >({
      query: ({ id, action, reason }) => ({
        url: `/leftovers/${id}/${action}`,
        method: 'POST',
        body: reason ? { reason } : {},
      }),
      transformResponse: (r: ApiSuccess<LeftoverDto>) => r.data,
      invalidatesTags: [...after],
    }),
    returnMaterial: build.mutation<
      ProductionDto,
      { productionId: string; body: MaterialReturnInput }
    >({
      query: ({ productionId, body }) => ({
        url: `/production/${productionId}/returns`,
        method: 'POST',
        body,
      }),
      transformResponse: (r: ApiSuccess<ProductionDto>) => r.data,
      invalidatesTags: [...after],
    }),
  }),
});

export const {
  useOilOptionsQuery,
  useListOilBatchesQuery,
  useGetOilBatchQuery,
  useSaveOilBatchMutation,
  useOilActionMutation,
  useCloseOilBatchMutation,
  useDeleteOilBatchMutation,
  useLeftoverOptionsQuery,
  useListLeftoversQuery,
  useLeftoverSummaryQuery,
  useGetLeftoverQuery,
  useSaveLeftoverMutation,
  useLeftoverActionMutation,
  useReturnMaterialMutation,
} = oilApi;
