import { existsSync, readFileSync } from 'node:fs';
import { businessFeatures, features } from './feature-catalog';
import { files, selectFeature } from './feature-selection';

function show(title: string, paths: string[]) {
  console.log('\n' + title);
  for (const path of paths) console.log(existsSync(path) ? path : '[missing] ' + path);
}

function billing(web: string, api: string) {
  console.log('ios-billing · /ios-app · /api/ios · canAccessIosConsultationApp');
  show('Web', [
    web + '/AGENTS.md',
    web + '/state/useIosBillingCheckout.ts',
    web + '/state/iosBillingCheckoutBuilders.ts',
    web + '/state/iosBillingMath.ts',
    ...files(web + '/state/billing'),
    web + '/components/screens/checkout/useCheckoutBillingState.ts',
  ]);
  show('SDK / API', [
    'apps/web/lib/api/ios.api.ts',
    api + '/AGENTS.md',
    api + '/routes.ts',
    ...files(api + '/services', /checkout|complete-order/),
    'packages/shared/src/types/ios-post-checkout.ts',
  ]);
}

function dashboard(feature: (typeof features)[number], sources: string[]) {
  const { id, menu, apiPrefix, adminOnly, page, sdk, dto, routes } = feature;
  console.log(
    menu.key,
    '·',
    menu.label,
    '·',
    menu.path,
    '· /api' + apiPrefix,
    '·',
    adminOnly ? 'admin, super_admin' : 'menu access: ' + menu.key
  );
  const shared = 'packages/shared/src/types/menu-access/';
  const reference = adminOnly ? 'ADMIN_FEATURES' : 'DASHBOARD_FEATURES.' + id + '.menu';
  const groups = files('apps/web/config/sidebar', /sidebar-groups-.*\.tsx$/);
  show('Registry / access', [
    shared + 'feature-registry.ts',
    shared + 'menu-access-definitions.ts',
    shared + 'menu-access-guards.ts',
    'apps/web/config/sidebar.config.tsx',
    ...groups.filter((file) => readFileSync(file, 'utf8').includes(reference)),
    'apps/web/config/sidebar/sidebar-route-matcher.ts',
  ]);
  show('Entry points', [
    page,
    sdk,
    routes,
    dto,
    'packages/shared/src/index.ts',
    'apps/web/lib/api/index.ts',
    'apps/api/src/server.ts',
  ]);
  show(
    'Implementation',
    sources.filter((path) => path !== page && path !== routes && !path.includes('.test.'))
  );
}

function businessContext(feature: (typeof businessFeatures)[number], dirs: string[]) {
  console.log(feature.keys.join(' · '));
  for (const menu of feature.menus) console.log(menu.key, menu.label, menu.path);
  const shared = 'packages/shared/src/types/menu-access/';
  show('Registry / access', [
    shared + 'business-features.ts',
    shared + 'menu-access-guards.ts',
    shared + 'menu-access-definitions.ts',
    'apps/web/config/sidebar.config.tsx',
    'apps/web/config/sidebar/sidebar-route-matcher.ts',
  ]);
  show('Entry points', [
    ...feature.pages,
    ...dirs.filter((dir) => dir.startsWith('apps/web/app/')).flatMap((dir) => files(dir, /\/page\.tsx$/)),
    ...feature.sdk,
    ...feature.routes,
    ...feature.types,
    ...dirs.map((dir) => dir + '/AGENTS.md').filter((path) => existsSync(path)),
  ]);
  show('Implementation directories', dirs);
}

const selection = selectFeature('feature:context');
if ('business' in selection) businessContext(selection.business, selection.dirs);
else if (selection.feature) dashboard(selection.feature, selection.sources);
else billing(selection.web, selection.api);
show('Tests', selection.tests);
