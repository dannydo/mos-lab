import { existsSync, realpathSync, statSync } from 'node:fs';
import { dirname, resolve, sep } from 'node:path';
import { businessFeatures, features } from './feature-catalog';
import { matchWorkflows, workflows } from './feature-workflows';

export const screens = [
  ...businessFeatures.map((f) => ({
    ...f,
    routes: f.modules.includes('apps/api/src/modules/projections')
      ? [
          ...f.routes,
          'apps/api/src/modules/projections/' +
            (f.key === 'cc' ? 'cc-kpi-daily' : 'customer-visit') +
            '-projection.service.ts',
        ]
      : f.routes,
  })),
  ...features.map((f) => ({
    key: f.menu.key,
    keys: [f.menu.key, f.id, f.slug],
    pages: [f.page],
    routes: [f.routes],
    sdk: [f.sdk],
    types: [f.dto],
    modules: [dirname(f.routes)],
    components: ['apps/web/components/' + f.slug],
  })),
];

type Screen = (typeof screens)[number];
const pageRoutes = screens
  .flatMap((screen) =>
    screen.pages.map((page) => ({ screen, route: page.slice('apps/web/app'.length, -'/page.tsx'.length) }))
  )
  .sort((a, b) => b.route.length - a.route.length);

export function routePath(input: string) {
  const path = input
    .trim()
    .split(/[?#]/)[0]
    .replace(/^https?:\/\/[^/]+/i, '')
    .replace(/^\/+|\/+$/g, '');
  return path && path.split('/').every((part) => /^[\w-]+$/.test(part)) ? '/' + path : '';
}

export function lookupFeature(input: string, description = '') {
  const path = routePath(input);
  const byKey = screens.find((f) => f.keys.includes(input));
  const page = pageRoutes.find(
    ({ route }) => route === path || (route !== '/dashboard' && path.startsWith(route + '/'))
  );
  const screen = byKey ?? page?.screen;
  const direct = workflows.find((f) => f.key === input || (f.route === path && page?.route !== path));
  const query = description || (screen || input.includes('/') ? '' : input);
  const matches = direct ? [direct] : matchWorkflows(query, screen?.key);
  const flow = matches.length === 1 ? matches[0] : undefined;
  const owner = screen ?? screens.find((f) => f.key === flow?.features[0]);
  const candidates = matches.length ? matches : workflows.filter((f) => owner && f.features.includes(owner.key));
  return { screen: owner, flow, candidates, route: page ? path : (flow?.route ?? '') };
}

export function guidesFor(screen: Screen) {
  const { key, pages, components, modules } = screen;
  const guides = [...pages.map(dirname), ...components, ...modules].map((dir) => dir + '/AGENTS.md');
  if (['cc', 'cv', 'fal-control-tower', 'holiday-work', 'kpi'].includes(key))
    guides.push('docs/rules/salon-ops-and-cv-rules.md');
  if (['bk', 'calls', 'telesale-review', 'telesale-target', 'loca', 'omicall'].includes(key))
    guides.push('docs/rules/sales-booker-and-telesales.md');
  if (['catalog', 'inventory'].includes(key)) guides.push('docs/rules/catalog-and-data-conventions.md');
  if (key === 'bug-reports') guides.push('docs/rules/inbox-and-ide-bridge.md');
  return guides;
}

export function featureContext(repository: string, input: string, description = '') {
  const { screen, flow, candidates, route } = lookupFeature(input, description);
  const key = flow?.key ?? screen?.key;
  const files = new Set<string>();
  const notes: string[] = [];
  const root = existsSync(repository) ? realpathSync(repository) : undefined;
  function include(path: string) {
    if (!root) return false;
    const target = resolve(root, path);
    if (!statSync(target, { throwIfNoEntry: false })?.isFile() || !realpathSync(target).startsWith(root + sep))
      return false;
    files.add(path);
    return true;
  }

  if (flow) {
    notes.push(flow.action);
    for (const source of [...flow.sources, ...flow.tests]) {
      if (!include(source)) notes.push('Thiếu ' + source);
    }
  }
  const requested = route || routePath(input);
  if (requested) include('apps/web/app' + requested + '/page.tsx');
  if (screen) {
    const entries = flow ? screen.pages : [...screen.pages, ...screen.routes, ...screen.sdk, ...screen.types];
    for (const entry of entries) {
      if (!include(entry)) notes.push('Thiếu ' + entry);
    }
    for (const guide of guidesFor(screen)) include(guide);
    include('packages/shared/src/types/menu-access/menu-access-guards.ts');
  }
  if (key) notes.unshift('Registry · ' + key + ' · pnpm feature:test ' + key);
  else notes.push('Chưa xác định được nhóm từ registry. Cần đối chiếu màn hình và thao tác.');
  if (!flow && candidates.length) notes.push('Thao tác có thể liên quan · ' + candidates.map((f) => f.key).join(', '));
  return { key, files: [...files], notes };
}
