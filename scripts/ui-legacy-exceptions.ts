export interface LegacyUiException {
  path: string;
  reason: string;
  sunset: string;
  allowedAntdImports?: readonly string[];
  allowAntIcons?: boolean;
}

/**
 * Narrow, expiring exceptions for already-modified legacy screens. New raw UI
 * imports are rejected unless this manifest is intentionally reviewed.
 */
export const LEGACY_UI_EXCEPTIONS: readonly LegacyUiException[] = [];
