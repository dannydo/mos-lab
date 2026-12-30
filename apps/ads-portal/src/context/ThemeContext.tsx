'use client';

import '../app/suppress-warnings';
import React, { createContext, useContext, useEffect, useLayoutEffect, useMemo, useState } from 'react';
import { ConfigProvider } from 'antd';
import { getThemeCssVariables, type CoreThemeMode as ThemeMode } from '@mos-lab/shared';
import { getPortalTheme, portalModeKey, portalTheme } from '../theme/themeConfig';
import viVN from 'antd/locale/vi_VN';

interface ThemeContextType {
  themeMode: ThemeMode;
  toggleTheme: () => void;
}

const ThemeContext = createContext<ThemeContextType | undefined>(undefined);

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [themeMode, setThemeMode] = useState<ThemeMode>('light');
  const config = useMemo(() => getPortalTheme(themeMode), [themeMode]);

  useLayoutEffect(() => {
    try {
      if (localStorage.getItem(portalModeKey) === 'dark') setThemeMode('dark');
    } catch {
      // In private browsing the toggle can still work for the current tab.
    }
  }, []);

  useEffect(() => {
    const handleStorage = (event: StorageEvent) => {
      if (event.key === portalModeKey || event.key === null) {
        setThemeMode(event.newValue === 'dark' ? 'dark' : 'light');
      }
    };
    window.addEventListener('storage', handleStorage);
    return () => window.removeEventListener('storage', handleStorage);
  }, []);

  useLayoutEffect(() => {
    const root = document.documentElement;
    root.classList.toggle('dark', themeMode === 'dark');
    root.classList.toggle('dark-theme', themeMode === 'dark');
    root.classList.toggle('light', themeMode === 'light');
    root.classList.toggle('light-theme', themeMode === 'light');
    root.dataset.theme = portalTheme.id;
    root.dataset.themeBase = themeMode;
    for (const [name, value] of Object.entries(getThemeCssVariables(portalTheme, themeMode))) {
      root.style.setProperty(name, value);
    }
    const scheme = document.querySelector<HTMLMetaElement>('meta[name="color-scheme"]');
    if (scheme) scheme.content = themeMode;
  }, [themeMode]);

  const toggleTheme = () => {
    const nextTheme = themeMode === 'light' ? 'dark' : 'light';
    setThemeMode(nextTheme);
    try {
      localStorage.setItem(portalModeKey, nextTheme);
    } catch {
      // Storage is optional.
    }
  };

  return (
    <ThemeContext.Provider value={{ themeMode, toggleTheme }}>
      <ConfigProvider locale={viVN} theme={config}>
        <div className="h-full">{children}</div>
      </ConfigProvider>
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  const context = useContext(ThemeContext);
  if (!context) {
    throw new Error('useTheme must be used within a ThemeProvider');
  }
  return context;
}
