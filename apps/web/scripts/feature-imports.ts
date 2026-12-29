import { readFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import ts from 'typescript';

// Resolve re-exports through the public shared entry point once per analysis.
function sharedExports() {
  const entry = 'packages/shared/src/index.ts';
  const program = ts.createProgram([entry], {
    noLib: true,
    types: [],
    module: ts.ModuleKind.NodeNext,
    moduleResolution: ts.ModuleResolutionKind.NodeNext,
  });
  const checker = program.getTypeChecker();
  const index = program.getSourceFile(entry);
  const root = index && checker.getSymbolAtLocation(index);
  const exports = new Map<string, string[]>();
  if (root)
    for (const symbol of checker.getExportsOfModule(root)) {
      const target = symbol.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(symbol) : symbol;
      exports.set(
        symbol.name,
        (target.declarations ?? []).map((d) => relative(process.cwd(), d.getSourceFile().fileName))
      );
    }
  return exports;
}

// Follow relative imports, re-exports, Next aliases and NodeNext .js specifiers.
export function reverseImports(paths: Set<string>, includeShared: boolean) {
  const consumers = new Map<string, Set<string>>();
  const shared = includeShared ? sharedExports() : undefined;
  function link(target: string, file: string) {
    const users = consumers.get(target) ?? new Set<string>();
    users.add(file);
    consumers.set(target, users);
  }
  for (const file of paths) {
    const source = readFileSync(file, 'utf8');
    if (shared && source.includes('@mos-lab/shared')) {
      const parsed = ts.createSourceFile(file, source, ts.ScriptTarget.Latest);
      for (const stmt of parsed.statements) {
        if (
          !ts.isImportDeclaration(stmt) ||
          !ts.isStringLiteral(stmt.moduleSpecifier) ||
          stmt.moduleSpecifier.text !== '@mos-lab/shared'
        )
          continue;
        const bindings = stmt.importClause?.namedBindings;
        if (!bindings) continue;
        if (ts.isNamespaceImport(bindings)) {
          link('packages/shared/src/index.ts', file);
          continue;
        }
        for (const binding of bindings.elements) {
          const name = (binding.propertyName ?? binding.name).text;
          for (const target of shared.get(name) ?? []) link(target, file);
        }
      }
    }
    const { importedFiles } = ts.preProcessFile(source, true, true);
    for (const { fileName } of importedFiles) {
      let target: string;
      if (fileName.startsWith('.')) target = join(dirname(file), fileName);
      else if (fileName.startsWith('~/') && file.startsWith('apps/web/')) target = 'apps/web/' + fileName.slice(2);
      else if (fileName.startsWith('@/') && file.startsWith('apps/api/')) target = 'apps/api/src/' + fileName.slice(2);
      else continue;
      const stem = target.replace(/\.js$/, '');
      const resolved = [target, stem + '.ts', stem + '.tsx', stem + '/index.ts', stem + '/index.tsx'].find((p) =>
        paths.has(p)
      );
      if (resolved) link(resolved, file);
    }
  }
  return consumers;
}
