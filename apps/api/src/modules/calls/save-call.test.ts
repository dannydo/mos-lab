import test from 'node:test';
import assert from 'node:assert/strict';
import type { CrmCallLog, CrmCallSaveReceipt, PrismaClient } from '../../generated/crm-client/index.js';
import { saveCallOnce } from './save-call.js';

test('a lost response can be replayed once per staff and cannot change the note', async () => {
  const receipts = new Map<number, CrmCallSaveReceipt>();
  const logs = new Map<number, CrmCallLog>();
  const crm = {
    $transaction: async (run: (db: unknown) => Promise<unknown>) => run(crm),
    crmCallSaveReceipt: {
      create: async ({ data }: { data: CrmCallSaveReceipt }) => {
        if (receipts.has(data.staffId)) throw Object.assign(new Error('Duplicate'), { code: 'P2002' });
        receipts.set(data.staffId, data);
      },
      update: async ({ where, data }: SafeAny) => Object.assign(receipts.get(where.staffId_requestId.staffId)!, data),
      findUnique: async ({ where }: SafeAny) => receipts.get(where.staffId_requestId.staffId),
    },
    crmCallLog: {
      findFirst: async ({ where }: SafeAny) => logs.get(where.id),
    },
  } as unknown as PrismaClient;

  const submit = (staffId: number, note: string, key: string | undefined) =>
    saveCallOnce(crm, staffId, key, { note, legacyUserId: 23 }, async () => {
      const log = { id: logs.size + 1, note, staffId } as CrmCallLog;
      logs.set(log.id, log);
      return log;
    });
  const first = await submit(1, 'A', 'key');
  const retry = await submit(1, 'A', 'key');
  assert.equal(retry.replay, true);
  assert.deepEqual(retry.callLog, first.callLog);
  assert.equal((await submit(1, 'B', 'key')).callLog, null);
  assert.equal(logs.size, 1);
  assert.equal((await submit(2, 'A', 'key')).callLog?.staffId, 2);
  await submit(1, 'C', undefined);
  await submit(1, 'C', undefined);
  assert.equal(logs.size, 4);
});
