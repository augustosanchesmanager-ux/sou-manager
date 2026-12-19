import type React from 'react';
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import {
  getStoredHolidayEffectsPreference,
  isHolidaySeason as checkHolidaySeason,
  setStoredHolidayEffectsPreference,
} from '../src/lib/theme/seasonalTheme';

type Theme = 'dark' | 'light';

interface ThemeContextType {
  theme: Theme;
  toggleTheme: () => void;
  isHolidaySeason: boolean;
  holidayEffectsEnabled: boolean;
  isHolidayEffectsActive: boolean;
  toggleHolidayEffects: () => void;
}

const ThemeContext = createContext<ThemeContextType | undefined>(undefined);

const getInitialTheme = (): Theme => {
  if (typeof window !== 'undefined' && window.localStorage) {
    const stored = window.localStorage.getItem('theme');
    if (stored === 'dark' || stored === 'light') return stored;

    // Respeita a preferência do SO se for explícita; caso contrário, aplica o fallback de produto (light)
    if (window.matchMedia('(prefers-color-scheme: dark)').matches) return 'dark';
  }
  // Decisão de Produto (PO, 2026-10-29): default explícito para tema claro
  return 'light';
};

export const ThemeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [theme, setTheme] = useState<Theme>(() => getInitialTheme());
  const [isHolidaySeason] = useState<boolean>(() => checkHolidaySeason());
  const [holidayEffectsEnabled, setHolidayEffectsEnabled] = useState<boolean>(() =>
    getStoredHolidayEffectsPreference(),
  );

  const isHolidayEffectsActive = isHolidaySeason && holidayEffectsEnabled;

  useEffect(() => {
    const root = window.document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    localStorage.setItem('theme', theme);
  }, [theme]);

  useEffect(() => {
    const root = window.document.documentElement;
    if (isHolidaySeason) {
      root.setAttribute('data-holiday-theme', 'active');
      root.setAttribute('data-holiday-effects', holidayEffectsEnabled ? 'active' : 'paused');
    } else {
      root.removeAttribute('data-holiday-theme');
      root.removeAttribute('data-holiday-effects');
    }
  }, [isHolidaySeason, holidayEffectsEnabled]);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  }, []);

  const toggleHolidayEffects = useCallback(() => {
    setHolidayEffectsEnabled((prev) => {
      const next = !prev;
      setStoredHolidayEffectsPreference(next);
      return next;
    });
  }, []);

  const contextValue = useMemo<ThemeContextType>(
    () => ({
      theme,
      toggleTheme,
      isHolidaySeason,
      holidayEffectsEnabled,
      isHolidayEffectsActive,
      toggleHolidayEffects,
    }),
    [theme, toggleTheme, isHolidaySeason, holidayEffectsEnabled, isHolidayEffectsActive, toggleHolidayEffects],
  );

  return (
    <ThemeContext.Provider value={contextValue}>
      {children}
    </ThemeContext.Provider>
  );
};

export const useThemeOptional = (): ThemeContextType | undefined => {
  return useContext(ThemeContext);
};

export const useTheme = () => {
  const context = useContext(ThemeContext);
  if (context === undefined) {
    throw new Error('useTheme must be used within a ThemeProvider');
  }
  return context;
};