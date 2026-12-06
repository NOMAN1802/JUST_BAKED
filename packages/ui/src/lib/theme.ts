import { useSyncExternalStore } from 'react';

export type Theme = 'light' | 'dark';

const KEY = 'jb-theme';
const listeners = new Set<() => void>();

const stored = (): Theme | null => {
  try {
    const v = localStorage.getItem(KEY);
    return v === 'light' || v === 'dark' ? v : null;
  } catch {
    return null;
  }
};

const systemTheme = (): Theme =>
  typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: dark)').matches
    ? 'dark'
    : 'light';

/** The saved choice, else the operating system's. */
export const getTheme = (): Theme => stored() ?? systemTheme();

/** Puts the `.dark` class on <html>. Call once before the first render to avoid a flash. */
export const applyTheme = (theme: Theme = getTheme()) => {
  if (typeof document !== 'undefined') {
    document.documentElement.classList.toggle('dark', theme === 'dark');
  }
};

export const setTheme = (theme: Theme) => {
  try {
    localStorage.setItem(KEY, theme);
  } catch {
    /* private mode: the choice lasts for this page only */
  }
  applyTheme(theme);
  listeners.forEach((l) => l());
};

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
};

/** The current theme and a toggle; every caller re-renders when it changes. */
export const useTheme = () => {
  const theme = useSyncExternalStore(subscribe, getTheme, () => 'light' as Theme);
  return { theme, toggle: () => setTheme(theme === 'dark' ? 'light' : 'dark') };
};

/**
 * Chart colours per theme. Series are categorical slots in fixed order (violet, aqua, orange),
 * checked with the dataviz validator against each theme's card surface: all checks pass; aqua and
 * orange are under 3:1 on white, so multi-series charts keep a legend and a table view.
 */
export const CHART_THEME = {
  light: {
    series: ['#6c5ffc', '#00b894', '#f47230'],
    ink: '#64708f',
    grid: '#e6e8f0',
    cursor: '#f0f1f6',
    surface: '#ffffff',
  },
  dark: {
    series: ['#9887ef', '#00a888', '#e76624'],
    ink: '#9aa0c3',
    grid: '#37375a',
    cursor: '#2e2e4c',
    surface: '#25253f',
  },
} as const;

export const useChartTheme = () => CHART_THEME[useTheme().theme];
