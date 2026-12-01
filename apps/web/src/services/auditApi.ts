import type { ApiSuccess, AuditListQuery, AuditLogDto, PageMeta } from '@jb/contracts';
import { baseApi } from './baseApi';

export const auditApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    listAuditLogs: build.query<{ data: AuditLogDto[]; meta: PageMeta }, AuditListQuery>({
      query: (params) => ({ url: '/audit-logs', params }),
      transformResponse: (r: ApiSuccess<AuditLogDto[]>) => ({ data: r.data, meta: r.meta! }),
      providesTags: [{ type: 'Audit', id: 'LIST' }],
    }),
  }),
});

export const { useListAuditLogsQuery } = auditApi;
