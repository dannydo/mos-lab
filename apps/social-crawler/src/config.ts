import os from 'node:os';
import path from 'node:path';
import dotenv from 'dotenv';

dotenv.config();

export interface CrawlerConfig {
  mosApiBaseUrl: string;
  workerToken: string;
  workerKey: string;
  workerDisplayName: string;
  hostName: string;
  redisUrl: string;
  youtubeApiKey: string;
  profilesDir: string;
  headless: boolean;
  heartbeatIntervalMs: number;
  configSyncIntervalMs: number;
  tickIntervalMs: number;
}

export function loadCrawlerConfig(): CrawlerConfig {
  return {
    mosApiBaseUrl: (process.env.MOS_API_BASE_URL || 'http://localhost:4101/api').replace(/\/+$/, ''),
    workerToken: process.env.SOCIAL_CRAWLER_WORKER_TOKEN || 'dev-social-worker-token',
    workerKey: process.env.WORKER_KEY || 'win-ag-primary',
    workerDisplayName: process.env.WORKER_DISPLAY_NAME || 'Zorin AG 24/7 Crawler',
    hostName: os.hostname(),
    redisUrl: process.env.REDIS_URL || 'redis://127.0.0.1:6379',
    youtubeApiKey: process.env.YOUTUBE_API_KEY?.trim() || '',
    profilesDir: path.resolve(process.env.PLAYWRIGHT_PROFILES_DIR || './profiles'),
    headless: process.env.PLAYWRIGHT_HEADLESS !== 'false',
    heartbeatIntervalMs: Math.max(15_000, Number(process.env.HEARTBEAT_INTERVAL_MS) || 60_000),
    configSyncIntervalMs: Math.max(15_000, Number(process.env.CONFIG_SYNC_INTERVAL_MS) || 30_000),
    tickIntervalMs: Math.max(10_000, Number(process.env.TICK_INTERVAL_MS) || 30_000),
  };
}
