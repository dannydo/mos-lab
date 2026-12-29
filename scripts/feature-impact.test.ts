import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { test } from 'node:test';
import { affected, changedPaths, ownersOf } from './feature-impact';
import { registryTest, sidebarTest } from './feature-selection';
import { reverseImports } from '../apps/web/scripts/feature-imports';

const source = 'apps/web/app/dashboard/cc/components/CcThuongTab.tsx';
const testPath = 'apps/web/app/dashboard/cc/components/__tests__/CcThuongTab.test.tsx';

test('includes staged, unstaged, deleted and untracked paths and both sides of a rename', () => {
  const root = process.cwd();
  const dir = mkdtempSync('.feature-diff-');
  try {
    process.chdir(dir);
    const git = (...args: string[]) => execFileSync('git', args);
    git('init', '-q');
    for (const file of ['a.ts', 'b.ts', 'remove.ts']) writeFileSync(file, 'old');
    git('add', '.');
    git('-c', 'user.name=Test', '-c', 'user.email=test@example.invalid', 'commit', '-qm', 'base');
    git('worktree', 'add', '--detach', '-q', 'nested checkout', 'HEAD');
    writeFileSync('nested checkout/local.ts', 'other job');
    assert.deepEqual(changedPaths(), []);
    git('mv', 'a.ts', 'moved.ts');
    writeFileSync('b.ts', 'new');
    rmSync('remove.ts');
    writeFileSync('new file.ts', '');
    assert.deepEqual(changedPaths('HEAD'), ['a.ts', 'b.ts', 'moved.ts', 'new file.ts', 'remove.ts']);
  } finally {
    process.chdir(root);
    rmSync(dir, { recursive: true, force: true });
  }
});

test('selects a changed test directly and deduplicates transitive tests', () => {
  assert.deepEqual(affected([testPath]).tests, [testPath]);
  const result = affected([source, testPath], () => reverseImports(new Set([source, testPath]), false));
  assert.deepEqual(result.keys, ['cc']);
  assert.deepEqual(result.tests, [testPath, registryTest, sidebarTest].sort());
});

test('finds shared DTO consumers through the package barrel and multiple registry owners', () => {
  const dto = 'packages/shared/src/types/cc-thuong.ts';
  const graph = reverseImports(new Set([source, dto]), true);
  assert.ok(graph.get(dto)?.has(source));
  const owners = ownersOf('apps/api/src/modules/kpi/routes.ts');
  assert.ok(owners.has('cc') && owners.has('bk') && owners.has('financial-goals'));
});

test('expands unmapped and removed code but skips documentation', () => {
  const paths = ['package.json', 'apps/web/app/dashboard/cc/deleted-fixture.tsx'];
  assert.deepEqual(affected(paths).fallback, paths);
  assert.deepEqual(affected(['docs/DEVELOPMENT.md']), { keys: [], tests: [], fallback: [] });
});
