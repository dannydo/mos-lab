import { spawnSync } from 'node:child_process';
import { statSync } from 'node:fs';
import { selectFeature } from './feature-selection';
import { reportImpact } from './feature-impact';

function run(pkg: string, ...args: string[]) {
  const filter = pkg === 'root' ? [] : ['--filter', '@mos-lab/' + pkg];
  const result = spawnSync('pnpm', [...filter, ...args], { stdio: 'inherit' });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status ?? 1);
}

function testSelection() {
  const args = process.argv.slice(2);
  if (args[0] !== '--affected') return selectFeature('feature:test').tests;
  const result = reportImpact(args.slice(1));
  if (result.fallback.length) {
    run('root', 'feature:check');
    run('root', 'test:run');
    process.exit(0);
  }
  if (!result.tests.length) process.exit(0);
  return result.tests;
}
const tests = testSelection();
if (!tests.length) throw new Error('Không tìm thấy test cho tính năng này.');
for (const path of tests) {
  if (!statSync(path, { throwIfNoEntry: false })?.isFile()) throw new Error('Thiếu file test: ' + path);
}
const web = tests.filter((path) => path.startsWith('apps/web/')).map((path) => path.slice('apps/web/'.length));
const api = tests.filter((path) => path.startsWith('apps/api/')).map((path) => path.slice('apps/api/'.length));
const shared = tests.filter((path) => path.startsWith('packages/shared/'));
console.log(`Web: ${web.length} · API: ${api.length} · Shared: ${shared.length}`);
if (web.length) run('web', 'test:run', ...web);
if (shared.length) run('root', 'exec', 'tsx', '--test', ...shared);
if (api.length) {
  run('shared', 'build');
  run('api', 'prisma:generate');
  run('api', 'exec', 'tsx', '--test', ...api);
}
