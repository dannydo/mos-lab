import { parseArgs } from 'node:util';
import { existsSync, readFileSync, writeFileSync, unlinkSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { require as loadTs } from 'tsx/cjs/api';

process.chdir(fileURLToPath(new URL('..', import.meta.url)));

const usage = 'pnpm feature:new <slug> [--title "Tên hiển thị"] [--dry-run]';
const read = (path) => readFileSync(path, 'utf8');

function generate(slug, title, preview) {
  if (!/^[a-z][a-z0-9]*(-[a-z0-9]+)*$/.test(slug) || slug.length > 60) {
    throw new Error('Dùng tên dạng kebab-case, tối đa 60 ký tự.');
  }
  if (!title.trim() || /[\r\n]/.test(title)) throw new Error('Tên hiển thị phải có nội dung trên một dòng.');
  const name = slug
    .split('-')
    .map((part) => part[0].toUpperCase() + part.slice(1))
    .join('');
  const id = name[0].toLowerCase() + name.slice(1);
  const registry = 'packages/shared/src/types/menu-access/feature-registry.ts';
  const shared = 'packages/shared/src/index.ts';
  const server = 'apps/api/src/server.ts';
  const sdk = 'apps/web/lib/api/index.ts';
  const dashboard = 'apps/web/app/dashboard/' + slug;
  const backend = 'apps/api/src/modules/' + slug;
  const definitions = read('packages/shared/src/types/menu-access/menu-access-definitions.ts');
  const existing = read(registry) + definitions;
  const { businessFeatures } = loadTs('./feature-catalog.ts', import.meta.url);
  if (slug === 'ios-billing' || businessFeatures.some(({ keys }) => keys.includes(slug) || keys.includes(id))) {
    throw new Error('Tên đã đăng ký trong Feature Registry: ' + slug);
  }
  if (
    existsSync(dashboard) ||
    existsSync(backend) ||
    existing.includes("'" + slug + "'") ||
    existing.includes("'/dashboard/" + slug + "'") ||
    existing.includes("'/" + slug + "'") ||
    existing.includes('  ' + id + ': {') ||
    read(server).includes(id + 'Routes') ||
    read(sdk).includes(id + 'Api') ||
    ['api', 'constructor', 'prototype'].includes(id)
  ) {
    throw new Error('Tên hoặc đường dẫn đã được sử dụng: ' + slug);
  }

  const changes = new Map();
  const originals = new Map();
  function insert(file, anchor, content) {
    if (!originals.has(file)) originals.set(file, read(file));
    const source = changes.get(file) ?? originals.get(file);
    const lines = source.split('\n');
    const index = lines.indexOf(anchor);
    if (index < 0 || index !== lines.lastIndexOf(anchor)) throw new Error('Kiểm tra điểm đăng ký trong ' + file);
    lines.splice(index, 0, content);
    changes.set(file, lines.join('\n'));
  }
  function create(file, content) {
    if (existsSync(file)) throw new Error('File đã tồn tại: ' + file);
    changes.set(file, content.trimEnd() + '\n');
  }

  insert(
    registry,
    '  // feature:new',
    `  ${id}: {
    menu: {
      key: '${slug}',
      label: ${JSON.stringify(title.trim())},
      groupKey: 'system',
      groupLabel: 'Hệ thống',
      path: '/dashboard/${slug}',
    },
    apiPrefix: '/${slug}',
  },`
  );
  insert(shared, "export * from './types/menu-access.js';", `export * from './types/${slug}.js';`);
  insert(
    server,
    "import { qaShopRoutes } from './modules/qa-shop/routes.js';",
    `import { ${id}Routes } from './modules/${slug}/routes.js';`
  );
  insert(
    server,
    "    await server.register(qaShopRoutes, { prefix: '/api' });",
    `    await server.register(${id}Routes, { prefix: '/api' });`
  );
  insert(sdk, "import { qaShopApi } from './qa-shop.api';", `import { ${id}Api } from './${slug}.api';`);
  insert(sdk, '  ...qaShopApi,', `  ...${id}Api,`);

  create(
    `packages/shared/src/types/${slug}.ts`,
    `export interface ${name}Response {
  items: { id: string; label: string }[];
}`
  );
  create(
    backend + '/routes.ts',
    `import type { FastifyInstance } from 'fastify';
import { ADMIN_DASHBOARDS, type ${name}Response } from '@mos-lab/shared';
import { requireAuth, requireRole } from '../../middlewares/auth.js';

export async function ${id}Routes(server: FastifyInstance) {
  server.get<{ Reply: ${name}Response }>(
    ADMIN_DASHBOARDS.${id}.apiPrefix,
    { preHandler: [requireAuth, requireRole(['admin'])] },
    async () => ({ items: [] })
  );
}`
  );
  create(
    `apps/web/lib/api/${slug}.api.ts`,
    `import { ADMIN_DASHBOARDS, type ${name}Response } from '@mos-lab/shared';
import { api } from './base';

export const ${id}Api = {
  async get${name}(signal?: AbortSignal) {
    const response = await api.get<${name}Response>(ADMIN_DASHBOARDS.${id}.apiPrefix, { signal });
    return response.data;
  },
};`
  );
  create(
    dashboard + '/page.tsx',
    `'use client';

import { useEffect, useState } from 'react';
import { ADMIN_DASHBOARDS, type ${name}Response } from '@mos-lab/shared';
import { FeaturePage, StatePanel } from '~/components/ui';
import { apiClient } from '~/lib/api-client';

export default function ${name}Page() {
  const [data, setData] = useState<${name}Response>();
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    apiClient.get${name}(controller.signal).then(
      (result) => { if (!controller.signal.aborted) setData(result); },
      () => { if (!controller.signal.aborted) setFailed(true); }
    );
    return () => controller.abort();
  }, []);

  return (
    <FeaturePage title={ADMIN_DASHBOARDS.${id}.menu.label}>
      {failed ? (
        <StatePanel kind="error" title="Không tải được dữ liệu" />
      ) : !data ? (
        <StatePanel kind="loading" />
      ) : data.items.length === 0 ? (
        <StatePanel kind="empty" title="Chưa có dữ liệu" />
      ) : (
        <ul>{data.items.map((item) => <li key={item.id}>{item.label}</li>)}</ul>
      )}
    </FeaturePage>
  );
}`
  );
  create(
    dashboard + '/access.test.ts',
    `import { expect, it } from 'vitest';
import { isNonAdminAllowedDashboardPath, resolveMenuKeysForApiPath } from '@mos-lab/shared';
import { getSelectedMenuKey, getSidebarGroups } from '~/config/sidebar.config';

it('restricts ${slug} to administrators', () => {
  const path = '/dashboard/${slug}';
  const grants = { '${slug}': true };
  expect(getSelectedMenuKey(path)).toBe('${slug}');
  expect(resolveMenuKeysForApiPath('/api/${slug}')).toEqual(['__ADMIN_ONLY_DEFAULT__']);
  for (const role of ['admin', 'super_admin', 'manager', 'cv']) {
    const allowed = role === 'admin' || role === 'super_admin';
    const groups = getSidebarGroups(role, [], true, {}, [], false, grants);
    expect(groups.flatMap((group) => group.items).some((item) => item.key === '${slug}')).toBe(allowed);
    expect(isNonAdminAllowedDashboardPath(path, grants, role)).toBe(allowed);
  }
});`
  );

  // Git checks every hunk before applying the set. Use only working files, including untracked registry files.
  let patch = '';
  for (const [file, content] of changes) {
    const exists = originals.has(file);
    const before = originals.get(file) ?? '';
    if (exists && !before.endsWith('\n')) throw new Error('Thiếu dòng cuối trong ' + file);
    const lines = (value) => (value ? value.slice(0, -1).split('\n') : []);
    const oldLines = lines(before);
    const newLines = lines(content);
    if (newLines.length >= 650) throw new Error('Vượt giới hạn 650 dòng: ' + file);
    patch += `diff --git a/${file} b/${file}\n`;
    if (!exists) patch += 'new file mode 100644\n';
    patch += `--- ${exists ? 'a/' + file : '/dev/null'}\n+++ b/${file}\n`;
    patch += `@@ -${exists ? 1 : 0},${oldLines.length} +1,${newLines.length} @@\n`;
    for (const line of oldLines) patch += '-' + line + '\n';
    for (const line of newLines) patch += '+' + line + '\n';
    console.log(exists ? 'M' : 'A', file);
  }
  execFileSync('git', ['apply', '--whitespace=nowarn', ...(preview ? ['--check'] : []), '-'], { input: patch });
  console.log(preview ? 'Xem trước' : 'Đã tạo', '/dashboard/' + slug, '(admin, super_admin)');
  if (!preview) console.log('pnpm --filter @mos-lab/shared build\npnpm feature:test ' + slug);
}

try {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: { title: { type: 'string' }, 'dry-run': { type: 'boolean' }, help: { type: 'boolean', short: 'h' } },
  });
  if (values.help) console.log(usage);
  else if (positionals.length !== 1) throw new Error(usage);
  else {
    const slug = positionals[0];
    const title = values.title ?? slug.replaceAll('-', ' ');
    if (values['dry-run']) {
      generate(slug, title, true);
    } else {
      const lock = '.feature-new.lock';
      writeFileSync(lock, String(process.pid), { flag: 'wx' });
      try {
        generate(slug, title, false);
      } finally {
        unlinkSync(lock);
      }
    }
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
