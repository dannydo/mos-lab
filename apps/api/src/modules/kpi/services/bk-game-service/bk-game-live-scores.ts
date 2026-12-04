import { FastifyInstance } from 'fastify';
import { BkGameParticipant, SafeAny } from '@mos-lab/shared';
import { getBkCallMetricsByLegacyStaffIds } from '../bk-salary.service.js';
import { computeTargetProgressPercent, formatIctDate, formatIctDateTime } from './bk-game-helpers.js';

export interface LiveScoreGameContext {
  startDate: Date;
  endDate: Date;
  metricType: string;
  targetScore?: number | null;
}

export interface ParticipantKpiGateMetrics {
  callCount: number;
  doneCount: number;
  totalBookingsCount: number;
  doneRate: number;
}

/**
 * Fetches live scores for a list of legacy staff IDs over an arbitrary ICT time window.
 * Used both for full-game scoreboards and stage deadline cutoffs.
 * DONE metric strictly matches done-leaderboard.ts SSOT (report_order + CheckOut/total_price).
 */
export async function fetchLiveScoresForWindow(
  fastify: FastifyInstance,
  metricType: string,
  startDate: Date,
  endDate: Date,
  staffIds: number[],
  channelFilter: string
): Promise<Map<number, number>> {
  const scoreMap = new Map<number, number>();
  if (staffIds.length === 0) {
    return scoreMap;
  }

  const startIctDateTime = formatIctDateTime(startDate);
  const endIctDateTime = formatIctDateTime(endDate);
  const startDateStr = formatIctDate(startDate);
  const endDateStr = formatIctDate(endDate);

  if (metricType === 'BOOKINGS') {
    const rows = await fastify.prisma.legacy.$queryRawUnsafe<SafeAny[]>(`
      SELECT 
        o.created_staff_id AS staffId,
        COUNT(DISTINCT o.id) AS metricCount
      FROM \`order\` o
      WHERE o.created_staff_id IN (${staffIds.join(',')})
        AND o.date_created >= '${startIctDateTime}'
        AND o.date_created <= '${endIctDateTime}'
        AND o.order_state != 'Cancelled'
        ${channelFilter}
      GROUP BY o.created_staff_id
    `);
    for (const r of rows) {
      scoreMap.set(Number(r.staffId), Number(r.metricCount || 0));
    }
  } else if (metricType === 'DONE') {
    const rows = await fastify.prisma.legacy.$queryRawUnsafe<SafeAny[]>(`
      SELECT 
        o.created_staff_id AS staffId,
        COUNT(DISTINCT CASE
          WHEN o.order_state IN ('Completed', 'CheckOut')
            OR ro.actual_booking_date_start IS NOT NULL
            OR o.total_price > 0
          THEN o.id
        END) AS metricCount
      FROM \`order\` o
      LEFT JOIN report_order ro ON ro.order_id = o.id
      WHERE o.created_staff_id IN (${staffIds.join(',')})
        AND o.booking_date_start >= '${startIctDateTime}' - INTERVAL 2 DAY
        AND o.booking_date_start <= '${endIctDateTime}' + INTERVAL 2 DAY
        AND (
          (ro.actual_booking_date_start >= '${startIctDateTime}' AND ro.actual_booking_date_start <= '${endIctDateTime}')
          OR (
            ro.actual_booking_date_start IS NULL
            AND o.booking_date_start >= '${startIctDateTime}'
            AND o.booking_date_start <= '${endIctDateTime}'
          )
        )
        ${channelFilter}
      GROUP BY o.created_staff_id
    `);
    for (const r of rows) {
      scoreMap.set(Number(r.staffId), Number(r.metricCount || 0));
    }
  } else if (metricType === 'CALLS' || metricType === 'PICKUPS') {
    const callMetrics = await getBkCallMetricsByLegacyStaffIds(fastify, startDateStr, endDateStr, staffIds);
    for (const staffId of staffIds) {
      const metric = callMetrics.get(staffId);
      const count = metricType === 'CALLS' ? metric?.callCount || 0 : metric?.pickupCount || 0;
      scoreMap.set(staffId, count);
    }
  } else {
    // COMPOSITE: 10 pts per booking + 1 pt per call
    const bookingRows = await fastify.prisma.legacy.$queryRawUnsafe<SafeAny[]>(`
      SELECT 
        o.created_staff_id AS staffId,
        COUNT(DISTINCT o.id) AS metricCount
      FROM \`order\` o
      WHERE o.created_staff_id IN (${staffIds.join(',')})
        AND o.date_created >= '${startIctDateTime}'
        AND o.date_created <= '${endIctDateTime}'
        AND o.order_state != 'Cancelled'
        ${channelFilter}
      GROUP BY o.created_staff_id
    `);
    const callMetrics = await getBkCallMetricsByLegacyStaffIds(fastify, startDateStr, endDateStr, staffIds);
    for (const staffId of staffIds) {
      const bookingRow = bookingRows.find((r) => Number(r.staffId) === staffId);
      const bCount = Number(bookingRow?.metricCount || 0);
      const cCount = callMetrics.get(staffId)?.callCount || 0;
      scoreMap.set(staffId, bCount * 10 + cCount);
    }
  }

  return scoreMap;
}

/**
 * Fetches optional entry qualification gate metrics (minCalls, minDoneRate) for a window.
 */
export async function fetchParticipantKpiGates(
  fastify: FastifyInstance,
  startDate: Date,
  endDate: Date,
  staffIds: number[],
  channelFilter: string
): Promise<Map<number, ParticipantKpiGateMetrics>> {
  const result = new Map<number, ParticipantKpiGateMetrics>();
  if (staffIds.length === 0) return result;

  const startIctDateTime = formatIctDateTime(startDate);
  const endIctDateTime = formatIctDateTime(endDate);
  const startDateStr = formatIctDate(startDate);
  const endDateStr = formatIctDate(endDate);

  const [callMetrics, orderRows] = await Promise.all([
    getBkCallMetricsByLegacyStaffIds(fastify, startDateStr, endDateStr, staffIds),
    fastify.prisma.legacy.$queryRawUnsafe<SafeAny[]>(`
      SELECT
        o.created_staff_id AS staffId,
        COUNT(DISTINCT CASE
          WHEN o.order_state IN ('Completed', 'CheckOut')
            OR ro.actual_booking_date_start IS NOT NULL
            OR o.total_price > 0
          THEN o.id
        END) AS doneCount,
        COUNT(DISTINCT CASE
          WHEN COALESCE(ro.actual_booking_date_start, o.booking_date_start) <= NOW()
            OR o.order_state IN ('Completed', 'CheckOut')
            OR ro.actual_booking_date_start IS NOT NULL
            OR o.total_price > 0
          THEN o.id
        END) AS totalCount
      FROM \`order\` o
      LEFT JOIN report_order ro ON ro.order_id = o.id
      WHERE o.created_staff_id IN (${staffIds.join(',')})
        AND o.booking_date_start >= '${startIctDateTime}' - INTERVAL 2 DAY
        AND o.booking_date_start <= '${endIctDateTime}' + INTERVAL 2 DAY
        AND (
          (ro.actual_booking_date_start >= '${startIctDateTime}' AND ro.actual_booking_date_start <= '${endIctDateTime}')
          OR (
            ro.actual_booking_date_start IS NULL
            AND o.booking_date_start >= '${startIctDateTime}'
            AND o.booking_date_start <= '${endIctDateTime}'
          )
        )
        ${channelFilter}
      GROUP BY o.created_staff_id
    `),
  ]);

  const orderMap = new Map<number, { doneCount: number; totalCount: number }>();
  for (const row of orderRows) {
    orderMap.set(Number(row.staffId), {
      doneCount: Number(row.doneCount || 0),
      totalCount: Number(row.totalCount || 0),
    });
  }

  for (const staffId of staffIds) {
    const callCount = callMetrics.get(staffId)?.callCount || 0;
    const ord = orderMap.get(staffId) || { doneCount: 0, totalCount: 0 };
    const doneRate = ord.totalCount > 0 ? Math.round((ord.doneCount / ord.totalCount) * 1000) / 10 : 0;
    result.set(staffId, {
      callCount,
      doneCount: ord.doneCount,
      totalBookingsCount: ord.totalCount,
      doneRate,
    });
  }

  return result;
}

/**
 * Computes real-time metric scores from legacy DB / call telemetry for ACTIVE games.
 */
export async function computeLiveParticipantScores(
  fastify: FastifyInstance,
  game: LiveScoreGameContext,
  participants: BkGameParticipant[],
  channelFilter: string
): Promise<BkGameParticipant[]> {
  if (participants.length === 0) {
    return participants;
  }

  const staffIds = participants.map((p) => p.staffId);
  const scoreMap = await fetchLiveScoresForWindow(
    fastify,
    game.metricType,
    game.startDate,
    game.endDate,
    staffIds,
    channelFilter
  );

  return participants.map((p) => {
    const liveScore = scoreMap.get(p.staffId) || 0;
    return {
      ...p,
      score: liveScore,
      targetProgressPercent: computeTargetProgressPercent(liveScore, game.targetScore),
    };
  });
}
