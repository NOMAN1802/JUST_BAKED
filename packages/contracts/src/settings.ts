/** Setting keys and their defaults (FR-SET-11, FR-USR-07). */
export const SETTING_DEFAULTS = {
  'company.name': 'Just Baked',
  'session.idleMinutes': 30,
  'auth.maxFailedLogins': 5,
  'auth.lockMinutes': 15,
} as const;

export type SettingKey = keyof typeof SETTING_DEFAULTS;
