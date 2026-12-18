import { createHash } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { buildDailyBonusSummary } from '../kpi/services/cc-kpi.service.js';

export const CC_KPI_DAILY_PROJECTION_KEY = 'cc-kpi-daily';
export const CC_KPI_DAILY_FORMULA_VERSION = 'cc-kpi-daily-v3';

type DailyRow = Record<string, unknown>;

export type CcKpiDailyResponse = {
  data: DailyRow[];
  total: number;
  summary?: Record<string, unknown>;
  activeStaff?: Array<Record<string, unknown>>;
};

type CanonicalDailyReader = (filters: {
  dateFrom: string;
  dateTo: string;
  storeId: string;
}) => Promise<CcKpiDailyResponse>;

function asNumber(value: unknown): number {
  const numeric = Number(value);
  return Number.isFinite(numeric) ? numeric : 0;
}

function dateKey(value: Date): string {
  return value.toISOString().slice(0, 10);
}

function dateAtMidnight(value: string): Date {
  return new Date(`${value}T00:00:00.000Z`);
}

function ictDate(value = new Date()): string {
  return value.toLocaleDateString('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' });
}

function currentDayMaxAgeMs(): number {
  const configuredSeconds = Number.parseInt(process.env.CC_KPI_DAILY_PROJECTION_CURRENT_DAY_MAX_AGE_SECONDS ?? '', 10);
  const seconds = Number.isFinite(configuredSeconds) && configuredSeconds > 0 ? configuredSeconds : 90;
  return Math.min(seconds, 15 * 60) * 1_000;
}

function payloadRevision(value: unknown): string {
  return createHash('sha256').update(JSON.stringify(value)).digest('hex');
}

function responseFromPayload(value: unknown): {
  data: DailyRow[];
  activeStaff: Array<Record<string, unknown>>;
  salonComboGross?: number;
  salonComboNet?: number;
} {
  if (!value || typeof value !== 'object') return { data: [], activeStaff: [] };
  const payload = value as {
    data?: unknown;
    activeStaff?: unknown;
    salonComboGross?: unknown;
    salonComboNet?: unknown;
  };
  return {
    data: Array.isArray(payload.data) ? (payload.data as DailyRow[]) : [],
    activeStaff: Array.isArray(payload.activeStaff) ? (payload.activeStaff as Array<Record<string, unknown>>) : [],
    ...(payload.salonComboGross !== undefined ? { salonComboGross: asNumber(payload.salonComboGross) } : {}),
    ...(payload.salonComboNet !== undefined ? { salonComboNet: asNumber(payload.salonComboNet) } : {}),
  };
}

/**
 * Materializes the already-split, already-tiered daily CC result. Persisting
 * post-rule daily facts avoids changing the 50/50 allocation or tier formula
 * on the fast read path. Legacy can always rebuild a business day canonically.
 */
export class CcKpiDailyProjectionService {
  static async rebuildRange(
    fastify: FastifyInstance,
    readCanonical: CanonicalDailyReader,
    dateFrom: string,
    dateTo: string,
    storeScope = 'ALL'
  ): Promise<number> {
    const canonical = await readCanonical({ dateFrom, dateTo, storeId: storeScope });
    return this.materializeCanonicalRange(fastify, canonical, storeScope, dateFrom, dateTo);
  }

  static async materializeCanonicalRange(
    fastify: FastifyInstance,
    response: CcKpiDailyResponse,
    storeScope: string,
    dateFrom: string,
    dateTo: string
  ): Promise<number> {
    const byDate = new Map<string, DailyRow[]>();
    for (const row of response.data) {
      const date = typeof row.date === 'string' ? row.date.slice(0, 10) : '';
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;
      const rows = byDate.get(date) || [];
      rows.push(row);
      byDate.set(date, rows);
    }

    const now = new Date();
    const dates: string[] = [];
    for (
      let current = dateAtMidnight(dateFrom);
      current <= dateAtMidnight(dateTo);
      current = new Date(current.getTime() + 86_400_000)
    ) {
      dates.push(dateKey(current));
    }
    const summarySalonComboGross =
      dates.length === 1 && response.summary?.salonComboGross !== undefined
        ? asNumber(response.summary.salonComboGross)
        : undefined;
    const summarySalonComboNet =
      dates.length === 1 && response.summary?.salonComboNet !== undefined
        ? asNumber(response.summary.salonComboNet)
        : undefined;

    await Promise.all(
      dates.map(async (businessDate) => {
        const data = byDate.get(businessDate) || [];
        const payload = {
          data,
          activeStaff: response.activeStaff || [],
          ...(summarySalonComboGross !== undefined ? { salonComboGross: summarySalonComboGross } : {}),
          ...(summarySalonComboNet !== undefined ? { salonComboNet: summarySalonComboNet } : {}),
        };
        // JSON round-trip makes the persisted boundary explicit and prevents
        // non-serializable runtime values crossing into the CRM read model.
        const storedPayload = JSON.parse(JSON.stringify(payload));
        await fastify.prisma.crm.crmCcKpiDailyProjection.upsert({
          where: {
            businessDate_storeScope: { businessDate: dateAtMidnight(businessDate), storeScope },
          },
          create: {
            businessDate: dateAtMidnight(businessDate),
            storeScope,
            payload: storedPayload,
            sourceRevision: payloadRevision(storedPayload),
            formulaVersion: CC_KPI_DAILY_FORMULA_VERSION,
            status: 'FRESH',
            computedAt: now,
            reconciledAt: now,
          },
          update: {
            payload: storedPayload,
            sourceRevision: payloadRevision(storedPayload),
            formulaVersion: CC_KPI_DAILY_FORMULA_VERSION,
            status: 'FRESH',
            computedAt: now,
            reconciledAt: now,
            lastError: null,
          },
        });
      })
    );
    return dates.length;
  }

  static async readRange(
    fastify: FastifyInstance,
    dateFrom: string,
    dateTo: string,
    storeScope: string,
    activeStaffIds: readonly number[],
    consultantId?: number
  ): Promise<CcKpiDailyResponse | null> {
    const rows = await fastify.prisma.crm.crmCcKpiDailyProjection.findMany({
      where: {
        businessDate: { gte: dateAtMidnight(dateFrom), lte: dateAtMidnight(dateTo) },
        storeScope,
        formulaVersion: CC_KPI_DAILY_FORMULA_VERSION,
        status: 'FRESH',
      },
      orderBy: { businessDate: 'asc' },
      select: { businessDate: true, computedAt: true, payload: true },
    });

    const expectedDays = Math.max(
      1,
      Math.round((dateAtMidnight(dateTo).getTime() - dateAtMidnight(dateFrom).getTime()) / 86_400_000) + 1
    );
    if (rows.length !== expectedDays) return null;
    // Today's source rows can still change. Only serve the projection while its
    // current-day fact is fresh; otherwise the caller safely falls back to the
    // canonical Legacy query. Closed historical dates are reconciled by the
    // worker and do not carry this latency-sensitive requirement.
    const currentDateKey = ictDate();
    if (dateFrom <= currentDateKey && currentDateKey <= dateTo) {
      const todayRow = rows.find((row) => dateKey(row.businessDate) === currentDateKey);
      if (!todayRow || Date.now() - todayRow.computedAt.getTime() > currentDayMaxAgeMs()) return null;
    }
    const responsePayloads = rows.map((row) => responseFromPayload(row.payload));
    const projectedStaffIds = new Set(responsePayloads[0]?.activeStaff.map((staff) => asNumber(staff.userId)) || []);
    const expectedStaffIds = new Set(activeStaffIds.map(Number).filter((id) => Number.isSafeInteger(id) && id > 0));
    if (
      projectedStaffIds.size !== expectedStaffIds.size ||
      [...expectedStaffIds].some((id) => !projectedStaffIds.has(id))
    ) {
      return null;
    }
    const data = responsePayloads
      .flatMap((payload) => payload.data)
      .filter((row) => !consultantId || asNumber(row.user_id) === consultantId);
    const activeStaff = (responsePayloads[0]?.activeStaff || []).filter(
      (staff) => !consultantId || asNumber(staff.userId) === consultantId
    );
    const start = dateAtMidnight(dateFrom);
    const end = dateAtMidnight(dateTo);
    const today = dateAtMidnight(dateKey(new Date()));
    const totalDays = Math.max(1, Math.round((end.getTime() - start.getTime()) / 86_400_000) + 1);
    const currentHour = new Date().getHours();
    const fractionToday = currentHour < 11 ? 0 : currentHour > 22 ? 1 : (currentHour - 11 + 1) / 12;
    const elapsedRatio =
      today < start
        ? 0.001
        : today > end
          ? 1
          : Math.min(
              1,
              Math.max(
                0.001,
                (Math.max(0, Math.round((today.getTime() - start.getTime()) / 86_400_000)) + fractionToday) / totalDays
              )
            );

    const allHaveSalonTotals =
      !consultantId &&
      responsePayloads.length > 0 &&
      responsePayloads.every((payload) => payload.salonComboNet !== undefined);
    const salonTotals = allHaveSalonTotals
      ? {
          salonComboGross: responsePayloads.reduce((sum, payload) => sum + (payload.salonComboGross || 0), 0),
          salonComboNet: responsePayloads.reduce((sum, payload) => sum + (payload.salonComboNet || 0), 0),
        }
      : undefined;

    const summary = buildDailyBonusSummary(
      data.map((row) => ({
        combo_sales: asNumber(row.combo_sales),
        product_sales: asNumber(row.product_sales),
        single_sales: asNumber(row.single_sales),
        debt_collected: asNumber(row.debt_collected),
        daily_bonus: asNumber(row.daily_bonus),
        ...(row.actual_combo_gross !== undefined
          ? {
              actual_combo_gross: asNumber(row.actual_combo_gross),
              actual_combo_net: asNumber(row.actual_combo_net),
              actual_product_gross: asNumber(row.actual_product_gross),
              actual_product_net: asNumber(row.actual_product_net),
              actual_single_gross: asNumber(row.actual_single_gross),
              actual_single_net: asNumber(row.actual_single_net),
            }
          : {}),
      })),
      elapsedRatio,
      undefined,
      salonTotals
    );

    return {
      data,
      total: data.length,
      summary,
      activeStaff,
    };
  }
}
