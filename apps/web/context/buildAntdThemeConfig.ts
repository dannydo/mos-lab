import { theme as antdTheme, type ThemeConfig } from 'antd';
import type { CoreThemeDefinition, getDensityMeasurements } from '@mos-lab/shared';

type ThemeModeSpec = CoreThemeDefinition['modes']['light'];
type DensityMeasurements = ReturnType<typeof getDensityMeasurements>;

export interface BuildAntdThemeConfigParams {
  isDark: boolean;
  coreTheme: CoreThemeDefinition;
  currentTokens: ThemeModeSpec['colors'];
  semanticTokens: ThemeModeSpec['semantic'];
  componentTokens: ThemeModeSpec['components'];
  density: DensityMeasurements;
}

/**
 * Builds the memoized Ant Design theme configuration from resolved MOS CoreTheme tokens and density measurements.
 */
export function buildAntdThemeConfig({
  isDark,
  coreTheme,
  currentTokens,
  semanticTokens,
  componentTokens,
  density,
}: BuildAntdThemeConfigParams): ThemeConfig {
  return {
    algorithm: isDark ? antdTheme.darkAlgorithm : antdTheme.defaultAlgorithm,
    token: {
      colorPrimary: currentTokens.primary,
      colorInfo: currentTokens.info,
      colorSuccess: currentTokens.success,
      colorWarning: currentTokens.warning,
      colorError: currentTokens.error,
      controlOutline: componentTokens.controlOutline,
      controlOutlineWidth: 2,
      controlHeight: density.controlHeight,
      fontSize: density.fontSize,
      borderRadius: coreTheme.radii.md,
      borderRadiusLG: coreTheme.radii.xl,
      borderRadiusSM: coreTheme.radii.sm,
      borderRadiusXS: coreTheme.radii.xs,
      fontFamily: coreTheme.typography.fontFamily,
      colorBgContainer: currentTokens.bgContainer,
      colorBgElevated: currentTokens.bgElevated,
      colorBgLayout: currentTokens.bgLayout,
      colorBorder: currentTokens.borderColor,
      colorBorderSecondary: currentTokens.borderSecondary,
      colorText: currentTokens.textPrimary,
      colorTextSecondary: currentTokens.textSecondary,
      colorTextDescription: currentTokens.textSecondary,
    },
    components: {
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
        colorBgContainer: currentTokens.bgContainer,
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
        itemSelectedBg: semanticTokens.accent,
        itemSelectedColor: semanticTokens.accentContrast,
        itemHoverBg: semanticTokens.focusRing,
        itemHoverColor: semanticTokens.accent,
        subMenuItemBg: 'transparent',
      },
    },
  };
}
