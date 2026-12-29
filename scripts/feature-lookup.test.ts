import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import test from 'node:test';
import { affected } from './feature-impact';
import { featureContext, lookupFeature, screens } from './feature-lookup';
import { selectFeature } from './feature-selection';
import { extraScopes } from './feature-test-groups';
import { workflows } from './feature-workflows';

test('every registered page provides the actual plugin or service for every declared module', () => {
  let count = 0;
  for (const screen of screens) {
    for (const page of screen.pages) {
      const route = page.slice('apps/web/app'.length, -'/page.tsx'.length);
      const context = featureContext(process.cwd(), 'https://example.invalid' + route + '/?tab=one#two');
      assert.equal(context.key, screen.key, route);
      assert.ok(context.files.includes(page), page);
      for (const module of screen.modules)
        assert.ok(
          context.files.some((file) => file.startsWith(module + '/')),
          route + ' → ' + module
        );
      if (screen.modules.length) count++;
    }
  }
  console.log(count, 'registered routes with API owners verified');
});

test('unknown, ambiguous and nested screens do not silently take an unrelated scope', () => {
  assert.equal(lookupFeature('/dashboard/loca/other').screen?.key, 'loca');
  for (const route of ['/dashboard/locally', '/dashboard/unknown', '/dashboard/../cv', '/dashboard/loca%2Ffoo', '']) {
    assert.equal(featureContext(process.cwd(), route).key, undefined);
  }
  assert.equal(lookupFeature('lưu cuộc gọi và phiếu lương CV').flow, undefined);
  assert.equal(lookupFeature('/dashboard/bk').flow, undefined);
  assert.equal(lookupFeature('my-customers').screen?.key, 'customers');
  assert.equal(lookupFeature('/dashboard/cv', 'xem phiếu lương').flow?.key, 'cv-paystub');
  assert.equal(lookupFeature('/dashboard/loca/ban-cham-soc?view=PLAN').flow?.key, 'loca-care');
});

test('screen hints narrow only unambiguous actions within the current domain', () => {
  const ios = (text: string) => lookupFeature('/ios-app', text).flow?.key;
  assert.equal(ios('Không thể THÊM TIPS sau khi trả tiền'), 'ios-add-tip');
  assert.equal(ios('CVL bi nhay xuong tua cuoi'), 'ios-cvl-queue');
  assert.equal(ios('Sai nội dung chuyển khoản!'), 'ios-transfer-memo');
  assert.equal(ios('thêm tip và sửa nội dung chuyển khoản'), undefined);
  assert.equal(ios('lỗi checkout'), undefined);
  assert.equal(lookupFeature('/dashboard/chat', 'Google Workspace bị che').flow?.key, 'chat-workspace');
  assert.equal(lookupFeature('/dashboard/chat', 'thêm tips').flow, undefined);
  assert.equal(lookupFeature('/dashboard/cc', 'cú pháp chuyển khoản').flow, undefined);
});

test('Inbox distinguishes the reported action from the dashboard behind it', () => {
  const context = featureContext(process.cwd(), '/dashboard/today', 'Tìm kiếm trong chat');
  assert.equal(context.key, 'chat');
  assert.ok(context.files.includes('apps/web/app/dashboard/today/page.tsx'));
  assert.ok(context.files.some((file) => file.endsWith('/MosChatMobileSearchSheet.tsx')));
  assert.equal(lookupFeature('/dashboard', 'Chat · trò chuyện · App không chụp hình được').screen?.key, 'ios-app');
  assert.equal(lookupFeature('/dashboard/today', 'khách đầu tua').screen?.key, 'ios-app');
  assert.equal(lookupFeature('/dashboard/today', 'tạo từ mOS Chat, xem doanh thu').screen?.key, 'today');
  assert.equal(lookupFeature('/dashboard/today', 'tin nhắn về khách đầu tua').screen?.key, 'today');
  assert.equal(lookupFeature('/ios-app', 'tin nhắn').screen?.key, 'ios-app');
});

test('Vietnamese CLI aliases, actions and affected source files select both sides of the operation', () => {
  for (const flow of workflows) {
    const context = featureContext(process.cwd(), flow.key);
    for (const file of [...flow.sources, ...flow.tests]) assert.ok(context.files.includes(file), file);
    for (const alias of flow.aliases) assert.deepEqual(selectFeature('feature:test', [alias]).tests, flow.tests);
    const impact = affected([flow.sources[0]], () => new Map());
    for (const path of flow.tests) assert.ok(impact.tests.includes(path), path);
    assert.deepEqual(impact.fallback, []);
  }
  for (const entry of ['calls', 'bk', 'omicall', 'luu cuoc goi']) {
    assert.ok(selectFeature('feature:test', [entry]).tests.includes('apps/web/lib/api/save-call.test.ts'));
  }
});

test('every core test has a runnable scope and each explicit registration exists', () => {
  const keys = [...screens.map((f) => f.key), 'ios-billing', 'platform', ...workflows.map((f) => f.key)];
  for (const [key, paths] of Object.entries(extraScopes)) {
    assert.ok(keys.includes(key), key);
    for (const path of paths) assert.ok(existsSync(path), path);
  }
  const covered = new Set(keys.flatMap((key) => selectFeature('feature:test', [key]).tests));
  const paths = execFileSync(
    'git',
    [
      'ls-files',
      '--cached',
      '--others',
      '--exclude-standard',
      '-z',
      '--',
      'apps/web',
      'apps/api/src',
      'packages/shared/src',
    ],
    { encoding: 'utf8', maxBuffer: 8 * 1024 * 1024 }
  )
    .split('\0')
    .filter((path) => /\.(test|spec)\.tsx?$/.test(path) && existsSync(path));
  assert.deepEqual(
    paths.filter((path) => !covered.has(path)),
    []
  );
  assert.deepEqual(
    [...covered].filter((file) => !existsSync(file)),
    []
  );
  console.log(paths.length, 'test files mapped to feature or platform groups');
});
