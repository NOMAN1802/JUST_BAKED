import type {
  ApiSuccess,
  CostBreakdownDto,
  CostBreakdownQuery,
  MonthEndRunInput,
  MonthEndStatusDto,
  VarianceQuery,
  VarianceRow,
} from '@jb/contracts';
import { baseApi } from './baseApi';

/** FR-CST: cost breakdown, variance and month-end spreading. */
export const costingApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    costBreakdown: build.query<CostBreakdownDto, CostBreakdownQuery>({
      query: (params) => ({ url: '/costing/breakdown', params }),
      transformResponse: (r: ApiSuccess<CostBreakdownDto>) => r.data,
      providesTags: ['Production', 'Costing'],
    }),
    costVariance: build.query<VarianceRow[], VarianceQuery>({
      query: (params) => ({ url: '/costing/variance', params }),
      transformResponse: (r: ApiSuccess<VarianceRow[]>) => r.data,
      providesTags: ['Production', 'Costing'],
    }),
    monthEndStatus: build.query<MonthEndStatusDto, string>({
      query: (month) => ({ url: '/costing/month-end', params: { month } }),
      transformResponse: (r: ApiSuccess<MonthEndStatusDto>) => r.data,
      providesTags: ['Costing'],
    }),
    runMonthEnd: build.mutation<MonthEndStatusDto, MonthEndRunInput>({
      query: (body) => ({ url: '/costing/month-end', method: 'POST', body }),
      transformResponse: (r: ApiSuccess<MonthEndStatusDto>) => r.data,
      invalidatesTags: [
        'Costing',
        'Production',
        'Finished',
        { type: 'Audit' as const, id: 'LIST' },
      ],
    }),
  }),
});

export const {
  useCostBreakdownQuery,
  useCostVarianceQuery,
  useMonthEndStatusQuery,
  useRunMonthEndMutation,
} = costingApi;
