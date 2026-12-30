import { spawn } from 'node:child_process';
import { readFile, writeFile, rm } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { chromium } from 'playwright';
import type { MissionAcceptance } from '@mos-lab/shared';
import {
  inboxVisualQaSyntheticStorage,
  reservePrivateLoopbackPort,
  syntheticVisualQaApiResponse,
  waitForPrivateVisualQaServer,
} from '../classifier/private-visual-qa.js';
import { replayCriteria } from './mission-probes.js';

async function localAcceptance() {
  const { path, checks }: MissionAcceptance = JSON.parse(await readFile('output/mission-probes.json', 'utf8'));
  const port = await reservePrivateLoopbackPort();
  const origin = 'http://127.0.0.1:' + port;
  if (new URL(path, origin).origin !== origin || !checks.length) throw new Error('Invalid QA request');
  const dist = '.next-inbox-private-qa-' + randomUUID().slice(0, 8);
  const server = spawn(
    'pnpm',
    ['--filter', '@mos-lab/web', 'exec', 'next', 'dev', '--hostname', '127.0.0.1', '--port', String(port)],
    {
      detached: true,
      stdio: 'ignore',
      env: { ...process.env, NEXT_DIST_DIR: dist, NEXT_PUBLIC_API_URL: '/api', NEXT_TELEMETRY_DISABLED: '1' },
    }
  );
  const stop = () => {
    if (server.pid)
      try {
        process.kill(-server.pid, 'SIGKILL');
      } catch {
        /* already stopped */
      }
  };
  process.once('exit', stop);
  const deadline = setTimeout(() => process.exit(1), 270000);
  try {
    await waitForPrivateVisualQaServer(origin + '/login', server);
    const browser = await chromium.launch();
    try {
      for (const width of [1280, 390]) {
        const context = await browser.newContext({
          viewport: { width, height: 900 },
          reducedMotion: 'reduce',
          serviceWorkers: 'block',
        });
        await context.addInitScript((values) => {
          sessionStorage.setItem('mos_avatar_prompt_dismissed:' + JSON.parse(values.mos_user).id, '1');
          Object.entries(values).forEach(([key, value]) => localStorage.setItem(key, value));
        }, inboxVisualQaSyntheticStorage('manager'));
        await context.routeWebSocket('**/*', (socket) => {
          if (new URL(socket.url()).host === new URL(origin).host) socket.connectToServer();
          else socket.close();
        });
        await context.route('**/*', (route) => {
          const url = new URL(route.request().url());
          if (url.pathname.startsWith('/api/'))
            return route.fulfill({ json: syntheticVisualQaApiResponse(url.pathname, 'manager') });
          return url.origin === origin ? route.continue() : route.abort();
        });
        const page = await context.newPage();
        const errors: string[] = [];
        page.on('pageerror', (error) => errors.push(error.message));
        for (const [index, check] of checks.entries()) {
          try {
            await replayCriteria(page, origin + path, [check]);
            if (errors.length) throw new Error(errors[0]);
          } catch (error) {
            await writeFile('output/mission-failure.json', JSON.stringify({ index, width }), { flag: 'wx' });
            throw error;
          }
        }
        await page.mouse.move(0, 0);
        await page.evaluate(() => document.fonts.ready);
        await page.screenshot({ path: 'output/qa-' + width + '.png', scale: 'css', animations: 'disabled' });
        await context.close();
      }
    } finally {
      await browser.close();
    }
  } finally {
    clearTimeout(deadline);
    stop();
    process.off('exit', stop);
    await rm('apps/web/' + dist, { recursive: true, force: true });
  }
}
localAcceptance().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
