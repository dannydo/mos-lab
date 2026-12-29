import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, relative } from 'node:path';
import { extraScopes } from './feature-test-groups';
import { workflows } from './feature-workflows';
import { businessFeatures, features } from './feature-catalog';
import { registryTest, sidebarTest, selectFeature } from './feature-selection';
import { reverseImports } from '../apps/web/scripts/feature-imports';

function git(...args: string[]) {
  return execFileSync('git', args, { encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 });
}

export function changedPaths(base?: string) {
  let ref = 'HEAD';
  if (base) {
    const commit = git('rev-parse', '--verify', '--end-of-options', base + '^{commit}').trim();
    ref = git('merge-base', 'HEAD', commit).trim();
  }
  // --no-renames keeps both sides when a file moves between domains.
  const diff = git('diff', '--name-only', '--no-renames', '-z', ref, '--');
  const added = git('ls-files', '--others', '--exclude-standard', '-z');
  // Git reports a nested checkout as a single untracked directory. Ignore only
  // registered worktrees, never tracked deletions or arbitrary untracked files.
  const nested = new Set(
    git('worktree', 'list', '--porcelain', '-z')
      .split('\0')
      .filter((field) => field.startsWith('worktree '))
      .map((field) => relative(process.cwd(), field.slice(9)) + '/')
  );
  const untracked = added.split('\0').filter((path) => !nested.has(path));
  return [...new Set([...diff.split('\0'), ...untracked].filter(Boolean))].sort();
}

const owners = new Map<string, Set<string>>();
function register(key: string, paths: string[]) {
  for (const path of paths) {
    const keys = owners.get(path) ?? new Set<string>();
    keys.add(key);
    owners.set(path, keys);
  }
}
function registerPages(key: string, pages: string[]) {
  register(key, pages);
  register(
    key,
    pages.map(dirname).filter((dir) => dir !== 'apps/web/app/dashboard')
  );
}
for (const f of businessFeatures) {
  registerPages(f.key, f.pages);
  register(f.key, [...f.modules, ...f.components, ...f.sdk, ...f.types]);
}
for (const f of features) {
  registerPages(f.menu.key, [f.page]);
  register(f.menu.key, [dirname(f.routes), 'apps/web/components/' + f.slug, f.sdk, f.dto]);
}
for (const [key, paths] of Object.entries(extraScopes)) register(key, paths);
for (const flow of workflows) register(flow.key, [...flow.sources, ...flow.tests]);
register('ios-billing', [
  'apps/web/app/ios-app/state/billing',
  'apps/web/app/ios-app/state/iosBillingMath.ts',
  'apps/web/app/ios-app/state/iosBillingCheckoutBuilders.ts',
  'apps/web/app/ios-app/state/useIosBillingCheckout.ts',
  'packages/shared/src/types/ios-post-checkout.ts',
]);

export function ownersOf(path: string) {
  const keys = new Set<string>();
  for (let current = path; current !== dirname(current); current = dirname(current)) {
    for (const key of owners.get(current) ?? []) keys.add(key);
    if (current.startsWith('packages/shared/src/types/')) {
      for (const key of owners.get(current + '.ts') ?? []) keys.add(key);
    }
  }
  if (/\.test\.tsx?$/.test(path)) {
    for (const key of owners.get(path.replace(/\.test\.tsx?$/, '.ts')) ?? []) keys.add(key);
  }
  return keys;
}

const testFile = /\.test\.tsx?$/;
const supported = /^(apps\/(web|api)\/|packages\/shared\/)/;

function sourceGraph(includeShared: boolean) {
  const paths = git(
    'ls-files',
    '--cached',
    '--others',
    '--exclude-standard',
    '-z',
    '--',
    'apps/web',
    'apps/api/src',
    'packages/shared/src'
  );
  return reverseImports(
    new Set(paths.split('\0').filter((path) => /\.tsx?$/.test(path) && existsSync(path))),
    includeShared
  );
}

export function affected(paths: string[], loadGraph = sourceGraph) {
  const keys = new Set<string>();
  const tests = new Set<string>();
  const fallback: string[] = [];
  const scopes = new Map<string, string[]>();
  const includeShared = paths.some((path) => path.startsWith('packages/shared/src/'));
  let graph: ReturnType<typeof sourceGraph> | undefined;
  for (const path of paths) {
    if (/\.md$/i.test(path)) continue;
    const direct = ownersOf(path);
    for (const key of direct) keys.add(key);
    if (supported.test(path) && testFile.test(path) && existsSync(path)) {
      tests.add(path);
      continue;
    }
    if (!direct.size || !existsSync(path) || path.endsWith('.d.ts')) {
      fallback.push(path);
      continue;
    }
    // Cross-package calls do not appear in the import graph.
    for (const flow of workflows) {
      if (direct.has(flow.key)) for (const test of flow.tests) tests.add(test);
    }
    const related = new Set([path]);
    if (/\.tsx?$/.test(path)) {
      graph ??= loadGraph(includeShared);
      for (const file of related) {
        // Stop at the two app-wide aggregators. Their individual modules have registry owners.
        if (file === 'apps/web/lib/api/index.ts' || file === 'apps/api/src/server.ts') continue;
        for (const user of graph.get(file) ?? []) related.add(user);
      }
    }
    const linkedTests = [...related].filter((file) => testFile.test(file));
    const affectedKeys = new Set(direct);
    for (const file of related) {
      for (const key of ownersOf(file)) {
        keys.add(key);
        affectedKeys.add(key);
      }
    }
    for (const test of linkedTests) tests.add(test);
    // Shared types are consumed via the package barrel. Include every declared consumer.
    if (!linkedTests.length || path.startsWith('packages/shared/') || path.startsWith('apps/web/lib/api/')) {
      for (const key of affectedKeys) {
        if (!scopes.has(key)) scopes.set(key, selectFeature('feature:test', [key]).tests);
        for (const file of scopes.get(key)!) tests.add(file);
      }
    }
    tests.add(registryTest);
    if (path.startsWith('apps/web/app/dashboard/')) tests.add(sidebarTest);
  }
  return { keys: [...keys].sort(), tests: [...tests].sort(), fallback };
}

export function reportImpact(args: string[]) {
  const usage = 'pnpm feature:affected [--base <ref>]  |  pnpm feature:test --affected [--base <ref>]';
  if (args.length === 1 && ['-h', '--help'].includes(args[0])) {
    console.log(usage);
    process.exit(0);
  }
  if (args.length && (args.length !== 2 || args[0] !== '--base' || !args[1])) {
    console.error(usage);
    process.exit(1);
  }
  const paths = changedPaths(args[1]);
  const result = affected(paths);
  console.log('Changed files:', paths.length);
  console.log('Features:', result.keys.join(', ') || '—');
  if (result.fallback.length) console.log('Full suite required:', result.fallback.join(', '));
  else console.log('Selected tests:', result.tests.length);
  return result;
}
