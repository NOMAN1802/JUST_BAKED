import type { ApiSuccess, Health } from '@jb/contracts';
import { baseApi } from './baseApi';

export const healthApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    getHealth: build.query<Health, void>({
      query: () => '/health',
      transformResponse: (res: ApiSuccess<Health>) => res.data,
    }),
  }),
});

export const { useGetHealthQuery } = healthApi;
