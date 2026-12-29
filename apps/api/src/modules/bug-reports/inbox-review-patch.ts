import { createHash } from 'node:crypto';

// Keep in sync with mission_qa.py. Git picks a different default abbreviation as a repository grows.
export const reviewDiff = ['diff', '--binary', '--no-ext-diff', '--no-renames', '--full-index'] as const;

export function patchDigest(patch: string) {
  return createHash('sha256').update(patch.trim()).digest('hex');
}

export async function matchesReviewedPatch(
  expected: string,
  readDiff: (args: string[]) => string | Promise<string>
): Promise<boolean> {
  if (!/^[a-f0-9]{64}$/.test(expected)) return false;
  if (patchDigest(await readDiff([...reviewDiff])) === expected) return true;

  // Pre-full-index receipts used the native Git format. Reproduce the old checkout's
  // abbreviation with Git itself, including any longer prefixes needed for uniqueness.
  const legacy = reviewDiff.slice(0, -1);
  for (const options of [[], ['--abbrev=8'], ['--abbrev=9'], ['--abbrev=7']]) {
    if (patchDigest(await readDiff([...legacy, ...options])) === expected) return true;
  }
  return false;
}
