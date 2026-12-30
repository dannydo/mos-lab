import React from 'react';
import { theme } from 'antd';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { coreThemeRegistry, contrastRatio, type ResponsiveTier } from '@mos-lab/shared';

let responsiveTier: ResponsiveTier = 'desktop';

vi.mock('../../hooks/useResponsiveTier', () => ({
  useResponsiveTier: () => responsiveTier,
}));

import {
  CORE_THEME_STORAGE_KEY,
  DESKTOP_DENSITY_STORAGE_KEY,
  THEME_MODE_STORAGE_KEY,
  ThemeProvider,
  useTheme,
} from '../ThemeContext';

function DensityProbe() {
  const { desktopDensity, effectiveDensity, setDesktopDensity } = useTheme();

  return (
    <div>
      <output data-testid="desktop-density">{desktopDensity}</output>
      <output data-testid="effective-density">{effectiveDensity}</output>
      <button type="button" onClick={() => setDesktopDensity('compact')}>
        Compact
      </button>
      <button type="button" onClick={() => setDesktopDensity('comfortable')}>
        Comfortable
      </button>
    </div>
  );
}

function AntDensityProbe() {
  const { token } = theme.useToken();

  return (
    <div>
      <output data-testid="ant-control-height">{token.controlHeight}</output>
      <output data-testid="ant-font-size">{token.fontSize}</output>
    </div>
  );
}

function renderDensityProvider() {
  return render(
    <ThemeProvider>
      <DensityProbe />
      <AntDensityProbe />
    </ThemeProvider>
  );
}

describe('ThemeProvider display density', () => {
  beforeEach(() => {
    responsiveTier = 'desktop';
    window.localStorage.clear();
    delete document.documentElement.dataset.uiDensity;
    delete document.documentElement.dataset.desktopDensity;
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  it('defaults to Standard and publishes the root density attributes', async () => {
    renderDensityProvider();

    expect(screen.getByTestId('desktop-density')).toHaveTextContent('standard');
    expect(screen.getByTestId('effective-density')).toHaveTextContent('standard');
    expect(screen.getByTestId('ant-control-height')).toHaveTextContent('36');
    expect(screen.getByTestId('ant-font-size')).toHaveTextContent('14');
    await waitFor(() => expect(document.documentElement.dataset.uiDensity).toBe('standard'));
    expect(document.documentElement.dataset.desktopDensity).toBe('standard');
  });

  it('falls back to Standard when persisted storage is invalid', () => {
    window.localStorage.setItem(DESKTOP_DENSITY_STORAGE_KEY, 'roomy');
    renderDensityProvider();

    expect(screen.getByTestId('desktop-density')).toHaveTextContent('standard');
  });

  it('persists a desktop preference and updates the shared root contract', async () => {
    renderDensityProvider();
    fireEvent.click(screen.getByRole('button', { name: 'Compact' }));

    expect(screen.getByTestId('desktop-density')).toHaveTextContent('compact');
    expect(screen.getByTestId('ant-control-height')).toHaveTextContent('32');
    expect(screen.getByTestId('ant-font-size')).toHaveTextContent('12');
    expect(window.localStorage.getItem(DESKTOP_DENSITY_STORAGE_KEY)).toBe('compact');
    await waitFor(() => expect(document.documentElement.dataset.uiDensity).toBe('compact'));
  });

  it('masks the saved desktop preference on mobile without overwriting it', async () => {
    window.localStorage.setItem(DESKTOP_DENSITY_STORAGE_KEY, 'comfortable');
    responsiveTier = 'mobile';
    const view = renderDensityProvider();

    expect(screen.getByTestId('desktop-density')).toHaveTextContent('comfortable');
    expect(screen.getByTestId('effective-density')).toHaveTextContent('mobileCompact');
    expect(screen.getByTestId('ant-control-height')).toHaveTextContent('38');
    expect(screen.getByTestId('ant-font-size')).toHaveTextContent('12');
    await waitFor(() => expect(document.documentElement.dataset.uiDensity).toBe('mobileCompact'));
    expect(window.localStorage.getItem(DESKTOP_DENSITY_STORAGE_KEY)).toBe('comfortable');

    responsiveTier = 'desktop';
    act(() =>
      view.rerender(
        <ThemeProvider>
          <DensityProbe />
        </ThemeProvider>
      )
    );

    expect(screen.getByTestId('effective-density')).toHaveTextContent('comfortable');
    await waitFor(() => expect(document.documentElement.dataset.uiDensity).toBe('comfortable'));
  });
});

function ThemeProbe() {
  const {
    themeId,
    themeMode,
    themePreference,
    systemThemeMode,
    setCoreThemeId,
    setThemePreference,
    toggleTheme,
    availableCoreThemes,
    saveCustomTheme,
    canManageThemes,
  } = useTheme();

  return (
    <div>
      <output data-testid="theme-id">{themeId}</output>
      <output data-testid="theme-mode">{themeMode}</output>
      <output data-testid="theme-preference">{themePreference}</output>
      <output data-testid="system-theme-mode">{systemThemeMode}</output>
      <output data-testid="theme-count">{availableCoreThemes.length}</output>
      <output data-testid="can-manage-themes">{String(canManageThemes)}</output>
      <button type="button" onClick={() => setCoreThemeId('ivory')}>
        Set Ivory
      </button>
      <button type="button" onClick={() => setCoreThemeId('midnight')}>
        Set Midnight
      </button>
      <button type="button" onClick={() => setCoreThemeId('blush')}>
        Set Blush
      </button>
      <button type="button" onClick={() => setCoreThemeId('wings')}>
        Set Wings
      </button>
      <button type="button" onClick={() => setThemePreference('auto')}>
        Set Auto
      </button>
      <button type="button" onClick={() => setThemePreference('light')}>
        Set Light
      </button>
      <button type="button" onClick={toggleTheme}>
        Toggle Mode
      </button>
      <button
        type="button"
        onClick={() =>
          saveCustomTheme({
            id: 'my-custom',
            label: 'My Custom Theme',
            base: 'light',
            colors: {
              primary: '#ff0055',
              bgLayout: '#fdf0f5',
              bgContainer: '#ffffff',
              borderColor: '#ffccd8',
              textPrimary: '#330011',
              textSecondary: '#661122',
            },
          })
        }
      >
        Save Custom
      </button>
    </div>
  );
}

describe('ThemeProvider multi-theme engine', () => {
  beforeEach(() => {
    window.localStorage.clear();
    delete document.documentElement.dataset.theme;
    delete document.documentElement.dataset.themeBase;
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  it('keeps Ant colors, CSS and the selected palette aligned in both modes', () => {
    for (const preset of Object.values(coreThemeRegistry)) {
      for (const mode of ['light', 'dark'] as const) {
        localStorage.setItem(CORE_THEME_STORAGE_KEY, preset.id);
        localStorage.setItem(THEME_MODE_STORAGE_KEY, mode);
        const { unmount } = renderDensityProvider();
        const { colors, components, semantic } = preset.modes[mode];
        const root = document.documentElement.style;
        expect(root.getPropertyValue('--ant-color-primary')).toBe(colors.primary);
        expect(root.getPropertyValue('--mos-accent')).toBe(colors.primary);
        expect(root.getPropertyValue('--mos-surface-card')).toBe(colors.bgContainer);
        expect(root.getPropertyValue('--mos-text-primary')).toBe(colors.textPrimary);
        expect(root.getPropertyValue('--mos-table-header-bg')).toBe(components.tableHeaderBg);
        expect(contrastRatio(semantic.accent, semantic.accentContrast)).toBeGreaterThanOrEqual(4.5);
        unmount();
      }
    }
  });

  it('keeps the initial mode on reload after choosing a light-default preset', () => {
    const view = render(
      <ThemeProvider>
        <ThemeProbe />
      </ThemeProvider>
    );
    fireEvent.click(screen.getByRole('button', { name: 'Set Ivory' }));
    view.unmount();
    render(
      <ThemeProvider>
        <ThemeProbe />
      </ThemeProvider>
    );
    expect(screen.getByTestId('theme-id')).toHaveTextContent('ivory');
    expect(screen.getByTestId('theme-mode')).toHaveTextContent('dark');
  });

  it('provides built-in themes including Warm Ivory and Midnight', () => {
    render(
      <ThemeProvider>
        <ThemeProbe />
      </ThemeProvider>
    );

    expect(Number(screen.getByTestId('theme-count').textContent)).toBeGreaterThanOrEqual(5);
    expect(screen.getByTestId('theme-id')).toHaveTextContent('mos');
  });

  it('switches to Warm Ivory while preserving current dark/light screen mode', async () => {
    render(
      <ThemeProvider>
        <ThemeProbe />
      </ThemeProvider>
    );

    // Default screen mode is dark -> Warm Ivory applies its dark palette
    fireEvent.click(screen.getByRole('button', { name: 'Set Ivory' }));

    expect(screen.getByTestId('theme-id')).toHaveTextContent('ivory');
    expect(screen.getByTestId('theme-mode')).toHaveTextContent('dark');
    await waitFor(() => {
      expect(document.documentElement.dataset.theme).toBe('ivory');
      expect(document.documentElement.dataset.themeBase).toBe('dark');
      expect(document.documentElement.style.getPropertyValue('--background')).toBe('#141210');
      expect(document.documentElement.style.getPropertyValue('--color-gold')).toBe('#d4a359');
    });

    // Toggle screen to light -> Warm Ivory automatically switches to its light palette
    fireEvent.click(screen.getByRole('button', { name: 'Toggle Mode' }));
    expect(screen.getByTestId('theme-mode')).toHaveTextContent('light');
    await waitFor(() => {
      expect(document.documentElement.dataset.themeBase).toBe('light');
      expect(document.documentElement.style.getPropertyValue('--background')).toBe('#f6f3ee');
      expect(document.documentElement.style.getPropertyValue('--color-gold')).toBe('#9e6e24');
    });
  });

  it('switches to Midnight Royal and preserves current dark/light screen mode', async () => {
    render(
      <ThemeProvider>
        <ThemeProbe />
      </ThemeProvider>
    );

    fireEvent.click(screen.getByRole('button', { name: 'Set Midnight' }));

    expect(screen.getByTestId('theme-id')).toHaveTextContent('midnight');
    expect(screen.getByTestId('theme-mode')).toHaveTextContent('dark');
    await waitFor(() => {
      expect(document.documentElement.dataset.theme).toBe('midnight');
      expect(document.documentElement.dataset.themeBase).toBe('dark');
      expect(document.documentElement.style.getPropertyValue('--background')).toBe('#070a13');
      expect(document.documentElement.style.getPropertyValue('--color-gold')).toBe('#38bdf8');
    });

    // Toggle screen to light -> Midnight Royal switches to its light palette
    fireEvent.click(screen.getByRole('button', { name: 'Toggle Mode' }));
    expect(screen.getByTestId('theme-mode')).toHaveTextContent('light');
    await waitFor(() => {
      expect(document.documentElement.dataset.themeBase).toBe('light');
      expect(document.documentElement.style.getPropertyValue('--background')).toBe('#f0f6ff');
      expect(document.documentElement.style.getPropertyValue('--color-gold')).toBe('#0284c7');
    });
  });

  it('switches to Blush Blossom (Hồng Phấn) while preserving current dark/light screen mode', async () => {
    render(
      <ThemeProvider>
        <ThemeProbe />
      </ThemeProvider>
    );

    // On dark screen -> Blush Blossom applies its dark palette
    fireEvent.click(screen.getByRole('button', { name: 'Set Blush' }));

    expect(screen.getByTestId('theme-id')).toHaveTextContent('blush');
    expect(screen.getByTestId('theme-mode')).toHaveTextContent('dark');
    await waitFor(() => {
      expect(document.documentElement.dataset.theme).toBe('blush');
      expect(document.documentElement.dataset.themeBase).toBe('dark');
      expect(document.documentElement.style.getPropertyValue('--background')).toBe('#181116');
      expect(document.documentElement.style.getPropertyValue('--color-gold')).toBe('#f472b6');
    });

    // Toggle screen to light -> Blush Blossom switches to its light palette
    fireEvent.click(screen.getByRole('button', { name: 'Toggle Mode' }));
    expect(screen.getByTestId('theme-mode')).toHaveTextContent('light');
    await waitFor(() => {
      expect(document.documentElement.dataset.themeBase).toBe('light');
      expect(document.documentElement.style.getPropertyValue('--background')).toBe('#fdf4f6');
      expect(document.documentElement.style.getPropertyValue('--color-gold')).toBe('#d85a85');
    });
  });

  it('switches to Wings Golden Amber (Hoàng Kim Wings) and preserves current dark/light screen mode', async () => {
    render(
      <ThemeProvider>
        <ThemeProbe />
      </ThemeProvider>
    );

    fireEvent.click(screen.getByRole('button', { name: 'Set Wings' }));

    expect(screen.getByTestId('theme-id')).toHaveTextContent('wings');
    expect(screen.getByTestId('theme-mode')).toHaveTextContent('dark');
    await waitFor(() => {
      expect(document.documentElement.dataset.theme).toBe('wings');
      expect(document.documentElement.dataset.themeBase).toBe('dark');
      expect(document.documentElement.style.getPropertyValue('--background')).toBe('#0d0c0a');
      expect(document.documentElement.style.getPropertyValue('--color-gold')).toBe('#fbad18');
    });

    // Toggle screen to light -> Wings Golden Amber stays on wings and switches to light palette
    fireEvent.click(screen.getByRole('button', { name: 'Toggle Mode' }));
    expect(screen.getByTestId('theme-mode')).toHaveTextContent('light');
    await waitFor(() => {
      expect(document.documentElement.dataset.themeBase).toBe('light');
      expect(document.documentElement.style.getPropertyValue('--background')).toBe('#faf7f2');
      expect(document.documentElement.style.getPropertyValue('--color-gold')).toBe('#b87400');
    });
  });

  it('allows admins to create and dynamically apply a custom theme', async () => {
    render(
      <ThemeProvider defaultIsAdmin={true}>
        <ThemeProbe />
      </ThemeProvider>
    );

    expect(screen.getByTestId('can-manage-themes')).toHaveTextContent('true');

    fireEvent.click(screen.getByRole('button', { name: 'Save Custom' }));

    expect(screen.getByTestId('theme-id')).toHaveTextContent('my-custom');
    expect(screen.getByTestId('theme-mode')).toHaveTextContent('light');
    await waitFor(() => {
      expect(document.documentElement.dataset.theme).toBe('my-custom');
      expect(document.documentElement.style.getPropertyValue('--color-gold')).toBe('#ff0055');
    });
  });

  it('restricts non-admin users from creating themes while still allowing theme switching', async () => {
    render(
      <ThemeProvider defaultIsAdmin={false}>
        <ThemeProbe />
      </ThemeProvider>
    );

    expect(screen.getByTestId('can-manage-themes')).toHaveTextContent('false');

    // Attempting to save custom theme should be blocked
    fireEvent.click(screen.getByRole('button', { name: 'Save Custom' }));
    expect(screen.getByTestId('theme-id')).toHaveTextContent('mos'); // Stays on default theme

    // But non-admin can freely switch to built-in themes
    fireEvent.click(screen.getByRole('button', { name: 'Set Midnight' }));
    expect(screen.getByTestId('theme-id')).toHaveTextContent('midnight');
    expect(screen.getByTestId('theme-mode')).toHaveTextContent('dark');
  });

  it('follows matchMedia system changes when set to auto and updates theme-color meta tags', async () => {
    let darkMatches = false;
    const listeners = new Set<(event: MediaQueryListEvent) => void>();
    const originalMatchMedia = window.matchMedia;

    window.matchMedia = vi.fn().mockImplementation((query: string) => ({
      matches: query.includes('prefers-color-scheme: dark') ? darkMatches : false,
      media: query,
      onchange: null,
      addEventListener: (_type: string, cb: (event: MediaQueryListEvent) => void) => {
        listeners.add(cb);
      },
      removeEventListener: (_type: string, cb: (event: MediaQueryListEvent) => void) => {
        listeners.delete(cb);
      },
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })) as unknown as typeof window.matchMedia;

    try {
      render(
        <ThemeProvider>
          <ThemeProbe />
        </ThemeProvider>
      );

      fireEvent.click(screen.getByRole('button', { name: 'Set Auto' }));
      expect(screen.getByTestId('theme-preference')).toHaveTextContent('auto');
      expect(screen.getByTestId('theme-mode')).toHaveTextContent('light');

      await waitFor(() => {
        expect(document.documentElement.dataset.themePreference).toBe('auto');
        expect(document.documentElement.dataset.themeBase).toBe('light');
        const metaTheme = document.head.querySelector('meta[name="theme-color"]');
        expect(metaTheme?.getAttribute('content')).toBeTruthy();
        const metaScheme = document.head.querySelector('meta[name="color-scheme"]');
        expect(metaScheme?.getAttribute('content')).toBe('light dark');
      });

      // Simulate iOS switching appearance from Light -> Dark
      darkMatches = true;
      act(() => {
        listeners.forEach((cb) => cb({ matches: true, media: '(prefers-color-scheme: dark)' } as MediaQueryListEvent));
      });

      expect(screen.getByTestId('system-theme-mode')).toHaveTextContent('dark');
      expect(screen.getByTestId('theme-mode')).toHaveTextContent('dark');
      await waitFor(() => {
        expect(document.documentElement.dataset.themeBase).toBe('dark');
        const metaScheme = document.head.querySelector('meta[name="color-scheme"]');
        expect(metaScheme?.getAttribute('content')).toBe('light dark');
      });

      // Explicit light preference updates meta[name="color-scheme"] to "light"
      fireEvent.click(screen.getByRole('button', { name: 'Set Light' }));
      await waitFor(() => {
        const metaScheme = document.head.querySelector('meta[name="color-scheme"]');
        expect(metaScheme?.getAttribute('content')).toBe('light');
      });
    } finally {
      window.matchMedia = originalMatchMedia;
    }
  });

  it('syncs theme preference and core theme across tabs via storage events', async () => {
    render(
      <ThemeProvider>
        <ThemeProbe />
      </ThemeProvider>
    );

    act(() => {
      window.dispatchEvent(
        new StorageEvent('storage', {
          key: THEME_MODE_STORAGE_KEY,
          newValue: 'light',
        })
      );
      window.dispatchEvent(
        new StorageEvent('storage', {
          key: CORE_THEME_STORAGE_KEY,
          newValue: 'ivory',
        })
      );
    });

    await waitFor(() => {
      expect(screen.getByTestId('theme-mode')).toHaveTextContent('light');
      expect(screen.getByTestId('theme-id')).toHaveTextContent('ivory');
    });
  });
});
