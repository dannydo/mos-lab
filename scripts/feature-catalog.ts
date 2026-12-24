import {
  ADMIN_DASHBOARDS,
  type ADMIN_FEATURES,
  DASHBOARD_FEATURES,
  BUSINESS_FEATURES,
  BUSINESS_MODULES,
} from '../packages/shared/src/types/menu-access/feature-registry';
import { MENU_ACCESS_DEFINITIONS } from '../packages/shared/src/types/menu-access/menu-access-definitions';

const sdkModules: Record<string, string> = { fal: 'system', holidayWork: 'staff' };

function dashboards(registry: Record<string, (typeof ADMIN_FEATURES)[number]>, adminOnly: boolean) {
  return Object.entries(registry).map(([id, { menu, apiPrefix }]) => {
    const slug = apiPrefix.slice(1);
    const sdk = Object.hasOwn(sdkModules, id) ? sdkModules[id] : slug;
    return {
      id,
      menu,
      apiPrefix,
      adminOnly,
      slug,
      page: `apps/web/app${menu.path}/page.tsx`,
      routes: `apps/api/src/modules/${slug}/routes.ts`,
      sdk: `apps/web/lib/api/${sdk}.api.ts`,
      dto: `packages/shared/src/types/${slug}.ts`,
    };
  });
}

export const features = [...dashboards(DASHBOARD_FEATURES, false), ...dashboards(ADMIN_DASHBOARDS, true)];

function businessFeature(key: string, spec: (typeof BUSINESS_FEATURES)[string]) {
  const pages = spec.pages ?? ['dashboard/' + key];
  const menus = MENU_ACCESS_DEFINITIONS.filter((menu) => {
    const path = menu.path.split('?')[0];
    return (
      menu.key === key ||
      pages.some((page) => path === '/' + page || (page !== 'dashboard' && path.startsWith('/' + page + '/')))
    );
  });
  const routes: string[] = [];
  const sdk = new Set(spec.sdk);
  const types = new Set(spec.types);
  for (const name of spec.modules) {
    const module = BUSINESS_MODULES[name];
    if ('sdk' in module) sdk.add(module.sdk);
    for (const type of module.types) types.add(type);
    const plugins = 'routes' in module ? module.routes : ['routes'];
    for (const plugin of plugins) routes.push('apps/api/src/modules/' + name + '/' + plugin + '.ts');
  }
  return {
    key,
    menus,
    routes,
    keys: [...new Set([key, ...menus.map((menu) => menu.key), ...(spec.aliases ?? [])])],
    pages: pages.map((page) => 'apps/web/app/' + page + '/page.tsx'),
    components: (spec.components ?? []).map((name) => 'apps/web/components/' + name),
    modules: spec.modules.map((name) => 'apps/api/src/modules/' + name),
    sdk: [...sdk].map((name) => 'apps/web/lib/api/' + name + '.api.ts'),
    types: [...types].map((name) => 'packages/shared/src/types/' + name + '.ts'),
  };
}

export const businessFeatures = Object.entries(BUSINESS_FEATURES).map(([key, spec]) => businessFeature(key, spec));
// A plugin with no dedicated page can also be selected directly by its directory name.
for (const name of Object.keys(BUSINESS_MODULES) as Array<keyof typeof BUSINESS_MODULES>) {
  if (!businessFeatures.some((feature) => feature.keys.includes(name))) {
    businessFeatures.push(businessFeature(name, { modules: [name], pages: [] }));
  }
}
