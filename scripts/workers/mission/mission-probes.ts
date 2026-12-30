import type { MissionAcceptance, MissionLiveResult } from '@mos-lab/shared';
import type { Page } from 'playwright';

// Only declarative user-visible controls. Never evaluate worker-supplied code on a live page.
export async function replayCriteria(page: Page, url: string, checks: MissionAcceptance['checks']) {
  const observations: MissionLiveResult['checks'] = [];
  for (const { criterion, probe } of checks) {
    const response = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 });
    if (!response?.ok()) throw new Error('Missing feature page');
    for (const label of probe.steps) {
      const control = page
        .getByRole('tab', { name: label, exact: true })
        .or(page.getByRole('link', { name: label, exact: true }))
        .or(page.getByRole('menuitem', { name: label, exact: true }));
      const target = control.filter({ visible: true }).first();
      await target.click({ timeout: 15000 });
      if ((await target.getAttribute('role', { timeout: 3000 })) === 'tab') {
        await page.getByRole('tab', { name: label, exact: true, selected: true }).waitFor({ timeout: 5000 });
      }
    }
    const observed: string[] = [];
    for (const label of probe.visible) {
      const item = page.getByText(label, { exact: true }).filter({ visible: true }).first();
      await item.waitFor({ state: 'visible', timeout: 8000 });
      observed.push(((await item.textContent({ timeout: 3000 })) ?? '').trim().replace(/\s+/g, ' '));
    }
    const current = new URL(page.url());
    if (
      current.origin !== new URL(url).origin ||
      current.pathname !== new URL(url).pathname ||
      observed.some((v, i) => v !== probe.visible[i])
    )
      throw new Error('Unexpected feature output');
    observations.push({ criterion, observed });
  }
  return observations;
}

export async function liveChecks(acceptance: MissionAcceptance, manifestDigest: string): Promise<MissionLiveResult> {
  const origin = 'https://lab.masteros.app';
  const state = process.env.MOS_MISSION_QA_STORAGE_STATE;
  if (!state || !acceptance.path.startsWith('/') || new URL(acceptance.path, origin).origin !== origin)
    throw new Error('Mission QA environment unavailable');
  const { chromium } = await import('playwright');
  const browser = await chromium.launch({ headless: true });
  try {
    const context = await browser.newContext({ storageState: state, serviceWorkers: 'block', acceptDownloads: false });
    await context.routeWebSocket('**/*', (socket) => socket.close());
    await context.route('**/*', (route) => {
      const req = route.request();
      const url = new URL(req.url());
      const allowed =
        [origin, 'https://api.lab.masteros.app'].includes(url.origin) &&
        ['GET', 'HEAD', 'OPTIONS'].includes(req.method());
      return allowed ? route.continue() : route.abort();
    });
    const page = await context.newPage();
    const checks = await replayCriteria(page, origin + acceptance.path, acceptance.checks);
    return { manifestDigest, checks };
  } finally {
    await browser.close();
  }
}
