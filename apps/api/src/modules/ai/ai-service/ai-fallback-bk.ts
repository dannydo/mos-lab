import type { AiChatAction, AiChatContext } from '@mos-lab/shared';
import { shouldLoadBkReportContext } from '../bk-report-agent.service.js';
import type { ParsedAiResponse } from './ai-prompt-and-parser.js';

interface ParsedBkStaffRow {
  name: string;
  done: number;
  revenueVnd: number;
  aovVnd: number;
  doneSharePct?: string;
  revSharePct?: string;
}

interface ParsedBkData {
  periodLabel: string;
  totalDone?: number;
  prevDone?: number;
  doneGrowth?: string;
  projDone?: string;
  totalRevenueVnd?: number;
  prevRevenueVnd?: number;
  revGrowth?: string;
  projRevenueText?: string;
  totalBookings?: number;
  conversionRate?: number;
  staff: ParsedBkStaffRow[];
  sourceLabel: string;
}

function parseCompactMoneyToVnd(raw: string): number {
  const cleaned = raw.trim().replace(/\s+/g, '');
  const mMatch = cleaned.match(/^([\d.,]+)\s*M$/i);
  if (mMatch) {
    const val = parseFloat(mMatch[1].replace(/,/g, '.'));
    return Number.isFinite(val) ? Math.round(val * 1_000_000) : 0;
  }
  const kMatch = cleaned.match(/^([\d.,]+)\s*K$/i);
  if (kMatch) {
    const val = parseFloat(kMatch[1].replace(/,/g, '.'));
    return Number.isFinite(val) ? Math.round(val * 1_000) : 0;
  }
  const digits = cleaned.replace(/[^\d]/g, '');
  return digits ? Number(digits) : 0;
}

function formatM(vnd: number): string {
  if (!vnd) return '0';
  if (Math.abs(vnd) >= 1_000_000) return `${(vnd / 1_000_000).toFixed(2)}M`;
  if (Math.abs(vnd) >= 1_000) return `${Math.round(vnd / 1_000)}K`;
  return `${Math.round(vnd)}đ`;
}

function pctGrowth(cur?: number, prev?: number): string | undefined {
  if (cur === undefined || prev === undefined || prev <= 0) return undefined;
  const pct = ((cur - prev) / prev) * 100;
  return `${pct >= 0 ? '+' : ''}${pct.toFixed(1)}%`;
}

function extractFromLiveBkText(text: string, periodLabel: string): ParsedBkData | null {
  if (!text) return null;
  const doneMatch = text.match(/Tổng Done:\s*(\d+)\s*\(Kỳ trước:\s*(\d+),\s*Tăng trưởng:\s*([^)]+)\)(?:[^~\n]*~(\d+))?/);
  const revMatch = text.match(
    /Doanh thu Net:\s*([^\s(]+)\s*\([^)]+\)\s*\(Kỳ trước:\s*([^,]+),\s*Tăng trưởng:\s*([^)]+)\)(?:[^~\n]*~([^\s\n]+))?/
  );
  const bookingMatch = text.match(/Booking tạo mới\s*(\d+)[^\n]*Tỷ lệ Book->Done\s*([\d.]+)%/);

  const staff: ParsedBkStaffRow[] = [];
  for (const line of text.split('\n')) {
    if (!line.startsWith('|') || line.includes('---') || line.includes('Nhân sự')) continue;
    const cols = line
      .split('|')
      .map((c) => c.trim())
      .filter(Boolean);
    if (cols.length >= 3) {
      const done = Number(cols[1].replace(/[^\d]/g, '')) || 0;
      const revenueVnd = parseCompactMoneyToVnd(cols[2]);
      const aovVnd = cols[3] ? parseCompactMoneyToVnd(cols[3]) : done > 0 ? Math.round(revenueVnd / done) : 0;
      staff.push({
        name: cols[0],
        done,
        revenueVnd,
        aovVnd,
        doneSharePct: cols[4],
        revSharePct: cols[5],
      });
    }
  }

  if (!doneMatch && !revMatch && staff.length === 0) return null;

  return {
    periodLabel,
    totalDone: doneMatch ? Number(doneMatch[1]) : undefined,
    prevDone: doneMatch ? Number(doneMatch[2]) : undefined,
    doneGrowth: doneMatch?.[3],
    projDone: doneMatch?.[4] ? `~${doneMatch[4]}` : undefined,
    totalRevenueVnd: revMatch ? parseCompactMoneyToVnd(revMatch[1]) : undefined,
    prevRevenueVnd: revMatch ? parseCompactMoneyToVnd(revMatch[2]) : undefined,
    revGrowth: revMatch?.[3],
    projRevenueText: revMatch?.[4] ? `~${revMatch[4]}` : undefined,
    totalBookings: bookingMatch ? Number(bookingMatch[1]) : undefined,
    conversionRate: bookingMatch ? Number(bookingMatch[2]) : undefined,
    staff,
    sourceLabel: `BK Leaderboard Live (${periodLabel})`,
  };
}

function extractFromWorkspaceSnapshot(context?: AiChatContext): ParsedBkData | null {
  const ws = context?.workspaceSnapshot as Record<string, unknown> | undefined;
  if (!ws) return null;
  const summary = (ws.summary || {}) as Record<string, unknown>;
  const prev = (ws.previousSummary || {}) as Record<string, unknown>;
  const forecast = (ws.forecast || {}) as Record<string, unknown>;
  const rawBoard = Array.isArray(ws.leaderboard) ? (ws.leaderboard as Array<Record<string, unknown>>) : [];

  const totalDone =
    typeof summary.completedOrdersCount === 'number'
      ? summary.completedOrdersCount
      : typeof summary.totalDone === 'number'
        ? summary.totalDone
        : typeof summary.doneBookings === 'number'
          ? summary.doneBookings
          : undefined;
  const prevDone =
    typeof prev.completedOrdersCount === 'number'
      ? prev.completedOrdersCount
      : typeof prev.totalDone === 'number'
        ? prev.totalDone
        : typeof prev.doneBookings === 'number'
          ? prev.doneBookings
          : undefined;
  const totalRevenueVnd = typeof summary.totalRevenue === 'number' ? summary.totalRevenue : undefined;
  const prevRevenueVnd = typeof prev.totalRevenue === 'number' ? prev.totalRevenue : undefined;
  const totalBookings = typeof summary.totalBookings === 'number' ? summary.totalBookings : undefined;
  const conversionRate = typeof summary.conversionRate === 'number' ? summary.conversionRate : undefined;

  const staff: ParsedBkStaffRow[] = rawBoard
    .map((item) => {
      const done = Number(item.completedOrdersCount ?? item.doneCount ?? item.doneBookings ?? 0) || 0;
      const revenueVnd = Number(item.totalRevenue ?? 0) || 0;
      return {
        name: String(item.displayName || 'Nhân sự'),
        done,
        revenueVnd,
        aovVnd: done > 0 ? Math.round(revenueVnd / done) : 0,
      };
    })
    .sort((a, b) => b.done - a.done || b.revenueVnd - a.revenueVnd);

  if (totalDone === undefined && totalRevenueVnd === undefined && totalBookings === undefined && staff.length === 0) {
    return null;
  }

  const projDoneNum = Number(forecast.projectedCompletedOrders ?? forecast.projectedDone ?? forecast.projectedDoneBookings ?? 0);
  const projRevNum = Number(forecast.projectedRevenue ?? 0);

  return {
    periodLabel: context?.periodLabel || 'Kỳ hiện tại',
    totalDone,
    prevDone,
    doneGrowth: pctGrowth(totalDone, prevDone),
    projDone: projDoneNum > 0 ? `~${projDoneNum.toLocaleString('vi-VN')}` : undefined,
    totalRevenueVnd,
    prevRevenueVnd,
    revGrowth: pctGrowth(totalRevenueVnd, prevRevenueVnd),
    projRevenueText: projRevNum > 0 ? `~${formatM(projRevNum)}` : undefined,
    totalBookings,
    conversionRate,
    staff,
    sourceLabel: `BK Leaderboard UI (${context?.periodLabel || 'kỳ đang lọc'})`,
  };
}

function buildBkNavigateActions(activeTab?: string): AiChatAction[] {
  const candidates: Array<{ tab: string; label: string }> = [
    { tab: 'booking', label: 'Xem chi tiết tab Booking' },
    { tab: 'done', label: 'Xem chi tiết tab Done' },
    { tab: 'revenue', label: 'Xem chi tiết tab Doanh thu' },
  ];
  return candidates
    .filter((c) => c.tab !== activeTab)
    .slice(0, 3)
    .map((c) => ({
      type: 'BK_NAVIGATE_TAB',
      label: c.label,
      payload: { tab: c.tab },
    }));
}

export function buildBkReportFallback(
  userMessage: string,
  context?: AiChatContext,
  liveBkReportText?: string,
  liveScreenContextText?: string
): ParsedAiResponse | null {
  if (!shouldLoadBkReportContext(context, userMessage)) return null;

  const periodLabel =
    context?.periodLabel ||
    (context?.dateFrom && context?.dateTo ? `${context.dateFrom} -> ${context.dateTo}` : 'Kỳ hiện tại');

  const parsed =
    (liveBkReportText ? extractFromLiveBkText(liveBkReportText, periodLabel) : null) ||
    extractFromWorkspaceSnapshot(context);

  const actions = buildBkNavigateActions(context?.activeTab);

  if (!parsed) {
    if (liveScreenContextText || context?.screenSnapshot) {
      return buildScreenContextFallback(userMessage, context, liveScreenContextText) || null;
    }
    return {
      thinking: `Nhận diện người dùng đang hỏi về Báo cáo BK (${periodLabel}). Cung cấp định hướng kiểm tra theo Booking, Done và Doanh thu Net.`,
      content:
        `Chào ${context?.userName ? `@${context.userName}` : 'anh/chị'}, MAI đang theo dõi **Báo cáo BK** (${periodLabel}). Anh/chị có thể mở trực tiếp các tab Booking, Done hoặc Doanh thu bên dưới để đồng bộ số liệu chi tiết của kỳ đang lọc.`,
      suggestedAction: actions[0] ? { ...actions[0], actions } : null,
      suggestedActions: actions,
    };
  }

  const lines: string[] = [
    `Chào ${context?.userName ? `@${context.userName}` : 'anh/chị'}, dựa trên dữ liệu trực tiếp của **Báo cáo BK (${parsed.periodLabel})**, MAI tổng hợp và đánh giá hiệu suất đội Booking như sau:`,
    `\n### 1. Tổng quan KPI kỳ ${parsed.periodLabel}`,
    `| Chỉ số | Hiện tại | Kỳ trước / Tăng trưởng | Dự báo cuối kỳ |`,
    `| --- | --- | --- | --- |`,
  ];

  if (parsed.totalDone !== undefined) {
    const prevStr =
      parsed.prevDone !== undefined
        ? `${parsed.prevDone.toLocaleString('vi-VN')} (${parsed.doneGrowth || '0%'})`
        : parsed.doneGrowth || '—';
    lines.push(`| **Tổng Done** | **${parsed.totalDone.toLocaleString('vi-VN')}** | ${prevStr} | ${parsed.projDone || '—'} |`);
  }
  if (parsed.totalRevenueVnd !== undefined) {
    const prevRevStr =
      parsed.prevRevenueVnd !== undefined
        ? `${formatM(parsed.prevRevenueVnd)} (${parsed.revGrowth || '0%'})`
        : parsed.revGrowth || '—';
    lines.push(`| **Doanh thu Net** | **${formatM(parsed.totalRevenueVnd)}** | ${prevRevStr} | ${parsed.projRevenueText || '—'} |`);
  }
  if (parsed.totalDone && parsed.totalRevenueVnd) {
    const curAov = Math.round(parsed.totalRevenueVnd / parsed.totalDone);
    const prevAov =
      parsed.prevDone && parsed.prevRevenueVnd && parsed.prevDone > 0
        ? Math.round(parsed.prevRevenueVnd / parsed.prevDone)
        : undefined;
    const aovDelta = pctGrowth(curAov, prevAov);
    lines.push(
      `| **Giá trị TB/đơn (AOV)** | **${formatM(curAov)}** | ${prevAov ? `${formatM(prevAov)} (${aovDelta || '0%'})` : '—'} | — |`
    );
  }
  if (parsed.totalBookings !== undefined) {
    lines.push(
      `| **Booking tạo mới** | **${parsed.totalBookings.toLocaleString('vi-VN')}** | Conversion: ${parsed.conversionRate ?? 0}% | — |`
    );
  }

  if (parsed.staff.length > 0) {
    const totalStaffDone = parsed.staff.reduce((s, r) => s + r.done, 0) || parsed.totalDone || 0;
    lines.push(`\n### 2. Xếp hạng & Đóng góp nhân sự`);
    lines.push(`| Nhân sự | Done | Doanh thu Net | AOV/đơn | Tỷ trọng Done |`);
    lines.push(`| --- | --- | --- | --- | --- |`);
    for (const s of parsed.staff.slice(0, 12)) {
      const share = s.doneSharePct || (totalStaffDone > 0 ? `${((s.done / totalStaffDone) * 100).toFixed(1)}%` : '0.0%');
      lines.push(`| ${s.name} | ${s.done} | ${formatM(s.revenueVnd)} | ${formatM(s.aovVnd)} | ${share} |`);
    }

    lines.push(`\n### 3. Phân tích chuyên sâu & Hành động`);
    if (
      parsed.totalDone &&
      parsed.totalRevenueVnd &&
      parsed.prevDone &&
      parsed.prevRevenueVnd &&
      parsed.totalRevenueVnd / parsed.totalDone > parsed.prevRevenueVnd / parsed.prevDone
    ) {
      lines.push(
        `- **Doanh thu tăng nhanh hơn sản lượng Done**: Doanh thu Net tăng **${parsed.revGrowth}** trong khi Done tăng **${parsed.doneGrowth}**, cho thấy giá trị trung bình mỗi đơn (AOV) đã được nâng lên.`
      );
    }

    const top2 = parsed.staff.slice(0, 2);
    if (top2.length === 2 && totalStaffDone > 0) {
      const top2Share = ((top2.reduce((s, r) => s + r.done, 0) / totalStaffDone) * 100).toFixed(1);
      lines.push(
        `- **Độ tập trung Top 2**: **${top2[0].name}** và **${top2[1].name}** đang gánh **${top2Share}%** tổng lượng Done toàn đội — cần nhân rộng kịch bản chốt lịch của Top 2 cho nhóm còn lại.`
      );
    }

    const highAov = parsed.staff.filter((s) => s.done >= 5).sort((a, b) => b.aovVnd - a.aovVnd)[0];
    if (highAov) {
      lines.push(
        `- **Điểm sáng AOV**: **${highAov.name}** đạt AOV cao nhất nhóm >=5 đơn (**${formatM(highAov.aovVnd)}/đơn**, ${highAov.done} Done -> ${formatM(highAov.revenueVnd)}).`
      );
    }

    const zeroStaff = parsed.staff.filter((s) => s.done === 0);
    if (zeroStaff.length > 0) {
      lines.push(
        `- **Nhân sự cần rà soát**: ${zeroStaff.map((s) => `**${s.name}**`).join(', ')} đang có **0 Done** — cần kiểm tra ca trực, phân bổ lead hoặc hỗ trợ coaching.`
      );
    }
  }

  lines.push(`\n*Nguồn dữ liệu: ${parsed.sourceLabel}*`);

  return {
    thinking: `Phân tích live Báo cáo BK kỳ ${parsed.periodLabel} (${parsed.totalDone ?? '?'} Done, ${parsed.totalRevenueVnd !== undefined ? formatM(parsed.totalRevenueVnd) : '?'} Doanh thu Net, ${parsed.staff.length} nhân sự) để xuất báo cáo điều hành.`,
    content: lines.join('\n'),
    suggestedAction: actions[0] ? { ...actions[0], actions } : null,
    suggestedActions: actions,
  };
}

export function buildScreenContextFallback(
  userMessage: string,
  context?: AiChatContext,
  _liveScreenContextText?: string
): ParsedAiResponse | null {
  const screen = context?.screenSnapshot;
  const hasKpis = Boolean(screen?.kpis?.length);
  const hasTables = Boolean(screen?.tables?.length);
  const hasWorkspace = Boolean(context?.workspaceSnapshot && Object.keys(context.workspaceSnapshot).length > 0);
  if (!hasKpis && !hasTables && !hasWorkspace) return null;

  const lines: string[] = [
    `Chào ${context?.userName ? `@${context.userName}` : 'anh/chị'}, MAI đã đọc trực tiếp dữ liệu trên màn hình **${context?.moduleLabel || screen?.title || 'mOS Workspace'}**${screen?.activeTabLabel ? ` (Tab: **${screen.activeTabLabel}**)` : ''}${context?.periodLabel || screen?.periodLabel ? ` · Kỳ: **${context?.periodLabel || screen?.periodLabel}**` : ''}:`,
  ];

  if (screen?.kpis?.length) {
    lines.push(`\n### Chỉ số hiển thị trên màn hình`);
    lines.push(`| Chỉ số | Giá trị | Ghi chú |`);
    lines.push(`| --- | --- | --- |`);
    for (const kpi of screen.kpis.slice(0, 8)) {
      const note = [kpi.delta, kpi.subtext].filter(Boolean).join(' · ') || '—';
      lines.push(`| ${kpi.label} | **${kpi.value}** | ${note} |`);
    }
  }

  if (screen?.tables?.length) {
    const t = screen.tables[0];
    if (t.headers.length > 0 && t.rows.length > 0) {
      lines.push(`\n### Bảng dữ liệu${t.title ? `: ${t.title}` : ''}`);
      lines.push(`| ${t.headers.join(' | ')} |`);
      lines.push(`| ${t.headers.map(() => '---').join(' | ')} |`);
      for (const row of t.rows.slice(0, 8)) {
        lines.push(`| ${t.headers.map((_, idx) => row[idx] || '—').join(' | ')} |`);
      }
    }
  }

  lines.push(`\n*Yêu cầu đã nhận: "${userMessage}" · Nguồn: Live Screen Context (${context?.pathname || '/dashboard'})*`);

  return {
    thinking: `Trích xuất dữ liệu live từ màn hình ${context?.pathname || '/dashboard'} (${screen?.kpis?.length || 0} KPIs, ${screen?.tables?.length || 0} bảng) để phản hồi trực tiếp theo ngữ cảnh đang mở.`,
    content: lines.join('\n'),
    suggestedAction: null,
  };
}
