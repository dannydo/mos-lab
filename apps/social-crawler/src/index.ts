import { loadCrawlerConfig } from './config.js';
import { MosSocialClient } from './mos-client.js';
import { SocialCrawlerScheduler } from './scheduler.js';

export async function main() {
  const config = loadCrawlerConfig();
  console.log(`[social-crawler] Starting worker "${config.workerKey}" targeting ${config.mosApiBaseUrl}`);
  const client = new MosSocialClient(config);
  const scheduler = new SocialCrawlerScheduler(config, client);
  await scheduler.start();
}

main().catch((err) => {
  console.error('[social-crawler] Fatal error:', err);
  process.exit(1);
});
