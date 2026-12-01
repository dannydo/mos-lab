import assert from 'node:assert/strict';
import test from 'node:test';
import {
  CustomerServiceFilterCatalogService,
  resolveFixedFinalPriceScope,
} from './customer-service-filter-catalog.service.js';

test('returns the active VND single price with the shared customer service filter options', async () => {
  const capturedSqls: string[] = [];
  const fastify = {
    prisma: {
      legacy: {
        $queryRawUnsafe: async (sql: string) => {
          capturedSqls.push(sql);
          return [
            {
              id: 12,
              name: 'Classic 60',
              serviceKey: 'classic-60',
              serviceType: 'Normal',
              serviceGroup: 'LashesTop',
              singlePrice: 399000.4,
            },
          ];
        },
      },
    },
  };

  const result = await CustomerServiceFilterCatalogService.getOptions(fastify as never);

  assert.deepEqual(result.services, [
    {
      id: 12,
      name: 'Classic 60',
      serviceType: 'Normal',
      serviceGroup: 'LashesTop',
      singlePrice: 399000,
    },
  ]);
  assert.match(capturedSqls[0], /service_price sp/);
  assert.match(capturedSqls[0], /sp\.currency_id = 2/);
  assert.match(capturedSqls[0], /sp\.service_price_package_key = 'single'/);
});

test('expands a HyperLight category to eligible single lash services only', () => {
  const scope = resolveFixedFinalPriceScope(
    {
      services: [
        { id: 31, name: 'HyperLight 390', serviceType: 'Normal', serviceGroup: 'LashesTop', singlePrice: 390000 },
        { id: 32, name: 'HyperLight Dặm', serviceType: 'Refill', serviceGroup: 'LashesTop', singlePrice: 250000 },
        { id: 33, name: 'Classic 490', serviceType: 'Normal', serviceGroup: 'LashesTop', singlePrice: 490000 },
      ],
      categories: [{ key: 'hyperlight', label: 'HyperLight', serviceIds: [31, 32] }],
    },
    [33],
    ['hyperlight']
  );

  assert.deepEqual(scope, {
    serviceIds: [33, 31],
    invalidServiceIds: [],
    invalidCategoryKeys: [],
    emptyCategoryKeys: [],
  });
});

test('resolves Lash Lift category properly from catalog options', async () => {
  const fastify = {
    prisma: {
      legacy: {
        $queryRawUnsafe: async () => [
          {
            id: 999,
            name: 'LASH LIFT (Uốn mi)',
            serviceKey: 'lash-lift',
            serviceType: 'Normal',
            serviceGroup: 'LashLift',
            singlePrice: 990000,
          },
        ],
      },
    },
  };

  const result = await CustomerServiceFilterCatalogService.getOptions(fastify as never);
  assert.equal(result.services.length, 1);
  assert.equal(result.services[0].id, 999);
  assert.equal(result.services[0].name, 'LASH LIFT (Uốn mi)');
  assert.equal(result.services[0].singlePrice, 990000);
  assert.equal(result.services[0].serviceGroup, 'LashLift');

  const liftCategory = result.categories.find((c) => c.key === 'lash-lift');
  assert.ok(liftCategory, 'lash-lift category should be present');
  assert.deepEqual(liftCategory?.serviceIds, [999]);
});

test('maps OLD-prefixed pre-price-increase services to their lash family categories', async () => {
  const fastify = {
    prisma: {
      legacy: {
        $queryRawUnsafe: async () => [
          {
            id: 2,
            name: 'OLD Classic 390',
            serviceKey: 'classic-390',
            serviceType: 'Normal',
            serviceGroup: 'LashesTop',
            singlePrice: 390000,
          },
          {
            id: 25,
            name: 'OLD Mink 790',
            serviceKey: 'mink-790',
            serviceType: 'Normal',
            serviceGroup: 'LashesTop',
            singlePrice: 790000,
          },
          {
            id: 31,
            name: 'OLD Under Mink 390',
            serviceKey: 'under-mink-390',
            serviceType: 'Normal',
            serviceGroup: 'LashesUnder',
            singlePrice: 390000,
          },
          {
            id: 46,
            name: 'Classic 440',
            serviceKey: 'new-classic-440',
            serviceType: 'Normal',
            serviceGroup: 'LashesTop',
            singlePrice: 440000,
          },
        ],
      },
    },
  };

  const result = await CustomerServiceFilterCatalogService.getOptions(fastify as never);
  assert.deepEqual(result.categories.find((c) => c.key === 'classic')?.serviceIds, [2, 46]);
  assert.deepEqual(result.categories.find((c) => c.key === 'mink')?.serviceIds, [25]);
  assert.deepEqual(result.categories.find((c) => c.key === 'under-mink')?.serviceIds, [31]);
});

test('includes Flawless Under Mink & disabled historical OLD services in categories while excluding disabled from FixedFinalPriceScope', async () => {
  let callIdx = 0;
  const fastify = {
    prisma: {
      legacy: {
        $queryRawUnsafe: async () => {
          callIdx += 1;
          if (callIdx === 1) {
            return [
              {
                id: 127,
                name: 'Flawless Under Mink 390',
                serviceKey: 'new-flawless.mink-390',
                serviceType: 'Normal',
                serviceGroup: 'LashesTop',
                singlePrice: 390000,
                isDisabled: 0,
              },
              {
                id: 36,
                name: 'Under Mink 200 Trial',
                serviceKey: 'under-mink-200-trial',
                serviceType: 'Normal',
                serviceGroup: 'LashesUnder',
                singlePrice: 200000,
                isDisabled: 1,
              },
              {
                id: 44,
                name: 'Infrared Sauna Believe 590',
                serviceKey: 'infrared-sauna-believe-590',
                serviceType: 'Normal',
                serviceGroup: 'Sauna',
                singlePrice: 590000,
                isDisabled: 1,
              },
            ];
          }
          return [
            {
              servicePriceId: 1001,
              serviceId: 127,
              serviceName: 'Flawless Under Mink 390',
              serviceKey: 'new-flawless.mink-390',
              packageKey: '4+1-flawless-under-mink',
              price: 1560000.4,
              normalCount: 5,
              bonusNormalCount: 0,
              retainCount: 0,
              bonusRetainCount: 0,
              isDisabled: 0,
            },
            {
              servicePriceId: 1002,
              serviceId: 127,
              serviceName: 'Flawless Under Mink 390',
              serviceKey: 'new-flawless.mink-390',
              packageKey: '4+1-flawless-under-mink',
              price: 1560000,
              normalCount: 5,
              bonusNormalCount: 0,
              retainCount: 0,
              bonusRetainCount: 0,
              isDisabled: 0,
            },
          ];
        },
      },
    },
  };

  const result = await CustomerServiceFilterCatalogService.getOptions(fastify as never);
  assert.deepEqual(result.categories.find((c) => c.key === 'under-mink')?.serviceIds, [127, 36]);
  assert.equal(
    result.categories.find((c) => c.key === 'flawless-mink'),
    undefined
  );
  assert.deepEqual(result.categories.find((c) => c.key === 'sauna')?.serviceIds, [44]);
  assert.equal(result.services.find((s) => s.id === 36)?.isDisabled, true);
  assert.equal(result.services.find((s) => s.id === 127)?.isDisabled, undefined);

  assert.equal(result.comboPackages?.length, 1);
  assert.deepEqual(result.comboPackages?.[0].servicePriceIds, [1001, 1002]);
  assert.equal(result.comboPackages?.[0].categoryKey, 'under-mink');
  assert.equal(result.comboPackages?.[0].price, 1560000);

  const fixedScope = resolveFixedFinalPriceScope(result, [36], ['under-mink']);
  assert.deepEqual(fixedScope.serviceIds, [127]);
  assert.deepEqual(fixedScope.invalidServiceIds, [36]);
});
