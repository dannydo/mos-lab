import {
  calculateFractionToday,
  type AiChatContext,
  type AiExecutedToolResult,
  type BkBookingLeaderboardEntry,
  type BkDoneLeaderboardEntry,
  type BkRevenueLeaderboardEntry,
} from '@mos-lab/shared';
import type { FastifyInstance } from 'fastify';
import { BkLeaderboardService } from '../kpi/services/bk-leaderboard.service.js';
import type {
  BkBookingLeaderboardResult,
  BkDoneLeaderboardResult,
  BkRevenueLeaderboardResult,
} from '../kpi/services/bk-leaderboard/bk-leaderboard.types.js';

const BK_KEYWORDS_RE =
  /booking|đặt lịch|báo cáo bk|bk leaderboard|telesale|booker|doanh thu net|tổng done|dự báo done|xếp hạng nhân sự|\/bk-report|\/bk-coaching/i;
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export interface BkReportWindow {
  dateFrom: string;
  dateTo: string;
  comparisonMode: 'month' | 'week' | 'day';
  storeId: string;
  periodLabel: string;
  previousDateFrom: string;
  previousDateTo: string;
  elapsedRatio: number;
  isDayMode: boolean;
  isPastPeriod: boolean;
}

export interface BkLeaderboardDeps {
  getBookingLeaderboard: typeof BkLeaderboardService.getBookingLeaderboard;
  getDoneLeaderboard: typeof BkLeaderboardService.getDoneLeaderboard;
  getRevenueLeaderboard: typeof BkLeaderboardService.getRevenueLeaderboard;
}

interface MergedStaffStat {
  bookerId: number;
  displayName: string;
  doneCount: number;
  singleDoneCount: number;
  comboLiveDoneCount: number;
  newCustomerDoneCount: number;
  netRevenue: number;
  totalCreatedBookings: number;
  callCount: number;
  pickupCount: number;
  missedCount: number;
}

function getIctParts(now: Date): { dateStr: string; year: number; month: number; day: number; hour: number } {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Ho_Chi_Minh',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(now);
  const map = new Map(parts.map((p) => [p.type, p.value]));
  const year = Number(map.get('year'));
  const month = Number(map.get('month'));
  const day = Number(map.get('day'));
  const hour = Number(map.get('hour'));
  return {
    dateStr: `${map.get('year')}-${map.get('month')}-${map.get('day')}`,
    year,
    month,
    day,
    hour,
  };
}

function daysInUtcMonth(year: number, monthIndex0: number): number {
  return new Date(Date.UTC(year, monthIndex0 + 1, 0)).getUTCDate();
}

function parseIsoDateUtc(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

function formatUtcIso(date: Date): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function shiftIsoDate(iso: string, mode: 'month' | 'week' | 'day'): string {
  const [y, m, d] = iso.split('-').map(Number);
  if (mode === 'month') {
    const targetMonthDate = new Date(Date.UTC(y, m - 2, 1));
    const maxDay = daysInUtcMonth(targetMonthDate.getUTCFullYear(), targetMonthDate.getUTCMonth());
    return formatUtcIso(new Date(Date.UTC(targetMonthDate.getUTCFullYear(), targetMonthDate.getUTCMonth(), Math.min(d, maxDay))));
  }
  const deltaDays = mode === 'week' ? 7 : 1;
  return formatUtcIso(new Date(Date.UTC(y, m - 1, d - deltaDays)));
}

export function shouldLoadBkReportContext(context?: AiChatContext, message?: string): boolean {
  if (context?.module === 'bk-report') return true;
  if (context?.pathname?.startsWith('/dashboard/bk')) return true;
  if (context?.pathname?.startsWith('/dashboard/telesale')) return true;
  if (message && BK_KEYWORDS_RE.test(message)) return true;
  return false;
}

export function resolveBkReportWindow(context?: AiChatContext, now: Date = new Date()): BkReportWindow {
  const ict = getIctParts(now);
  const rawFrom =
    (typeof context?.dateFrom === 'string' && ISO_DATE_RE.test(context.dateFrom) && context.dateFrom) ||
    (typeof context?.filters?.dateFrom === 'string' && ISO_DATE_RE.test(context.filters.dateFrom) && context.filters.dateFrom) ||
    `${ict.year}-${String(ict.month).padStart(2, '0')}-01`;

  const defaultMonthEndDay = daysInUtcMonth(ict.year, ict.month - 1);
  const rawTo =
    (typeof context?.dateTo === 'string' && ISO_DATE_RE.test(context.dateTo) && context.dateTo) ||
    (typeof context?.filters?.dateTo === 'string' && ISO_DATE_RE.test(context.filters.dateTo) && context.filters.dateTo) ||
    `${ict.year}-${String(ict.month).padStart(2, '0')}-${String(defaultMonthEndDay).padStart(2, '0')}`;

  const dateFrom = rawFrom <= rawTo ? rawFrom : rawTo;
  const dateTo = rawFrom <= rawTo ? rawTo : rawFrom;

  const rawMode = context?.comparisonMode || context?.filters?.viewMode;
  const comparisonMode: 'month' | 'week' | 'day' =
    rawMode === 'week' || rawMode === 'day' || rawMode === 'month' ? rawMode : 'month';
  const storeId = typeof context?.filters?.storeId === 'string' ? context.filters.storeId : 'ALL';

  const effectiveEnd = dateTo > ict.dateStr ? (dateFrom <= ict.dateStr ? ict.dateStr : dateTo) : dateTo;
  const previousDateFrom = shiftIsoDate(dateFrom, comparisonMode);
  const previousDateTo = shiftIsoDate(effectiveEnd, comparisonMode);

  const isDayMode = comparisonMode === 'day';
  const isPastPeriod = ict.dateStr > dateTo;
  let elapsedRatio = 1;
  if (ict.dateStr < dateFrom) {
    elapsedRatio = 0.001;
  } else if (!isPastPeriod) {
    const startMs = parseIsoDateUtc(dateFrom).getTime();
    const endMs = parseIsoDateUtc(dateTo).getTime();
    const todayMs = parseIsoDateUtc(ict.dateStr).getTime();
    const totalDays = Math.max(1, Math.round((endMs - startMs) / 86_400_000) + 1);
    const daysPassed = Math.max(0, Math.round((todayMs - startMs) / 86_400_000));
    const fractionToday = calculateFractionToday(ict.hour);
    elapsedRatio = Math.min(1, Math.max(0.001, (daysPassed + fractionToday) / totalDays));
  }

  const periodLabel =
    context?.periodLabel ||
    (comparisonMode === 'month'
      ? `Tháng ${dateFrom.slice(5, 7)}/${dateFrom.slice(0, 4)}`
      : `${dateFrom} -> ${dateTo}`);

  return {
    dateFrom,
    dateTo,
    comparisonMode,
    storeId,
    periodLabel,
    previousDateFrom,
    previousDateTo,
    elapsedRatio,
    isDayMode,
    isPastPeriod,
  };
}

function formatCompactMillions(amount: number): string {
  const num = Number(amount) || 0;
  if (num === 0) return '0';
  if (Math.abs(num) >= 1_000_000) return `${(num / 1_000_000).toFixed(2)}M`;
  if (Math.abs(num) >= 1_000) return `${Math.round(num / 1_000)}K`;
  return `${Math.round(num)}đ`;
}

function formatGrowthPct(current: number, previous: number): string {
  if (!previous || previous <= 0) return current > 0 ? '+100.0%' : '0.0%';
  const pct = ((current - previous) / previous) * 100;
  return `${pct >= 0 ? '+' : ''}${pct.toFixed(1)}%`;
}

function mergeStaffLeaderboards(
  doneList: BkDoneLeaderboardEntry[],
  revenueList: BkRevenueLeaderboardEntry[],
  bookingList: BkBookingLeaderboardEntry[]
): MergedStaffStat[] {
  const byId = new Map<number, MergedStaffStat>();
  const ensure = (id: number, name: string): MergedStaffStat => {
    const existing = byId.get(id);
    if (existing) {
      if (!existing.displayName && name) existing.displayName = name;
      return existing;
    }
    const created: MergedStaffStat = {
      bookerId: id,
      displayName: name || `BK #${id}`,
      doneCount: 0,
      singleDoneCount: 0,
      comboLiveDoneCount: 0,
      newCustomerDoneCount: 0,
      netRevenue: 0,
      totalCreatedBookings: 0,
      callCount: 0,
      pickupCount: 0,
      missedCount: 0,
    };
    byId.set(id, created);
    return created;
  };

  for (const row of doneList) {
    const target = ensure(row.bookerId, row.displayName);
    target.doneCount = row.doneCount || 0;
    target.singleDoneCount = row.singleDoneCount ?? row.doneCount ?? 0;
    target.comboLiveDoneCount = row.comboLiveDoneCount || 0;
    target.newCustomerDoneCount = row.newCustomerDoneCount || 0;
    target.missedCount = row.missedCount || 0;
  }

  for (const row of revenueList) {
    const target = ensure(row.bookerId, row.displayName);
    target.netRevenue = row.totalRevenue || 0;
    if (target.doneCount === 0 && row.completedOrdersCount > 0) {
      target.doneCount = row.completedOrdersCount;
    }
  }

  for (const row of bookingList) {
    const target = ensure(row.bookerId, row.displayName);
    target.totalCreatedBookings = row.totalCreatedBookings || 0;
    target.callCount = row.callCount || 0;
    target.pickupCount = row.pickupCount || 0;
    if (target.missedCount === 0 && row.missedBookings > 0) {
      target.missedCount = row.missedBookings;
    }
  }

  // Rank strictly by actual productivity (Done, then Net Revenue, then Booked), never totalEarnings
  return Array.from(byId.values()).sort(
    (a, b) => b.doneCount - a.doneCount || b.netRevenue - a.netRevenue || b.totalCreatedBookings - a.totalCreatedBookings
  );
}

interface BkFetchedBundle {
  window: BkReportWindow;
  booking: BkBookingLeaderboardResult | null;
  prevBooking: BkBookingLeaderboardResult | null;
  done: BkDoneLeaderboardResult | null;
  prevDone: BkDoneLeaderboardResult | null;
  revenue: BkRevenueLeaderboardResult | null;
  prevRevenue: BkRevenueLeaderboardResult | null;
}

async function fetchBkLeaderboardBundle(
  fastify: FastifyInstance,
  window: BkReportWindow,
  deps: BkLeaderboardDeps
): Promise<BkFetchedBundle> {
  const curParams = { dateFrom: window.dateFrom, dateTo: window.dateTo, storeId: window.storeId };
  const prevParams = { dateFrom: window.previousDateFrom, dateTo: window.previousDateTo, storeId: window.storeId };

  const settled = await Promise.allSettled([
    deps.getBookingLeaderboard(fastify, curParams),
    deps.getBookingLeaderboard(fastify, prevParams),
    deps.getDoneLeaderboard(fastify, curParams),
    deps.getDoneLeaderboard(fastify, prevParams),
    deps.getRevenueLeaderboard(fastify, curParams),
    deps.getRevenueLeaderboard(fastify, prevParams),
  ]);

  const val = <T>(idx: number): T | null =>
    settled[idx]?.status === 'fulfilled' ? (settled[idx] as PromiseFulfilledResult<T>).value : null;

  return {
    window,
    booking: val<BkBookingLeaderboardResult>(0),
    prevBooking: val<BkBookingLeaderboardResult>(1),
    done: val<BkDoneLeaderboardResult>(2),
    prevDone: val<BkDoneLeaderboardResult>(3),
    revenue: val<BkRevenueLeaderboardResult>(4),
    prevRevenue: val<BkRevenueLeaderboardResult>(5),
  };
}

export async function buildBkReportContextText(
  fastify?: FastifyInstance,
  context?: AiChatContext,
  userMessage?: string,
  depsOverride?: Partial<BkLeaderboardDeps>
): Promise<string> {
  if (!shouldLoadBkReportContext(context, userMessage)) return '';
  const deps: BkLeaderboardDeps = {
    getBookingLeaderboard: depsOverride?.getBookingLeaderboard || BkLeaderboardService.getBookingLeaderboard,
    getDoneLeaderboard: depsOverride?.getDoneLeaderboard || BkLeaderboardService.getDoneLeaderboard,
    getRevenueLeaderboard: depsOverride?.getRevenueLeaderboard || BkLeaderboardService.getRevenueLeaderboard,
  };
  if (!fastify?.prisma?.legacy && !depsOverride) return '';

  const window = resolveBkReportWindow(context);
  const bundle = await fetchBkLeaderboardBundle(fastify as FastifyInstance, window, deps);

  const curDone = bundle.revenue?.summary.completedOrdersCount ?? bundle.done?.summary.totalDone ?? 0;
  const prevDone = bundle.prevRevenue?.summary.completedOrdersCount ?? bundle.prevDone?.summary.totalDone ?? 0;
  const curRev = bundle.revenue?.summary.totalRevenue ?? 0;
  const prevRev = bundle.prevRevenue?.summary.totalRevenue ?? 0;
  const projDone = !window.isDayMode && !window.isPastPeriod ? Math.round(curDone / window.elapsedRatio) : curDone;
  const projRev = !window.isDayMode && !window.isPastPeriod ? Math.round(curRev / window.elapsedRatio) : curRev;
  const curAov = curDone > 0 ? Math.round(curRev / curDone) : 0;
  const prevAov = prevDone > 0 ? Math.round(prevRev / prevDone) : 0;

  const bookingSum = bundle.booking?.summary;
  const prevBookingSum = bundle.prevBooking?.summary;
  const doneSum = bundle.done?.summary;
  const mergedStaff = mergeStaffLeaderboards(
    bundle.done?.leaderboard || [],
    bundle.revenue?.leaderboard || [],
    bundle.booking?.leaderboard || []
  );

  const totalTeamDone = mergedStaff.reduce((s, r) => s + r.doneCount, 0) || curDone;
  const totalTeamRev = mergedStaff.reduce((s, r) => s + r.netRevenue, 0) || curRev;
  const top2 = mergedStaff.slice(0, 2);
  const top2DoneShare = totalTeamDone > 0 ? ((top2.reduce((s, r) => s + r.doneCount, 0) / totalTeamDone) * 100).toFixed(1) : '0.0';
  const top2RevShare = totalTeamRev > 0 ? ((top2.reduce((s, r) => s + r.netRevenue, 0) / totalTeamRev) * 100).toFixed(1) : '0.0';

  const highAovOutlier = mergedStaff
    .filter((s) => s.doneCount >= 5)
    .map((s) => ({ ...s, aov: Math.round(s.netRevenue / s.doneCount) }))
    .sort((a, b) => b.aov - a.aov)[0];
  const zeroOutputStaff = mergedStaff.filter((s) => s.doneCount === 0);

  const lines: string[] = [
    `<LIVE_BK_REPORT_CONTEXT period="${window.periodLabel}" tab="${context?.activeTab || 'overview'}" dateFrom="${window.dateFrom}" dateTo="${window.dateTo}">`,
    `Kỳ báo cáo: ${window.periodLabel} (${window.dateFrom} -> ${window.dateTo}) · Kỳ đối chiếu trước: ${window.previousDateFrom} -> ${window.previousDateTo}`,
    `Tổng Done: ${curDone} (Kỳ trước: ${prevDone}, Tăng trưởng: ${formatGrowthPct(curDone, prevDone)})${!window.isDayMode && !window.isPastPeriod ? ` · Dự báo cuối kỳ: ~${projDone}` : ''}`,
    `Doanh thu Net: ${formatCompactMillions(curRev)} (${curRev.toLocaleString('vi-VN')}đ) (Kỳ trước: ${formatCompactMillions(prevRev)}, Tăng trưởng: ${formatGrowthPct(curRev, prevRev)})${!window.isDayMode && !window.isPastPeriod ? ` · Dự báo cuối kỳ: ~${formatCompactMillions(projRev)}` : ''}`,
    `Giá trị TB/đơn (AOV): ${formatCompactMillions(curAov)} (${curAov.toLocaleString('vi-VN')}đ) vs kỳ trước ${formatCompactMillions(prevAov)} (${formatGrowthPct(curAov, prevAov)})${curRev > 0 && prevRev > 0 && curAov > prevAov ? ' -> Doanh thu tăng nhanh hơn sản lượng Done nhờ AOV cải thiện.' : ''}`,
  ];

  if (bookingSum) {
    const pickupRate = bookingSum.totalCalls > 0 ? ((bookingSum.totalPickups / bookingSum.totalCalls) * 100).toFixed(1) : '0.0';
    lines.push(
      `Hiệu suất Đặt lịch (theo date_created): Booking tạo mới ${bookingSum.totalBookings}${prevBookingSum ? ` (kỳ trước ${prevBookingSum.totalBookings}, ${formatGrowthPct(bookingSum.totalBookings, prevBookingSum.totalBookings)})` : ''} · Cuộc gọi ${bookingSum.totalCalls} · Pickup ${bookingSum.totalPickups} (${pickupRate}%) · Đã Done ${bookingSum.doneBookings} · Missed ${bookingSum.missedBookings} · Tỷ lệ Book->Done ${bookingSum.conversionRate}%`
    );
  }

  if (doneSum) {
    lines.push(
      `Chi tiết Done: Khách Lẻ ${doneSum.totalSingleDone ?? curDone} · Combo Live ${doneSum.totalComboLiveDone ?? 0} · Khách Mới ${doneSum.totalNewCustomerDone ?? 0} (${doneSum.avgNewCustomerRate ?? 0}%) · Combo bán mới ${doneSum.totalComboSold ?? 0} (Chuyển đổi Single->Combo ${doneSum.singleToComboRate ?? 0}%) · Tổng thưởng Done ${Math.round(doneSum.totalDoneBonus || 0).toLocaleString('vi-VN')}đ`
    );
  }

  if (mergedStaff.length > 0) {
    lines.push('Xếp hạng nhân sự Booking (theo năng suất Done & Doanh thu Net):');
    lines.push('| Nhân sự | Done | Doanh thu Net | AOV/đơn | % Done | % Doanh thu | Booking tạo | Calls/Pickup | Missed |');
    lines.push('| --- | --- | --- | --- | --- | --- | --- | --- | --- |');
    for (const s of mergedStaff.slice(0, 15)) {
      const aov = s.doneCount > 0 ? Math.round(s.netRevenue / s.doneCount) : 0;
      const donePct = totalTeamDone > 0 ? ((s.doneCount / totalTeamDone) * 100).toFixed(1) : '0.0';
      const revPct = totalTeamRev > 0 ? ((s.netRevenue / totalTeamRev) * 100).toFixed(1) : '0.0';
      lines.push(
        `| ${s.displayName} | ${s.doneCount} | ${formatCompactMillions(s.netRevenue)} | ${formatCompactMillions(aov)} | ${donePct}% | ${revPct}% | ${s.totalCreatedBookings} | ${s.callCount}/${s.pickupCount} | ${s.missedCount} |`
      );
    }
    lines.push(
      `Phân tích tập trung & coaching: Top 2 (${top2.map((t) => t.displayName).join(' & ')}) đóng góp ${top2DoneShare}% tổng Done và ${top2RevShare}% tổng Doanh thu Net.`
    );
    if (highAovOutlier) {
      lines.push(
        `- Nổi bật giá trị đơn (AOV >= 5 đơn): ${highAovOutlier.displayName} đạt ${formatCompactMillions(highAovOutlier.aov)}/đơn (${highAovOutlier.doneCount} Done -> ${formatCompactMillions(highAovOutlier.netRevenue)}).`
      );
    }
    if (zeroOutputStaff.length > 0) {
      lines.push(
        `- Nhân sự 0 Done trong kỳ (${zeroOutputStaff.map((s) => s.displayName).join(', ')}): cần kiểm tra lịch làm việc, ca trực hoặc phân bổ lead.`
      );
    }
  }

  lines.push(`Nguồn dữ liệu: BK Leaderboard (${window.periodLabel}, ${window.dateFrom} -> ${window.dateTo})`);
  lines.push('</LIVE_BK_REPORT_CONTEXT>');
  return lines.join('\n');
}

export async function runAutoDiagnosticBkTools(params: {
  fastify?: FastifyInstance;
  context?: AiChatContext;
  message: string;
  depsOverride?: Partial<BkLeaderboardDeps>;
}): Promise<AiExecutedToolResult[]> {
  const { fastify, context, message, depsOverride } = params;
  if (!shouldLoadBkReportContext(context, message)) return [];
  const wantsReport =
    /đánh giá|báo cáo|phân tích|tình hình|xếp hạng|kpi|done|doanh thu|telesale|booker|coaching|\/bk-report|\/bk-coaching/i.test(
      message
    );
  if (!wantsReport) return [];

  const window = resolveBkReportWindow(context);

  try {
    if (fastify?.prisma?.legacy || depsOverride) {
      const deps: BkLeaderboardDeps = {
        getBookingLeaderboard: depsOverride?.getBookingLeaderboard || BkLeaderboardService.getBookingLeaderboard,
        getDoneLeaderboard: depsOverride?.getDoneLeaderboard || BkLeaderboardService.getDoneLeaderboard,
        getRevenueLeaderboard: depsOverride?.getRevenueLeaderboard || BkLeaderboardService.getRevenueLeaderboard,
      };
      const bundle = await fetchBkLeaderboardBundle(fastify as FastifyInstance, window, deps);
      const totalDone = bundle.revenue?.summary.completedOrdersCount ?? bundle.done?.summary.totalDone ?? 0;
      const totalRev = bundle.revenue?.summary.totalRevenue ?? 0;
      const totalBookings = bundle.booking?.summary.totalBookings ?? 0;
      const staffCount = Math.max(
        bundle.done?.leaderboard.length || 0,
        bundle.revenue?.leaderboard.length || 0,
        bundle.booking?.leaderboard.length || 0
      );

      return [
        {
          id: `tool-bk-snapshot-${Date.now()}`,
          toolName: 'BK_REPORT_SNAPSHOT',
          label: 'Đọc dữ liệu Live Báo cáo BK',
          status: 'SUCCESS',
          summary: `${window.periodLabel}: ${totalDone} Done · Doanh thu Net ${formatCompactMillions(totalRev)} · ${totalBookings} Booking tạo mới · ${staffCount} nhân sự.`,
          details: {
            periodLabel: window.periodLabel,
            dateFrom: window.dateFrom,
            dateTo: window.dateTo,
            totalDone,
            totalRevenue: totalRev,
            totalBookings,
            staffCount,
          },
        },
      ];
    }

    const ws = context?.workspaceSnapshot as Record<string, unknown> | undefined;
    const screen = context?.screenSnapshot;
    if (ws || (screen && (screen.kpis.length > 0 || screen.tables.length > 0))) {
      return [
        {
          id: `tool-bk-screen-${Date.now()}`,
          toolName: 'BK_REPORT_SNAPSHOT',
          label: 'Đọc dữ liệu Live Báo cáo BK',
          status: 'SUCCESS',
          summary: `Đã đồng bộ ngữ cảnh màn hình ${window.periodLabel} (${screen?.kpis?.length || 0} chỉ số KPI, ${screen?.tables?.length || 0} bảng xếp hạng).`,
        },
      ];
    }
  } catch {
    // non-blocking diagnostic enrichment
  }

  return [];
}
