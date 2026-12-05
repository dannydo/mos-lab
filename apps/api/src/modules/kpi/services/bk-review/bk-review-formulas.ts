import type {
  BkReviewAiAnalysis,
  BkReviewAiSolutionItem,
  BkReviewMetricHealth,
  BkReviewPeriodType,
  BkReviewStaffMetrics,
  BkReviewTeamMetrics,
  BkStaffTag,
} from '@mos-lab/shared';

export interface PeriodBoundsResult {
  periodType: BkReviewPeriodType;
  month: string;
  monthStart: string;
  monthEnd: string;
  periodStart: string;
  periodEnd: string;
  cutoffDate: string;
  calendarDaysRemaining: number;
  title: string;
}

export function formatIctYmd(date: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).format(date);
}

export function getMonthDaysCount(month: string): number {
  const [yStr, mStr] = month.split('-');
  const y = Number(yStr);
  const m = Number(mStr);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

export function shiftYmd(ymd: string, deltaDays: number): string {
  const [y, m, d] = ymd.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  return dt.toISOString().slice(0, 10);
}

export function resolvePeriodBounds(
  periodType: BkReviewPeriodType,
  anchorDateStr?: string,
  explicitMonth?: string
): PeriodBoundsResult {
  const todayIct = formatIctYmd();
  let cutoffDate = anchorDateStr && /^\d{4}-\d{2}-\d{2}$/.test(anchorDateStr) ? anchorDateStr : todayIct;
  if (!anchorDateStr && explicitMonth && /^\d{4}-\d{2}$/.test(explicitMonth)) {
    const currentMonth = todayIct.slice(0, 7);
    if (explicitMonth === currentMonth) {
      cutoffDate = todayIct;
    } else if (explicitMonth < currentMonth) {
      cutoffDate = `${explicitMonth}-${String(getMonthDaysCount(explicitMonth)).padStart(2, '0')}`;
    } else {
      cutoffDate = `${explicitMonth}-01`;
    }
  }

  const month = explicitMonth && /^\d{4}-\d{2}$/.test(explicitMonth) ? explicitMonth : cutoffDate.slice(0, 7);
  const lastDay = getMonthDaysCount(month);
  const monthStart = `${month}-01`;
  const monthEnd = `${month}-${String(lastDay).padStart(2, '0')}`;

  if (cutoffDate.slice(0, 7) !== month) {
    cutoffDate = month === todayIct.slice(0, 7) ? todayIct : monthEnd;
  }

  let periodStart = monthStart;
  const periodEnd = cutoffDate;

  if (periodType === 'DAILY') {
    periodStart = cutoffDate;
  } else if (periodType === 'WEEKLY') {
    const [y, m, d] = cutoffDate.split('-').map(Number);
    const utcDay = new Date(Date.UTC(y, m - 1, d)).getUTCDay(); // 0=Sun..6=Sat
    const diffToMonday = utcDay === 0 ? 6 : utcDay - 1;
    const monday = shiftYmd(cutoffDate, -diffToMonday);
    periodStart = monday < monthStart ? monthStart : monday;
  }

  const cutoffDayNum = Number(cutoffDate.slice(8, 10));
  const calendarDaysRemaining = Math.max(1, lastDay - cutoffDayNum);

  const [y, m, d] = cutoffDate.split('-');
  const titlePrefix =
    periodType === 'DAILY'
      ? `Review Ngày ${d}/${m}/${y}`
      : periodType === 'WEEKLY'
        ? `Review Tuần (${periodStart.slice(8, 10)}/${periodStart.slice(5, 7)}–${d}/${m})`
        : `Review Tháng ${m}/${y} (Chốt ${d}/${m})`;

  return {
    periodType,
    month,
    monthStart,
    monthEnd,
    periodStart,
    periodEnd,
    cutoffDate,
    calendarDaysRemaining,
    title: titlePrefix,
  };
}

export function computeProjectedDone(doneActual: number, incomingCount: number, missedRatePct = 20): number {
  const showRate = Math.max(0.05, Math.min(1, 1 - missedRatePct / 100));
  return doneActual + Math.round(incomingCount * showRate);
}

export function computeBookingsNeeded(
  doneTarget: number,
  doneActual: number,
  incomingCount: number,
  missedRatePct = 20
): number {
  const showRate = Math.max(0.05, Math.min(1, 1 - missedRatePct / 100));
  const rawProjected = doneActual + incomingCount * showRate;
  const gap = Math.max(0, doneTarget - rawProjected);
  return Math.ceil(gap / showRate);
}

export function round1(val: number): number {
  return Math.round(val * 10) / 10;
}

export function round2(val: number): number {
  return Math.round(val * 100) / 100;
}

export function computeTeamMetrics(input: {
  kpiDoneTarget: number;
  sumStaffDoneTarget: number;
  doneActual: number;
  incomingCount: number;
  inactiveStaffIncomingCount: number;
  missedRatePct: number;
  totalCalls: number;
  totalPickups: number;
  totalBookings: number;
  totalHappyCalls: number;
  activeStaffCount: number;
  plannedWorkDays: number;
  workDaysElapsed: number;
  calendarDaysRemaining: number;
  dailyCallMinPerStaff: number;
  dailyHappyCallMinPerStaff: number;
  periodWorkDaysFactor?: number;
}): BkReviewTeamMetrics {
  const showRatePct = Math.max(5, Math.min(100, 100 - input.missedRatePct));
  const showRate = showRatePct / 100;
  const projectedIncomingContribution = Math.round(input.incomingCount * showRate);
  const projectedDone = input.doneActual + projectedIncomingContribution;
  const doneRemainingActual = Math.max(0, input.kpiDoneTarget - input.doneActual);
  const doneRemainingProjected = Math.max(0, input.kpiDoneTarget - projectedDone);
  const bookingsNeeded = computeBookingsNeeded(
    input.kpiDoneTarget,
    input.doneActual,
    input.incomingCount,
    input.missedRatePct
  );

  const staffDaysFactor = Math.max(1, input.periodWorkDaysFactor ?? Math.max(1, input.workDaysElapsed));
  const requiredCalls = Math.max(1, input.activeStaffCount * input.dailyCallMinPerStaff * staffDaysFactor);
  const requiredHappyCalls = Math.max(1, input.activeStaffCount * input.dailyHappyCallMinPerStaff * staffDaysFactor);

  const calRem = Math.max(1, input.calendarDaysRemaining);
  return {
    kpiDoneTarget: input.kpiDoneTarget,
    sumStaffDoneTarget: input.sumStaffDoneTarget,
    doneActual: input.doneActual,
    donePct: input.kpiDoneTarget > 0 ? round1((input.doneActual / input.kpiDoneTarget) * 100) : 0,
    incomingCount: input.incomingCount,
    inactiveStaffIncomingCount: input.inactiveStaffIncomingCount,
    missedRatePct: input.missedRatePct,
    showRatePct,
    projectedDone,
    projectedIncomingContribution,
    doneRemainingActual,
    doneRemainingProjected,
    bookingsNeeded,
    totalCalls: input.totalCalls,
    requiredCalls,
    callCompliancePct: round1((input.totalCalls / requiredCalls) * 100),
    totalPickups: input.totalPickups,
    pickupRatePct: input.totalCalls > 0 ? round1((input.totalPickups / input.totalCalls) * 100) : 0,
    totalBookings: input.totalBookings,
    bookingPer100Pickup: input.totalPickups > 0 ? Math.round((input.totalBookings / input.totalPickups) * 100) : 0,
    totalHappyCalls: input.totalHappyCalls,
    requiredHappyCalls,
    happyCallCompliancePct: round1((input.totalHappyCalls / requiredHappyCalls) * 100),
    happyCallRateOfPickupPct: input.totalPickups > 0 ? round1((input.totalHappyCalls / input.totalPickups) * 100) : 0,
    activeStaffCount: input.activeStaffCount,
    plannedWorkDays: input.plannedWorkDays,
    workDaysElapsed: input.workDaysElapsed,
    calendarDaysRemaining: calRem,
    dailyCallMinPerStaff: input.dailyCallMinPerStaff,
    dailyCallMinTeam: input.dailyCallMinPerStaff * input.activeStaffCount,
    dailyBookingNeededCalendar: round1(bookingsNeeded / calRem),
    dailyDoneNeededCalendar: round1(doneRemainingActual / calRem),
    dailyHappyCallMinPerStaff: input.dailyHappyCallMinPerStaff,
    dailyHappyCallMinTeam: input.dailyHappyCallMinPerStaff * input.activeStaffCount,
  };
}

function classifyHealth(actual: number, target: number, warnRatio = 0.8): BkReviewMetricHealth {
  if (target <= 0) return 'GOOD';
  if (actual >= target) return 'GOOD';
  if (actual >= target * warnRatio) return 'WARNING';
  return 'CRITICAL';
}

export function computeStaffMetrics(input: {
  crmStaffId: number;
  legacyStaffId: number;
  staffName: string;
  avatarUrl?: string | null;
  staffTag: BkStaffTag;
  onboardingDate?: string | null;
  kpiDoneTarget: number;
  doneActual: number;
  incomingCount: number;
  missedRatePct: number;
  plannedWorkDays: number;
  workDaysElapsed: number;
  workDaysRemaining: number;
  dailyCallTarget: number;
  actualCalls: number;
  actualPickups: number;
  actualBookings: number;
  dailyHappyCallTarget: number;
  actualHappyCalls: number;
  targetPickupRatePct: number;
  targetBookingPer100Pickup: number;
  targetHappyCallRatePct: number;
  periodElapsedDays?: number;
}): BkReviewStaffMetrics {
  const elapsedForRate = Math.max(1, input.periodElapsedDays ?? Math.max(1, input.workDaysElapsed));
  const remWorkDays = Math.max(1, input.workDaysRemaining);
  const projectedDone = computeProjectedDone(input.doneActual, input.incomingCount, input.missedRatePct);
  const bookingsNeeded = computeBookingsNeeded(
    input.kpiDoneTarget,
    input.doneActual,
    input.incomingCount,
    input.missedRatePct
  );
  const doneRemaining = Math.max(0, input.kpiDoneTarget - input.doneActual);

  const requiredCallsSoFar = Math.max(1, input.dailyCallTarget * elapsedForRate);
  const requiredHappyCallsSoFar = Math.max(1, input.dailyHappyCallTarget * elapsedForRate);
  const callCompliancePct = round1((input.actualCalls / requiredCallsSoFar) * 100);
  const happyCallCompliancePct = round1((input.actualHappyCalls / requiredHappyCallsSoFar) * 100);
  const pickupRatePct = input.actualCalls > 0 ? round1((input.actualPickups / input.actualCalls) * 100) : 0;
  const bookingPer100Pickup =
    input.actualPickups > 0 ? Math.round((input.actualBookings / input.actualPickups) * 100) : 0;
  const happyCallRateOfPickupPct =
    input.actualPickups > 0 ? round1((input.actualHappyCalls / input.actualPickups) * 100) : 0;

  return {
    crmStaffId: input.crmStaffId,
    legacyStaffId: input.legacyStaffId,
    staffName: input.staffName,
    avatarUrl: input.avatarUrl || null,
    staffTag: input.staffTag,
    onboardingDate: input.onboardingDate ?? null,
    kpiDoneTarget: input.kpiDoneTarget,
    doneActual: input.doneActual,
    donePct: input.kpiDoneTarget > 0 ? round1((input.doneActual / input.kpiDoneTarget) * 100) : 0,
    incomingCount: input.incomingCount,
    missedRatePct: input.missedRatePct,
    projectedDone,
    bookingsNeeded,
    plannedWorkDays: input.plannedWorkDays,
    workDaysElapsed: input.workDaysElapsed,
    workDaysRemaining: remWorkDays,
    dailyCallTarget: input.dailyCallTarget,
    actualCalls: input.actualCalls,
    requiredCallsSoFar,
    callCompliancePct,
    actualPickups: input.actualPickups,
    pickupRatePct,
    actualBookings: input.actualBookings,
    bookingPerDayActual: round2(input.actualBookings / elapsedForRate),
    bookingPer100Pickup,
    dailyBookingNeededWorkday: round2(bookingsNeeded / remWorkDays),
    dailyDoneNeededWorkday: round2(doneRemaining / remWorkDays),
    dailyHappyCallTarget: input.dailyHappyCallTarget,
    actualHappyCalls: input.actualHappyCalls,
    requiredHappyCallsSoFar,
    happyCallCompliancePct,
    happyCallRateOfPickupPct,
    statusBadges: {
      calls: classifyHealth(callCompliancePct, 100, 0.85),
      conversion: classifyHealth(bookingPer100Pickup, input.targetBookingPer100Pickup, 0.7),
      happyCall: classifyHealth(happyCallCompliancePct, 100, 0.75),
    },
  };
}

export function buildDeterministicTeamAnalysis(team: BkReviewTeamMetrics): BkReviewAiAnalysis {
  const strengths: string[] = [];
  const improvements: string[] = [];

  if (team.callCompliancePct >= 100) {
    strengths.push(
      `Sản lượng Call toàn đội đạt ${team.callCompliancePct}% định mức (${team.totalCalls.toLocaleString('vi-VN')}/${team.requiredCalls.toLocaleString('vi-VN')} cuộc).`
    );
  } else {
    improvements.push(
      `Sản lượng Call mới đạt ${team.callCompliancePct}% định mức (${team.totalCalls}/${team.requiredCalls}); cần giữ tối thiểu ${team.dailyCallMinTeam} Call/ngày.`
    );
  }

  if (team.happyCallCompliancePct >= 100) {
    strengths.push(
      `Happy Call đạt ${team.totalHappyCalls}/${team.requiredHappyCalls} (${team.happyCallCompliancePct}% định mức, chiếm ${team.happyCallRateOfPickupPct}% trên tổng Pickup).`
    );
  } else {
    improvements.push(
      `Happy Call mới đạt ${team.totalHappyCalls}/${team.requiredHappyCalls} (${team.happyCallCompliancePct}% định mức; ${team.happyCallRateOfPickupPct}%/Pickup), cần nâng chất lượng gợi mở vui vẻ và xác nhận giá trị cho khách.`
    );
  }

  if (team.bookingPer100Pickup >= 15) {
    strengths.push(
      `Tỷ lệ chốt lịch tốt: ${team.totalBookings} Booking (${team.bookingPer100Pickup} Booking/100 Pickup).`
    );
  } else {
    improvements.push(
      `Chuyển đổi từ nghe máy sang đặt lịch mới đạt ${team.bookingPer100Pickup} Booking/100 Pickup (${team.totalBookings} Booking/${team.totalPickups} Pickup), còn thiếu ${team.bookingsNeeded} lịch.`
    );
  }

  if (team.inactiveStaffIncomingCount > 0) {
    improvements.push(
      `Đang có ${team.inactiveStaffIncomingCount} lịch Incoming gắn tài khoản đã nghỉ cần bàn giao người chăm sóc để giữ Show Rate ${team.showRatePct}%.`
    );
  }

  const solutions: BkReviewAiSolutionItem[] = [
    {
      rank: 1,
      title: 'Khóa lịch Incoming & bàn giao lịch tài khoản đã nghỉ',
      actionDetail: `Rà soát toàn bộ ${team.incomingCount} lịch Incoming (đặc biệt ${team.inactiveStaffIncomingCount} lịch tài khoản đã nghỉ) để nhắc hẹn trước giờ đến và xác nhận 100%.`,
      whyMatters: `Với Show Rate ${team.showRatePct}%, ${team.incomingCount} lịch Incoming đóng góp +${team.projectedIncomingContribution} Done dự phóng. Nếu mất kiểm soát lịch chờ, số Booking phải tạo thêm (${team.bookingsNeeded} lịch) sẽ tăng vọt.`,
      expectedImpact: `Bảo vệ ${team.projectedIncomingContribution} Done từ nguồn Incoming sẵn có`,
      metricLink: 'Incoming & Show Rate',
    },
    {
      rank: 2,
      title: 'Nâng chuyển đổi Pickup → Booking tại các ca nghe máy',
      actionDetail: `Nghe lại các cuộc Pickup chưa đặt lịch, chuẩn hóa câu chốt ngày/giờ hẹn cụ thể thay vì gọi dàn trải tăng số lượng cuộc gọi.`,
      whyMatters: `Hiện đội đạt ${team.bookingPer100Pickup} Booking/100 Pickup (${team.totalBookings} Booking từ ${team.totalPickups} Pickup). Tăng lên 15 Booking/100 Pickup sẽ giúp đạt nhịp ${team.dailyBookingNeededCalendar} Booking/ngày lịch mà không kiệt sức vì gọi thừa.`,
      expectedImpact: `Đáp ứng nhịp ${team.dailyBookingNeededCalendar} Booking/ngày lịch`,
      metricLink: 'Booking / 100 Pickup',
    },
    {
      rank: 3,
      title: 'Tăng Happy Call chuẩn hóa theo định mức mỗi ngày công',
      actionDetail: `Duy trì tối thiểu ${team.dailyHappyCallMinPerStaff} Happy Call/NV/ngày công bằng cách mở đầu ấm áp, lắng nghe nhu cầu làm mi trước khi chốt lịch.`,
      whyMatters: `Hiện đội mới đạt ${team.totalHappyCalls}/${team.requiredHappyCalls} Happy Call (${team.happyCallRateOfPickupPct}%/Pickup). Happy Call cao kéo trực tiếp Show Rate và giảm tỷ lệ Missed ${team.missedRatePct}%.`,
      expectedImpact: `Kéo Show Rate lên >= ${team.showRatePct}% và tăng độ tin cậy lịch hẹn`,
      metricLink: 'Happy Call',
    },
  ];

  return {
    summary: `Team đã đạt ${team.doneActual}/${team.kpiDoneTarget} Done (${team.donePct}%), dự phóng ${team.projectedDone} Done nhờ ${team.incomingCount} Incoming; cần thêm ${team.bookingsNeeded} Booking (${team.dailyBookingNeededCalendar} lịch/ngày lịch).`,
    strengths: strengths.length > 0 ? strengths : ['Đội đang duy trì nhịp làm việc ổn định và bám sát mục tiêu tháng.'],
    improvements:
      improvements.length > 0
        ? improvements
        : ['Tiếp tục giữ đều nhịp Booking, Happy Call và chăm sóc Incoming hằng ngày.'],
    solutions,
    teamDailyActions: [
      {
        code: '01',
        title: 'BẢO VỆ INCOMING',
        detail: `Kiểm tra ${team.incomingCount} lịch đến hạn, xác nhận và phân bổ người chăm sóc${team.inactiveStaffIncomingCount > 0 ? `; lưu ý ${team.inactiveStaffIncomingCount} lịch gắn tài khoản đã nghỉ` : ''}.`,
      },
      {
        code: '02',
        title: 'TẠO BOOKING MỚI',
        detail: `Duy trì nhịp ${team.dailyBookingNeededCalendar} Booking/ngày lịch và tối thiểu ${team.dailyCallMinPerStaff} Call + ${team.dailyHappyCallMinPerStaff} Happy Call/NV/ngày công.`,
      },
      {
        code: '03',
        title: 'CHỐT DONE & HAPPY CALL',
        detail: `Theo dõi khách đến dịch vụ (nhịp ${team.dailyDoneNeededCalendar} Done/ngày lịch), xử lý Missed và review các cuộc Happy Call đạt chuẩn.`,
      },
    ],
  };
}

export function buildDeterministicStaffAnalysis(m: BkReviewStaffMetrics): BkReviewAiAnalysis {
  const strengths: string[] = [];
  const improvements: string[] = [];

  if (m.callCompliancePct >= 100) {
    strengths.push(
      `Call đạt ${m.callCompliancePct}% định mức (${m.actualCalls} Call, ${m.actualPickups} Pickup, tạo ${m.actualBookings} Booking).`
    );
  } else {
    improvements.push(
      `Sản lượng Call mới đạt ${m.callCompliancePct}% định mức (${m.actualCalls}/${m.requiredCallsSoFar} cuộc).`
    );
  }

  if (m.happyCallCompliancePct >= 100) {
    strengths.push(
      `Happy Call đạt ${m.actualHappyCalls}/${m.requiredHappyCallsSoFar} (${m.happyCallCompliancePct}% định mức, ${m.happyCallRateOfPickupPct}%/Pickup).`
    );
  } else {
    improvements.push(
      `Happy Call mới đạt ${m.actualHappyCalls}/${m.requiredHappyCallsSoFar} (${m.happyCallCompliancePct}% định mức, ${m.happyCallRateOfPickupPct}%/Pickup).`
    );
  }

  if (m.bookingPerDayActual >= m.dailyBookingNeededWorkday) {
    strengths.push(
      `Nhịp tạo lịch đạt ${m.bookingPerDayActual} lịch/ngày, vượt yêu cầu ${m.dailyBookingNeededWorkday} lịch/ngày công; đang có ${m.incomingCount} Incoming.`
    );
  } else {
    improvements.push(
      `Nhịp tạo Booking ${m.bookingPerDayActual}/ngày còn thấp hơn nhu cầu ${m.dailyBookingNeededWorkday}/ngày công (${m.bookingPer100Pickup} Booking/100 Pickup); cần thêm ${m.bookingsNeeded} lịch.`
    );
  }

  const solutions: BkReviewAiSolutionItem[] = [
    {
      rank: 1,
      title: 'Chốt giờ hẹn cụ thể ngay trong cuộc gọi Pickup',
      actionDetail: `Nghe lại các cuộc Pickup chưa đặt được lịch trong kỳ (${m.actualPickups} Pickup → ${m.actualBookings} Booking) và đề xuất sẵn 2 khung giờ trống để khách chọn.`,
      whyMatters: `Nhịp tạo lịch hiện tại là ${m.bookingPerDayActual}/ngày trong khi bạn cần ${m.dailyBookingNeededWorkday} lịch/ngày công cho ${m.workDaysRemaining} ngày công còn lại để đủ ${m.kpiDoneTarget} Done.`,
      expectedImpact: `Nâng tỷ lệ chốt từ ${m.bookingPer100Pickup} lên >= 15 Booking/100 Pickup`,
      metricLink: 'Booking / ngày công',
    },
    {
      rank: 2,
      title: 'Chăm sóc & xác nhận toàn bộ Incoming sẵn có',
      actionDetail: `Kiểm tra chất lượng và gọi nhắc trước giờ hẹn toàn bộ ${m.incomingCount} lịch Incoming để đảm bảo khách đến thực tế.`,
      whyMatters: `Với Show Rate ${100 - m.missedRatePct}%, ${m.incomingCount} Incoming giúp dự phóng đạt ${m.projectedDone}/${m.kpiDoneTarget} Done. Mỗi lịch Incoming bị Missed khiến bạn phải bù thêm hơn 1 Booking mới.`,
      expectedImpact: `Giữ vững phần đóng góp từ ${m.incomingCount} Incoming`,
      metricLink: 'Incoming & Done',
    },
    {
      rank: 3,
      title: 'Đạt chuẩn Happy Call trên các cuộc nghe máy',
      actionDetail: `Đặt mục tiêu tối thiểu ${m.dailyHappyCallTarget} Happy Call/ngày công bằng cách tạo thiện cảm, hỏi thăm nhu cầu mi và xác nhận lịch nhẹ nhàng.`,
      whyMatters: `Bạn đang đạt ${m.actualHappyCalls}/${m.requiredHappyCallsSoFar} Happy Call (${m.happyCallRateOfPickupPct}%/Pickup). Khi cuộc gọi mang lại cảm giác hài lòng, khách nhớ lịch và tỷ lệ đến làm dịch vụ cao hơn hẳn.`,
      expectedImpact: `Hoàn thành >= 100% định mức Happy Call (${m.dailyHappyCallTarget}/ngày công)`,
      metricLink: 'Happy Call',
    },
  ];

  return {
    summary: `${m.staffName} đã đạt ${m.doneActual}/${m.kpiDoneTarget} Done (${m.donePct}%), có ${m.incomingCount} Incoming và cần thêm ${m.bookingsNeeded} Booking trong ${m.workDaysRemaining} ngày công còn lại.`,
    strengths:
      strengths.length > 0 ? strengths : [`Đã tạo ${m.actualBookings} Booking và ${m.doneActual} Done trong kỳ.`],
    improvements:
      improvements.length > 0
        ? improvements
        : [
            `Cần giữ đều nhịp ${m.dailyBookingNeededWorkday} Booking/ngày công và ${m.dailyHappyCallTarget} Happy Call/ngày.`,
          ],
    solutions,
  };
}
