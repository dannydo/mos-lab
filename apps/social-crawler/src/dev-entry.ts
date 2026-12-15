if (process.env.SOCIAL_CRAWLER_ENABLED !== 'true') {
  console.log(
    '[social-crawler] Skipping crawler startup in local dev (set SOCIAL_CRAWLER_ENABLED=true on Zorin AG to run).'
  );
  process.exit(0);
}

await import('./index.js');
