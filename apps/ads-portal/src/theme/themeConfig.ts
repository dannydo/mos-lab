import { theme as antdTheme, type ThemeConfig } from 'antd';
import { getAntThemeColors, getCoreThemeDefinition, type CoreThemeMode } from '@mos-lab/shared';

export const portalTheme = getCoreThemeDefinition();
export const portalModeKey = 'wings_ads_theme';

export function getPortalTheme(mode: CoreThemeMode): ThemeConfig {
  const active = portalTheme.modes[mode];
  const { components, semantic } = active;
  const colors = getAntThemeColors(active);
  const algorithm = mode === 'dark' ? antdTheme.darkAlgorithm : antdTheme.defaultAlgorithm;
  return {
    // Ant derives darker seed colors in dark mode. Keep the palette's exact brand and status colors.
    algorithm: (seed) => ({ ...algorithm(seed), ...colors }),
    token: {
      ...colors,
      controlOutline: components.controlOutline,
      fontFamily: portalTheme.typography.fontFamily,
      borderRadius: portalTheme.radii.md,
    },
    components: {
      Button: { primaryColor: semantic.accentContrast, fontWeight: 600, borderRadius: portalTheme.radii.sm },
      Table: {
        headerBg: components.tableHeaderBg,
        headerColor: components.tableHeaderColor,
        headerSplitColor: components.tableHeaderSplit,
        rowHoverBg: components.tableRowHover,
        borderColor: semantic.border,
      },
      Modal: { headerBg: semantic.surface, contentBg: semantic.surface },
      Drawer: { colorBgElevated: semantic.surface },
      Checkbox: { colorWhite: semantic.accentContrast },
      Input: { colorBgContainer: components.inputBg },
      Select: { colorBgContainer: components.inputBg },
    },
  };
}
