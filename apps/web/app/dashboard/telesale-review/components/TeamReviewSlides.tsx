'use client';

import type { BkReviewAiAnalysis, BkReviewPeriodType, BkReviewTeamMetrics } from '@mos-lab/shared';
import { AlertTriangle, CheckCircle2, HeartHandshake, PhoneCall, Target } from 'lucide-react';
import { StatusTag } from '../../../../components/ui';

interface TeamReviewSlidesProps {
  periodType: BkReviewPeriodType;
  periodStart: string;
  cutoffDate: string;
  month: string;
  teamMetrics: BkReviewTeamMetrics;
  teamAnalysis: BkReviewAiAnalysis | null;
  hideFooter?: boolean;
}

function formatDateRangeLabel(periodStart: string, cutoffDate: string): string {
  const fmt = (ymd: string) => {
    const [y, m, d] = ymd.split('-');
    return `${d}.${m}.${y}`;
  };
  return `${fmt(periodStart)} – ${fmt(cutoffDate)}`;
}

function formatShortDm(ymd: string): string {
  const [, m, d] = ymd.split('-');
  return `${d}/${m}`;
}

export function TeamReviewSlides({
  periodType,
  periodStart,
  cutoffDate,
  month,
  teamMetrics: m,
  teamAnalysis,
  hideFooter = false,
}: TeamReviewSlidesProps) {
  const doneBarPct = m.kpiDoneTarget > 0 ? Math.min(100, (m.doneActual / m.kpiDoneTarget) * 100) : 0;
  const projectedBarPct =
    m.kpiDoneTarget > 0 ? Math.min(100 - doneBarPct, (m.projectedIncomingContribution / m.kpiDoneTarget) * 100) : 0;
  const periodLabel = periodType === 'DAILY' ? 'NGÀY' : periodType === 'WEEKLY' ? 'TUẦN' : 'THÁNG';
  const monthNum = month.split('-')[1] || '';

  const dailyActions = teamAnalysis?.teamDailyActions?.length
    ? teamAnalysis.teamDailyActions
    : [
        {
          code: '01',
          title: 'BẢO VỆ INCOMING',
          detail: `Kiểm tra lịch đến hạn, xác nhận có người chăm sóc${
            m.inactiveStaffIncomingCount > 0 ? `; lưu ý ${m.inactiveStaffIncomingCount} lịch gắn tài khoản đã nghỉ` : ''
          }.`,
        },
        {
          code: '02',
          title: 'TẠO BOOKING MỚI',
          detail: `Cập nhật lịch mới có ngày hẹn trong T${monthNum}; tránh đếm lại lịch đã có trong Incoming.`,
        },
        {
          code: '03',
          title: 'CHỐT DONE & HAPPY CALL',
          detail: `Theo dõi khách đến dịch vụ, xử lý Missed và duy trì tối thiểu ${m.dailyHappyCallMinPerStaff} Happy Call/NV/ngày công.`,
        },
      ];

  return (
    <div className="space-y-6">
      {/* SLIDE 01: TEAM | ĐÃ ĐẠT GÌ? */}
      <section className="wings-review-slide">
        <div className="wings-slide-header flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="wings-slide-kicker">WINGS / BOOKING REVIEW</div>
            <h2 className="text-xl sm:text-2xl font-extrabold tracking-tight text-white m-0">TEAM | ĐÃ ĐẠT GÌ?</h2>
          </div>
          <div className="text-right">
            <div className="wings-slide-meta">
              {formatDateRangeLabel(periodStart, cutoffDate)} • CHỐT SỐ LIỆU {formatShortDm(cutoffDate)}
            </div>
            <div className="wings-slide-tag">01 / KẾT QUẢ ({periodLabel})</div>
          </div>
        </div>

        <div className="p-5 sm:p-6 space-y-4">
          {/* 4 Top KPI Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
            <div className="wings-card p-4">
              <div className="wings-card-label">KPI TEAM</div>
              <div className="text-2xl sm:text-3xl font-extrabold tabular-nums wings-num-gold mt-1">
                {m.kpiDoneTarget.toLocaleString('vi-VN')} Done
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400 mt-1 tabular-nums">
                Mục tiêu T{monthNum} (Tổng cá nhân: {m.sumStaffDoneTarget.toLocaleString('vi-VN')})
              </div>
            </div>

            <div className="wings-card p-4">
              <div className="wings-card-label">DONE ĐÃ ĐẠT</div>
              <div className="text-2xl sm:text-3xl font-extrabold tabular-nums wings-num-green mt-1">
                {m.doneActual.toLocaleString('vi-VN')}
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400 mt-1 tabular-nums">{m.donePct}% KPI Team</div>
            </div>

            <div className="wings-card p-4">
              <div className="wings-card-label">LỊCH ĐANG CHỜ</div>
              <div className="text-2xl sm:text-3xl font-extrabold tabular-nums wings-num-ink mt-1">
                {m.incomingCount.toLocaleString('vi-VN')}
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400 mt-1">Incoming đến hết T{monthNum}</div>
            </div>

            <div className="wings-card p-4">
              <div className="wings-card-label">DONE DỰ PHÓNG</div>
              <div className="text-2xl sm:text-3xl font-extrabold tabular-nums wings-num-gold mt-1">
                {m.projectedDone.toLocaleString('vi-VN')}
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400 mt-1 tabular-nums">
                {m.doneActual} + {m.incomingCount} × {m.showRatePct}%
              </div>
            </div>
          </div>

          {/* Progress Bar */}
          <div className="wings-card p-4 space-y-2.5">
            <div className="text-xs font-bold uppercase tracking-wide wings-num-ink">HIỆN TẠI TEAM ĐANG Ở ĐÂU?</div>
            <svg
              viewBox="0 0 100 3"
              preserveAspectRatio="none"
              className="w-full h-3 rounded-full overflow-hidden block"
              aria-label="Tiến độ KPI Team"
            >
              <rect x="0" y="0" width="100" height="3" className="wings-bar-track" />
              <rect x="0" y="0" width={doneBarPct} height="3" className="wings-bar-done" />
              <rect x={doneBarPct} y="0" width={projectedBarPct} height="3" className="wings-bar-projected" />
            </svg>
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-semibold tabular-nums">
              <span className="wings-num-green">Đã đạt {m.doneActual}</span>
              <span className="wings-num-gold">Nguồn lịch dự kiến +{m.projectedIncomingContribution}</span>
              <span className="wings-num-red">Còn thiếu dự phóng {m.doneRemainingProjected} Done</span>
            </div>
          </div>

          {/* 3 Execution Cards (Call + Booking + Happy Call) */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
            <div className="wings-card p-4 space-y-2">
              <div className="flex items-center justify-between">
                <span className="wings-card-label">HÀNH ĐỘNG: CALL</span>
                <PhoneCall className="w-4 h-4 text-emerald-500" />
              </div>
              <div className="text-2xl font-extrabold tabular-nums">
                <span className={m.callCompliancePct >= 100 ? 'wings-num-green' : 'wings-num-red'}>
                  {m.totalCalls.toLocaleString('vi-VN')}
                </span>{' '}
                <span className="text-slate-400 font-bold text-lg">/ {m.requiredCalls.toLocaleString('vi-VN')}</span>
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                Call thực tế / Call yêu cầu ({m.activeStaffCount} NV active)
              </div>
              <div>
                <StatusTag
                  status={m.callCompliancePct >= 100 ? 'success' : 'warning'}
                  label={`${m.callCompliancePct}% ĐỊNH MỨC`}
                />
              </div>
            </div>

            <div className="wings-card p-4 space-y-2">
              <div className="flex items-center justify-between">
                <span className="wings-card-label">KẾT QUẢ TẠO LỊCH</span>
                <Target className="w-4 h-4 text-amber-500" />
              </div>
              <div className="text-2xl font-extrabold tabular-nums wings-num-ink">
                {m.totalBookings.toLocaleString('vi-VN')} Booking
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                {m.totalPickups.toLocaleString('vi-VN')} Pickup ({m.pickupRatePct}%) • {m.bookingPer100Pickup} Booking /
                100 Pickup
              </div>
              <div>
                <StatusTag
                  status={m.bookingPer100Pickup >= 15 ? 'success' : 'error'}
                  label={m.bookingPer100Pickup >= 15 ? 'CHUYỂN ĐỔI ĐẠT CHUẨN' : 'CẦN TĂNG CHUYỂN ĐỔI'}
                />
              </div>
            </div>

            <div className="wings-card p-4 space-y-2">
              <div className="flex items-center justify-between">
                <span className="wings-card-label">HAPPY CALL (OMICALL AI)</span>
                <HeartHandshake className="w-4 h-4 text-amber-500" />
              </div>
              <div className="text-2xl font-extrabold tabular-nums">
                <span className={m.happyCallCompliancePct >= 100 ? 'wings-num-green' : 'wings-num-gold'}>
                  {m.totalHappyCalls.toLocaleString('vi-VN')}
                </span>{' '}
                <span className="text-slate-400 font-bold text-lg">
                  / {m.requiredHappyCalls.toLocaleString('vi-VN')}
                </span>
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                Chiếm {m.happyCallRateOfPickupPct}% trên tổng Pickup • Chuẩn {m.dailyHappyCallMinPerStaff}/NV/ngày công
              </div>
              <div>
                <StatusTag
                  status={
                    m.happyCallCompliancePct >= 100 ? 'success' : m.happyCallCompliancePct >= 75 ? 'warning' : 'error'
                  }
                  label={`${m.happyCallCompliancePct}% ĐỊNH MỨC HAPPY CALL`}
                />
              </div>
            </div>
          </div>
        </div>

        {!hideFooter && (
          <div className="wings-slide-footer px-6 py-2.5 flex flex-wrap items-center justify-between gap-2 tabular-nums">
            <span>
              CHUẨN REVIEW: CALL ≥ {m.dailyCallMinPerStaff}/ngày công • HAPPY CALL ≥ {m.dailyHappyCallMinPerStaff}/ngày
              công • MISSED {m.missedRatePct}% • KẾ HOẠCH {m.plannedWorkDays} NGÀY CÔNG
            </span>
            <span className="font-bold">01 / KẾT QUẢ</span>
          </div>
        )}
      </section>

      {/* SLIDE 02: TEAM | TỪ NAY MỖI NGÀY CẦN LÀM GÌ? */}
      <section className="wings-review-slide">
        <div className="wings-slide-header flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="wings-slide-kicker">WINGS / BOOKING REVIEW</div>
            <h2 className="text-xl sm:text-2xl font-extrabold tracking-tight text-white m-0">
              TEAM | TỪ NAY MỖI NGÀY CẦN LÀM GÌ?
            </h2>
          </div>
          <div className="text-right">
            <div className="wings-slide-meta">
              {formatDateRangeLabel(periodStart, cutoffDate)} • CHỐT SỐ LIỆU {formatShortDm(cutoffDate)}
            </div>
            <div className="wings-slide-tag">02 / KẾ HOẠCH</div>
          </div>
        </div>

        <div className="p-5 sm:p-6 space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
            <div className="wings-card p-4">
              <div className="wings-card-label">DONE CÒN THIẾU</div>
              <div className="text-2xl sm:text-3xl font-extrabold tabular-nums wings-num-red mt-1">
                {m.doneRemainingActual.toLocaleString('vi-VN')} Done
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400 mt-1 tabular-nums">
                KPI Team {m.kpiDoneTarget} – đã đạt {m.doneActual}
              </div>
            </div>

            <div className="wings-card p-4">
              <div className="wings-card-label">BOOKING CẦN BỔ SUNG</div>
              <div className="text-2xl sm:text-3xl font-extrabold tabular-nums wings-num-gold mt-1">
                {m.bookingsNeeded.toLocaleString('vi-VN')} LỊCH
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400 mt-1 tabular-nums">
                Sau khi tính {m.incomingCount} Incoming × {m.showRatePct}%
              </div>
            </div>

            <div className="wings-card p-4">
              <div className="wings-card-label">INCOMING CẦN GIỮ</div>
              <div className="text-2xl sm:text-3xl font-extrabold tabular-nums wings-num-green mt-1">
                {m.incomingCount.toLocaleString('vi-VN')} LỊCH
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                Lịch khách lẻ đã có đến hết T{monthNum}
              </div>
            </div>
          </div>

          {/* Daily Action Plan */}
          <div className="wings-card p-4 space-y-3">
            <div>
              <div className="text-sm font-extrabold uppercase tracking-wide wings-num-ink">
                KẾ HOẠCH HÀNH ĐỘNG MỖI NGÀY
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400">
                Các số/ngày là tốc độ cần duy trì; không phải KPI mới được ban hành
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-1">
              <div className="rounded-lg border border-slate-200 dark:border-slate-700 p-3">
                <div className="wings-card-label">CALL TỐI THIỂU</div>
                <div className="text-lg font-extrabold wings-num-green tabular-nums mt-1">
                  {m.dailyCallMinPerStaff} / NV / NGÀY CÔNG
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400 mt-1 tabular-nums">
                  Cả {m.activeStaffCount} NV: ít nhất {m.dailyCallMinTeam} Call/ngày
                </div>
              </div>

              <div className="rounded-lg border border-slate-200 dark:border-slate-700 p-3">
                <div className="wings-card-label">HAPPY CALL TỐI THIỂU</div>
                <div className="text-lg font-extrabold wings-num-green tabular-nums mt-1">
                  {m.dailyHappyCallMinPerStaff} / NV / NGÀY CÔNG
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400 mt-1 tabular-nums">
                  Cả {m.activeStaffCount} NV: tối thiểu {m.dailyHappyCallMinTeam} Happy Call/ngày
                </div>
              </div>

              <div className="rounded-lg border border-slate-200 dark:border-slate-700 p-3">
                <div className="wings-card-label">BOOKING TẠO THÊM</div>
                <div className="text-lg font-extrabold wings-num-gold tabular-nums mt-1">
                  {m.dailyBookingNeededCalendar} LỊCH / NGÀY LỊCH
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400 mt-1 tabular-nums">
                  {m.bookingsNeeded} lịch / {m.calendarDaysRemaining} ngày lịch còn lại
                </div>
              </div>

              <div className="rounded-lg border border-slate-200 dark:border-slate-700 p-3">
                <div className="wings-card-label">DONE PHẢI ĐẠT</div>
                <div className="text-lg font-extrabold wings-num-red tabular-nums mt-1">
                  {m.dailyDoneNeededCalendar} DONE / NGÀY LỊCH
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400 mt-1 tabular-nums">
                  {m.doneRemainingActual} Done / {m.calendarDaysRemaining} ngày lịch còn lại
                </div>
              </div>
            </div>
          </div>

          {/* 3 Daily Priorities */}
          <div className="space-y-2">
            <div className="text-sm font-extrabold uppercase tracking-wide wings-num-ink">
              3 VIỆC PHẢI THEO DÕI HẰNG NGÀY
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {dailyActions.map((act) => (
                <div key={act.code} className="wings-card p-3.5 space-y-1">
                  <div className="text-xs font-extrabold uppercase tracking-wide wings-num-ink">
                    {act.code} / {act.title}
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300 m-0 leading-relaxed">{act.detail}</p>
                </div>
              ))}
            </div>
          </div>

          {m.inactiveStaffIncomingCount > 0 && (
            <div className="wings-improve-box px-4 py-2.5 flex items-center gap-2 text-xs font-semibold wings-num-red">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>
                Cảnh báo bảo vệ nguồn lịch: đang có {m.inactiveStaffIncomingCount} lịch Incoming gắn tài khoản đã nghỉ
                cần bàn giao người chăm sóc.
              </span>
            </div>
          )}

          <div className="wings-notice-green px-4 py-2.5 flex items-center gap-2 text-xs font-semibold tabular-nums">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>
              LƯU Ý: {m.dailyBookingNeededCalendar} Booking/ngày là nhịp theo {m.calendarDaysRemaining} NGÀY LỊCH; khác
              với nhịp/ngày công ở trang cá nhân.
            </span>
          </div>
        </div>

        {!hideFooter && (
          <div className="wings-slide-footer px-6 py-2.5 flex flex-wrap items-center justify-between gap-2 tabular-nums">
            <span>
              CHUẨN REVIEW: CALL ≥ {m.dailyCallMinPerStaff}/ngày công • HAPPY CALL ≥ {m.dailyHappyCallMinPerStaff}/ngày
              công • MISSED {m.missedRatePct}%
            </span>
            <span className="font-bold">02 / KẾ HOẠCH</span>
          </div>
        )}
      </section>
    </div>
  );
}
