import type { FastifyInstance } from 'fastify';
import {
  calculateComboBonus,
  CvPlusComboDetail,
  CvPlusRewardSnapshot,
  resolveStaffCareerHourlyWage,
  SafeAny,
} from '@mos-lab/shared';
import { ComboRecognitionService } from '../../customers/services/combo-recognition.service.js';
import {
  buildExcludeOtherMenteeTrainingOrderSql,
  buildIsMenteeTrainingWindowSql,
  CvlTrainingMentorshipService,
  formatLegacyDateTimeString,
} from '../../kpi/services/cvl-training-mentorship.service.js';
import { getCareerConfig } from './career-config.service.js';
import {
  buildCheckoutAttributionSqlCondition,
  computeCvlConsultShareFactor,
  CvRewardCalculationMode,
  resolveBranchInfo,
  resolveCvTipSplitFromRows,
} from './career-helpers.js';
import {
  calculateCvlSerumLineBonus,
  computeCashCollectedComboAmount,
  queryCvlDebtCollectionDetails,
} from './career-cvl-debt-rewards.helper.js';

function resolveRewardDateRange(targetMonthOrRange?: string | { startStr: string; endStr: string }) {
  let month: string;
  let startStr: string;
  let endStr: string;
  let rangeStartDate: string;
  let rangeEndDate: string;
  let isCustomRange = false;

  if (typeof targetMonthOrRange === 'object' && targetMonthOrRange?.startStr && targetMonthOrRange?.endStr) {
    isCustomRange = true;
    startStr = targetMonthOrRange.startStr.includes(' ')
      ? targetMonthOrRange.startStr
      : `${targetMonthOrRange.startStr} 00:00:00`;
    endStr = targetMonthOrRange.endStr.includes(' ')
      ? targetMonthOrRange.endStr
      : `${targetMonthOrRange.endStr} 23:59:59`;
    month = startStr.substring(0, 7);
    rangeStartDate = startStr.slice(0, 10);
    rangeEndDate = endStr.slice(0, 10);
  } else {
    month = (targetMonthOrRange as string) || '';
    if (!month) {
      const now = new Date();
      const prevDate = new Date(now.getFullYear(), now.getMonth() - 1, 1);
      const y = prevDate.getFullYear();
      const m = String(prevDate.getMonth() + 1).padStart(2, '0');
      month = `${y}-${m}`;
    }

    startStr = `${month}-01 00:00:00`;
    const [yStr, mStr] = month.split('-');
    const y = parseInt(yStr, 10);
    const m = parseInt(mStr, 10);
    const nextMonthDate = new Date(y, m, 1);
    const nextY = nextMonthDate.getFullYear();
    const nextM = String(nextMonthDate.getMonth() + 1).padStart(2, '0');
    endStr = `${nextY}-${nextM}-01 00:00:00`;
    rangeStartDate = `${month}-01`;
    const lastDay = new Date(y, m, 0).getDate();
    rangeEndDate = `${month}-${String(lastDay).padStart(2, '0')}`;
  }

  return {
    month,
    startStr,
    endStr,
    rangeStartDate,
    rangeEndDate,
    endOp: (isCustomRange ? '<=' : '<') as '<=' | '<',
  };
}

async function persistCvPlusRewardSnapshot(
  fastify: FastifyInstance,
  targetLegacyStaffId: number,
  month: string,
  snapshot: CvPlusRewardSnapshot
) {
  try {
    await fastify.prisma.crm.crmStaffCvPlusRewardSnapshot.upsert({
      where: {
        staffId_month: {
          staffId: targetLegacyStaffId,
          month,
        },
      },
      update: {
        totalOrders: snapshot.totalOrders,
        workingDays: snapshot.workingDays,
        workingHours: snapshot.workingHours,
        comboLiveOrders: snapshot.comboLiveOrders,
        notComboLiveOrders: snapshot.notComboLiveOrders,
        comboSoldCount: snapshot.comboSoldCount,
        selfComboRate: snapshot.selfComboRate,
        isTargetHit: snapshot.isTargetHit,
        isPenalized: snapshot.isPenalized,
        baseWageCv: snapshot.baseWageCv,
        baseWageCvPlus: snapshot.baseWageCvPlus,
        tipCv: snapshot.tipCv,
        tipCvPlus: snapshot.tipCvPlus,
        comboBonusTotal: snapshot.comboBonusTotal,
        productBonusTotal: snapshot.productBonusTotal,
        totalCvIncome: snapshot.totalCvIncome,
        totalCvPlusIncome: snapshot.totalCvPlusIncome,
        deltaGain: snapshot.deltaGain,
        deltaPercentage: snapshot.deltaPercentage,
        breakdownJson: JSON.stringify(snapshot.comboDetails),
      },
      create: {
        staffId: targetLegacyStaffId,
        month,
        totalOrders: snapshot.totalOrders,
        workingDays: snapshot.workingDays,
        workingHours: snapshot.workingHours,
        comboLiveOrders: snapshot.comboLiveOrders,
        notComboLiveOrders: snapshot.notComboLiveOrders,
        comboSoldCount: snapshot.comboSoldCount,
        selfComboRate: snapshot.selfComboRate,
        isTargetHit: snapshot.isTargetHit,
        isPenalized: snapshot.isPenalized,
        baseWageCv: snapshot.baseWageCv,
        baseWageCvPlus: snapshot.baseWageCvPlus,
        tipCv: snapshot.tipCv,
        tipCvPlus: snapshot.tipCvPlus,
        comboBonusTotal: snapshot.comboBonusTotal,
        productBonusTotal: snapshot.productBonusTotal,
        totalCvIncome: snapshot.totalCvIncome,
        totalCvPlusIncome: snapshot.totalCvPlusIncome,
        deltaGain: snapshot.deltaGain,
        deltaPercentage: snapshot.deltaPercentage,
        breakdownJson: JSON.stringify(snapshot.comboDetails),
      },
    });
  } catch (err) {
    fastify.log.error({ err, targetLegacyStaffId, month }, 'Failed to persist CVL snapshot');
  }
}

/**
 * Tính toán chi tiết quyền lợi CVL (lương giờ tăng, 90% tip, thưởng combo bậc thang)
 * và áp dụng chế tài ngưỡng 20% NOT COMBO LIVE theo Kinh Thánh mOS.
 */
export async function calculateCvPlusRewardsForStaff(
  fastify: FastifyInstance,
  staffId: number,
  targetMonthOrRange?: string | { startStr: string; endStr: string },
  persist = false,
  options?: { mode?: CvRewardCalculationMode }
): Promise<CvPlusRewardSnapshot> {
  const mode: CvRewardCalculationMode = options?.mode || 'SIMULATION';
  const checkoutAttributionSql = buildCheckoutAttributionSqlCondition(mode);
  const config = await getCareerConfig(fastify);
  const cvReq = config.cvToCvPlus || config.cvToCc;

  const { month, startStr, endStr, rangeStartDate, rangeEndDate, endOp } = resolveRewardDateRange(targetMonthOrRange);

  // 1. Resolve staff & legacy IDs
  const crmStaff = await fastify.prisma.crm.crmStaff.findFirst({
    where: {
      OR: [{ id: staffId }, { legacyStaffId: staffId }],
    },
  });

  const progression = crmStaff
    ? await fastify.prisma.crm.crmCareerProgression.findUnique({
        where: { staffId: crmStaff.id },
        select: { currentRole: true },
      })
    : null;
  const isCvllRole = progression?.currentRole === 'CV_PLUS_PLUS' || crmStaff?.role === 'cv_plus_plus';
  const activeCvReq = isCvllRole ? { ...(config.cvToCvPlus || config.cvToCc), ...config.cvPlusToCvPlusPlus } : cvReq;

  const targetLegacyStaffId = crmStaff?.legacyStaffId || staffId;
  let staffName = crmStaff?.displayName;
  let staffPhone = crmStaff?.phone;
  let branchId = 6;

  try {
    const legacyProfiles = await fastify.prisma.legacy.$queryRawUnsafe<SafeAny[]>(
      `SELECT up.full_name, up.client_store_id, uc.phone_number 
         FROM user_profile up 
         LEFT JOIN user_contact uc ON uc.user_id = up.user_id AND uc.is_disabled = 0
         WHERE up.user_id = ? 
         ORDER BY uc.id DESC 
         LIMIT 1`,
      targetLegacyStaffId
    );
    if (legacyProfiles && legacyProfiles.length > 0) {
      if (!staffName) staffName = legacyProfiles[0].full_name;
      if (!staffPhone) staffPhone = legacyProfiles[0].phone_number;
      if (legacyProfiles[0].client_store_id) branchId = Number(legacyProfiles[0].client_store_id);
    }
  } catch (err) {
    fastify.log.warn({ err, targetLegacyStaffId }, 'Could not fetch legacy profile for CVL calculation');
  }

  const branchName = resolveBranchInfo(branchId).branchName;
  const safeLegacyStaffId = Math.floor(Number(targetLegacyStaffId || 0));
  const allActiveTrainingPairs =
    mode === 'ACTUAL_PAYROLL'
      ? await CvlTrainingMentorshipService.getActivePairsForRange(fastify, rangeStartDate, rangeEndDate)
      : [];
  const menteeTrainingPairs = allActiveTrainingPairs.filter((p) => p.menteeLegacyStaffId === safeLegacyStaffId);
  const effectiveCheckoutAttributionSql =
    mode === 'ACTUAL_PAYROLL' && menteeTrainingPairs.length > 0 && safeLegacyStaffId > 0
      ? `(${checkoutAttributionSql} OR (os.assigned_staff_id = ${safeLegacyStaffId} AND ${buildIsMenteeTrainingWindowSql(menteeTrainingPairs, 'o.booking_date_start')}))`
      : checkoutAttributionSql;
  const excludeOtherMenteeTrainingSql =
    mode === 'ACTUAL_PAYROLL'
      ? buildExcludeOtherMenteeTrainingOrderSql(
          allActiveTrainingPairs,
          safeLegacyStaffId,
          'o.id',
          'o.booking_date_start'
        )
      : '';

  // 2. Query completed orders for this staff
  const orders = await fastify.prisma.legacy.$queryRawUnsafe<SafeAny[]>(
    `
      SELECT os.id as order_service_id, os.order_id, o.user_id as client_id, o.booking_date_start
      FROM order_service os
      JOIN \`order\` o ON o.id = os.order_id
      WHERE os.assigned_staff_id = ?
        AND o.order_state = 'Completed'
        AND o.booking_date_start >= ?
        AND o.booking_date_start ${endOp} ?
      `,
    targetLegacyStaffId,
    startStr,
    endStr
  );

  const uniqueOrders = new Map<number, SafeAny>();
  for (const o of orders) {
    if (!uniqueOrders.has(Number(o.order_id))) {
      uniqueOrders.set(Number(o.order_id), o);
    }
  }
  const totalOrders = uniqueOrders.size;
  const orderIds = Array.from(uniqueOrders.keys());

  // 3. Classify COMBO_LIVE vs NOT_COMBO_LIVE at booking time
  const liveMap = await ComboRecognitionService.getBookingComboLiveStatesByOrderIds(fastify, orderIds);
  let comboLiveOrders = 0;
  let notComboLiveOrders = 0;
  for (const [, isLive] of liveMap.entries()) {
    if (isLive) comboLiveOrders++;
    else notComboLiveOrders++;
  }

  // 4. Query Combos sold by this staff (Kinh Thánh mOS Điều răn CV-002: Ai Checkout người đó được nhận thưởng Combo theo thang CVL)
  // Đồng thời trừ phần nợ chưa thu (`user_debt.debt_amount`) để chỉ tính thưởng trên thực thu, tránh trả trùng khi thu nợ sau.
  const combos = await fastify.prisma.legacy.$queryRawUnsafe<SafeAny[]>(
    `
      SELECT 
        osc.id,
        osc.order_id,
        osc.total_price,
        COALESCE(osc.tax_amount, 0) AS tax_amount,
        COALESCE(ud_agg.unpaid_debt_amount, 0) AS unpaid_debt_amount,
        o.id as order_code,
        DATE_FORMAT(o.booking_date_start, '%Y-%m-%d %H:%i:%s') as booking_date_start,
        os.assigned_staff_id,
        os.check_in_staff_id,
        os.check_out_staff_id,
        up.full_name as client_name,
        COALESCE(sl.service_name, s.service_key, 'Gói combo') AS combo_name
      FROM order_service_combo osc
      JOIN \`order\` o ON o.id = osc.order_id
      JOIN order_service os ON os.order_id = osc.order_id AND ${effectiveCheckoutAttributionSql}
      LEFT JOIN (
        SELECT order_id, SUM(GREATEST(0, COALESCE(debt_amount, 0))) AS unpaid_debt_amount
        FROM \`user_debt\`
        WHERE date_cancelled IS NULL
        GROUP BY order_id
      ) ud_agg ON ud_agg.order_id = osc.order_id
      LEFT JOIN user_profile up ON up.user_id = o.user_id
      LEFT JOIN service s ON s.id = osc.service_id
      LEFT JOIN service_language sl ON sl.service_id = osc.service_id AND sl.language_id = 1
      WHERE o.order_state = 'Completed'
        AND o.booking_date_start >= ?
        AND o.booking_date_start ${endOp} ?
        AND osc.total_price > 0
        ${excludeOtherMenteeTrainingSql}
      GROUP BY osc.id
      ORDER BY o.booking_date_start ASC, osc.id ASC
      `,
    targetLegacyStaffId,
    targetLegacyStaffId,
    targetLegacyStaffId,
    startStr,
    endStr
  );

  // Kinh Thánh mOS Điều răn CV-002 (v2.12.0): Nếu khách mua nhiều gói Combo cùng 1 đơn (order_id),
  // cộng gộp tổng tiền thực thu lại rồi tính thưởng 1 lần (<2M = 50K, mỗi 1M kế tiếp = +50K),
  // sau đó nhân theo tỷ trọng tham gia IN/OUT của CVL chính thức (100% tự IN&OUT, 50% IN hoặc OUT, 100% trong Training).
  const combosByOrderId = new Map<number, SafeAny[]>();
  for (const c of combos) {
    const orderId = Number(c.order_id);
    const group = combosByOrderId.get(orderId) || [];
    group.push(c);
    combosByOrderId.set(orderId, group);
  }

  const comboDetails: CvPlusComboDetail[] = [];
  for (const [orderId, group] of combosByOrderId.entries()) {
    const first = group[0];
    const orderDateStr = formatLegacyDateTimeString(first.booking_date_start);
    const isInMenteeTrainingWindow =
      mode === 'ACTUAL_PAYROLL' &&
      Number(first.assigned_staff_id || 0) === safeLegacyStaffId &&
      Boolean(
        CvlTrainingMentorshipService.findMatchingTrainingPairForOrder(
          menteeTrainingPairs,
          first.assigned_staff_id,
          orderDateStr
        )
      );
    const { shareFactor, consultRole } = computeCvlConsultShareFactor({
      staffId: safeLegacyStaffId,
      assignedStaffId: first.assigned_staff_id,
      checkInStaffId: first.check_in_staff_id,
      checkOutStaffId: first.check_out_staff_id,
      isInMenteeTrainingWindow,
      mode,
    });
    if (shareFactor <= 0) continue;

    const sortedItems = [...group].sort((a, b) => Number(b.total_price || 0) - Number(a.total_price || 0));
    const comboItems = sortedItems.map((item: SafeAny) => ({
      comboName: String(item.combo_name),
      price: Math.max(0, Math.round(Number(item.total_price || 0) - Number(item.tax_amount || 0))),
    }));
    const grossPrice = sortedItems.reduce((sum, item: SafeAny) => sum + Number(item.total_price || 0), 0);
    const totalTax = sortedItems.reduce((sum, item: SafeAny) => sum + Number(item.tax_amount || 0), 0);
    const { actualCollected, deductedDebt, deductedDebtNet, netComboFull } = computeCashCollectedComboAmount(
      grossPrice,
      Number(first.unpaid_debt_amount || 0),
      totalTax
    );
    const fullBonus = calculateComboBonus(actualCollected, activeCvReq);
    const bonus = Math.round(fullBonus * shareFactor);
    comboDetails.push({
      orderId,
      orderCode: String(first.order_code),
      orderDate: orderDateStr,
      customerName: first.client_name ? String(first.client_name) : undefined,
      comboName: comboItems.map((item) => item.comboName).join(' + '),
      price: actualCollected,
      ...(deductedDebt > 0
        ? { grossPrice: netComboFull, unpaidDebtAmount: deductedDebtNet }
        : totalTax > 0
          ? { grossPrice }
          : {}),
      bonus,
      shareFactor,
      consultRole,
      comboCount: comboItems.length,
      comboItems,
    });
  }

  const rawComboBonusTotal = comboDetails.reduce((sum, c) => sum + c.bonus, 0);
  // Kinh Thánh mOS CV-002 (v2.14.0): Tử số tỷ lệ chốt Combo đếm theo tổng số gói bán được (mọi dòng Combo Mi Trên + Mi Dưới có total_price > 0) × tỷ trọng IN/OUT
  const comboSoldCount =
    Math.round(
      comboDetails.reduce((sum, c) => sum + (c.comboCount ?? c.comboItems?.length ?? 1) * (c.shareFactor ?? 1), 0) * 100
    ) / 100;

  // 4.5. Query Combo Debt Collections (user_debt_payment) — không cộng vào tử số comboSoldCount
  const debtSummary = await queryCvlDebtCollectionDetails({
    fastify,
    targetLegacyStaffId,
    startStr,
    endStr,
    endOp,
    mode,
    cvReq: activeCvReq,
    allActiveTrainingPairs,
    menteeTrainingPairs,
  });

  // Self combo conversion rate on NOT_COMBO_LIVE customer segment (Kinh Thánh mOS Điều răn CV-002)
  // Quy tắc:
  // - Mẫu số: CHỈ ĐẾM NHỮNG KHÁCH HÀNG KHÔNG PHẢI COMBO LIVE (notComboLiveOrders).
  // - Tử số: TẤT CẢ COMBO BÁN ĐƯỢC (cả khách không combo lẫn khách combo live gia hạn đều được cộng dồn).
  let selfComboRate: number;
  let isTargetHit: boolean;

  if (notComboLiveOrders > 0) {
    selfComboRate = comboSoldCount / notComboLiveOrders;
    const minComboTarget = cvReq.minSelfComboRate ?? 0.2;
    isTargetHit = selfComboRate + 1e-9 >= minComboTarget;
  } else {
    // Khi không có khách Not Combo Live nào (notComboLiveOrders = 0):
    if (comboSoldCount > 0) {
      // Chuyên viên xuất sắc bán được combo cho khách combo live -> Đạt 100% chỉ tiêu
      selfComboRate = 1.0;
      isTargetHit = true;
    } else {
      // 0 khách tiềm năng và 0 combo bán được -> Miễn trừ chế tài (không phạt oan)
      selfComboRate = 0;
      isTargetHit = true;
    }
  }
  const isPenalized = !isTargetHit;

  // 5. Query Tips (tách theo tip_percentage từ staff_tip để tránh nhân trùng 9/7 trên dòng đã 90%/80%)
  const [tipRows, transferredTipMap] = await Promise.all([
    fastify.prisma.legacy.$queryRawUnsafe<SafeAny[]>(
      `
        SELECT st.tip_amount, st.tip_percentage
        FROM staff_tip st
        JOIN \`order\` o ON o.id = st.order_id
        WHERE st.user_id = ?
          AND o.order_state = 'Completed'
          AND o.booking_date_start >= ?
          AND o.booking_date_start ${endOp} ?
        `,
      targetLegacyStaffId,
      startStr,
      endStr
    ),
    mode === 'ACTUAL_PAYROLL' && menteeTrainingPairs.length > 0
      ? CvlTrainingMentorshipService.queryTransferredCcTipsByMentee(
          fastify,
          menteeTrainingPairs,
          rangeStartDate,
          rangeEndDate
        )
      : Promise.resolve(new Map<number, number>()),
  ]);
  const tipSplit = resolveCvTipSplitFromRows(tipRows, mode);
  const transferredTrainingCcTip = transferredTipMap.get(safeLegacyStaffId) || 0;
  const tipCv = tipSplit.tipCv;
  const tipCvPlus = tipSplit.tipCvPlus + transferredTrainingCcTip;

  // 6. Query Shifts & Working Hours
  const shiftRes = await fastify.prisma.legacy.$queryRawUnsafe<SafeAny[]>(
    `
      SELECT COUNT(DISTINCT DATE(o.booking_date_start)) as work_days
      FROM \`order\` o
      JOIN order_service os ON os.order_id = o.id
      WHERE os.assigned_staff_id = ?
        AND o.order_state = 'Completed'
        AND o.booking_date_start >= ?
        AND o.booking_date_start ${endOp} ?
      `,
    targetLegacyStaffId,
    startStr,
    endStr
  );
  const workingDays = Number(shiftRes[0]?.work_days) || 0;
  const workingHours = workingDays * 8;

  // 7. Base Wages & Incomes
  const cvPlusBaseHourly = resolveStaffCareerHourlyWage({
    legacyStaffId: safeLegacyStaffId,
    tier: 'CVL',
    config: cvReq,
  });
  const cvBaseHourly = Math.max(0, cvPlusBaseHourly - 2000);
  const baseWageCv = workingHours * cvBaseHourly;

  // 6.5. Query Products / Serums sold by this staff (Dưỡng mi Yeppeum per Kinh Thánh mOS CV-002: Ai Checkout người đó được nhận)
  let rawProductBonusTotal = 0;
  let serumsSoldCount = 0;
  try {
    const productRows = await fastify.prisma.legacy.$queryRawUnsafe<SafeAny[]>(
      `
        SELECT 
          op.id,
          op.order_id,
          op.total_price,
          COALESCE(op.tax_amount, 0) AS tax_amount,
          op.quantity,
          DATE_FORMAT(o.booking_date_start, '%Y-%m-%d %H:%i:%s') as booking_date_start,
          os.assigned_staff_id,
          os.check_in_staff_id,
          os.check_out_staff_id,
          COALESCE(pl.product_name, p.product_sku, 'Sản phẩm') as product_name
        FROM order_product op
        JOIN \`order\` o ON o.id = op.order_id
        JOIN order_service os ON os.order_id = op.order_id AND ${effectiveCheckoutAttributionSql}
        LEFT JOIN product p ON p.id = op.product_id
        LEFT JOIN product_language pl ON pl.product_id = op.product_id AND pl.language_id = 1
        WHERE o.order_state = 'Completed'
          AND o.booking_date_start >= ?
          AND o.booking_date_start ${endOp} ?
          ${excludeOtherMenteeTrainingSql}
        GROUP BY op.id
        `,
      targetLegacyStaffId,
      targetLegacyStaffId,
      targetLegacyStaffId,
      startStr,
      endStr
    );

    for (const pr of productRows) {
      const isInMenteeTrainingWindow =
        mode === 'ACTUAL_PAYROLL' &&
        Number(pr.assigned_staff_id || 0) === safeLegacyStaffId &&
        Boolean(
          CvlTrainingMentorshipService.findMatchingTrainingPairForOrder(
            menteeTrainingPairs,
            pr.assigned_staff_id,
            formatLegacyDateTimeString(pr.booking_date_start)
          )
        );
      const { shareFactor } = computeCvlConsultShareFactor({
        staffId: safeLegacyStaffId,
        assignedStaffId: pr.assigned_staff_id,
        checkInStaffId: pr.check_in_staff_id,
        checkOutStaffId: pr.check_out_staff_id,
        isInMenteeTrainingWindow,
        mode,
      });
      if (shareFactor <= 0) continue;

      const { qty, lineBonus } = calculateCvlSerumLineBonus(pr.total_price, pr.quantity, cvReq, pr.tax_amount);
      serumsSoldCount += Math.round(qty * shareFactor * 100) / 100;
      rawProductBonusTotal += Math.round(lineBonus * shareFactor);
    }
  } catch (prodErr) {
    fastify.log.warn({ prodErr, targetLegacyStaffId }, 'Could not calculate product bonuses for CVL');
  }

  // Penalty enforcement rule:
  // If selfComboRate < minComboTarget, maintain CV base hourly wage (no +2k increase) and forfeit combo/debt/product bonus.
  const baseWageCvPlus = isPenalized ? baseWageCv : workingHours * cvPlusBaseHourly;
  const comboBonusTotal = isPenalized ? 0 : rawComboBonusTotal;
  const debtCollectionBonusTotal = isPenalized ? 0 : debtSummary.rawDebtCollectionBonusTotal;
  const productBonusTotal = isPenalized ? 0 : rawProductBonusTotal;

  const totalCvIncome = baseWageCv + tipCv;
  const totalCvPlusIncome = baseWageCvPlus + tipCvPlus + comboBonusTotal + debtCollectionBonusTotal + productBonusTotal;
  const deltaGain = totalCvPlusIncome - totalCvIncome;
  const deltaPercentage = totalCvIncome > 0 ? deltaGain / totalCvIncome : 0;

  const snapshot: CvPlusRewardSnapshot = {
    staffId: targetLegacyStaffId,
    staffName: staffName || 'Chuyên Viên',
    staffPhone: staffPhone || undefined,
    branchId,
    branchName,
    month,
    totalOrders,
    workingDays,
    workingHours,
    comboLiveOrders,
    notComboLiveOrders,
    comboSoldCount,
    selfComboRate: Math.round(selfComboRate * 1000) / 1000,
    isTargetHit,
    isPenalized,
    baseWageCv,
    baseWageCvPlus,
    tipCv,
    tipCvPlus,
    comboBonusTotal,
    debtCollectionBonusTotal,
    debtCollectionCount: debtSummary.debtCollectionCount,
    debtCollectedAmount: debtSummary.debtCollectedAmount,
    productBonusTotal,
    serumsSoldCount,
    totalCvIncome,
    totalCvPlusIncome,
    deltaGain,
    deltaPercentage: Math.round(deltaPercentage * 1000) / 1000,
    comboDetails,
    debtCollectionDetails: debtSummary.debtCollectionDetails,
  };

  // 8. Persist if requested
  if (persist) {
    await persistCvPlusRewardSnapshot(fastify, targetLegacyStaffId, month, snapshot);
  }

  return snapshot;
}
