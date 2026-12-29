import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import type { InboxMissionContext } from '@mos-lab/shared';
import { featureContext } from './feature-lookup.js';

export function missionSources(intent: InboxMissionContext['intent']) {
  const head = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8', timeout: 5000 }).trim();
  const summary = [intent.title, intent.description, intent.clarification].join(' ');
  const context = featureContext(process.cwd(), intent.sourcePath, summary);
  return { head, ...context };
}

if (process.argv[1]?.endsWith('/mission-sources.ts')) {
  const intent = JSON.parse(readFileSync(0, 'utf8'));
  console.log(JSON.stringify(missionSources(intent)));
}
