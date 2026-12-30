import { theme as antdTheme, type ThemeConfig } from 'antd';
import {
  getAntThemeColors,
  type CoreThemeDefinition,
  type CoreThemeMode,
  type getDensityMeasurements,
} from '@mos-lab/shared';

type DensityMeasurements = ReturnType<typeof getDensityMeasurements>;

export interface BuildAntdThemeConfigParams {
  mode: CoreThemeMode;
  coreTheme: CoreThemeDefinition;
  density: DensityMeasurements;
}

/**
 * Builds the memoized Ant Design theme configuration from resolved MOS CoreTheme tokens and density measurements.
 */
export function buildAntdThemeConfig({ mode, coreTheme, density }: BuildAntdThemeConfigParams): ThemeConfig {
  const active = coreTheme.modes[mode];
  const { colors: currentTokens, semantic: semanticTokens, components: componentTokens } = active;
  const colors = getAntThemeColors(active);
  const algorithm = mode === 'dark' ? antdTheme.darkAlgorithm : antdTheme.defaultAlgorithm;
  return {
    // Ant derives darker seed colors in dark mode. Keep the palette's exact brand and status colors.
    algorithm: (seed) => ({ ...algorithm(seed), ...colors }),
    token: {
      ...colors,
      controlOutline: componentTokens.controlOutline,
      controlOutlineWidth: 2,
      controlHeight: density.controlHeight,
      fontSize: density.fontSize,
      borderRadius: coreTheme.radii.md,
      borderRadiusLG: coreTheme.radii.xl,
      borderRadiusSM: coreTheme.radii.sm,
      borderRadiusXS: coreTheme.radii.xs,
      fontFamily: coreTheme.typography.fontFamily,
    },
    components: {
      Segmented: {
        itemSelectedBg: semanticTokens.accent,
        itemSelectedColor: semanticTokens.accentContrast,
        trackBg: semanticTokens.surfaceMuted,
        itemColor: semanticTokens.textMuted,
      },
      Checkbox: { colorWhite: semanticTokens.accentContrast },
      DatePicker: {
        colorBorder: currentTokens.borderColor,
      },
      Card: {
        paddingLG: 16,
        headerHeight: 48,
        borderRadiusLG: 12,
        colorBgContainer: currentTokens.bgContainer,
        colorBorderSecondary: currentTokens.borderColor,
      },
      Table: {
        padding: density.cellPaddingInline,
        paddingContentVertical: density.cellPaddingBlock,
        headerBg: componentTokens.tableHeaderBg,
        headerColor: componentTokens.tableHeaderColor,
        headerSplitColor: componentTokens.tableHeaderSplit,
        rowHoverBg: componentTokens.tableRowHover,
        borderColor: currentTokens.borderColor,
      },
      Button: {
        primaryColor: semanticTokens.accentContrast,
        borderRadius: 6,
        fontWeight: 500,
        paddingInline: density.paddingInline,
      },
      Tag: {
        borderRadiusSM: 4,
        marginXS: 0,
      },
      Modal: {
        borderRadiusLG: 16,
        contentBg: currentTokens.bgContainer,
        headerBg: currentTokens.bgContainer,
      },
      Drawer: {
        colorBgElevated: currentTokens.bgContainer,
      },
      Notification: {
        colorBgElevated: semanticTokens.surfaceRaised,
        colorText: currentTokens.textPrimary,
        colorTextHeading: currentTokens.textPrimary,
        colorIcon: currentTokens.textSecondary,
        colorIconHover: currentTokens.textPrimary,
        borderRadiusLG: 14,
      },
      Message: {
        contentBg: semanticTokens.surfaceRaised,
        colorText: currentTokens.textPrimary,
        borderRadiusLG: 12,
      },
      Popover: {
        colorBgElevated: semanticTokens.surfaceRaised,
        colorText: currentTokens.textPrimary,
        borderRadiusLG: 12,
      },
      Tabs: {
        horizontalItemPadding: '10px 16px',
        cardGutter: 6,
      },
      Input: {
        borderRadius: 6,
        colorBgContainer: componentTokens.inputBg,
      },
      Select: {
        borderRadius: 6,
        colorBgContainer: componentTokens.inputBg,
      },
      Pagination: {
        // Pagination is an application control, not a table-specific
        // afterthought. Keeping it in the same density pipeline makes
        // every Ant table and standalone pager honour the selected
        // Compact / Standard / Comfortable profile.
        itemSize: density.controlHeight,
        itemSizeSM: density.controlHeight,
        itemBg: semanticTokens.surfaceRaised,
        itemLinkBg: semanticTokens.surfaceRaised,
        itemActiveBg: semanticTokens.accent,
        itemActiveColor: semanticTokens.accentContrast,
        itemActiveColorHover: semanticTokens.accentContrast,
        itemActiveBgDisabled: semanticTokens.surfaceMuted,
        itemActiveColorDisabled: semanticTokens.textMuted,
        itemInputBg: semanticTokens.surfaceRaised,
      },
      Menu: {
        darkItemBg: semanticTokens.surface,
        darkSubMenuItemBg: 'transparent',
        darkItemColor: semanticTokens.text,
        darkItemSelectedBg: semanticTokens.accent,
        darkItemSelectedColor: semanticTokens.accentContrast,
        darkItemHoverBg: semanticTokens.accentSoft ?? semanticTokens.focusRing,
        darkItemHoverColor: semanticTokens.text,
        itemSelectedBg: semanticTokens.accent,
        itemSelectedColor: semanticTokens.accentContrast,
        itemHoverBg: semanticTokens.focusRing,
        itemHoverColor: semanticTokens.accent,
        subMenuItemBg: 'transparent',
      },
    },
  };
}

/** Publish aliases used by plain HTML and portal content outside Ant's component wrappers. */
export function applyAntCssVariables(style: CSSStyleDeclaration, config: ThemeConfig) {
  const tokens = antdTheme.getDesignToken(config);
  for (const [name, value] of Object.entries(tokens)) {
    if (name.startsWith('color') && typeof value === 'string') {
      style.setProperty('--ant-' + name.replace(/[A-Z]/g, '-$&').toLowerCase(), value);
    }
  }
  style.setProperty('--ant-border-radius-lg', tokens.borderRadiusLG + 'px');
  style.setProperty('--ant-box-shadow-tertiary', tokens.boxShadowTertiary);
}
