import type { ApiSuccess } from '@jb/contracts';
import { baseApi } from './baseApi';

export interface OrgUnit {
  id: string;
  code: string;
  name: string;
}
export interface OrgBranch extends OrgUnit {
  stores: OrgUnit[];
  kitchens: OrgUnit[];
}

export const orgApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    getOrg: build.query<OrgBranch[], void>({
      query: () => '/org',
      transformResponse: (r: ApiSuccess<OrgBranch[]>) => r.data,
      providesTags: ['Org'],
    }),
  }),
});

export const { useGetOrgQuery } = orgApi;
