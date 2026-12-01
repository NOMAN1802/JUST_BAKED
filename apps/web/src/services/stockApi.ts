import type {
  AdjustmentDto,
  AdjustmentInput,
  AdjustmentListQuery,
  ApiSuccess,
  ApprovalItem,
  DailySheetRow,
  LedgerRowDto,
  LiveStockQuery,
  LiveStockRow,
  LotDto,
  NotificationDto,
  NotificationRules,
  OpeningStockDto,
  OpeningStockInput,
  PageMeta,
  StockAlertDto,
} from '@jb/contracts';
import { baseApi } from './baseApi';

const after = [
  'Adjustment',
  'Stock',
  'Approvals',
  'Notifications',
  { type: 'Audit' as const, id: 'LIST' },
] as const;

export const stockApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    liveStock: build.query<
      { data: LiveStockRow[]; meta: PageMeta; totalValue: string },
      LiveStockQuery
    >({
      query: (params) => ({ url: '/stock/live', params }),
      transformResponse: (r: ApiSuccess<LiveStockRow[]> & { totalValue: string }) => ({
        data: r.data,
        meta: r.meta!,
        totalValue: r.totalValue,
      }),
      providesTags: ['Stock'],
    }),
    stockAlerts: build.query<StockAlertDto[], void>({
      query: () => '/stock/alerts',
      transformResponse: (r: ApiSuccess<StockAlertDto[]>) => r.data,
      providesTags: ['Stock'],
    }),
    materialLots: build.query<LotDto[], { materialId: string; all?: boolean }>({
      query: ({ materialId, all }) => ({
        url: `/stock/materials/${materialId}/lots`,
        params: all ? { all: 'true' } : {},
      }),
      transformResponse: (r: ApiSuccess<LotDto[]>) => r.data,
      providesTags: ['Stock'],
    }),
    materialLedger: build.query<
      { data: LedgerRowDto[]; meta: PageMeta },
      { materialId: string; page: number }
    >({
      query: ({ materialId, page }) => ({
        url: `/stock/materials/${materialId}/ledger`,
        params: { page, limit: 25 },
      }),
      transformResponse: (r: ApiSuccess<LedgerRowDto[]>) => ({ data: r.data, meta: r.meta! }),
      providesTags: ['Stock'],
    }),
    dailySheet: build.query<DailySheetRow[], string>({
      query: (date) => ({ url: '/stock/daily-sheet', params: { date } }),
      transformResponse: (r: ApiSuccess<DailySheetRow[]>) => r.data,
      providesTags: ['Stock'],
    }),
    openingStock: build.query<OpeningStockDto, void>({
      query: () => '/stock/opening',
      transformResponse: (r: ApiSuccess<OpeningStockDto>) => r.data,
      providesTags: ['Stock'],
    }),
    setOpeningStock: build.mutation<
      OpeningStockDto,
      { materialId: string; body: OpeningStockInput }
    >({
      query: ({ materialId, body }) => ({
        url: `/stock/opening/${materialId}`,
        method: 'PUT',
        body,
      }),
      transformResponse: (r: ApiSuccess<OpeningStockDto>) => r.data,
      invalidatesTags: [...after],
    }),
    openingLock: build.mutation<OpeningStockDto, { lock: boolean; reason?: string }>({
      query: ({ lock, reason }) => ({
        url: `/stock/opening/${lock ? 'lock' : 'unlock'}`,
        method: 'POST',
        body: reason ? { reason } : {},
      }),
      transformResponse: (r: ApiSuccess<OpeningStockDto>) => r.data,
      invalidatesTags: [...after],
    }),
    listAdjustments: build.query<{ data: AdjustmentDto[]; meta: PageMeta }, AdjustmentListQuery>({
      query: (params) => ({ url: '/adjustments', params }),
      transformResponse: (r: ApiSuccess<AdjustmentDto[]>) => ({ data: r.data, meta: r.meta! }),
      providesTags: ['Adjustment'],
    }),
    getAdjustment: build.query<AdjustmentDto, string>({
      query: (id) => `/adjustments/${id}`,
      transformResponse: (r: ApiSuccess<AdjustmentDto>) => r.data,
      providesTags: (_r, _e, id) => [{ type: 'Adjustment', id }],
    }),
    saveAdjustment: build.mutation<AdjustmentDto, { id?: string; body: AdjustmentInput }>({
      query: ({ id, body }) => ({
        url: id ? `/adjustments/${id}` : '/adjustments',
        method: id ? 'PUT' : 'POST',
        body,
      }),
      transformResponse: (r: ApiSuccess<AdjustmentDto>) => r.data,
      invalidatesTags: [...after],
    }),
    adjustmentAction: build.mutation<
      AdjustmentDto,
      { id: string; action: 'submit' | 'approve' | 'reject'; reason?: string }
    >({
      query: ({ id, action, reason }) => ({
        url: `/adjustments/${id}/${action}`,
        method: 'POST',
        body: reason ? { reason } : {},
      }),
      transformResponse: (r: ApiSuccess<AdjustmentDto>) => r.data,
      invalidatesTags: [...after],
    }),
    deleteAdjustment: build.mutation<null, string>({
      query: (id) => ({ url: `/adjustments/${id}`, method: 'DELETE' }),
      invalidatesTags: [...after],
    }),
    approvals: build.query<(ApprovalItem & { own: boolean })[], void>({
      query: () => '/approvals',
      transformResponse: (r: ApiSuccess<(ApprovalItem & { own: boolean })[]>) => r.data,
      providesTags: ['Approvals'],
    }),
    notifications: build.query<{ data: NotificationDto[]; unread: number }, void>({
      query: () => '/notifications',
      providesTags: ['Notifications'],
    }),
    markNotification: build.mutation<null, string | 'all'>({
      query: (id) => ({
        url: id === 'all' ? '/notifications/read-all' : `/notifications/${id}/read`,
        method: 'POST',
      }),
      invalidatesTags: ['Notifications'],
    }),
    notificationRules: build.query<NotificationRules, void>({
      query: () => '/notifications/rules',
      transformResponse: (r: ApiSuccess<NotificationRules>) => r.data,
      providesTags: ['Settings'],
    }),
    saveNotificationRules: build.mutation<NotificationRules, NotificationRules>({
      query: (body) => ({ url: '/notifications/rules', method: 'PUT', body }),
      invalidatesTags: ['Settings', { type: 'Audit', id: 'LIST' }],
    }),
  }),
});

export const {
  useLiveStockQuery,
  useStockAlertsQuery,
  useMaterialLotsQuery,
  useMaterialLedgerQuery,
  useDailySheetQuery,
  useOpeningStockQuery,
  useSetOpeningStockMutation,
  useOpeningLockMutation,
  useListAdjustmentsQuery,
  useGetAdjustmentQuery,
  useSaveAdjustmentMutation,
  useAdjustmentActionMutation,
  useDeleteAdjustmentMutation,
  useApprovalsQuery,
  useNotificationsQuery,
  useMarkNotificationMutation,
  useNotificationRulesQuery,
  useSaveNotificationRulesMutation,
} = stockApi;
