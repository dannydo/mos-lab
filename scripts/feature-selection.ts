import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { lookupFeature } from './feature-lookup';
import { extraScopes } from './feature-test-groups';
import { workflows } from './feature-workflows';
import { businessFeatures, features } from './feature-catalog';

export function files(dir: string, pattern = /\.tsx?$/) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { recursive: true, encoding: 'utf8' })
    .filter((name) => pattern.test(name))
    .sort()
    .map((name) => dir + '/' + name);
}

export const registryTest = 'apps/web/config/__tests__/feature-registry.test.ts';
export const sidebarTest = 'apps/web/config/__tests__/sidebar.config.test.ts';

function extraTests(key: string) {
  return (extraScopes[key] ?? []).flatMap((path) =>
    /\.test\.tsx?$/.test(path) ? [path] : files(path, /\.test\.tsx?$/)
  );
}

function selectBusiness(business: (typeof businessFeatures)[number]) {
  const { pages, components, modules, sdk, types } = business;
  const dirs = [...pages.map(dirname).filter((dir) => dir !== 'apps/web/app/dashboard'), ...components, ...modules];
  const tests = new Set([registryTest]);
  if (pages.some((page) => page.startsWith('apps/web/app/dashboard/'))) tests.add(sidebarTest);
  for (const dir of dirs) {
    for (const path of files(dir, /\.test\.tsx?$/)) tests.add(path);
  }
  for (const path of [...sdk, ...types]) {
    const test = path.replace(/\.ts$/, '.test.ts');
    if (existsSync(test)) tests.add(test);
  }
  for (const path of extraTests(business.key)) tests.add(path);
  for (const flow of workflows) {
    if (flow.features.includes(business.key)) for (const path of flow.tests) tests.add(path);
  }
  return { kind: 'business' as const, business, dirs, tests: [...tests] };
}

export function selectFeature(command: string, args = process.argv.slice(2)) {
  const [input = '', ...extra] = args;
  const { screen, flow } = lookupFeature(input);
  const key = flow?.key ?? screen?.key ?? input;
  const options = command === 'feature:context' ? ' [--compact]' : '\npnpm feature:test --affected [--base <ref>]';
  const usage =
    'pnpm ' +
    command +
    ' <key>' +
    options +
    '\n' +
    [
      'ios-billing',
      'platform',
      ...workflows.map((f) => [f.key, ...f.aliases].join(' | ')),
      ...features.map((f) => f.menu.key),
      ...businessFeatures.map((f) => f.keys.join(' | ')),
    ]
      .sort()
      .join('\n');
  if (key === '--help' || key === '-h') {
    console.log(usage);
    process.exit(0);
  }
  if (!extra.length && flow) return { kind: 'workflow' as const, workflow: flow, tests: flow.tests };
  if (!extra.length && key === 'platform') return { kind: 'platform' as const, tests: extraTests(key) };
  const matches = features.filter((f) => [f.menu.key, f.id, f.slug].includes(key));
  const business = businessFeatures.filter((f) => f.keys.includes(key));
  if (extra.length || (key !== 'ios-billing' && matches.length + business.length !== 1)) {
    console.error(usage);
    process.exit(1);
  }
  if (key === 'ios-billing') {
    const web = 'apps/web/app/ios-app';
    const api = 'apps/api/src/modules/ios';
    const webTests = files(web, /\.test\.tsx?$/).filter(
      (path) =>
        /billing|checkout/i.test(path) ||
        /iosBillingMath|iosBillingCheckoutBuilders|useIosBillingCheckout|state\/billing\//.test(
          readFileSync(path, 'utf8')
        )
    );
    return {
      kind: 'billing' as const,
      web,
      api,
      tests: [...webTests, ...files(api, /(?:billing|checkout).*\.test\.ts$/i)],
    };
  }

  if (business.length) return selectBusiness(business[0]);
  const feature = matches[0];
  const sources = [
    ...files(dirname(feature.page)),
    ...files('apps/web/components/' + feature.slug),
    ...files(dirname(feature.routes)),
  ];
  const tests = [registryTest, sidebarTest, ...sources.filter((path) => /\.test\.tsx?$/.test(path))];
  return { kind: 'dashboard' as const, feature, sources, tests };
}
