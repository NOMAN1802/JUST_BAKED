import type {
  ApiSuccess,
  PageMeta,
  PriceHistoryDto,
  PriceHistoryQuery,
  PurchaseDto,
  PurchaseInput,
  PurchaseListQuery,
  PurchaseSummaryDto,
} from '@jb/contracts';
import { baseApi } from './baseApi';

const after = [
  'Purchase',
  'Stock',
  'Approvals',
  'Notifications',
  { type: 'Audit' as const, id: 'LIST' },
] as const;

export const purchasesApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    listPurchases: build.query<{ data: PurchaseSummaryDto[]; meta: PageMeta }, PurchaseListQuery>({
      query: (params) => ({ url: '/purchases', params }),
      transformResponse: (r: ApiSuccess<PurchaseSummaryDto[]>) => ({ data: r.data, meta: r.meta! }),
      providesTags: ['Purchase'],
    }),
    getPurchase: build.query<PurchaseDto, string>({
      query: (id) => `/purchases/${id}`,
      transformResponse: (r: ApiSuccess<PurchaseDto>) => r.data,
      providesTags: (_r, _e, id) => [{ type: 'Purchase', id }],
    }),
    savePurchase: build.mutation<PurchaseDto, { id?: string; body: PurchaseInput }>({
      query: ({ id, body }) => ({
        url: id ? `/purchases/${id}` : '/purchases',
        method: id ? 'PUT' : 'POST',
        body,
      }),
      transformResponse: (r: ApiSuccess<PurchaseDto>) => r.data,
      invalidatesTags: [...after],
    }),
    purchaseAction: build.mutation<
      PurchaseDto | null,
      { id: string; action: 'submit' | 'approve' | 'reject' | 'reverse'; reason?: string }
    >({
      query: ({ id, action, reason }) => ({
        url: `/purchases/${id}/${action}`,
        method: 'POST',
        body: reason ? { reason } : {},
      }),
      transformResponse: (r: ApiSuccess<PurchaseDto>) => r.data,
      invalidatesTags: [...after],
    }),
    deletePurchase: build.mutation<null, string>({
      query: (id) => ({ url: `/purchases/${id}`, method: 'DELETE' }),
      invalidatesTags: [...after],
    }),
    priceHistory: build.query<PriceHistoryDto, PriceHistoryQuery>({
      query: (params) => ({ url: '/purchases/price-history', params }),
      transformResponse: (r: ApiSuccess<PriceHistoryDto>) => r.data,
      providesTags: ['Purchase'],
    }),
  }),
});

export const {
  useListPurchasesQuery,
  useGetPurchaseQuery,
  useSavePurchaseMutation,
  usePurchaseActionMutation,
  useDeletePurchaseMutation,
  usePriceHistoryQuery,
} = purchasesApi;
