import type {
  ApiSuccess,
  FinishedDailySheetRow,
  FinishedLotDto,
  FinishedStockQuery,
  FinishedStockRow,
  LedgerRowDto,
  PageMeta,
  ProductionDto,
  ProductionInput,
  ProductionListQuery,
  ProductionOptionsDto,
  ProductionSummaryDto,
  RecipeCopyInput,
  RecipeDto,
  RecipeInput,
  RecipeListQuery,
  RecipeSummaryDto,
} from '@jb/contracts';
import { baseApi } from './baseApi';

const afterRecipe = ['Recipe', { type: 'Audit' as const, id: 'LIST' }] as const;
const afterProduction = [
  'Production',
  'Finished',
  'Stock',
  'Recipe',
  'Approvals',
  'Notifications',
  { type: 'Audit' as const, id: 'LIST' },
] as const;

/** FR-RCP recipes, FR-PRD production and FR-FGS finished stock. */
export const productionApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    listRecipes: build.query<{ data: RecipeSummaryDto[]; meta: PageMeta }, RecipeListQuery>({
      query: (params) => ({ url: '/recipes', params }),
      transformResponse: (r: ApiSuccess<RecipeSummaryDto[]>) => ({ data: r.data, meta: r.meta! }),
      providesTags: ['Recipe'],
    }),
    getRecipe: build.query<RecipeDto, { id: string; version?: string }>({
      query: ({ id, version }) => ({ url: `/recipes/${id}`, params: version ? { version } : {} }),
      transformResponse: (r: ApiSuccess<RecipeDto>) => r.data,
      providesTags: ['Recipe'],
    }),
    saveRecipe: build.mutation<
      RecipeDto & { message?: string },
      { id?: string; body: RecipeInput }
    >({
      query: ({ id, body }) => ({
        url: id ? `/recipes/${id}` : '/recipes',
        method: id ? 'PUT' : 'POST',
        body,
      }),
      transformResponse: (r: ApiSuccess<RecipeDto>) => ({ ...r.data, message: r.message }),
      invalidatesTags: [...afterRecipe],
    }),
    recipeAction: build.mutation<
      RecipeDto,
      | { id: string; action: 'activate'; versionId: string }
      | { id: string; action: 'active'; active: boolean }
      | { id: string; action: 'copy'; body: RecipeCopyInput }
    >({
      query: (a) =>
        a.action === 'activate'
          ? { url: `/recipes/${a.id}/versions/${a.versionId}/activate`, method: 'POST' }
          : a.action === 'active'
            ? { url: `/recipes/${a.id}/active`, method: 'PATCH', body: { active: a.active } }
            : { url: `/recipes/${a.id}/copy`, method: 'POST', body: a.body },
      transformResponse: (r: ApiSuccess<RecipeDto>) => r.data,
      invalidatesTags: [...afterRecipe],
    }),

    productionOptions: build.query<ProductionOptionsDto, void>({
      query: () => '/production/options',
      transformResponse: (r: ApiSuccess<ProductionOptionsDto>) => r.data,
      providesTags: ['Recipe'],
    }),
    listProductions: build.query<
      { data: ProductionSummaryDto[]; meta: PageMeta },
      ProductionListQuery
    >({
      query: (params) => ({ url: '/production', params }),
      transformResponse: (r: ApiSuccess<ProductionSummaryDto[]>) => ({
        data: r.data,
        meta: r.meta!,
      }),
      providesTags: ['Production'],
    }),
    getProduction: build.query<ProductionDto, string>({
      query: (id) => `/production/${id}`,
      transformResponse: (r: ApiSuccess<ProductionDto>) => r.data,
      providesTags: (_r, _e, id) => [{ type: 'Production', id }],
    }),
    saveProduction: build.mutation<ProductionDto, { id?: string; body: ProductionInput }>({
      query: ({ id, body }) => ({
        url: id ? `/production/${id}` : '/production',
        method: id ? 'PUT' : 'POST',
        body,
      }),
      transformResponse: (r: ApiSuccess<ProductionDto>) => r.data,
      invalidatesTags: [...afterProduction],
    }),
    productionAction: build.mutation<
      ProductionDto,
      { id: string; action: 'submit' | 'approve' | 'reject' | 'reverse'; reason?: string }
    >({
      query: ({ id, action, reason }) => ({
        url: `/production/${id}/${action}`,
        method: 'POST',
        body: reason ? { reason } : {},
      }),
      transformResponse: (r: ApiSuccess<ProductionDto>) => r.data,
      invalidatesTags: [...afterProduction],
    }),
    deleteProduction: build.mutation<null, string>({
      query: (id) => ({ url: `/production/${id}`, method: 'DELETE' }),
      invalidatesTags: [...afterProduction],
    }),

    finishedStock: build.query<
      { data: FinishedStockRow[]; meta: PageMeta; totalValue: string },
      FinishedStockQuery
    >({
      query: (params) => ({ url: '/finished-stock', params }),
      transformResponse: (r: ApiSuccess<FinishedStockRow[]> & { totalValue: string }) => ({
        data: r.data,
        meta: r.meta!,
        totalValue: r.totalValue,
      }),
      providesTags: ['Finished'],
    }),
    finishedLots: build.query<FinishedLotDto[], { foodItemId: string; all?: boolean }>({
      query: ({ foodItemId, all }) => ({
        url: `/finished-stock/items/${foodItemId}/lots`,
        params: all ? { all: 'true' } : {},
      }),
      transformResponse: (r: ApiSuccess<FinishedLotDto[]>) => r.data,
      providesTags: ['Finished'],
    }),
    finishedLedger: build.query<
      { data: LedgerRowDto[]; meta: PageMeta },
      { foodItemId: string; page: number }
    >({
      query: ({ foodItemId, page }) => ({
        url: `/finished-stock/items/${foodItemId}/ledger`,
        params: { page, limit: 50 },
      }),
      transformResponse: (r: ApiSuccess<LedgerRowDto[]>) => ({ data: r.data, meta: r.meta! }),
      providesTags: ['Finished'],
    }),
    finishedDailySheet: build.query<FinishedDailySheetRow[], string>({
      query: (date) => ({ url: '/finished-stock/daily-sheet', params: { date } }),
      transformResponse: (r: ApiSuccess<FinishedDailySheetRow[]>) => r.data,
      providesTags: ['Finished'],
    }),
  }),
});

export const {
  useListRecipesQuery,
  useGetRecipeQuery,
  useSaveRecipeMutation,
  useRecipeActionMutation,
  useProductionOptionsQuery,
  useListProductionsQuery,
  useGetProductionQuery,
  useSaveProductionMutation,
  useProductionActionMutation,
  useDeleteProductionMutation,
  useFinishedStockQuery,
  useFinishedLotsQuery,
  useFinishedLedgerQuery,
  useFinishedDailySheetQuery,
} = productionApi;
