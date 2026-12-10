import { loadCrawlerConfig } from './config.js';
import { openPersistentProfileContext } from './crawlers/browser-guard.js';

function getArg(name: string, fallback: string): string {
  const prefix = `--${name}=`;
  const match = process.argv.find((arg) => arg.startsWith(prefix));
  return match ? match.slice(prefix.length) : fallback;
}

async function run() {
  const config = loadCrawlerConfig();
  const profileName = getArg('profile', 'fb-main');
  const url = getArg('url', 'https://www.facebook.com');

  console.log(`[login-profile] Opening headed browser for profile "${profileName}" at ${url}`);
  console.log('[login-profile] Log in manually inside the browser window, then close the window to save cookies.');

  const context = await openPersistentProfileContext({
    profilesDir: config.profilesDir,
    profileName,
    headless: false,
  });

  const page = context.pages()[0] || (await context.newPage());
  await page.goto(url, { waitUntil: 'domcontentloaded' });

  await new Promise<void>((resolve) => {
    context.on('close', () => resolve());
  });
  console.log(`[login-profile] Saved session for profile "${profileName}".`);
}

run().catch((err) => {
  console.error('[login-profile] Failed:', err);
  process.exit(1);
});
