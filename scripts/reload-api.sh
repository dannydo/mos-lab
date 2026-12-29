#!/usr/bin/env bash
set -euo pipefail

# PM2 keeps the original execution mode when reloading by name. Re-register
# only the old fork on the first migration. Later releases use a rolling reload.
mode="$(pm2 jlist | node -e '
  let input = "";
  process.stdin.on("data", chunk => input += chunk);
  process.stdin.on("end", () => {
    const api = JSON.parse(input).find(app => app.name === "mos-lab-api");
    process.stdout.write(api?.pm2_env.exec_mode ?? "new");
  });
')"
if [[ "$mode" == fork_mode ]]; then
  test -s apps/api/dist/server.js
  node --check apps/api/dist/server.js
  node --check ecosystem.config.cjs
  echo '[VPS] One-time fork to cluster migration will briefly interrupt API service.'
  pm2 delete mos-lab-api
fi

pm2 startOrReload ecosystem.config.cjs --only mos-lab-api --update-env

# Never advance the deployment marker if a failed worker left an older API responding.
node <<'NODE'
const { setTimeout: delay } = require('node:timers/promises');
const port = process.env.PORT || '4001';
const deadline = setTimeout(() => process.exit(1), 25000);
deadline.unref();
(async () => {
  for (let attempt = 0; attempt < 8; attempt++) {
    try {
      const response = await fetch('http://127.0.0.1:' + port + '/api/release', { signal: AbortSignal.timeout(2000) });
      const release = await response.json();
      if (response.ok && release.commitSha === process.env.DEPLOY_COMMIT && release.deployedAt === process.env.DEPLOYED_AT) {
        return;
      }
    } catch {
      // Allow the new worker to finish binding the shared listener.
    }
    await delay(500);
  }
  console.error('[VPS] API release marker did not match the requested build.');
  process.exitCode = 1;
})();
NODE
