import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { businessFeatures, features } from './feature-catalog';

export function files(dir: string, pattern = /\.tsx?$/) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { recursive: true, encoding: 'utf8' })
    .filter((name) => pattern.test(name))
    .sort()
    .map((name) => dir + '/' + name);
}

const registryTest = 'apps/web/config/__tests__/feature-registry.test.ts';
const sidebarTest = 'apps/web/config/__tests__/sidebar.config.test.ts';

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
  return { business, dirs, tests: [...tests] };
}

export function selectFeature(command: string) {
  const [key, ...extra] = process.argv.slice(2);
  const usage =
    'pnpm ' +
    command +
    ' <key>\n' +
    ['ios-billing', ...features.map((f) => f.menu.key), ...businessFeatures.map((f) => f.keys.join(' | '))]
      .sort()
      .join('\n');
  if (key === '--help' || key === '-h') {
    console.log(usage);
    process.exit(0);
  }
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
    return { web, api, tests: [...webTests, ...files(api, /(?:billing|checkout).*\.test\.ts$/i)] };
  }

  if (business.length) return selectBusiness(business[0]);
  const feature = matches[0];
  const sources = [
    ...files(dirname(feature.page)),
    ...files('apps/web/components/' + feature.slug),
    ...files(dirname(feature.routes)),
  ];
  const tests = [registryTest, sidebarTest, ...sources.filter((path) => /\.test\.tsx?$/.test(path))];
  return { feature, sources, tests };
}
