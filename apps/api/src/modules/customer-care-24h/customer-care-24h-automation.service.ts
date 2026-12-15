import type { FastifyInstance } from 'fastify';
import type { CustomerCare24hAutomationScanResult, SafeAny } from '@mos-lab/shared';
import { recordCareAudit } from './customer-care-24h-audit.service.js';
import { getCustomerCare24hSettings } from './customer-care-24h-settings.service.js';

export interface LegacyCompletedOrderRow {
  orderId: number;
  customerId: number;
  storeId: number | null;
  storeName: string | null;
  serviceNames: string | null;
  serviceCategory: string | null;
  technicianId: number | null;
  technicianName: string | null;
  ccStaffId: number | null;
  bookerStaffId: number | null;
  doneAt: Date | string;
}

export function buildCareTaskInsertRows(
  orders: LegacyCompletedOrderRow[],
  existingOrderIds: Set<number>,
  triggerDelayHours: number
) {
  const delayMs = Math.round(triggerDelayHours * 60 * 60 * 1000);
  const rowsToCreate: Array<{
    orderId: number;
    customerId: number;
    storeId: number | null;
    storeName: string | null;
    serviceNames: string | null;
    serviceCategory: string | null;
    technicianId: number | null;
    technicianName: string | null;
    ccStaffId: number | null;
    bookerStaffId: number | null;
    doneAt: Date;
    dueAt: Date;
    status: string;
    source: string;
  }> = [];

  for (const order of orders) {
    const orderId = Number(order.orderId);
    const customerId = Number(order.customerId);
    if (!Number.isInteger(orderId) || orderId <= 0 || !Number.isInteger(customerId) || customerId <= 0) {
      continue;
    }
    if (existingOrderIds.has(orderId)) continue;

    const doneAt = order.doneAt instanceof Date ? order.doneAt : new Date(order.doneAt);
    if (Number.isNaN(doneAt.getTime())) continue;

    const dueAt = new Date(doneAt.getTime() + delayMs);
    rowsToCreate.push({
      orderId,
      customerId,
      storeId: order.storeId ? Number(order.storeId) : null,
      storeName: order.storeName ? String(order.storeName).slice(0, 150) : null,
      serviceNames: order.serviceNames ? String(order.serviceNames).slice(0, 500) : null,
      serviceCategory: order.serviceCategory ? String(order.serviceCategory).slice(0, 30) : 'OTHER',
      technicianId: order.technicianId ? Number(order.technicianId) : null,
      technicianName: order.technicianName ? String(order.technicianName).slice(0, 150) : null,
      ccStaffId: order.ccStaffId ? Number(order.ccStaffId) : null,
      bookerStaffId: order.bookerStaffId ? Number(order.bookerStaffId) : null,
      doneAt,
      dueAt,
      status: 'POOL',
      source: 'AUTO_24H',
    });
  }

  return rowsToCreate;
}

export async function scanAndCreateDueTasks(
  fastify: FastifyInstance,
  actor?: { id: number; displayName: string },
  options?: { isScheduledCron?: boolean }
): Promise<CustomerCare24hAutomationScanResult> {
  const { settings } = await getCustomerCare24hSettings(fastify);
  const triggerDelayHours = settings.general.triggerDelayHours || 24;
  const scanLookbackDays = settings.general.scanLookbackDays || 7;
  const now = new Date();

  if (options?.isScheduledCron && !settings.general.enabled) {
    return {
      scannedCompletedOrders: 0,
      createdTasks: 0,
      skippedExisting: 0,
      triggerDelayHours,
      scanLookbackDays,
      automationEnabled: false,
      executedAt: now.toISOString(),
    };
  }

  const delayMinutes = Math.max(1, Math.round(triggerDelayHours * 60));
  const excludedIds =
    !settings.general.applyAllBranches && settings.general.excludedStoreIds.length > 0
      ? settings.general.excludedStoreIds
      : [];

  const exclusionSql =
    excludedIds.length > 0 ? `AND COALESCE(o.client_store_id, 0) NOT IN (${excludedIds.map(() => '?').join(',')})` : '';

  const queryParams: SafeAny[] = [scanLookbackDays, delayMinutes, ...excludedIds];

  const completedOrders = await fastify.prisma.legacy.$queryRawUnsafe<LegacyCompletedOrderRow[]>(
    `
    SELECT
      o.id AS orderId,
      o.user_id AS customerId,
      o.client_store_id AS storeId,
      COALESCE(csl.client_store_name, CONCAT('CN #', COALESCE(o.client_store_id, 0))) AS storeName,
      GROUP_CONCAT(DISTINCT COALESCE(NULLIF(TRIM(sl.service_name), ''), s.service_key) ORDER BY os.id SEPARATOR ', ') AS serviceNames,
      CASE
        WHEN MAX(CASE WHEN s.service_type = 'Normal' THEN 1 ELSE 0 END) = 1 THEN 'NEW'
        WHEN MAX(CASE WHEN s.service_type = 'Retain' THEN 1 ELSE 0 END) = 1 THEN 'REFILL'
        ELSE 'OTHER'
      END AS serviceCategory,
      CAST(SUBSTRING_INDEX(GROUP_CONCAT(os.assigned_staff_id ORDER BY os.id SEPARATOR ','), ',', 1) AS UNSIGNED) AS technicianId,
      SUBSTRING_INDEX(GROUP_CONCAT(NULLIF(TRIM(tech_up.full_name), '') ORDER BY os.id SEPARATOR '||'), '||', 1) AS technicianName,
      CAST(SUBSTRING_INDEX(GROUP_CONCAT(COALESCE(os.check_out_staff_id, os.check_in_staff_id) ORDER BY os.id SEPARATOR ','), ',', 1) AS UNSIGNED) AS ccStaffId,
      o.created_staff_id AS bookerStaffId,
      COALESCE(ro.actual_booking_date_end, o.date_updated, o.booking_date_end, o.booking_date_start) AS doneAt
    FROM \`order\` o
    LEFT JOIN report_order ro ON ro.order_id = o.id
    LEFT JOIN order_service os ON os.order_id = o.id
    LEFT JOIN service s ON s.id = os.service_id
    LEFT JOIN service_language sl ON sl.service_id = s.id AND sl.language_id = 1
    LEFT JOIN client_store_language csl ON csl.client_store_id = o.client_store_id AND csl.language_id = 1
    LEFT JOIN user_profile tech_up ON tech_up.user_id = os.assigned_staff_id
    WHERE o.order_state = 'Completed'
      AND COALESCE(ro.actual_booking_date_end, o.date_updated, o.booking_date_end, o.booking_date_start) >= DATE_SUB(NOW(), INTERVAL ? DAY)
      AND COALESCE(ro.actual_booking_date_end, o.date_updated, o.booking_date_end, o.booking_date_start) <= DATE_SUB(NOW(), INTERVAL ? MINUTE)
      ${exclusionSql}
    GROUP BY o.id, o.user_id, o.client_store_id, storeName, o.created_staff_id, doneAt
    ORDER BY doneAt ASC, o.id ASC
    LIMIT 1500
    `,
    ...queryParams
  );

  if (completedOrders.length === 0) {
    return {
      scannedCompletedOrders: 0,
      createdTasks: 0,
      skippedExisting: 0,
      triggerDelayHours,
      scanLookbackDays,
      automationEnabled: settings.general.enabled,
      executedAt: now.toISOString(),
    };
  }

  const candidateOrderIds = completedOrders.map((row) => Number(row.orderId)).filter((id) => id > 0);
  const existingRows = await fastify.prisma.crm.crmCustomerCareTask.findMany({
    where: { orderId: { in: candidateOrderIds } },
    select: { orderId: true },
  });
  const existingSet = new Set(existingRows.map((row) => row.orderId));

  const rowsToCreate = buildCareTaskInsertRows(completedOrders, existingSet, triggerDelayHours);
  let createdTasks = 0;

  if (rowsToCreate.length > 0) {
    const insertResult = await fastify.prisma.crm.crmCustomerCareTask.createMany({
      data: rowsToCreate,
      skipDuplicates: true,
    });
    createdTasks = insertResult.count;
  }

  const skippedExisting = completedOrders.length - createdTasks;

  if (createdTasks > 0 || actor) {
    await recordCareAudit(fastify, {
      entityType: 'AUTOMATION_RUN',
      entityId: Math.floor(now.getTime() / 1000),
      action: 'AUTOMATION_SCAN_COMPLETED',
      actorStaffId: actor?.id ?? null,
      actorName: actor?.displayName ?? 'Automation Engine 24h',
      metadata: {
        scannedCompletedOrders: completedOrders.length,
        createdTasks,
        skippedExisting,
        triggerDelayHours,
        scanLookbackDays,
        automationEnabled: settings.general.enabled,
      },
    });
  }

  return {
    scannedCompletedOrders: completedOrders.length,
    createdTasks,
    skippedExisting,
    triggerDelayHours,
    scanLookbackDays,
    automationEnabled: settings.general.enabled,
    executedAt: now.toISOString(),
  };
}

export function registerCustomerCare24hCron(fastify: FastifyInstance): void {
  let running = false;
  const runScan = async (phase: string) => {
    if (running) return;
    running = true;
    try {
      const res = await scanAndCreateDueTasks(fastify, undefined, { isScheduledCron: true });
      if (res.createdTasks > 0) {
        fastify.log.info(
          `[CustomerCare24hCron] ${phase}: created ${res.createdTasks} tasks (scanned=${res.scannedCompletedOrders})`
        );
      }
    } catch (err) {
      fastify.log.error(err, `[CustomerCare24hCron] Failed during ${phase} scan`);
    } finally {
      running = false;
    }
  };

  const initialTimer = setTimeout(() => void runScan('initial'), 30_000);
  initialTimer.unref();

  const INTERVAL_MS = 15 * 60 * 1000;
  const intervalTimer = setInterval(() => void runScan('scheduled'), INTERVAL_MS);
  intervalTimer.unref();

  fastify.addHook('onClose', async () => {
    clearTimeout(initialTimer);
    clearInterval(intervalTimer);
  });

  fastify.log.info('[CustomerCare24hCron] Registered 24h post-Done Customer Care automation scheduler');
}
