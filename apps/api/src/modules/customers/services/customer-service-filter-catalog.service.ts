import type { FastifyInstance } from 'fastify';
import type {
  CustomerComboPackageOption,
  CustomerServiceFilterCategory,
  CustomerServiceFilterOption,
  CustomerServiceFilterOptionsResponse,
} from '@mos-lab/shared';

interface ServiceCatalogRow {
  id: number;
  name: string;
  serviceKey: string;
  serviceType: string | null;
  serviceGroup: string | null;
  singlePrice: number | null;
  isDisabled?: number | boolean | null;
}

interface ComboPackageCatalogRow {
  servicePriceId: number | bigint;
  serviceId: number | bigint;
  currencyId?: number | null;
  serviceName: string | null;
  serviceKey: string | null;
  packageKey: string | null;
  price: number | string | null;
  normalCount: number | null;
  bonusNormalCount: number | null;
  retainCount: number | null;
  bonusRetainCount: number | null;
  isDisabled: number | boolean | null;
}

interface LashFamilyDefinition {
  key: string;
  label: string;
  shortLabel: string;
  namePrefixes: string[];
  matchServiceGroups?: string[];
}

const FIXED_FINAL_PRICE_SERVICE_GROUPS = new Set(['Lashes', 'LashesTop', 'LashesUnder']);

export interface FixedFinalPriceScope {
  /** IDs actually covered after direct selections and categories are expanded. */
  serviceIds: number[];
  /** Explicit IDs which are not active, single-price lash services. */
  invalidServiceIds: number[];
  /** Category keys not present in the current active catalog. */
  invalidCategoryKeys: string[];
  /** Existing categories that do not contain an eligible single lash service. */
  emptyCategoryKeys: string[];
}

const normalizePositiveServiceIds = (value: readonly number[] | null | undefined): number[] =>
  Array.from(new Set((value || []).map(Number).filter((id) => Number.isSafeInteger(id) && id > 0)));

export const normalizeFixedFinalPriceCategoryKeys = (value: readonly string[] | null | undefined): string[] =>
  Array.from(
    new Set(
      (value || [])
        .map((key) =>
          String(key || '')
            .trim()
            .toLowerCase()
        )
        .filter((key) => /^[a-z0-9-]+$/.test(key))
    )
  );

const LEGACY_CATEGORY_KEY_ALIASES: Readonly<Record<string, string>> = {
  'flawless-under-mink': 'under-mink',
};

/**
 * Resolves a saved fixed-price scope from the exact catalog used by the All
 * Customers advanced filter. Persisted category keys stay dynamic: a new
 * eligible HyperLight variant becomes covered without editing the campaign.
 */
export const resolveFixedFinalPriceScope = (
  options: CustomerServiceFilterOptionsResponse,
  explicitServiceIds: readonly number[] | null | undefined,
  categoryKeys: readonly string[] | null | undefined
): FixedFinalPriceScope => {
  const eligibleServices = options.services.filter(
    (service) =>
      !service.isDisabled &&
      service.serviceType === 'Normal' &&
      FIXED_FINAL_PRICE_SERVICE_GROUPS.has(service.serviceGroup || '') &&
      Number(service.singlePrice || 0) > 0
  );
  const eligibleIds = new Set(eligibleServices.map((service) => service.id));
  const normalizedExplicitIds = normalizePositiveServiceIds(explicitServiceIds);
  const normalizedCategoryKeys = normalizeFixedFinalPriceCategoryKeys(categoryKeys);
  const categoriesByKey = new Map(options.categories.map((category) => [category.key.toLowerCase(), category]));

  const invalidServiceIds = normalizedExplicitIds.filter((id) => !eligibleIds.has(id));
  const serviceIds = new Set(normalizedExplicitIds.filter((id) => eligibleIds.has(id)));
  const invalidCategoryKeys: string[] = [];
  const emptyCategoryKeys: string[] = [];

  for (const rawKey of normalizedCategoryKeys) {
    const key = LEGACY_CATEGORY_KEY_ALIASES[rawKey] || rawKey;
    const category = categoriesByKey.get(key);
    if (!category) {
      invalidCategoryKeys.push(rawKey);
      continue;
    }
    const categoryServiceIds = normalizePositiveServiceIds(category.serviceIds).filter((id) => eligibleIds.has(id));
    if (categoryServiceIds.length === 0) {
      emptyCategoryKeys.push(rawKey);
      continue;
    }
    categoryServiceIds.forEach((id) => serviceIds.add(id));
  }

  return {
    serviceIds: Array.from(serviceIds),
    invalidServiceIds,
    invalidCategoryKeys,
    emptyCategoryKeys,
  };
};

/**
 * These are style families, not a second source of catalog data. The service
 * IDs in each response are always resolved from the legacy catalog (active + historical OLD).
 */
const LASH_FAMILY_DEFINITIONS: readonly LashFamilyDefinition[] = [
  {
    key: 'classic',
    shortLabel: 'Classic',
    label: 'Classic (tất cả biến thể)',
    namePrefixes: ['classic', 'new classic'],
  },
  {
    key: 'volume',
    shortLabel: 'Volume',
    label: 'Volume (tất cả biến thể)',
    namePrefixes: ['volume', 'new volume'],
  },
  {
    key: 'ultralight',
    shortLabel: 'UltraLight',
    label: 'UltraLight (tất cả biến thể)',
    namePrefixes: ['ultralight', 'ultra light', 'new ultralight', 'new ultra light'],
  },
  {
    key: 'hyperlight',
    shortLabel: 'HyperLight',
    label: 'HyperLight (tất cả biến thể)',
    namePrefixes: ['hyperlight', 'hyper light', 'new hyperlight', 'new hyper light'],
  },
  {
    key: 'ivylight',
    shortLabel: 'IvyLight',
    label: 'IvyLight (tất cả biến thể)',
    namePrefixes: ['ivylight', 'ivy light', 'new ivylight', 'new ivy light'],
  },
  {
    key: 'mink',
    shortLabel: 'Mink',
    label: 'Mink (tất cả biến thể)',
    namePrefixes: ['mink'],
  },
  {
    key: 'flawless-mink',
    shortLabel: 'Flawless Mink',
    label: 'Flawless Mink (tất cả biến thể)',
    namePrefixes: ['flawless mink', 'new flawless mink'],
  },
  {
    key: 'under-mink',
    shortLabel: 'Under Mink',
    label: 'Under Mink (gồm Flawless Under Mink)',
    namePrefixes: ['under mink', 'under-mink', 'flawless under mink', 'new flawless under mink'],
  },
  {
    key: 'lash-lift',
    shortLabel: 'Lash Lift',
    label: 'Lash Lift (Uốn mi)',
    namePrefixes: ['lash lift', 'lash-lift', 'uốn mi', 'uon mi'],
  },
  {
    key: 'sauna',
    shortLabel: 'Sauna',
    label: 'Infrared Sauna (Xông hơi)',
    namePrefixes: ['infrared sauna', 'infrared-sauna', 'any - infrared sauna', 'any-service-infrared-sauna'],
    matchServiceGroups: ['Sauna'],
  },
];

const normalizeCatalogName = (value: string | null | undefined): string =>
  String(value || '')
    .trim()
    .toLocaleLowerCase('en-US')
    .replace(/\s+/g, ' ');

const stripCatalogEraPrefix = (value: string): string => value.replace(/^(?:(?:new|old)\s+)+/i, '').trim();

const hasFamilyPrefix = (value: string, prefixes: readonly string[]): boolean =>
  prefixes.some((prefix) => value === prefix || value.startsWith(`${prefix} `));

const matchesLashFamily = (
  name: string | null | undefined,
  serviceKey: string | null | undefined,
  serviceGroup: string | null | undefined,
  family: LashFamilyDefinition
): boolean => {
  if (family.matchServiceGroups?.includes(String(serviceGroup || ''))) {
    return true;
  }
  const displayName = normalizeCatalogName(name);
  const displayWithoutEra = stripCatalogEraPrefix(displayName);
  const catalogKey = normalizeCatalogName(serviceKey);

  if (hasFamilyPrefix(displayName, family.namePrefixes) || hasFamilyPrefix(displayWithoutEra, family.namePrefixes)) {
    return true;
  }
  // Legacy service_id=127 ('Flawless Under Mink 390') carries service_key='new-flawless.mink-390'.
  // Never match it into 'flawless-mink' via key fallback when its display name is Under Mink.
  if (family.key === 'flawless-mink' && displayWithoutEra.includes('under mink')) {
    return false;
  }
  return hasFamilyPrefix(catalogKey, family.namePrefixes);
};

const formatCompactVnd = (price: number): string => {
  if (price >= 1_000_000) {
    const millions = price / 1_000_000;
    const formatted = Number.isInteger(millions) ? String(millions) : millions.toFixed(2).replace(/\.?0+$/, '');
    return `${formatted}tr`;
  }
  return `${Math.round(price / 1000)}k`;
};

const buildComboPackages = (
  comboRows: ComboPackageCatalogRow[],
  categories: CustomerServiceFilterCategory[]
): CustomerComboPackageOption[] => {
  const categoryByServiceId = new Map<number, string>();
  for (const category of categories) {
    for (const sid of category.serviceIds) {
      if (!categoryByServiceId.has(sid)) {
        categoryByServiceId.set(sid, category.key);
      }
    }
  }

  const deduped = new Map<string, CustomerComboPackageOption & { hasVndPrice?: boolean }>();
  for (const row of comboRows) {
    const servicePriceId = Number(row?.servicePriceId);
    const serviceId = Number(row?.serviceId);
    const packageKey = String(row?.packageKey || '').trim();
    if (!Number.isSafeInteger(servicePriceId) || servicePriceId <= 0) continue;
    if (!Number.isSafeInteger(serviceId) || serviceId <= 0 || !packageKey) continue;

    const normalizedKey = `${serviceId}:${packageKey.toLowerCase()}`;
    const serviceName = String(row.serviceName || row.serviceKey || `Dịch vụ #${serviceId}`).trim();
    const isVndCurrency = row.currencyId === undefined || row.currencyId === null || Number(row.currencyId) === 2;
    const rawPrice = Number(row.price);
    const price = isVndCurrency && Number.isFinite(rawPrice) && rawPrice > 0 ? Math.round(rawPrice) : null;
    const totalTurnsRaw =
      Number(row.normalCount || 0) +
      Number(row.bonusNormalCount || 0) +
      Number(row.retainCount || 0) +
      Number(row.bonusRetainCount || 0);
    const totalTurns = Number.isFinite(totalTurnsRaw) && totalTurnsRaw > 0 ? totalTurnsRaw : null;
    const isDisabled = Boolean(Number(row.isDisabled));

    const existing = deduped.get(normalizedKey);
    if (existing) {
      if (!existing.servicePriceIds.includes(servicePriceId)) {
        existing.servicePriceIds.push(servicePriceId);
      }
      if (!isDisabled) {
        existing.isDisabled = false;
      }
      if (!existing.hasVndPrice && price) {
        existing.price = price;
        existing.hasVndPrice = true;
      }
      continue;
    }

    const countsMatch = packageKey.match(/\d+\s*\+\s*\d+/)?.[0]?.replace(/\s/g, '');
    const packageSummary = countsMatch
      ? `${countsMatch} (${packageKey})`
      : totalTurns
        ? `${packageKey} · ${totalTurns} lượt`
        : packageKey;
    const priceSuffix = price ? ` · ${formatCompactVnd(price)}` : '';

    deduped.set(normalizedKey, {
      key: normalizedKey,
      label: `${serviceName} — ${packageSummary}${priceSuffix}`,
      packageKey,
      serviceId,
      serviceName,
      categoryKey: categoryByServiceId.get(serviceId) ?? null,
      price,
      totalTurns,
      isDisabled,
      servicePriceIds: [servicePriceId],
      hasVndPrice: Boolean(price),
    });
  }

  return Array.from(deduped.values())
    .map(({ hasVndPrice: _hasVndPrice, ...option }) => option)
    .sort((a, b) => {
      if (a.isDisabled !== b.isDisabled) return a.isDisabled ? 1 : -1;
      return a.label.localeCompare(b.label, 'vi');
    });
};

const SERVICE_FILTER_OPTIONS_TTL_MS = 5 * 60 * 1000;
const serviceFilterOptionsCacheByFastify = new WeakMap<
  object,
  {
    data?: CustomerServiceFilterOptionsResponse;
    promise?: Promise<CustomerServiceFilterOptionsResponse>;
    expiresAt: number;
  }
>();

export class CustomerServiceFilterCatalogService {
  static invalidateOptionsCache(fastify: FastifyInstance): void {
    serviceFilterOptionsCacheByFastify.delete(fastify as object);
  }

  static async getOptions(fastify: FastifyInstance): Promise<CustomerServiceFilterOptionsResponse> {
    const cacheKeyObj = fastify as object;
    const now = Date.now();
    const existing = serviceFilterOptionsCacheByFastify.get(cacheKeyObj);
    if (existing?.data && existing.expiresAt > now) {
      return existing.data;
    }
    if (existing?.promise) {
      return existing.promise;
    }

    const loadPromise = (async () => {
      const [rows, comboRows] = await Promise.all([
        fastify.prisma.legacy.$queryRawUnsafe<ServiceCatalogRow[]>(`
          SELECT
            s.id,
            COALESCE(MAX(sl.service_name), s.service_key) AS name,
            s.service_key AS serviceKey,
            s.service_type AS serviceType,
            s.service_group AS serviceGroup,
            s.is_disabled AS isDisabled,
            MIN(CASE WHEN sp.service_price > 0 THEN sp.service_price END) AS singlePrice
          FROM service s
          LEFT JOIN service_language sl ON sl.service_id = s.id AND sl.language_id = 1
          LEFT JOIN service_price sp
            ON sp.service_id = s.id
            AND sp.currency_id = 2
            AND sp.service_price_package_key = 'single'
            AND sp.is_disabled = 0
          WHERE s.is_temporary = 0
          GROUP BY s.id, s.service_key, s.service_type, s.service_group, s.is_disabled, s.position
          ORDER BY s.is_disabled ASC, s.position ASC, name ASC, s.id ASC
        `),
        fastify.prisma.legacy
          .$queryRawUnsafe<ComboPackageCatalogRow[]>(
            `
          SELECT
            sp.id AS servicePriceId,
            sp.service_id AS serviceId,
            sp.currency_id AS currencyId,
            COALESCE(MAX(sl.service_name), s.service_key) AS serviceName,
            s.service_key AS serviceKey,
            sp.service_price_package_key AS packageKey,
            sp.service_price AS price,
            sp.normal_count AS normalCount,
            sp.bonus_normal_count AS bonusNormalCount,
            sp.retain_count AS retainCount,
            sp.bonus_retain_count AS bonusRetainCount,
            CASE WHEN sp.is_disabled = 1 OR s.is_disabled = 1 THEN 1 ELSE 0 END AS isDisabled
          FROM service_price sp
          INNER JOIN service s ON s.id = sp.service_id
          LEFT JOIN service_language sl ON sl.service_id = s.id AND sl.language_id = 1
          WHERE s.is_temporary = 0
            AND (sp.service_price_type = 'Combo' OR s.service_group = 'combo')
            AND sp.service_price_package_key IS NOT NULL
            AND TRIM(sp.service_price_package_key) != ''
            AND LOWER(sp.service_price_package_key) NOT LIKE '%single%'
            AND LOWER(sp.service_price_package_key) NOT LIKE '%refill%'
            AND LOWER(sp.service_price_package_key) NOT LIKE '%balance%'
            AND (
              (sp.is_disabled = 0 AND s.is_disabled = 0)
              OR EXISTS (SELECT 1 FROM user_service_balance usb WHERE usb.service_price_id = sp.id)
            )
          GROUP BY
            sp.id,
            sp.service_id,
            sp.currency_id,
            s.service_key,
            sp.service_price_package_key,
            sp.service_price,
            sp.normal_count,
            sp.bonus_normal_count,
            sp.retain_count,
            sp.bonus_retain_count,
            sp.is_disabled,
            s.is_disabled
          ORDER BY isDisabled ASC, sp.id DESC
        `
          )
          .catch(() => [] as ComboPackageCatalogRow[]),
      ]);

      const services: CustomerServiceFilterOption[] = rows.map((row) => {
        const singlePrice = Number(row.singlePrice);
        const isDisabled = Boolean(Number(row.isDisabled));
        return {
          id: Number(row.id),
          name: String(row.name),
          serviceType: row.serviceType || null,
          serviceGroup: row.serviceGroup || null,
          singlePrice: Number.isFinite(singlePrice) && singlePrice > 0 ? Math.round(singlePrice) : null,
          ...(isDisabled ? { isDisabled: true } : {}),
        };
      });

      const categories: CustomerServiceFilterCategory[] = LASH_FAMILY_DEFINITIONS.map((family) => {
        const serviceIds = rows
          .filter((row) => matchesLashFamily(row.name, row.serviceKey, row.serviceGroup, family))
          .map((row) => Number(row.id));

        return {
          key: family.key,
          label: family.label,
          shortLabel: family.shortLabel,
          serviceIds,
        };
      }).filter((category) => category.serviceIds.length > 0);

      const comboPackages = buildComboPackages(Array.isArray(comboRows) ? comboRows : [], categories);

      const response: CustomerServiceFilterOptionsResponse = {
        services,
        categories,
        comboPackages,
      };
      serviceFilterOptionsCacheByFastify.set(cacheKeyObj, {
        data: response,
        expiresAt: Date.now() + SERVICE_FILTER_OPTIONS_TTL_MS,
      });
      return response;
    })().catch((err) => {
      serviceFilterOptionsCacheByFastify.delete(cacheKeyObj);
      throw err;
    });

    serviceFilterOptionsCacheByFastify.set(cacheKeyObj, {
      promise: loadPromise,
      expiresAt: now + SERVICE_FILTER_OPTIONS_TTL_MS,
    });
    return loadPromise;
  }
}
