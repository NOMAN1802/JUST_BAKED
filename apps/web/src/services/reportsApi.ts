import type {
  ApiSuccess,
  DashboardDto,
  DashboardQuery,
  ReportDefinitionDto,
  ReportQuery,
  ReportResultDto,
} from '@jb/contracts';
import { baseApi } from './baseApi';

/** FR-DSH dashboard and FR-RPT reports. */
export const reportsApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    dashboard: build.query<DashboardDto, DashboardQuery>({
      query: (params) => ({ url: '/reports/dashboard', params }),
      transformResponse: (r: ApiSuccess<DashboardDto>) => r.data,
      providesTags: ['Stock', 'Production', 'Sales', 'Costing', 'Approvals'],
    }),
    reportList: build.query<ReportDefinitionDto[], void>({
      query: () => '/reports',
      transformResponse: (r: ApiSuccess<ReportDefinitionDto[]>) => r.data,
    }),
    report: build.query<ReportResultDto, { key: string } & ReportQuery>({
      query: ({ key, ...params }) => ({ url: `/reports/${key}`, params }),
      transformResponse: (r: ApiSuccess<ReportResultDto>) => r.data,
      providesTags: ['Stock', 'Production', 'Sales', 'Costing'],
    }),
  }),
});

export const { useDashboardQuery, useReportListQuery, useReportQuery } = reportsApi;
