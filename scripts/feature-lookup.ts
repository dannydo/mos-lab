import { existsSync, realpathSync, statSync } from 'node:fs';
import { dirname, resolve, sep } from 'node:path';
import { businessFeatures, features } from './feature-catalog';
import { matchWorkflows, normalizeWords, workflows } from './feature-workflows';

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

// Inbox may record the page under a floating chat window or the page used to report an iOS issue.
function reportedFeature(path: string, description: string) {
  if (!/^\/dashboard(?:\/|$)/.test(path)) return;
  const words = ' ' + normalizeWords(description) + ' ';
  const ios =
    (words.includes(' tua ') && / (khach|cvl|dau tua) /.test(words)) ||
    (words.includes(' app ') && / (chup hinh|chup anh|bat dau lam) /.test(words));
  const chat = / (trong chat|trong mos chat|cua so chat|nhan tin|tin nhan|google workspace reader) /.test(words);
  if (ios !== chat) return ios ? 'ios-app' : 'chat';
}

function actionSources(key: string, description: string) {
  const words = ' ' + normalizeWords(description) + ' ';
  const paths: string[] = [];
  if (key === 'chat') {
    const chat = 'apps/web/components/mos-chat/';
    paths.push(chat + 'MosGoogleChatPortal.tsx');
    if (/ (tim kiem|search) /.test(words)) paths.push(chat + 'mobile/MosChatMobileSearchSheet.tsx');
    if (/ (hinh|dinh kem|xem anh|gui anh|photo) /.test(words))
      paths.push(chat + 'components/MosChatImageLightboxViewer.tsx');
    if (/ (xoa|khoi phuc|dong bo) /.test(words)) paths.push(chat + 'store/useChatRealtimeSync.ts');
  }
  if (key === 'ios-app' && / (chup hinh|chup anh|dong bo|bat dau lam) /.test(words)) {
    paths.push('apps/api/src/modules/ios/services/ios-legacy-step-sync.service.ts');
  }
  return paths;
}

export function lookupFeature(input: string, description = '') {
  const path = routePath(input);
  const byKey = screens.find((f) => f.keys.includes(input));
  const page = pageRoutes.find(
    ({ route }) => route === path || (route !== '/dashboard' && path.startsWith(route + '/'))
  );
  const reported = reportedFeature(path, description);
  const screen = byKey ?? (reported && screens.find((entry) => entry.key === reported)) ?? page?.screen;
  const direct = workflows.find(
    (f) => f.key === input || (f.route === path && page?.route !== path && (!reported || f.features.includes(reported)))
  );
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
    if (!flow && description) {
      for (const entry of actionSources(screen.key, description)) include(entry);
      if (screen.key === 'dashboard' && normalizeWords(description).includes('ghi chu')) {
        notes.push('Cần xác nhận nơi lưu ghi chú · hồ sơ khách hay ứng dụng iOS.');
        include('apps/api/src/modules/ios/services/ios-customer-notes.service.ts');
        include('apps/api/src/modules/customers/routes/customer-notes.routes.ts');
      }
    }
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
