'use client';

import React from 'react';
import { Tooltip } from 'antd';
import type { Cskh24hIssueBreakdownItem, Cskh24hMonthlyRow } from '@mos-lab/shared';
import { DataSection, StatusTag } from '~/components/ui';

interface Cskh24hChartsProps {
  monthly: Cskh24hMonthlyRow[];
  issueBreakdown: Cskh24hIssueBreakdownItem[];
  loading: boolean;
}

export function Cskh24hCharts({ monthly, issueBreakdown, loading }: Cskh24hChartsProps) {
  const maxVisits = Math.max(...monthly.map((m) => m.totalVisits), 1);
  const maxTeamCalls = Math.max(
    ...monthly.map((m) =>
      Math.max(m.teams.TELESALES.calledWithin72h, m.teams.CSKH.calledWithin72h, m.teams.OTHER.calledWithin72h)
    ),
    1
  );

  const chartHeight = 176;
  const chartTop = 12;
  const chartInnerH = chartHeight - chartTop - 24;

  const scaleH = (val: number, maxVal: number) => {
    if (val <= 0 || maxVal <= 0) return 0;
    return Math.max(3, Math.round((val / maxVal) * chartInnerH));
  };

  return (
    <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
      <DataSection
        title={
          <div>
            <div>Xu hướng gọi CSKH & Bốc máy theo tháng</div>
            <div className="text-xs font-normal text-slate-500 dark:text-slate-400">
              So sánh tổng lượt làm mi, gọi đúng hạn D+1, gọi mở rộng D+2..3 và lượt bốc máy
            </div>
          </div>
        }
        state={loading ? 'loading' : monthly.length === 0 ? 'empty' : undefined}
        stateMinHeight={220}
      >
        <div className="mb-3 flex flex-wrap items-center gap-4 text-xs text-slate-600 dark:text-slate-300">
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-2.5 w-2.5 rounded-sm bg-slate-300 dark:bg-slate-600" />
            Tổng lượt làm mi
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-2.5 w-2.5 rounded-sm bg-sky-500" />
            Gọi đúng hạn 24h (D+1)
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-2.5 w-2.5 rounded-sm bg-amber-400" />
            Gọi mở rộng (D+2..3)
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-2.5 w-2.5 rounded-sm bg-emerald-500" />
            Khách bốc máy
          </span>
        </div>

        <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
          {monthly.map((m) => {
            const hTotal = scaleH(m.totalVisits, maxVisits);
            const hD1 = scaleH(m.calledD1, maxVisits);
            const hD23 = scaleH(m.calledD2ToD3, maxVisits);
            const hAns = scaleH(m.answeredWithin72h, maxVisits);

            const tooltipContent = (
              <div className="space-y-1 text-xs">
                <div className="font-semibold">Tháng {m.monthLabel}</div>
                <div>Làm mi hoàn thành: {m.totalVisits.toLocaleString('vi-VN')}</div>
                <div>
                  Gọi D+1 (24h): {m.calledD1} ({m.calledD1Rate}%)
                </div>
                <div>Gọi D+2..3: {m.calledD2ToD3}</div>
                <div>
                  Tổng gọi ≤72h: {m.calledWithin72h} ({m.calledWithin72hRate}%)
                </div>
                <div>
                  Bốc máy: {m.answeredWithin72h} ({m.answerRateOfCalled}% trên gọi)
                </div>
                <div>
                  Book lại ngày gọi: {m.rebookedSameDayAsCall} ({m.rebookRateOfAnswered}% bốc máy)
                </div>
                <div>
                  Vấn đề: {m.issuesTotal} ({m.issueRateOfTotal}%)
                </div>
              </div>
            );

            return (
              <Tooltip key={m.month} title={tooltipContent}>
                <div className="flex flex-col items-center rounded-lg border border-slate-200/80 bg-slate-50/70 p-2 dark:border-slate-800 dark:bg-slate-900/40">
                  <svg viewBox={`0 0 84 ${chartHeight}`} className="h-44 w-full">
                    <rect
                      x={8}
                      y={chartTop + chartInnerH - hTotal}
                      width={20}
                      height={hTotal}
                      rx={3}
                      className="fill-slate-300 dark:fill-slate-600"
                    />
                    <rect
                      x={32}
                      y={chartTop + chartInnerH - hD1 - hD23}
                      width={20}
                      height={hD23}
                      rx={2}
                      className="fill-amber-400 dark:fill-amber-500"
                    />
                    <rect
                      x={32}
                      y={chartTop + chartInnerH - hD1}
                      width={20}
                      height={hD1}
                      rx={2}
                      className="fill-sky-500 dark:fill-sky-400"
                    />
                    <rect
                      x={56}
                      y={chartTop + chartInnerH - hAns}
                      width={20}
                      height={hAns}
                      rx={3}
                      className="fill-emerald-500 dark:fill-emerald-400"
                    />
                    <text
                      x={42}
                      y={chartHeight - 6}
                      textAnchor="middle"
                      className="fill-slate-600 text-[11px] font-semibold dark:fill-slate-300"
                    >
                      {m.monthLabel}
                    </text>
                  </svg>
                  <div className="mt-1 flex flex-wrap justify-center gap-1">
                    <StatusTag status="processing" label={`${m.calledWithin72hRate}% gọi`} />
                  </div>
                </div>
              </Tooltip>
            );
          })}
        </div>
      </DataSection>

      <DataSection
        title={
          <div>
            <div>Telesales vs CSKH & Phân nhóm vấn đề</div>
            <div className="text-xs font-normal text-slate-500 dark:text-slate-400">
              Đối chiếu số lượt gọi ≤72h theo đội ngũ và các nhóm vấn đề phát hiện
            </div>
          </div>
        }
        state={loading ? 'loading' : monthly.length === 0 ? 'empty' : undefined}
        stateMinHeight={220}
      >
        <div className="mb-3 flex flex-wrap items-center gap-4 text-xs text-slate-600 dark:text-slate-300">
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-2.5 w-2.5 rounded-sm bg-indigo-500" />
            Telesales (BK_TELESALES / BK)
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-2.5 w-2.5 rounded-sm bg-teal-500" />
            Nhóm CSKH (BK_CS / BK_CONTROL)
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-2.5 w-2.5 rounded-sm bg-slate-400" />
            Khác / Admin
          </span>
        </div>

        <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
          {monthly.map((m) => {
            const hTele = scaleH(m.teams.TELESALES.calledWithin72h, maxTeamCalls);
            const hCs = scaleH(m.teams.CSKH.calledWithin72h, maxTeamCalls);
            const hOther = scaleH(m.teams.OTHER.calledWithin72h, maxTeamCalls);

            return (
              <Tooltip
                key={`team-${m.month}`}
                title={
                  <div className="space-y-1 text-xs">
                    <div className="font-semibold">Đội ngũ gọi tháng {m.monthLabel}</div>
                    <div>
                      Telesales: {m.teams.TELESALES.calledWithin72h} (Bốc máy {m.teams.TELESALES.answeredWithin72h})
                    </div>
                    <div>
                      CSKH: {m.teams.CSKH.calledWithin72h} (Bốc máy {m.teams.CSKH.answeredWithin72h})
                    </div>
                    <div>
                      Khác/Admin: {m.teams.OTHER.calledWithin72h} (Bốc máy {m.teams.OTHER.answeredWithin72h})
                    </div>
                  </div>
                }
              >
                <div className="flex flex-col items-center rounded-lg border border-slate-200/80 bg-slate-50/70 p-2 dark:border-slate-800 dark:bg-slate-900/40">
                  <svg viewBox="0 0 84 148" className="h-36 w-full">
                    <rect
                      x={8}
                      y={10 + 114 - Math.round((hTele / chartInnerH) * 114)}
                      width={20}
                      height={Math.round((hTele / chartInnerH) * 114)}
                      rx={3}
                      className="fill-indigo-500 dark:fill-indigo-400"
                    />
                    <rect
                      x={32}
                      y={10 + 114 - Math.round((hCs / chartInnerH) * 114)}
                      width={20}
                      height={Math.round((hCs / chartInnerH) * 114)}
                      rx={3}
                      className="fill-teal-500 dark:fill-teal-400"
                    />
                    <rect
                      x={56}
                      y={10 + 114 - Math.round((hOther / chartInnerH) * 114)}
                      width={20}
                      height={Math.round((hOther / chartInnerH) * 114)}
                      rx={3}
                      className="fill-slate-400 dark:fill-slate-500"
                    />
                    <text
                      x={42}
                      y={142}
                      textAnchor="middle"
                      className="fill-slate-600 text-[11px] font-semibold dark:fill-slate-300"
                    >
                      {m.monthLabel}
                    </text>
                  </svg>
                  <div className="mt-1 text-[11px] font-medium text-slate-600 dark:text-slate-300 tabular-nums">
                    {m.teams.TELESALES.calledWithin72h} / {m.teams.CSKH.calledWithin72h}
                  </div>
                </div>
              </Tooltip>
            );
          })}
        </div>

        <div className="mt-4 border-t border-slate-200 pt-3 dark:border-slate-800">
          <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
            Cơ cấu vấn đề phát hiện (đã loại trừ ticket tốc độ nội bộ)
          </div>
          {issueBreakdown.length === 0 ? (
            <div className="text-xs text-slate-500 dark:text-slate-400">
              Không có vấn đề ghi nhận trong giai đoạn lọc.
            </div>
          ) : (
            <div className="flex flex-wrap gap-2">
              {issueBreakdown.map((item) => (
                <StatusTag
                  key={item.category}
                  status={item.category === 'WARRANTY_TICKET' ? 'error' : 'warning'}
                  label={`${item.label}: ${item.count.toLocaleString('vi-VN')} (${item.sharePercent}%)`}
                />
              ))}
            </div>
          )}
        </div>
      </DataSection>
    </div>
  );
}
