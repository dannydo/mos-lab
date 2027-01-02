import { render, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { findSeasonalAccentPreset } from '@mos-lab/shared';
import { SeasonalAccentProvider } from '../../../context/SeasonalAccentContext';

const fixture = vi.hoisted(() => ({
  resolve: vi.fn(),
  route: '/dashboard',
  mode: 'light',
}));

vi.mock('next/navigation', () => ({ usePathname: () => fixture.route }));
vi.mock('../../../context/ThemeContext', () => ({ useTheme: () => ({ themeMode: fixture.mode }) }));
vi.mock('../../../lib/api-client', () => ({ apiClient: { uiExperiences: { resolve: fixture.resolve } } }));

function Dashboard() {
  return (
    <SeasonalAccentProvider>
      <main>Dashboard</main>
    </SeasonalAccentProvider>
  );
}

describe('Dashboard seasonal accents', () => {
  beforeEach(() => {
    fixture.route = '/dashboard';
    fixture.mode = 'light';
    fixture.resolve.mockReset().mockResolvedValue({ accentPreset: findSeasonalAccentPreset('tet-2027') });
  });

  it('applies the configured Tết artwork and switches contrast with the core theme', async () => {
    const { container, rerender } = render(<Dashboard />);
    const scope = container.querySelector('div')!;
    await waitFor(() => expect(scope).toHaveAttribute('data-seasonal-accent', 'tet-2027'));
    expect(fixture.resolve).toHaveBeenCalledWith({ surface: 'DASHBOARD_ACCENT', route: '/dashboard' });
    expect(scope.style.getPropertyValue('--accent-primary')).toBe('#e60000');
    expect(scope.style.getPropertyValue('--accent-secondary')).toBe('#ffd700');
    expect(scope.style.getPropertyValue('--mos-seasonal-decoration')).toContain('/seasonal/tet-2027.svg');
    expect(scope.style.getPropertyValue('--mos-seasonal-accent')).toBe('#e60000');

    fixture.mode = 'dark';
    rerender(<Dashboard />);
    expect(scope.style.getPropertyValue('--mos-seasonal-accent')).toBe('#ffd700');
    expect(fixture.resolve).toHaveBeenCalledTimes(1);
  });

  it('clears the decoration for a different preset and handles an unavailable activation', async () => {
    const { container, rerender } = render(<Dashboard />);
    const scope = container.querySelector('div')!;
    await waitFor(() => expect(scope).toHaveAttribute('data-seasonal-accent', 'tet-2027'));

    fixture.route = '/dashboard/academy-leads';
    fixture.resolve.mockResolvedValueOnce({ accentPreset: findSeasonalAccentPreset('independence-day-2026') });
    rerender(<Dashboard />);
    await waitFor(() => expect(scope).toHaveAttribute('data-seasonal-accent', 'independence-day-2026'));
    expect(fixture.resolve).toHaveBeenLastCalledWith({ surface: 'DASHBOARD_ACCENT', route: fixture.route });
    expect(scope.style.getPropertyValue('--mos-seasonal-decoration')).toBe('');
    expect(scope.style.getPropertyValue('--accent-primary')).toBe('');
    expect(scope.style.getPropertyValue('--mos-seasonal-accent')).toBe('#b91c1c');

    fixture.route = '/dashboard/academy-leads/campaigns/demo';
    fixture.resolve.mockRejectedValueOnce(new Error('Offline'));
    rerender(<Dashboard />);
    await waitFor(() => expect(scope).not.toHaveAttribute('data-seasonal-accent'));
    expect(scope.style.getPropertyValue('--mos-seasonal-accent')).toBe('');
  });
});
