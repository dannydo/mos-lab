import { execSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { resolve } from 'node:path';

const DEFAULT_FALLBACK_PROJECT_ID = 'd11eea1e-9cc3-4836-8438-73472d18e72f';

/**
 * Detect the active Antigravity project UUID from environment, terminal env files, or app_storage.json.
 */
export function detectAntigravityProjectId(
  env: NodeJS.ProcessEnv = process.env,
  appStorageCandidates: string[] = [
    resolve(homedir(), '.config/Antigravity/app_storage.json'),
    resolve(homedir(), 'Library/Application Support/Antigravity/app_storage.json'),
  ]
): string {
  if (env.ANTIGRAVITY_PROJECT_ID) return env.ANTIGRAVITY_PROJECT_ID;
  try {
    const glob = execSync(
      'ls -t ~/.gemini/antigravity/brain/*/.system_generated/terminals/*.env 2>/dev/null | head -n 1',
      { encoding: 'utf8', shell: '/bin/bash' }
    ).trim();
    if (glob && existsSync(glob)) {
      const content = readFileSync(glob, 'utf8');
      const m = content.match(/export ANTIGRAVITY_PROJECT_ID=([a-f0-9-]+)/);
      if (m && m[1]) return m[1];
    }
  } catch {
    // fallback
  }
  for (const storagePath of appStorageCandidates) {
    if (!existsSync(storagePath)) continue;
    try {
      const parsed = JSON.parse(readFileSync(storagePath, 'utf8')) as Record<string, unknown>;
      const lastSelected = String(parsed['new-convo-last-selected-project'] || '').trim();
      if (/^[a-f0-9-]{36}$/i.test(lastSelected)) return lastSelected;
      const orderRaw = parsed.projectsOrder;
      const orderList =
        typeof orderRaw === 'string' ? (JSON.parse(orderRaw) as unknown) : Array.isArray(orderRaw) ? orderRaw : null;
      if (Array.isArray(orderList)) {
        const firstProject = String(orderList[0] || '').trim();
        if (/^[a-f0-9-]{36}$/i.test(firstProject)) return firstProject;
      }
    } catch {
      // continue to next candidate
    }
  }
  return DEFAULT_FALLBACK_PROJECT_ID;
}
