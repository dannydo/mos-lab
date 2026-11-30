type KatexModule = typeof import('katex');

let cachedKatex: KatexModule | null = null;
let loadPromise: Promise<KatexModule | null> | null = null;

/**
 * Returns the cached KaTeX module synchronously once it has been dynamically imported.
 */
export function getLoadedKatex(): KatexModule | null {
  return cachedKatex;
}

/**
 * Dynamically imports KaTeX and its stylesheet on demand so initial route bundles stay small.
 */
export function loadKatex(): Promise<KatexModule | null> {
  if (cachedKatex) return Promise.resolve(cachedKatex);
  if (!loadPromise) {
    loadPromise = Promise.all([import('katex'), import('katex/dist/katex.min.css')])
      .then(([mod]) => {
        const resolved = ((mod as unknown as { default?: KatexModule }).default ?? mod) as KatexModule;
        cachedKatex = resolved;
        return resolved;
      })
      .catch(() => null);
  }
  return loadPromise;
}

/**
 * Lightweight synchronous check for LaTeX math expressions so markdown parsers avoid eagerly importing KaTeX.
 */
export function isMathValid(tex: string): boolean {
  if (!tex || !tex.trim()) return false;
  const trimmed = tex.trim();
  // Currency amounts or plain numbers without math operators / LaTeX commands
  if (/^\d/.test(trimmed) && !/[\\=+\-*/^_<>%]/.test(trimmed)) {
    return false;
  }
  const hasLatexCommand = /\\[a-zA-Z]+/.test(trimmed);
  const hasMathSyntax = /[=+\-*/^_<>]/.test(trimmed);
  if (!hasLatexCommand && !hasMathSyntax) {
    return false;
  }
  // Reject unbalanced curly braces
  let braceDepth = 0;
  for (let i = 0; i < trimmed.length; i++) {
    const ch = trimmed[i];
    if (ch === '\\') {
      i++;
      continue;
    }
    if (ch === '{') braceDepth++;
    else if (ch === '}') {
      braceDepth--;
      if (braceDepth < 0) return false;
    }
  }
  return braceDepth === 0;
}
