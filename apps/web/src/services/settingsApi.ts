import type {
  ApiSuccess,
  Branding,
  FIXED_LOCALE_SETTINGS,
  Settings,
  SettingsUpdate,
} from '@jb/contracts';
import { baseApi } from './baseApi';

export interface SettingsResponse {
  values: Settings;
  fixed: typeof FIXED_LOCALE_SETTINGS;
}

export const settingsApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    getSettings: build.query<SettingsResponse, void>({
      query: () => '/settings',
      transformResponse: (r: ApiSuccess<SettingsResponse>) => r.data,
      providesTags: ['Settings'],
    }),
    updateSettings: build.mutation<SettingsResponse, SettingsUpdate>({
      query: (body) => ({ url: '/settings', method: 'PATCH', body }),
      transformResponse: (r: ApiSuccess<SettingsResponse>) => r.data,
      invalidatesTags: ['Settings', 'Branding', { type: 'Audit', id: 'LIST' }],
    }),
    getBranding: build.query<Branding, void>({
      query: () => '/settings/branding',
      transformResponse: (r: ApiSuccess<Branding>) => r.data,
      providesTags: ['Branding'],
    }),
  }),
});

export const { useGetSettingsQuery, useUpdateSettingsMutation, useGetBrandingQuery } = settingsApi;
