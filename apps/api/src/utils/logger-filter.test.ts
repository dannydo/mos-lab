import assert from 'node:assert/strict';
import test from 'node:test';
import { isBenignStreamAbortError, shouldSuppressFastifyErrorLog } from './logger-filter.js';

test('isBenignStreamAbortError identifies ERR_STREAM_PREMATURE_CLOSE and end-of-stream premature close', () => {
  const eosErr = new Error('premature close');
  eosErr.stack =
    'Error: premature close\n    at onclosenexttick (/app/node_modules/end-of-stream/index.js:56:86)\n    at process.processTicksAndRejections';

  assert.equal(isBenignStreamAbortError(eosErr), true);

  const codedErr = Object.assign(new Error('stream aborted'), { code: 'ERR_STREAM_PREMATURE_CLOSE' });
  assert.equal(isBenignStreamAbortError(codedErr), true);

  const genericPremature = new Error('premature close');
  genericPremature.stack = 'Error: premature close\n    at customService (/app/src/foo.ts:10:5)';
  assert.equal(isBenignStreamAbortError(genericPremature), false);

  const dbErr = Object.assign(new Error('SQL syntax error'), { code: 'P2010' });
  assert.equal(isBenignStreamAbortError(dbErr), false);
});

test('shouldSuppressFastifyErrorLog suppresses level-50 benign aborts in direct and Pino {err} shapes only', () => {
  const eosErr = new Error('premature close');
  eosErr.stack = 'Error: premature close\n    at onclosenexttick (/app/node_modules/end-of-stream/index.js:56:86)';

  assert.equal(shouldSuppressFastifyErrorLog([eosErr], 50), true);
  assert.equal(shouldSuppressFastifyErrorLog([{ err: eosErr, reqId: 'req-1' }, 'premature close'], 50), true);

  // Preserve non-error levels and real application errors
  assert.equal(shouldSuppressFastifyErrorLog([eosErr], 30), false);
  assert.equal(shouldSuppressFastifyErrorLog([eosErr], 40), false);
  assert.equal(shouldSuppressFastifyErrorLog([{ err: new Error('DB connection lost') }], 50), false);
  assert.equal(shouldSuppressFastifyErrorLog(['plain error string'], 50), false);
});
