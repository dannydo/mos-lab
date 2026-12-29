import { createHash } from 'node:crypto';
import type { CrmCallLog, Prisma, PrismaClient } from '../../generated/crm-client/index.js';

export async function saveCallOnce(
  crm: PrismaClient,
  staffId: number,
  requestId: string | undefined,
  payload: object,
  save: (tx: Prisma.TransactionClient) => Promise<CrmCallLog>
) {
  if (!requestId) return { callLog: await crm.$transaction(save), replay: false };

  const key = { staffId, requestId };
  const payloadHash = createHash('sha256')
    .update(JSON.stringify(payload, Object.keys(payload).sort()))
    .digest('hex');
  try {
    const callLog = await crm.$transaction(async (tx) => {
      // Reserve the key before touching the plan or the CDR. Concurrent requests
      // wait on the same primary key until this transaction commits or rolls back.
      await tx.crmCallSaveReceipt.create({ data: { ...key, payloadHash, callLogId: 0 } });
      const saved = await save(tx);
      await tx.crmCallSaveReceipt.update({
        where: { staffId_requestId: key },
        data: { callLogId: saved.id },
      });
      return saved;
    });
    return { callLog, replay: false };
  } catch (error) {
    if ((error as { code?: string }).code !== 'P2002') throw error;
    const receipt = await crm.crmCallSaveReceipt.findUnique({ where: { staffId_requestId: key } });
    if (!receipt) throw error;
    if (receipt.payloadHash !== payloadHash) return { callLog: null, replay: true };
    const callLog = await crm.crmCallLog.findFirst({ where: { id: receipt.callLogId, staffId } });
    return { callLog, replay: true };
  }
}
