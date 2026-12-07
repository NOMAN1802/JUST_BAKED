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
 * Chart colours per theme. Series are categorical slots in fixed order (tomato, teal, amber),
 * set apart by hue and lightness; amber is under 3:1 on white, so multi-series charts keep a
 * legend and a table view.
 */
export const CHART_THEME = {
  light: {
    series: ['#a50e26', '#12898c', '#d9930d'],
    ink: '#6e6466',
    grid: '#e8e2df',
    cursor: '#f3efed',
    surface: '#ffffff',
  },
  dark: {
    series: ['#f0606f', '#2bb5b8', '#e8a93a'],
    ink: '#ab9fa0',
    grid: '#3a3133',
    cursor: '#30282a',
    surface: '#272022',
  },
} as const;

export const useChartTheme = () => CHART_THEME[useTheme().theme];
