import { hexToRgba, readableForeground } from '../palette-utils.js';
import type { CoreThemeDefinition, CoreThemeMode, CoreThemeModeDefinition } from './types.js';

/** Keep Ant's generated palette and the CSS used outside ConfigProvider in sync. */
export function getAntThemeColors({ colors, semantic }: CoreThemeModeDefinition) {
  return {
    colorPrimary: colors.primary,
    colorPrimaryHover: readableForeground(semantic.accentContrast, colors.primaryHover),
    colorLink: readableForeground(colors.bgContainer, colors.primary),
    colorInfo: colors.info,
    colorSuccess: colors.success,
    colorWarning: colors.warning,
    colorError: colors.error,
    colorBgLayout: colors.bgLayout,
    colorBgContainer: colors.bgContainer,
    colorBgElevated: colors.bgElevated,
    colorBorder: colors.borderColor,
    colorBorderSecondary: colors.borderSecondary,
    colorText: colors.textPrimary,
    colorTextHeading: colors.textPrimary,
    colorTextSecondary: colors.textSecondary,
    colorTextDescription: colors.textSecondary,
  };
}

export function getThemeCssVariables(theme: CoreThemeDefinition, mode: CoreThemeMode) {
  const { colors, semantic, components } = theme.modes[mode];
  const dark = mode === 'dark';
  const accentText = readableForeground(colors.bgContainer, semantic.accent);
  return {
    '--background': colors.bgLayout,
    '--foreground': colors.textPrimary,
    '--color-gold': colors.primary,
    '--color-primary': colors.primary,
    '--color-info': colors.info,
    '--color-success': colors.success,
    '--color-error': colors.error,
    '--color-warning': colors.warning,
    '--mos-bg-layout': colors.bgLayout,
    '--mos-bg-container': colors.bgContainer,
    '--mos-bg-elevated': colors.bgElevated,
    '--mos-text-primary': colors.textPrimary,
    '--mos-text-secondary': colors.textSecondary,
    '--mos-border-color': colors.borderColor,
    '--mos-border-secondary': colors.borderSecondary,
    '--mos-surface': semantic.surface,
    '--mos-surface-card': semantic.surface,
    '--mos-surface-raised': semantic.surfaceRaised,
    '--mos-surface-muted': semantic.surfaceMuted,
    '--mos-surface-border': semantic.border,
    '--mos-surface-border-strong': semantic.borderStrong,
    '--mos-text': semantic.text,
    '--mos-text-muted': semantic.textMuted,
    '--mos-accent': semantic.accent,
    '--mos-accent-text': accentText,
    '--mos-accent-hover': colors.primaryHover,
    '--mos-accent-contrast': semantic.accentContrast,
    '--mos-accent-soft': semantic.accentSoft ?? hexToRgba(semantic.accent, dark ? 0.16 : 0.12),
    '--mos-accent-border': semantic.accentBorder ?? hexToRgba(semantic.accent, dark ? 0.38 : 0.34),
    '--mos-focus-ring': semantic.focusRing,
    '--mos-shadow': semantic.shadow,
    '--mos-success': colors.success,
    '--mos-success-text': readableForeground(colors.bgContainer, colors.success),
    '--mos-error-text': readableForeground(colors.bgContainer, colors.error),
    '--mos-warning-text': readableForeground(colors.bgContainer, colors.warning),
    '--mos-on-success': readableForeground(colors.success, '#ffffff'),
    '--mos-on-error': readableForeground(colors.error, '#ffffff'),
    '--mos-table-header-bg': components.tableHeaderBg,
    '--mos-table-header-text': components.tableHeaderColor,
    '--mos-table-header-split': components.tableHeaderSplit,
    '--mos-table-row-hover': components.tableRowHover,
    '--mos-input-bg': components.inputBg,
  };
}
