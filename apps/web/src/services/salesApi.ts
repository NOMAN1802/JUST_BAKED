import type {
  ApiSuccess,
  ColumnMappingDto,
  ItemMappingDto,
  ItemMappingInput,
  ManualSalesInput,
  PageMeta,
  SalesFileInput,
  SalesPreviewDto,
  SalesRunDetailDto,
  SalesRunDto,
  SalesRunListQuery,
  SalesSyncStatusDto,
  UnmappedItemDto,
} from '@jb/contracts';
import { baseApi } from './baseApi';

const after = [
  'Sales',
  'Finished',
  'Costing',
  'Notifications',
  { type: 'Audit' as const, id: 'LIST' },
] as const;

/** FR-SAL: sales import, mapping, manual entry and the import log. */
export const salesApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    salesRuns: build.query<{ data: SalesRunDto[]; meta: PageMeta }, SalesRunListQuery>({
      query: (params) => ({ url: '/sales/runs', params }),
      transformResponse: (r: ApiSuccess<SalesRunDto[]>) => ({ data: r.data, meta: r.meta! }),
      providesTags: ['Sales'],
    }),
    salesRun: build.query<SalesRunDetailDto, string>({
      query: (id) => `/sales/runs/${id}`,
      transformResponse: (r: ApiSuccess<SalesRunDetailDto>) => r.data,
      providesTags: ['Sales'],
    }),
    previewSales: build.mutation<SalesPreviewDto, SalesFileInput>({
      query: (body) => ({ url: '/sales/import/preview', method: 'POST', body }),
      transformResponse: (r: ApiSuccess<SalesPreviewDto>) => r.data,
    }),
    importSales: build.mutation<SalesRunDetailDto, SalesFileInput>({
      query: (body) => ({ url: '/sales/import', method: 'POST', body }),
      transformResponse: (r: ApiSuccess<SalesRunDetailDto>) => r.data,
      invalidatesTags: [...after],
    }),
    manualSales: build.mutation<SalesRunDetailDto, ManualSalesInput>({
      query: (body) => ({ url: '/sales/manual', method: 'POST', body }),
      transformResponse: (r: ApiSuccess<SalesRunDetailDto>) => r.data,
      invalidatesTags: [...after],
    }),
    syncStatus: build.query<SalesSyncStatusDto, void>({
      query: () => '/sales/sync',
      transformResponse: (r: ApiSuccess<SalesSyncStatusDto>) => r.data,
      providesTags: ['Sales'],
    }),
    syncNow: build.mutation<SalesRunDetailDto, void>({
      query: () => ({ url: '/sales/sync', method: 'POST' }),
      transformResponse: (r: ApiSuccess<SalesRunDetailDto>) => r.data,
      invalidatesTags: [...after],
    }),
    unmappedItems: build.query<UnmappedItemDto[], void>({
      query: () => '/sales/unmapped',
      transformResponse: (r: ApiSuccess<UnmappedItemDto[]>) => r.data,
      providesTags: ['Sales'],
    }),
    itemMappings: build.query<ItemMappingDto[], void>({
      query: () => '/sales/mappings',
      transformResponse: (r: ApiSuccess<ItemMappingDto[]>) => r.data,
      providesTags: ['Sales'],
    }),
    mapItem: build.mutation<{ mappingId: string; imported: number }, ItemMappingInput>({
      query: (body) => ({ url: '/sales/mappings', method: 'POST', body }),
      transformResponse: (r: ApiSuccess<{ mappingId: string; imported: number }>) => r.data,
      invalidatesTags: [...after],
    }),
    columnMappings: build.query<ColumnMappingDto[], void>({
      query: () => '/sales/column-mappings',
      transformResponse: (r: ApiSuccess<ColumnMappingDto[]>) => r.data,
      providesTags: ['Sales'],
    }),
  }),
});

export const {
  useSalesRunsQuery,
  useSalesRunQuery,
  usePreviewSalesMutation,
  useImportSalesMutation,
  useManualSalesMutation,
  useSyncStatusQuery,
  useSyncNowMutation,
  useUnmappedItemsQuery,
  useItemMappingsQuery,
  useMapItemMutation,
  useColumnMappingsQuery,
} = salesApi;
