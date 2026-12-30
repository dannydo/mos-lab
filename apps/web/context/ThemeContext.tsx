'use client';

import '../app/suppress-warnings';
import React, { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useState } from 'react';
import { ConfigProvider } from 'antd';
import viVN from 'antd/locale/vi_VN';
import { applyAntCssVariables, buildAntdThemeConfig } from './buildAntdThemeConfig';
import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import timezone from 'dayjs/plugin/timezone';
import updateLocale from 'dayjs/plugin/updateLocale';
import relativeTime from 'dayjs/plugin/relativeTime';
import 'dayjs/locale/vi';
import { safeStorage } from '../lib/safe-storage';
import {
  coreThemeRegistry,
  DEFAULT_CORE_THEME_ID,
  defineTheme,
  getDensityMeasurements,
  getThemeCssVariables,
  isDesktopDensity,
  resolveDensityProfile,
  isAdminOrSuperAdminRole,
  type CoreThemeDefinition,
  type CoreThemeMode,
  type DensityProfile,
  type DesktopDensity,
  type ThemeColors,
  type ThemePresetInput,
} from '@mos-lab/shared';
import { useResponsiveTier } from '../hooks/useResponsiveTier';

// Force Asia/Ho_Chi_Minh (UTC+7) timezone and Monday-First weekStart (1 = Monday) across entire application
dayjs.extend(utc);
dayjs.extend(timezone);
dayjs.extend(updateLocale);
dayjs.extend(relativeTime);
dayjs.tz.setDefault('Asia/Ho_Chi_Minh');
dayjs.locale('vi');
dayjs.updateLocale('vi', {
  weekStart: 1,
});
dayjs.updateLocale('en', {
  weekStart: 1,
});

type ThemeMode = CoreThemeMode;
export type ThemePreference = ThemeMode | 'auto';

export const DESKTOP_DENSITY_STORAGE_KEY = 'mos_desktop_density';
export const CORE_THEME_STORAGE_KEY = 'mos_core_theme';
export const CUSTOM_THEMES_STORAGE_KEY = 'mos_custom_themes';
export const THEME_MODE_STORAGE_KEY = 'mos_theme';
export const THEME_PREFERENCE_STORAGE_KEY = 'mos_theme_preference';

function parseCustomThemes(raw: string | null): Record<string, ThemePresetInput> {
  const parsed = raw && JSON.parse(raw);
  return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
}

function readSystemThemeMode(): ThemeMode {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return 'dark';
  }
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

function isThemePreference(value: unknown): value is ThemePreference {
  return value === 'light' || value === 'dark' || value === 'auto';
}

function syncHeadThemeMetaTags(themeColor: string, colorSchemeContent: 'light' | 'dark' | 'light dark'): void {
  if (typeof document === 'undefined' || !document.head) return;
  let schemeMeta = document.querySelector<HTMLMetaElement>('meta[name="color-scheme"]');
  if (!schemeMeta) {
    schemeMeta = document.createElement('meta');
    schemeMeta.name = 'color-scheme';
    document.head.appendChild(schemeMeta);
  }
  schemeMeta.content = colorSchemeContent;

  const existingThemeMetas = Array.from(document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]'));
  if (existingThemeMetas.length === 0) {
    const meta = document.createElement('meta');
    meta.name = 'theme-color';
    meta.content = themeColor;
    document.head.appendChild(meta);
    return;
  }
  existingThemeMetas.forEach((meta) => {
    meta.removeAttribute('media');
    meta.content = themeColor;
  });
}

export interface AvailableThemeItem {
  id: string;
  label: string;
  description?: string;
  base: CoreThemeMode;
  isCustom?: boolean;
  colors: ThemeColors;
}

interface ThemeContextType {
  coreThemeId: string;
  themeId: string;
  availableCoreThemes: ReadonlyArray<AvailableThemeItem>;
  setCoreThemeId: (themeId: string) => void;
  setThemeId: (themeId: string) => void;
  themeMode: ThemeMode;
  themePreference: ThemePreference;
  systemThemeMode: ThemeMode;
  setThemeMode: (mode: ThemeMode) => void;
  setThemePreference: (preference: ThemePreference) => void;
  toggleTheme: () => void;
  /** Saved preference used whenever the viewport is not a phone. */
  desktopDensity: DesktopDensity;
  /** The active profile after applying the mobile touch-safety policy. */
  effectiveDensity: DensityProfile;
  setDesktopDensity: (density: DesktopDensity) => void;
  saveCustomTheme: (input: ThemePresetInput) => void;
  deleteCustomTheme: (themeId: string) => void;
  activeThemeDefinition: CoreThemeDefinition;
  canManageThemes: boolean;
}

const ThemeContext = createContext<ThemeContextType | undefined>(undefined);

export function ThemeProvider({ children, defaultIsAdmin }: { children: React.ReactNode; defaultIsAdmin?: boolean }) {
  // Hydrate the same Ant class names the server rendered, then apply browser preferences before paint.
  const [mounted, setMounted] = useState(false);
  useLayoutEffect(() => setMounted(true), []);

  const [isAdmin, setIsAdmin] = useState<boolean>(() => {
    if (typeof defaultIsAdmin === 'boolean') {
      return defaultIsAdmin;
    }
    try {
      const userStr = safeStorage.getItem('mos_user');
      if (!userStr) return false;
      const user = JSON.parse(userStr);
      return isAdminOrSuperAdminRole(user?.role);
    } catch {
      return false;
    }
  });

  useEffect(() => {
    if (typeof defaultIsAdmin === 'boolean') return;
    const checkRole = () => {
      try {
        const userStr = safeStorage.getItem('mos_user');
        if (!userStr) {
          setIsAdmin(false);
          return;
        }
        const user = JSON.parse(userStr);
        setIsAdmin(isAdminOrSuperAdminRole(user?.role));
      } catch {
        setIsAdmin(false);
      }
    };
    checkRole();
    window.addEventListener('storage', checkRole);
    return () => window.removeEventListener('storage', checkRole);
  }, [defaultIsAdmin]);
  const [customThemes, setCustomThemes] = useState<Record<string, ThemePresetInput>>(() => {
    try {
      const saved = safeStorage.getItem(CUSTOM_THEMES_STORAGE_KEY);
      return parseCustomThemes(saved);
    } catch {
      return {};
    }
  });

  const mergedThemeRegistry = React.useMemo<Record<string, CoreThemeDefinition>>(() => {
    const registry: Record<string, CoreThemeDefinition> = { ...coreThemeRegistry };
    for (const [id, input] of Object.entries(customThemes)) {
      try {
        if (input.id === id && id) registry[id] = defineTheme(input);
      } catch (e) {
        console.error('Invalid custom theme', id, e);
      }
    }
    return registry;
  }, [customThemes]);

  const [coreThemeId, setCoreThemeIdState] = useState(() => {
    const saved = safeStorage.getItem(CORE_THEME_STORAGE_KEY);
    return saved && Object.hasOwn(mergedThemeRegistry, saved) ? saved : DEFAULT_CORE_THEME_ID;
  });

  const storedTheme = Object.hasOwn(mergedThemeRegistry, coreThemeId)
    ? mergedThemeRegistry[coreThemeId]
    : coreThemeRegistry[DEFAULT_CORE_THEME_ID];

  const coreTheme = mounted ? storedTheme : coreThemeRegistry[DEFAULT_CORE_THEME_ID];
  const [systemThemeMode, setSystemThemeMode] = useState<ThemeMode>('dark');

  const [storedPreference, setThemePreferenceState] = useState<ThemePreference>(() => {
    const savedPref = safeStorage.getItem(THEME_PREFERENCE_STORAGE_KEY);
    if (isThemePreference(savedPref)) {
      return savedPref;
    }
    const savedMode = safeStorage.getItem(THEME_MODE_STORAGE_KEY);
    if (savedMode === 'light' || savedMode === 'dark') {
      return savedMode;
    }
    return storedTheme.defaultMode;
  });

  const themePreference = mounted ? storedPreference : coreTheme.defaultMode;
  const themeMode: ThemeMode = themePreference === 'auto' ? systemThemeMode : themePreference;

  useLayoutEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
    const syncSystemMode = (matches: boolean) => {
      setSystemThemeMode(matches ? 'dark' : 'light');
    };
    syncSystemMode(mediaQuery.matches);
    const handleChange = (event: MediaQueryListEvent) => syncSystemMode(event.matches);
    if (typeof mediaQuery.addEventListener === 'function') {
      mediaQuery.addEventListener('change', handleChange);
      return () => mediaQuery.removeEventListener('change', handleChange);
    }
    mediaQuery.addListener?.(handleChange);
    return () => mediaQuery.removeListener?.(handleChange);
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleStorageSync = (event: StorageEvent) => {
      if (event.key === null) {
        setCoreThemeIdState(DEFAULT_CORE_THEME_ID);
        setThemePreferenceState(coreThemeRegistry[DEFAULT_CORE_THEME_ID].defaultMode);
        setCustomThemes({});
      } else if (event.key === THEME_PREFERENCE_STORAGE_KEY) {
        if (isThemePreference(event.newValue)) {
          setThemePreferenceState(event.newValue);
        } else if (event.newValue === null) {
          const fallbackMode = safeStorage.getItem(THEME_MODE_STORAGE_KEY);
          setThemePreferenceState(
            fallbackMode === 'light' || fallbackMode === 'dark' ? fallbackMode : coreTheme.defaultMode
          );
        }
      } else if (event.key === THEME_MODE_STORAGE_KEY) {
        const pref = safeStorage.getItem(THEME_PREFERENCE_STORAGE_KEY);
        if (pref !== 'auto' && (event.newValue === 'light' || event.newValue === 'dark')) {
          setThemePreferenceState(event.newValue);
        }
      } else if (event.key === CORE_THEME_STORAGE_KEY) {
        // The custom registry's storage event may arrive in the same render batch.
        setCoreThemeIdState(event.newValue || DEFAULT_CORE_THEME_ID);
      } else if (event.key === CUSTOM_THEMES_STORAGE_KEY) {
        try {
          setCustomThemes(parseCustomThemes(event.newValue));
        } catch {
          // ignore malformed custom theme JSON from another tab
        }
      }
    };
    window.addEventListener('storage', handleStorageSync);
    return () => window.removeEventListener('storage', handleStorageSync);
  }, [coreTheme.defaultMode]);

  const availableCoreThemes = React.useMemo<AvailableThemeItem[]>(() => {
    return Object.values(mergedThemeRegistry).map((def) => {
      const modeDef = def.modes[themeMode] ?? def.modes[def.defaultMode];
      return {
        id: def.id,
        label: def.label,
        description: def.description,
        base: themeMode,
        isCustom: Boolean(customThemes[def.id]),
        colors: modeDef.colors,
      };
    });
  }, [mergedThemeRegistry, customThemes, themeMode]);
  const [storedDensity, setDesktopDensityState] = useState<DesktopDensity>(() => {
    const saved = safeStorage.getItem(DESKTOP_DENSITY_STORAGE_KEY);
    return isDesktopDensity(saved) ? saved : 'standard';
  });
  const desktopDensity = mounted ? storedDensity : 'standard';
  const responsiveTier = useResponsiveTier();
  const effectiveDensity = resolveDensityProfile(desktopDensity, responsiveTier);

  const antdThemeConfig = useMemo(
    () => buildAntdThemeConfig({ mode: themeMode, coreTheme, density: getDensityMeasurements(effectiveDensity) }),
    [coreTheme, effectiveDensity, themeMode]
  );

  useLayoutEffect(() => {
    if (!mounted) return;
    const root = document.documentElement;
    root.classList.toggle('dark', themeMode === 'dark');
    root.classList.toggle('dark-theme', themeMode === 'dark');
    root.classList.toggle('light-theme', themeMode === 'light');
    for (const cls of Array.from(root.classList)) {
      if (cls.startsWith('theme-')) root.classList.remove(cls);
    }
    root.classList.add(`theme-${coreTheme.id.replace(/\s+/g, '-')}`);

    const { colors, semantic } = coreTheme.modes[themeMode];
    const variables = getThemeCssVariables(coreTheme, themeMode);
    for (const [name, value] of Object.entries(variables)) {
      root.style.setProperty(name, value);
    }
    applyAntCssVariables(root.style, antdThemeConfig);
    root.style.setProperty('--mos-motion-fast', `${coreTheme.motion.fast}ms`);
    root.style.setProperty('--mos-motion-standard', `${coreTheme.motion.standard}ms`);
    root.style.setProperty('--mos-motion-slow', `${coreTheme.motion.slow}ms`);
    root.style.setProperty('--mos-motion-easing', coreTheme.motion.easing);
    root.style.setProperty('--mos-sidebar-active-bg', semantic.accent);
    root.style.setProperty('--mos-sidebar-active-text', semantic.accentContrast);
    root.style.setProperty('--mos-sidebar-hover-bg', variables['--mos-accent-soft']);
    root.style.setProperty('--mos-sidebar-hover-text', semantic.text);
    root.style.setProperty('--mos-sidebar-submenu-open-bg', variables['--mos-accent-soft']);
    root.style.setProperty('--mos-sidebar-submenu-open-text', variables['--mos-accent-text']);

    root.dataset.uiDensity = effectiveDensity;
    root.dataset.desktopDensity = desktopDensity;
    root.dataset.theme = coreTheme.id;
    root.dataset.themeBase = themeMode;
    root.dataset.themePreference = themePreference;
    root.style.backgroundColor = colors.bgLayout;
    syncHeadThemeMetaTags(colors.bgLayout, themePreference === 'auto' ? 'light dark' : themeMode);
  }, [antdThemeConfig, coreTheme, desktopDensity, effectiveDensity, mounted, themeMode, themePreference]);

  const setThemePreference = useCallback((preference: ThemePreference) => {
    setThemePreferenceState(preference);
    safeStorage.setItem(THEME_PREFERENCE_STORAGE_KEY, preference);
    const resolved: ThemeMode = preference === 'auto' ? readSystemThemeMode() : preference;
    safeStorage.setItem(THEME_MODE_STORAGE_KEY, resolved);
  }, []);

  const setThemeMode = useCallback(
    (mode: ThemeMode) => {
      setThemePreference(mode);
    },
    [setThemePreference]
  );

  const toggleTheme = useCallback(() => {
    const nextTheme = themeMode === 'light' ? 'dark' : 'light';
    setThemePreference(nextTheme);
  }, [setThemePreference, themeMode]);

  const setDesktopDensity = useCallback((density: DesktopDensity) => {
    setDesktopDensityState(density);
    safeStorage.setItem(DESKTOP_DENSITY_STORAGE_KEY, density);
  }, []);

  const setCoreThemeId = useCallback(
    (themeId: string) => {
      const target = mergedThemeRegistry[themeId];
      if (!target || !Object.hasOwn(mergedThemeRegistry, themeId)) return;
      setCoreThemeIdState(themeId);
      safeStorage.setItem(CORE_THEME_STORAGE_KEY, themeId);

      // Preserve the current mode on reload, including the default before a user's first toggle.
      safeStorage.setItem(THEME_PREFERENCE_STORAGE_KEY, themePreference);
    },
    [mergedThemeRegistry, themePreference]
  );

  const saveCustomTheme = useCallback(
    (input: ThemePresetInput) => {
      if (!isAdmin) {
        console.warn('Unauthorized: Only admins can create or edit themes.');
        return;
      }
      try {
        defineTheme(input); // Validate definition
        const updated = { ...customThemes, [input.id]: input };
        setCustomThemes(updated);
        safeStorage.setItem(CUSTOM_THEMES_STORAGE_KEY, JSON.stringify(updated));
        setCoreThemeIdState(input.id);
        safeStorage.setItem(CORE_THEME_STORAGE_KEY, input.id);
        setThemePreference(input.base);
      } catch (err) {
        console.error('Failed to save custom theme', err);
      }
    },
    [customThemes, isAdmin, setThemePreference]
  );

  const deleteCustomTheme = useCallback(
    (id: string) => {
      if (!isAdmin) {
        console.warn('Unauthorized: Only admins can delete themes.');
        return;
      }
      if (coreThemeRegistry[id]) return;
      const updated = { ...customThemes };
      delete updated[id];
      setCustomThemes(updated);
      safeStorage.setItem(CUSTOM_THEMES_STORAGE_KEY, JSON.stringify(updated));
      if (coreThemeId === id) {
        setCoreThemeId(DEFAULT_CORE_THEME_ID);
      }
    },
    [coreThemeId, customThemes, isAdmin, setCoreThemeId]
  );

  const themeContextValue = useMemo<ThemeContextType>(
    () => ({
      coreThemeId: coreTheme.id,
      themeId: coreTheme.id,
      availableCoreThemes,
      setCoreThemeId,
      setThemeId: setCoreThemeId,
      themeMode,
      themePreference,
      systemThemeMode,
      setThemeMode,
      setThemePreference,
      toggleTheme,
      desktopDensity,
      effectiveDensity,
      setDesktopDensity,
      saveCustomTheme,
      deleteCustomTheme,
      activeThemeDefinition: coreTheme,
      canManageThemes: mounted ? isAdmin : Boolean(defaultIsAdmin),
    }),
    [
      availableCoreThemes,
      coreTheme,
      defaultIsAdmin,
      deleteCustomTheme,
      desktopDensity,
      effectiveDensity,
      isAdmin,
      mounted,
      saveCustomTheme,
      setCoreThemeId,
      setDesktopDensity,
      setThemeMode,
      setThemePreference,
      systemThemeMode,
      themeMode,
      themePreference,
      toggleTheme,
    ]
  );

  return (
    <ThemeContext.Provider value={themeContextValue}>
      <ConfigProvider
        locale={viVN}
        pagination={{
          showSizeChanger: true,
        }}
        theme={antdThemeConfig}
      >
        <div>{children}</div>
      </ConfigProvider>
    </ThemeContext.Provider>
  );
}

const defaultThemeContextFallback: ThemeContextType = {
  coreThemeId: DEFAULT_CORE_THEME_ID,
  themeId: DEFAULT_CORE_THEME_ID,
  availableCoreThemes: [],
  setCoreThemeId: () => {},
  setThemeId: () => {},
  themeMode: 'light',
  themePreference: 'light',
  systemThemeMode: 'dark',
  setThemeMode: () => {},
  setThemePreference: () => {},
  toggleTheme: () => {},
  desktopDensity: 'standard',
  effectiveDensity: 'standard',
  setDesktopDensity: () => {},
  saveCustomTheme: () => {},
  deleteCustomTheme: () => {},
  activeThemeDefinition: coreThemeRegistry[DEFAULT_CORE_THEME_ID],
  canManageThemes: false,
};

export function useTheme() {
  const context = useContext(ThemeContext);
  return context ?? defaultThemeContextFallback;
}
