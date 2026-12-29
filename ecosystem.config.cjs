const path = require('node:path');

module.exports = {
  apps: [
    {
      name: 'mos-lab-api',
      script: './dist/server.js',
      cwd: path.join(__dirname, 'apps', 'api'),
      // A single steady-state API keeps the in-process SSE brokers together.
      // PM2 overlaps the old and new processes only during a graceful reload.
      exec_mode: 'cluster',
      instances: 1,
      wait_ready: true,
      listen_timeout: 60000,
      kill_timeout: 15000,
      max_memory_restart: '1200M',
      env: {
        NODE_ENV: 'production',
        PORT: process.env.PORT || '4001',
        TZ: 'Asia/Ho_Chi_Minh',
        NODE_OPTIONS: '--max-old-space-size=1024',
        ENABLE_BACKGROUND_WORKERS: 'false',
        DEPLOY_COMMIT: process.env.DEPLOY_COMMIT || '',
        DEPLOYED_AT: process.env.DEPLOYED_AT || '',
      },
    },
    {
      name: 'mos-lab-worker',
      script: './dist/worker.js',
      cwd: path.join(__dirname, 'apps', 'api'),
      exec_mode: 'fork',
      instances: 1,
      max_memory_restart: '650M',
      env: {
        NODE_ENV: 'production',
        TZ: 'Asia/Ho_Chi_Minh',
        NODE_OPTIONS: '--max-old-space-size=512',
        DEPLOY_COMMIT: process.env.DEPLOY_COMMIT || '',
        DEPLOYED_AT: process.env.DEPLOYED_AT || '',
      },
    },
  ],
};
