import type { FastifyInstance } from 'fastify';
import type { PosSlipAuditItemDto } from '@mos-lab/shared';
import { formatVnYmd } from './cash-float-wallet.service.js';

interface RawPosOrderRow {
  orderId: number;
  orderNumber: string | number | null;
  bookingDateStart: Date | string | null;
  storeId: number | null;
  orderState: string | null;
  customerName: string | null;
  staffId: number | null;
  staffName: string | null;
  posAmount: number;
  totalAmount: number;
  posTransactionId: string | null;
}

export async function listPosSlipAuditItems(
  fastify: FastifyInstance,
  params: { date?: string; storeId?: number }
): Promise<PosSlipAuditItemDto[]> {
  const targetDate = params.date && /^\d{4}-\d{2}-\d{2}$/.test(params.date) ? params.date : formatVnYmd();
  const startDt = `${targetDate} 00:00:00`;
  const endDt = `${targetDate} 23:59:59`;
  const storeClause = params.storeId ? 'AND o.client_store_id = ?' : '';
  const queryParams: Array<string | number> = [startDt, endDt];
  if (params.storeId) queryParams.push(params.storeId);

  const rows = await fastify.prisma.legacy.$queryRawUnsafe<RawPosOrderRow[]>(
    `SELECT
       o.id AS orderId,
       o.order_number AS orderNumber,
       o.booking_date_start AS bookingDateStart,
       o.client_store_id AS storeId,
       o.order_state AS orderState,
       COALESCE(NULLIF(TRIM(cu.full_name), ''), CONCAT('KH #', o.user_id)) AS customerName,
       op.created_staff_id AS staffId,
       COALESCE(NULLIF(TRIM(su.full_name), ''), CONCAT('NV #', op.created_staff_id)) AS staffName,
       CAST(op.paid_credit_card_amount AS SIGNED) AS posAmount,
       CAST(o.total_price AS SIGNED) AS totalAmount,
       op.paid_credit_card_transaction_id AS posTransactionId
     FROM order_payment op
     INNER JOIN \`order\` o ON o.id = op.order_id
     LEFT JOIN user_profile cu ON cu.user_id = o.user_id
     LEFT JOIN user_profile su ON su.user_id = op.created_staff_id
     WHERE op.paid_credit_card_amount > 0
       AND op.date_created >= ?
       AND op.date_created <= ?
       ${storeClause}
     ORDER BY op.id DESC
     LIMIT 200`,
    ...queryParams
  );

  if (rows.length === 0) return [];

  const keys = rows.map((r) => `IOS_BK_OVR:${Number(r.orderId)}`);
  const ovrRows = await fastify.prisma.crm.crmConfig.findMany({
    where: { key: { in: keys } },
    select: { key: true, value: true },
  });

  const ovrMap = new Map<number, Record<string, unknown>>();
  for (const r of ovrRows) {
    const id = Number(r.key.replace('IOS_BK_OVR:', ''));
    try {
      ovrMap.set(id, JSON.parse(r.value) as Record<string, unknown>);
    } catch {
      // Ignore invalid override JSON
    }
  }

  return rows.map((r) => {
    const orderId = Number(r.orderId);
    const ovr = ovrMap.get(orderId);
    const billing = (ovr?.billing as Record<string, unknown> | undefined) || undefined;
    const posProofPhotoUrl =
      (billing?.posProofPhotoUrl as string | undefined) || (billing?.transferProofPhoto as string | undefined) || null;
    return {
      orderId,
      orderNumber: r.orderNumber ? `BK-${r.orderNumber}` : `BK-${orderId}`,
      bookingDateStart:
        r.bookingDateStart instanceof Date
          ? r.bookingDateStart.toISOString()
          : r.bookingDateStart
            ? String(r.bookingDateStart)
            : null,
      storeId: r.storeId ? Number(r.storeId) : null,
      customerName: String(r.customerName || 'Khách hàng'),
      staffId: Number(r.staffId || 0),
      staffName: String(billing?.checkOutStaffName || ovr?.checkOutStaffName || r.staffName || 'Nhân sự'),
      posAmount: Number(r.posAmount || 0),
      totalAmount: Number(r.totalAmount || 0),
      posProofPhotoUrl,
      posTransactionId: (billing?.posTransactionId as string | undefined) || r.posTransactionId || null,
      orderState: String(r.orderState || ''),
    };
  });
}
