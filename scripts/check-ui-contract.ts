import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { UI_CATALOG_ITEMS } from '../apps/web/components/design-system/catalog.manifest.ts';
import { LEGACY_UI_EXCEPTIONS } from './ui-legacy-exceptions.ts';

const workspaceRoot = join(dirname(fileURLToPath(import.meta.url)), '..');
const webRoot = join(workspaceRoot, 'apps/web');
const maxPageLines = 900;
const uiIndexPath = join(webRoot, 'components/ui/index.ts');
const forbiddenProductImports = new Set(['Table', 'Modal', 'Drawer', 'Tag', 'Statistic', 'Spin', 'Empty', 'Result']);
const ignoredTraversalDirectories = new Set(['node_modules', '.turbo', 'out', 'build', 'coverage']);

// These legacy screens are deliberately tracked as migration work. New pages
// must meet the limit; an existing exception may only be removed, never added.
const legacyPageExceptions = new Set([
  'app/dashboard/catalog/page.tsx',
  'app/dashboard/design-system/page.tsx',
  'app/dashboard/fal/page.tsx',
  'app/dashboard/loca/page.tsx',
  'app/dashboard/nyc/campaigns/[slug]/page.tsx',
  'app/dashboard/nyc/campaigns/page.tsx',
  'app/dashboard/nyc/page.tsx',
  'app/dashboard/qa-shop/page.tsx',
  'app/dashboard/staff/page.tsx',
]);

function walk(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const entryPath = join(dir, entry.name);
    if (!entry.isDirectory()) return [entryPath];
    if (entry.name.startsWith('.next') || ignoredTraversalDirectories.has(entry.name)) return [];
    return walk(entryPath);
  });
}

const violations: string[] = [];
const webFiles = walk(webRoot);
const sourceFiles = webFiles.filter((file) => /\.(ts|tsx)$/.test(file));
const styleFiles = webFiles.filter((file) => /\.css$/.test(file));

function getImportedNames(source: string, moduleName: string): string[] {
  const escapedModuleName = moduleName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const importPattern = new RegExp(
    `import\\s*(?:type\\s*)?\\{([^}]*?)\\}\\s*from\\s*['"]${escapedModuleName}['"]`,
    'g'
  );
  const names = new Set<string>();

  for (const match of source.matchAll(importPattern)) {
    for (const specifier of match[1].split(',')) {
      const imported = specifier
        .trim()
        .replace(/^type\s+/, '')
        .split(/\s+as\s+/)[0]
        ?.trim();
      if (imported) names.add(imported);
    }
  }

  return [...names];
}

function getRawUiImportCounts(source: string) {
  const antdImports = getImportedNames(source, 'antd').filter((name) => forbiddenProductImports.has(name));
  const antIconImports = /from\s+['"]@ant-design\/icons['"]/.test(source) ? 1 : 0;
  return {
    antdImports,
    antIconImports,
  };
}

// Use the compiler already installed by the web package to inspect JSX attributes,
// including multiline callbacks containing nested expressions.
const ts = createRequire(join(webRoot, 'package.json'))(
  'typescript'
) as typeof import('../apps/web/node_modules/typescript');

function countMouseOnlyControls(source: string) {
  if (!source.includes('onClick')) return 0;
  const tree = ts.createSourceFile('ui.tsx', source, ts.ScriptTarget.Latest, false, ts.ScriptKind.TSX);
  let count = 0;
  function visit(node: import('../apps/web/node_modules/typescript').Node) {
    if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) {
      const tag = node.tagName.getText(tree);
      const props = new Set(
        node.attributes.properties.filter(ts.isJsxAttribute).map((attr) => attr.name.getText(tree))
      );
      if (
        /^(div|span|li|section|article|a|img)$/.test(tag) &&
        props.has('onClick') &&
        !props.has('href') &&
        !(props.has('tabIndex') && (props.has('onKeyDown') || props.has('onKeyUp')))
      )
        count++;
    }
    ts.forEachChild(node, visit);
  }
  visit(tree);
  return count;
}

const declaredTokens = new Set<string>();
const themeRoot = join(workspaceRoot, 'packages/shared/src/theme');
for (const file of [...styleFiles, ...sourceFiles, ...walk(themeRoot).filter((f) => f.endsWith('.ts'))]) {
  const source = readFileSync(file, 'utf8');
  for (const match of source.matchAll(/(--mos-[\w-]+)['"]?\s*:|setProperty\(\s*['"](--mos-[\w-]+)['"]/g)) {
    declaredTokens.add(match[1] ?? match[2]);
  }
}

function missingTokens(source: string) {
  return new Set(
    [...source.matchAll(/var\(\s*(--mos-[\w-]+)\s*\)/g)]
      .map((match) => match[1])
      .filter((name) => !declaredTokens.has(name))
  );
}

function getCoreDriftCounts(source: string) {
  return {
    rgbColors: source.match(/\brgba?\(\s*[\d.]/gi)?.length ?? 0,
    tailwindColors:
      source.match(
        /\b(?:bg|text|border|ring|fill|stroke|from|via|to)-(?:black|white|(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-\d{2,3})\b/g
      )?.length ?? 0,
    mouseOnlyControls: countMouseOnlyControls(source),
    literalColors: source.match(/#[0-9a-f]{3,8}\b/gi)?.length ?? 0,
    importantRules: source.match(/!important\b/g)?.length ?? 0,
    inlineStyles: source.match(/\bstyle\s*=\s*\{\{/g)?.length ?? 0,
  };
}

function getBaselineRef(): string | null {
  const configured = process.env.UI_CONTRACT_BASE_REF;
  const candidates = [
    configured,
    process.env.GITHUB_BASE_REF ? `origin/${process.env.GITHUB_BASE_REF}` : undefined,
    'origin/main',
    'HEAD',
  ].filter((value): value is string => Boolean(value));

  for (const candidate of candidates) {
    try {
      execFileSync('git', ['rev-parse', '--verify', candidate], { cwd: workspaceRoot, stdio: 'ignore' });
      return candidate;
    } catch {
      // Try the next available local or CI base reference.
    }
  }

  return null;
}

function getChangedWebFiles(baseRef: string): Set<string> {
  try {
    // A checkout behind the target branch also differs on upstream-only files.
    // Limit the ratchet to paths touched on this branch or in the working tree.
    const fork = execFileSync('git', ['merge-base', baseRef, 'HEAD'], { cwd: workspaceRoot, encoding: 'utf8' }).trim();
    const changedOutput = execFileSync('git', ['diff', '--name-only', '--diff-filter=AM', fork, '--', 'apps/web'], {
      cwd: workspaceRoot,
      encoding: 'utf8',
    });
    const untrackedOutput = execFileSync('git', ['ls-files', '--others', '--exclude-standard', '--', 'apps/web'], {
      cwd: workspaceRoot,
      encoding: 'utf8',
    });
    return new Set(
      `${changedOutput}\n${untrackedOutput}`
        .split('\n')
        .filter(Boolean)
        .map((file) => relative(webRoot, join(workspaceRoot, file)))
    );
  } catch {
    violations.push(`Cannot determine UI changes against ${baseRef}. Fetch the branch history and retry.`);
    return new Set();
  }
}

function getSourceAtRef(baseRef: string, displayPath: string): string {
  try {
    return execFileSync('git', ['show', `${baseRef}:apps/web/${displayPath}`], {
      cwd: workspaceRoot,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    });
  } catch {
    if (displayPath.startsWith('app/dashboard/cskh/')) {
      try {
        const legacyPath = displayPath.replace('app/dashboard/cskh/', 'app/dashboard/cs/');
        return execFileSync('git', ['show', `${baseRef}:apps/web/${legacyPath}`], {
          cwd: workspaceRoot,
          encoding: 'utf8',
          stdio: ['ignore', 'pipe', 'ignore'],
        });
      } catch {
        return '';
      }
    }
    return '';
  }
}

const uiIndexSource = readFileSync(uiIndexPath, 'utf8');
for (const item of UI_CATALOG_ITEMS) {
  if (!existsSync(join(workspaceRoot, item.filePath))) {
    violations.push(`UI catalog entry ${item.id} references a missing file: ${item.filePath}.`);
  }
  if (!new RegExp(`\\b${item.exportName}\\b`).test(uiIndexSource)) {
    violations.push(`UI catalog entry ${item.id} references a non-public export: ${item.exportName}.`);
  }
}

const baselineRef = getBaselineRef();
const changedWebFiles = baselineRef ? getChangedWebFiles(baselineRef) : new Set<string>();
const legacyExceptions = new Map(LEGACY_UI_EXCEPTIONS.map((item) => [item.path, item]));

for (const exception of LEGACY_UI_EXCEPTIONS) {
  if (new Date(`${exception.sunset}T23:59:59Z`).getTime() < Date.now()) {
    violations.push(`UI legacy exception expired: ${exception.path} (${exception.sunset}).`);
  }
}

for (const file of sourceFiles) {
  const source = readFileSync(file, 'utf8');
  const displayPath = relative(webRoot, file);

  if (/from\s+['"][^'"]*\/lib\/api['"]/.test(source)) {
    violations.push(`${displayPath}: import apiClient from lib/api-client instead of the raw Axios module.`);
  }

  if (file.endsWith('/page.tsx')) {
    const lines = source.split('\n').length;
    if (lines > maxPageLines && !legacyPageExceptions.has(displayPath)) {
      violations.push(`${displayPath}: ${lines} lines exceeds the ${maxPageLines}-line page limit.`);
    }
  }
}

for (const file of [...sourceFiles, ...styleFiles]) {
  const displayPath = relative(webRoot, file);
  const isProductSource =
    /^(app\/(dashboard|calendar|ios-app|chat|login)\/|components\/|app\/globals\.css$)/.test(displayPath) &&
    !displayPath.startsWith('app/dashboard/design-system/') &&
    !displayPath.startsWith('components/design-system/') &&
    !displayPath.includes('/__tests__/') &&
    !/\.(test|spec)\.tsx?$/.test(displayPath);
  if (!isProductSource || !baselineRef || !changedWebFiles.has(displayPath)) continue;

  const source = readFileSync(file, 'utf8');
  const original = getSourceAtRef(baselineRef, displayPath);
  if (original === source) continue;
  const previous = getRawUiImportCounts(original);
  const current = getRawUiImportCounts(source);
  const previousDrift = getCoreDriftCounts(original);
  const currentDrift = getCoreDriftCounts(source);
  const previousMissing = missingTokens(original);
  for (const token of missingTokens(source)) {
    if (!previousMissing.has(token)) violations.push(`${displayPath}: undefined theme token ${token}.`);
  }
  for (const key of ['rgbColors', 'tailwindColors', 'mouseOnlyControls'] as const) {
    if (currentDrift[key] > previousDrift[key]) {
      violations.push(`${displayPath}: ${key} increased (${previousDrift[key]} → ${currentDrift[key]}).`);
    }
  }
  const exception = legacyExceptions.get(displayPath);
  const increasedAntdImports = current.antdImports.filter(
    (name) => !previous.antdImports.includes(name) && !exception?.allowedAntdImports?.includes(name)
  );
  if (increasedAntdImports.length > 0 && !displayPath.startsWith('components/ui/')) {
    violations.push(
      `${displayPath}: adds raw Ant Design UI imports (${increasedAntdImports.join(', ')}). Use an Assembly Kit primitive or migrate an existing exception instead.`
    );
  }
  if (
    displayPath.startsWith('app/dashboard/') &&
    current.antIconImports > previous.antIconImports &&
    !exception?.allowAntIcons
  ) {
    violations.push(
      `${displayPath}: adds a direct @ant-design/icons import. Use AppIcon with a Lucide symbol instead.`
    );
  }
  if (currentDrift.literalColors > previousDrift.literalColors) {
    violations.push(
      `${displayPath}: adds literal color values (${previousDrift.literalColors} → ${currentDrift.literalColors}). Use semantic tokens or CSS variables.`
    );
  }
  if (currentDrift.importantRules > previousDrift.importantRules) {
    violations.push(
      `${displayPath}: adds !important rules (${previousDrift.importantRules} → ${currentDrift.importantRules}). Fix ownership or specificity at the shared layer.`
    );
  }
  if (displayPath.startsWith('app/dashboard/') && currentDrift.inlineStyles > previousDrift.inlineStyles) {
    violations.push(
      `${displayPath}: adds inline style objects (${previousDrift.inlineStyles} → ${currentDrift.inlineStyles}). Prefer semantic tokens, primitives, or scoped classes.`
    );
  }
}

for (const file of [...sourceFiles, ...styleFiles]) {
  const displayPath = relative(webRoot, file);
  const isMarketingSource = displayPath.startsWith('components/marketing/') || displayPath.startsWith('app/campaigns/');
  if (!isMarketingSource) continue;
  const source = readFileSync(file, 'utf8');
  if (/!important\b/.test(source)) {
    violations.push(`${displayPath}: Marketing Canvas code must not use !important.`);
  }
  if (/dangerouslySetInnerHTML/.test(source)) {
    violations.push(`${displayPath}: marketing experiences must resolve allowlisted components, not injected HTML.`);
  }
  if (file.endsWith('.css')) {
    if (/:global\s*\(/.test(source) || /(^|[,{\s])(html|body|:root)(?=[\s,{.:#[])/m.test(source)) {
      violations.push(`${displayPath}: marketing CSS must remain inside its CSS Module boundary.`);
    }
    if (/\.ant-[a-z0-9_-]+/i.test(source)) {
      violations.push(`${displayPath}: marketing CSS must not override Ant Design globals.`);
    }
  }
}

// ============================================================================
// mOS iOS App (/ios-app & modules/ios) AI-Agent Hard Guardrails
// ============================================================================
const maxIosSourceLines = 700;
const iosWebAgentGuide = join(webRoot, 'app/ios-app/AGENTS.md');
const iosApiDir = join(workspaceRoot, 'apps/api/src/modules/ios');
const iosApiAgentGuide = join(iosApiDir, 'AGENTS.md');

if (!existsSync(iosWebAgentGuide)) {
  violations.push('app/ios-app/AGENTS.md: missing scoped AI Agent developer guide for /ios-app.');
}
if (!existsSync(iosApiAgentGuide)) {
  violations.push('apps/api/src/modules/ios/AGENTS.md: missing scoped AI Agent developer guide for /api/ios.');
}

const iosApiFiles = existsSync(iosApiDir) ? walk(iosApiDir).filter((file) => /\.(ts|tsx)$/.test(file)) : [];
const iosWebFiles = sourceFiles.filter((file) => relative(webRoot, file).startsWith('app/ios-app/'));

const rawFeatherUnicodePattern = /\u{1FAB6}/u;
const legacyCvPlusPattern = /\bCV\+\+?(?![A-Za-z0-9_])/;
const forbiddenDisrespectfulTermPattern = /\b(thợ mi|thợ kỹ thuật|thợ tự chủ|thợ lash|thợ cứng|tay nghề thợ)\b/i;

for (const file of iosWebFiles) {
  const displayPath = relative(webRoot, file);
  const source = readFileSync(file, 'utf8');
  const isTestFile = displayPath.includes('/__tests__/') || /\.test\.(ts|tsx)$/.test(displayPath);
  const lines = source.split('\n').length;

  if (!isTestFile && lines > maxIosSourceLines) {
    violations.push(
      `${displayPath}: ${lines} lines exceeds the ${maxIosSourceLines}-line iOS module ceiling. Extract sub-components/hooks so AI Agents can read the file in one tool call.`
    );
  }
  if (rawFeatherUnicodePattern.test(source)) {
    violations.push(
      `${displayPath}: contains raw Unicode feather emoji (U+1FAB6). Use <CvFeather1Badge />, <CvFeather2Badge />, or <FeatherSvg /> from CvFeatherLabels.tsx instead.`
    );
  }
  if (legacyCvPlusPattern.test(source) || forbiddenDisrespectfulTermPattern.test(source)) {
    violations.push(
      `${displayPath}: contains legacy/disrespectful terminology. Use CV, CVL, CVLL, CC, or Chuyên Viên.`
    );
  }
  if (!isTestFile && /\bfetch\s*\(/.test(source)) {
    violations.push(
      `${displayPath}: raw fetch() inside app/ios-app is forbidden. Route all /api/ios calls through apiClient.ios (apps/web/lib/api/ios.api.ts).`
    );
  }
}

for (const file of iosApiFiles) {
  const displayPath = relative(workspaceRoot, file);
  const source = readFileSync(file, 'utf8');
  const isTestFile = displayPath.includes('/__tests__/') || /\.test\.ts$/.test(displayPath);
  const lines = source.split('\n').length;

  if (!isTestFile && lines > maxIosSourceLines) {
    violations.push(
      `${displayPath}: ${lines} lines exceeds the ${maxIosSourceLines}-line iOS backend module ceiling. Extract service modules under apps/api/src/modules/ios/services/.`
    );
  }
  if (rawFeatherUnicodePattern.test(source)) {
    violations.push(
      `${displayPath}: contains raw Unicode feather emoji (U+1FAB6). Use tier codes CVL / CVLL in backend strings.`
    );
  }
  if (legacyCvPlusPattern.test(source) || forbiddenDisrespectfulTermPattern.test(source)) {
    violations.push(
      `${displayPath}: contains legacy/disrespectful terminology. Use CV, CVL, CVLL, CC, or Chuyên Viên.`
    );
  }
}

// ============================================================================
// Canonical FAL (Fix · Adjust · Log) Terminology Guardrail
// ============================================================================
const sharedSrcDir = join(workspaceRoot, 'packages/shared/src');
const sharedFiles = existsSync(sharedSrcDir) ? walk(sharedSrcDir).filter((file) => /\.(ts|tsx)$/.test(file)) : [];
const hallucinatedFalPattern = /Fix\s*[·/,&+-]\s*Angry|Angry\s*[·/,&+-]\s*Late|\bFAL\b[^\n]{0,45}\b(Angry|Late)\b/i;

for (const file of [...sourceFiles, ...sharedFiles]) {
  const displayPath = relative(workspaceRoot, file);
  const isTestFile = displayPath.includes('/__tests__/') || /\.test\.(ts|tsx)$/.test(displayPath);
  if (isTestFile) continue;
  const source = readFileSync(file, 'utf8');
  if (hallucinatedFalPattern.test(source)) {
    violations.push(
      `${displayPath}: contains hallucinated FAL expansion ("Angry"/"Late"). FAL ALWAYS means "Fix · Adjust · Log" (never "Fix · Angry · Late").`
    );
  }
}

// ============================================================================
// Career Path Dark/Light Theme Parity Guardrail
// Prevents regressions like unpaired hover:bg-neutral-100 or standalone dark-only surfaces.
// ============================================================================
const careerThemeRoots = [
  join(webRoot, 'app/dashboard/career-path'),
  join(webRoot, 'components/fm-maps'),
  join(webRoot, 'components/fm-simulator'),
];
const careerThemeFiles = careerThemeRoots
  .filter((dir) => existsSync(dir))
  .flatMap((dir) => walk(dir))
  .filter((file) => /\.tsx$/.test(file) && !file.includes('/__tests__/') && !/\.test\.tsx$/.test(file));

const unpairedLightHoverPattern =
  /hover:bg-(?:white|neutral-(?:50|100|200)|slate-(?:50|100|200)|gray-(?:50|100|200))\b/;
const standaloneDarkSurfacePattern = /(?<![:\w-])bg-(?:slate|neutral|zinc|gray)-(?:800|900|950)\b/;

for (const file of careerThemeFiles) {
  const displayPath = relative(workspaceRoot, file);
  const lines = readFileSync(file, 'utf8').split('\n');
  lines.forEach((line, idx) => {
    const lineNo = idx + 1;
    if (unpairedLightHoverPattern.test(line) && !line.includes('dark:hover:bg-')) {
      violations.push(
        `${displayPath}:${lineNo}: unpaired light hover class without dark:hover:bg-*. Use .cp-pill/.cp-btn-secondary/.cp-tab or pair with dark:hover:bg-*.`
      );
    }
    if (standaloneDarkSurfacePattern.test(line) && !line.includes('dark:bg-') && !line.includes('bg-gradient')) {
      violations.push(
        `${displayPath}:${lineNo}: standalone dark-only surface without Light mode pairing. Use .cp-surface/.cp-well/.cp-jackpot-card or pair with a light bg-*.`
      );
    }
  });
}

if (violations.length > 0) {
  console.error('UI contract check failed:\n' + violations.map((violation) => `- ${violation}`).join('\n'));
  process.exit(1);
}

console.log(
  `UI contract check passed (${sourceFiles.length} source files scanned${baselineRef ? `; UI drift compared to ${baselineRef}` : ''}).`
);
