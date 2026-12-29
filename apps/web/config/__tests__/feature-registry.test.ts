import { readFileSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import ts from 'typescript';
import { expect, it } from 'vitest';
import {
  DASHBOARD_FEATURES,
  MENU_ACCESS_DEFINITIONS,
  isNonAdminAllowedDashboardPath,
  resolveMenuKeysForApiPath,
} from '@mos-lab/shared';
import { businessFeatures, features } from '../../../../scripts/feature-catalog';
import { getSelectedMenuKey, getSidebarGroups } from '../sidebar.config';

function source(path: string) {
  const text = readFileSync(resolve(__dirname, '../../../..', path), 'utf8');
  return ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true);
}

// Inspect syntax without booting Fastify or loading database clients.
function contains(node: ts.Node, matches: (node: ts.Node) => boolean): boolean {
  return matches(node) || !!node.forEachChild((child) => contains(child, matches));
}

function usesPrefix(file: ts.SourceFile, prefix: string) {
  const names = new Set([prefix]);
  for (const statement of file.statements) {
    if (!ts.isVariableStatement(statement)) continue;
    for (const declaration of statement.declarationList.declarations) {
      if (declaration.initializer?.getText() === prefix) names.add(declaration.name.getText());
    }
  }
  return contains(file, (node) => {
    if (
      !ts.isCallExpression(node) ||
      !ts.isPropertyAccessExpression(node.expression) ||
      !['get', 'post', 'put', 'patch', 'delete'].includes(node.expression.name.text)
    )
      return false;
    const path = node.arguments[0];
    if (!path) return false;
    if (ts.isTemplateExpression(path) && path.head.text === '')
      return names.has(path.templateSpans[0].expression.getText());
    return names.has(path.getText());
  });
}

const server = source('apps/api/src/server.ts');
const client = source('apps/web/lib/api/index.ts');

function importedNames(file: ts.SourceFile, path: string) {
  const names: string[] = [];
  for (const statement of file.statements) {
    if (
      !ts.isImportDeclaration(statement) ||
      !ts.isStringLiteral(statement.moduleSpecifier) ||
      statement.moduleSpecifier.text !== path ||
      !statement.importClause ||
      statement.importClause.isTypeOnly
    )
      continue;
    const { name, namedBindings } = statement.importClause;
    if (name) names.push(name.text);
    if (namedBindings && ts.isNamedImports(namedBindings)) {
      for (const item of namedBindings.elements) if (!item.isTypeOnly) names.push(item.name.text);
    }
  }
  return names;
}

it('resolves each menu and CLI alias to exactly one feature', () => {
  const keys = [
    'ios-billing',
    ...businessFeatures.flatMap((f) => f.keys),
    ...features.flatMap((f) => [...new Set([f.id, f.slug, f.menu.key])]),
  ];
  expect(keys).toEqual([...new Set(keys)]);
  const menus = [
    ...businessFeatures.flatMap((f) => f.menus),
    ...features.filter((f) => !f.adminOnly).map((f) => f.menu),
  ];
  expect(menus.map((menu) => menu.key).sort()).toEqual(MENU_ACCESS_DEFINITIONS.map((menu) => menu.key).sort());
});

for (const f of businessFeatures) {
  it(`${f.key}: resolves business entry points`, () => {
    for (const path of [...f.pages, ...f.sdk, ...f.routes, ...f.types]) {
      expect(statSync(resolve(__dirname, '../../../..', path), { throwIfNoEntry: false })?.isFile(), path).toBe(true);
    }
    for (const dir of [...f.modules, ...f.components]) {
      expect(statSync(resolve(__dirname, '../../../..', dir), { throwIfNoEntry: false })?.isDirectory(), dir).toBe(
        true
      );
    }
    for (const menu of f.menus) {
      if (menu.path.startsWith('/')) {
        const page = 'apps/web/app' + menu.path.split('?')[0] + '/page.tsx';
        expect(statSync(resolve(__dirname, '../../../..', page), { throwIfNoEntry: false })?.isFile(), menu.key).toBe(
          true
        );
      }
    }
  });
}

for (const path of new Set(businessFeatures.flatMap((f) => f.routes))) {
  it(`registers ${path} in Fastify`, () => {
    const names = importedNames(server, path.replace('apps/api/src/', './').replace(/\.ts$/, '.js'));
    expect(
      contains(
        server,
        (node) =>
          ts.isCallExpression(node) &&
          node.expression.getText() === 'server.register' &&
          names.includes(node.arguments[0]?.getText())
      )
    ).toBe(true);
  });
}

for (const path of new Set(businessFeatures.flatMap((f) => f.sdk))) {
  it(`exposes ${path} through apiClient`, () => {
    const names = importedNames(client, path.replace('apps/web/lib/api/', './').replace(/\.ts$/, ''));
    expect(contains(client, (node) => ts.isSpreadAssignment(node) && names.includes(node.expression.getText()))).toBe(
      true
    );
  });
}

it('keeps registry IDs, menu keys, dashboard paths and API prefixes unique', () => {
  expect(features.length).toBeGreaterThan(0);
  for (const field of [
    features.map((f) => f.id),
    features.map((f) => f.menu.key),
    features.map((f) => f.menu.path),
    features.map((f) => f.apiPrefix),
  ]) {
    expect(field).toEqual([...new Set(field)]);
  }
});

for (const { id, menu, adminOnly, apiPrefix, slug, page, routes, sdk, dto } of features) {
  const { key, label, path } = menu;
  it(`${key}: aligns dashboard, menu and access policy`, () => {
    expect(label.trim()).toBeTruthy();
    expect(path).toMatch(/^\/dashboard\/[a-z0-9-]+$/);
    expect(apiPrefix).toMatch(/^\/[a-z0-9-]+$/);
    expect(
      source(page).statements.some(
        (s) =>
          ts.isExportAssignment(s) ||
          (ts.canHaveModifiers(s) && ts.getModifiers(s)?.some((m) => m.kind === ts.SyntaxKind.DefaultKeyword))
      ),
      page
    ).toBe(true);
    const entries = MENU_ACCESS_DEFINITIONS.filter((item) => item.key === key || item.path === path);
    expect(entries).toEqual(adminOnly ? [] : [menu]);
    for (const suffix of ['', '/detail']) {
      expect(getSelectedMenuKey(path + suffix)).toBe(key);
      expect(resolveMenuKeysForApiPath('/api' + apiPrefix + suffix)).toEqual([
        adminOnly ? '__ADMIN_ONLY_DEFAULT__' : key,
      ]);
      expect(isNonAdminAllowedDashboardPath(path + suffix, { [key]: false }, 'manager')).toBe(false);
      expect(isNonAdminAllowedDashboardPath(path + suffix, { [key]: true }, 'manager')).toBe(!adminOnly);
    }
    // Configurable dashboards may have role-specific sidebar filters (e.g. FAL).
    const roles = adminOnly ? ['admin', 'super_admin', 'manager', 'cv'] : ['admin', 'manager'];
    for (const role of roles) {
      const items = getSidebarGroups(role, [], true, {}, [], false, { [key]: true })
        .flatMap((group) => group.items)
        .filter((item) => item.key === key || item.path === path);
      const visible = !adminOnly || role === 'admin' || role === 'super_admin';
      expect(items, role).toMatchObject(visible ? [{ key, label, path }] : []);
    }
  });

  it(`${key}: wires Fastify and the SDK to the registered prefix`, () => {
    const prefix = (adminOnly ? 'ADMIN_DASHBOARDS' : 'DASHBOARD_FEATURES') + '.' + id + '.apiPrefix';
    const plugin = id + 'Routes';
    const sdkName = sdk.split('/').pop()!.split('.')[0];
    const sdkExport = sdkName.replace(/-([a-z0-9])/g, (_, letter) => letter.toUpperCase()) + 'Api';
    expect(source(dto).statements.length, dto).toBeGreaterThan(0);
    expect(importedNames(server, './modules/' + slug + '/routes.js'), server.fileName).toContain(plugin);
    expect(
      contains(server, (node) => {
        if (
          !ts.isCallExpression(node) ||
          node.expression.getText() !== 'server.register' ||
          node.arguments[0]?.getText() !== plugin
        )
          return false;
        const options = node.arguments[1];
        return (
          options &&
          ts.isObjectLiteralExpression(options) &&
          options.properties.some(
            (p) =>
              ts.isPropertyAssignment(p) &&
              p.name.getText() === 'prefix' &&
              ts.isStringLiteral(p.initializer) &&
              p.initializer.text === '/api'
          )
        );
      }),
      plugin
    ).toBe(true);
    expect(importedNames(client, './' + sdkName + '.api'), client.fileName).toContain(sdkExport);
    expect(
      contains(client, (node) => ts.isSpreadAssignment(node) && node.expression.getText() === sdkExport),
      sdkExport
    ).toBe(true);
    expect(usesPrefix(source(routes), prefix), routes).toBe(true);
    expect(usesPrefix(source(sdk), prefix), sdk).toBe(true);
  });
}

// Compare the method and path without booting Fastify or executing SDK calls.
// Parameter names can differ between templates and Fastify route declarations.
function endpoints(file: ts.SourceFile, receiver: 'api' | 'fastify') {
  const paths = new Set<string>();
  const prefixes = new Map<string, string>();
  function visit(node: ts.Node) {
    if (ts.isVariableDeclaration(node) && node.initializer?.getText() === 'DASHBOARD_FEATURES.qaShop.apiPrefix') {
      prefixes.set(node.name.getText(), DASHBOARD_FEATURES.qaShop.apiPrefix);
    }
    if (ts.isCallExpression(node)) {
      const callee = node.expression.getText();
      const method =
        callee === 'swrApiGet' && receiver === 'api'
          ? 'get'
          : callee.startsWith(receiver + '.')
            ? callee.slice(receiver.length + 1)
            : '';
      const arg = node.arguments[0];
      if (arg && /^(get|post|put|patch|delete)$/.test(method)) {
        let path = '';
        if (ts.isStringLiteralLike(arg)) path = arg.text;
        if (ts.isTemplateExpression(arg)) {
          path = arg.head.text;
          for (const span of arg.templateSpans)
            path += (prefixes.get(span.expression.getText()) ?? ':param') + span.literal.text;
        }
        if (path.startsWith('/')) paths.add(method.toUpperCase() + ' ' + path.split('?')[0].replace(/:\w+/g, ':param'));
      }
    }
    ts.forEachChild(node, visit);
  }
  visit(file);
  return paths;
}

it('reports only the known QA Shop SDK gaps and fails on new method/path mismatches', () => {
  const sdk = endpoints(source('apps/web/lib/api/qa-shop.api.ts'), 'api');
  const routes = endpoints(source('apps/api/src/modules/qa-shop/routes.ts'), 'fastify');
  const missing = [...sdk].filter((path) => !routes.has(path));
  const known = ['DELETE /qa-shop/audits/:param', 'POST /qa-shop/audits/:param/restore'];
  // Remove the corresponding baseline entry when its route or SDK method is fixed.
  expect(sdk.has('GET /qa-shop/audits/:param')).toBe(true);
  expect(missing.sort()).toEqual(known);
});

for (const [contract, sdk, route] of [
  ['GET /loca-care/customers/:param/report', 'customers.api', 'customers/routes/loca-care-report.routes'],
  ['POST /calls', 'save-call', 'calls/routes'],
  ['GET /kpi/cv-paystub', 'kpi.api', 'kpi/routes/cv-paystub-routes/cv-paystub-main.routes'],
]) {
  it('connects the SDK and Fastify for ' + contract, () => {
    expect(endpoints(source('apps/web/lib/api/' + sdk + '.ts'), 'api')).toContain(contract);
    expect(endpoints(source('apps/api/src/modules/' + route + '.ts'), 'fastify')).toContain(contract);
  });
}
