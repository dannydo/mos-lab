import {
  DEFAULT_COMBO_MIN_COLLECTED_AMOUNT,
  calculateComboBonus,
  calculateComboDebtBonus,
  DEFAULT_FM_FLOOR_FARM_CONFIG,
} from '../../types/career-progression/career-defaults.js';
import type { CareerProgressionConfig } from '../../types/career-progression/career-requirements.types.js';
import type { MosBibleCommandment } from '../../types/mos-bible.js';

export const LIVE_CAREER_BIBLE_IDS = new Set<string>(['CV-002', 'CV-004', 'CAREER-CVL-001', 'FM-001']);

function fmtVnd(value: number): string {
  return `${Math.round(value).toLocaleString('vi-VN')}đ`;
}

function fmtCompactThreshold(value: number): string {
  if (value < 1_000_000) return `${Math.round(value / 1000)}K`;
  const m = value / 1_000_000;
  return `${Number.isInteger(m) ? m.toFixed(0) : Number(m.toFixed(1))}M`;
}

function fmtPct(ratio: number): string {
  const pct = Number((ratio * 100).toFixed(1));
  return `${Number.isInteger(pct) ? pct.toFixed(0) : pct}%`;
}

function buildLiveCv002(base: MosBibleCommandment, config: CareerProgressionConfig): MosBibleCommandment {
  const cvl = config.cvToCvPlus || config.cvToCc;
  const cvBaseWage = config.compensation?.hourlyWages?.cv ?? 25500;
  const cvlWage = cvl.hourlyWage ?? config.compensation?.hourlyWages?.cvPlus ?? 27500;
  const deltaWage = Math.max(0, cvlWage - cvBaseWage);
  const minOrders = cvl.minOrders ?? 330;
  const maxFixPct = fmtPct(cvl.maxFixRate ?? 0.015);
  const tipAbovePct = fmtPct(cvl.minTipRatioAboveShop ?? 0.05);
  const qaAudits = cvl.minQaAudits ?? 4;
  const minHiPct = fmtPct(cvl.minHappinessIndex ?? 0.7);
  const minBananas = cvl.minBananaCount ?? 20;
  const minComboPct = fmtPct(cvl.minSelfComboRate ?? 0.21);
  const tipSharePct = fmtPct(cvl.tipShareRatio ?? 0.9);
  const under2m = cvl.comboUnder2mBonus ?? 50000;
  const step1m = cvl.comboStepPerMillionBonus ?? 50000;
  const minCollected = cvl.comboMinCollectedAmount ?? DEFAULT_COMBO_MIN_COLLECTED_AMOUNT;
  const minLabel = fmtCompactThreshold(minCollected);
  const sample45m = calculateComboBonus(4500000, cvl);
  const serumOrig = cvl.serumOriginalPriceBonus ?? 100000;
  const serumDisc = cvl.serumDiscountedPriceBonus ?? 50000;
  const serumDeep = cvl.serumDeepDiscountPriceBonus ?? 10000;
  const serumFree = cvl.serumFreePriceBonus ?? 1000;
  const demoteMonths = config.maintenanceRules?.cvPlus?.consecutiveFailedMonthsToDemote ?? 2;
  const debtMode = cvl.comboDebtBonusMode === 'PERCENTAGE' ? 'PERCENTAGE' : 'TIER_LADDER';
  const debtRatePct = fmtPct(cvl.comboDebtBonusRate ?? 0.015);
  const debtSample416m = calculateComboDebtBonus(4_158_000, cvl);
  const debtRuleDesc =
    debtMode === 'PERCENTAGE'
      ? `tỷ lệ ${debtRatePct} trên số tiền thực thu từ ${fmtVnd(minCollected)} trở lên (VD thu 4.158.000đ nhận ${fmtVnd(debtSample416m)})`
      : `bậc thang CVL trên số tiền thực thu tối thiểu ${fmtVnd(minCollected)} (${minLabel}–<2M = ${fmtVnd(under2m)}, mỗi 1M kế tiếp = +${fmtVnd(step1m)}; VD thu 4.158.000đ nhận ${fmtVnd(debtSample416m)})`;

  const updatedCommandments = [...base.commandments];
  updatedCommandments[3] = `Chuẩn 6 Ải Cốt Lõi xét thăng cấp (CV ➔ CVL): (1) Sản lượng tối thiểu ${minOrders} bộ mi trong 3 tháng liền; (2) Tỷ lệ bảo hành Fix ≤ ${maxFixPct}; (3) Tỷ lệ Tip cao hơn tối thiểu ${tipAbovePct} trung bình shop; (4) Kiểm định QA/QC tối thiểu ${qaAudits} lần/tháng và bắt buộc không có bài FAILED (0 vi phạm); (5) Chỉ số gắn kết đồng đội HI ≥ ${minHiPct}; (6) Tích lũy tối thiểu ${minBananas} Chuối Yêu Thương check-in trong tháng.`;
  updatedCommandments[4] = `Ải Trùm Cuối (Thử thách tự tư vấn): ${cvl.trialDurationDays ?? 30} ngày trực tiếp tư vấn tại giường với tỷ lệ chốt combo đạt tối thiểu ${minComboPct} theo cấu hình sống trên tập khách tiềm năng.`;
  updatedCommandments[5] = `Đãi ngộ vượt trội khi đạt chuẩn: Lương giờ tăng +${fmtVnd(deltaWage)}/h (đạt ${fmtVnd(cvlWage)}/h), nhận trọn ${tipSharePct} Tip khách cho (70% làm mi + 20% tư vấn), Thưởng tiền tươi Dưỡng mi Yeppeum 6ml (Giá gốc 1.1M nhận ${fmtVnd(serumOrig)}; Giảm giá < 50% nhận ${fmtVnd(serumDisc)}; Giảm sâu ≥ 50% nhận ${fmtVnd(serumDeep)}; Tặng kèm Free 0đ nhận ${fmtVnd(serumFree)}), và Thưởng hoa hồng Combo theo công thức tối giản (tối thiểu thực thu ${fmtVnd(minCollected)}; ${minLabel}–<2M = ${fmtVnd(under2m)}; mỗi 1M kế tiếp từ mốc 2M = +${fmtVnd(step1m)}; gói 4.5M nhận ${fmtVnd(sample45m)}). Khi khách mua nhiều gói Combo cùng 1 đơn (order_id), hệ thống cộng gộp tổng tiền rồi tính thưởng 1 lần.`;
  updatedCommandments[7] = `Quy tắc Giáng cấp ${demoteMonths} Tháng Liền: Nếu trong ${demoteMonths} tháng liên tiếp tỷ lệ tự chốt combo vẫn dưới ngưỡng ${minComboPct}, Chuyên Viên bị giáng cấp quay lại CV, tỷ lệ Tip tụt về 70%, mất quyền tự tư vấn tại giường.`;
  if (updatedCommandments[14]) {
    updatedCommandments[14] = `Doanh số Combo Thực Thu & Thưởng Thu Nợ Combo (CVL / CVLL): Mọi thưởng Combo, Thu nợ và Dưỡng mi chỉ tính trên tiền thực thu ròng (đã trừ thuế VAT 8%, giảm giá, Kim Cương và phần nợ ÷ 1.08: total_price - tax_amount - Math.round(unpaid_debt / 1.08)), vẫn tính 1 gói chốt vào tỷ lệ Combo. Cả đơn Combo mới lẫn ca trực tiếp thu tiền nợ cũ của gói Combo (user_debt_payment trên đơn Completed chưa hủy, quy đổi ròng Math.round(paid_amount / 1.08) - Kim Cương) đều cần thực thu ròng tối thiểu ${fmtVnd(minCollected)} để hưởng thưởng thu nợ theo ${debtRuleDesc}; ca thu nợ KHÔNG cộng vào tử số tỷ lệ chốt Combo ${minComboPct} và mở khóa chi trả cùng ngưỡng duy trì Combo hàng tháng.`;
  }

  return {
    ...base,
    summary: `CVL (Chuyên Viên Tự Chủ) nhận trọn bộ đãi ngộ (lương ${fmtVnd(cvlWage)}/h, ${tipSharePct} Tip, thưởng Combo tối thiểu thu ${minLabel}: ${minLabel}–<2M = ${fmtVnd(under2m)} & +${fmtVnd(step1m)}/1M) khi đạt tỷ lệ tự chốt Combo tối thiểu ${minComboPct} trên khách Not Combo Live. Không đạt vẫn bảo lưu ${tipSharePct} Tip; trượt ${demoteMonths} tháng liền quay lại CV.`,
    commandments: updatedCommandments,
    effectiveFrom: config.updatedAt ? config.updatedAt.slice(0, 10) : base.effectiveFrom,
  };
}

function buildLiveCv004(base: MosBibleCommandment, config: CareerProgressionConfig): MosBibleCommandment {
  const cvl = config.cvToCvPlus || config.cvToCc;
  const cvll = config.cvPlusToCvPlusPlus;
  const cvlWage = cvl.hourlyWage ?? config.compensation?.hourlyWages?.cvPlus ?? 27500;
  const cvllWage = cvll.hourlyWage ?? config.compensation?.hourlyWages?.cvPlusPlus ?? 29500;
  const deltaVsCvl = cvllWage - cvlWage;
  const deltaLabel = deltaVsCvl >= 0 ? `+${fmtVnd(deltaVsCvl)}/h` : `-${fmtVnd(Math.abs(deltaVsCvl))}/h`;

  const minOrders = cvll.minOrders ?? 330;
  const maxFixPct = fmtPct(cvll.maxFixRate ?? 0.015);
  const tipAbovePct = fmtPct(cvll.minTipRatioAboveShop ?? 0.05);
  const qaAudits = cvll.minQaAudits ?? 4;
  const minHiPct = fmtPct(cvll.minHappinessIndex ?? 0.7);
  const minBananas = cvll.minBananaCount ?? 20;

  const promoComboPct = fmtPct(cvll.promotionMinComboRate ?? 0.3);
  const promoMonths = cvll.promotionConsecutiveMonths ?? 2;
  const maintComboPct = fmtPct(cvll.minSelfComboRate ?? config.maintenanceRules?.cvPlusPlus?.minSelfComboRate ?? 0.21);
  const demoteMonths =
    cvll.consecutiveFailedMonthsToDemote ?? config.maintenanceRules?.cvPlusPlus?.consecutiveFailedMonthsToDemote ?? 2;

  const cvShareRate = cvll.crossConsultCvShareRate ?? 0;
  const cvllSharePct = fmtPct(1 - cvShareRate);
  const partnerSharePct = fmtPct(cvShareRate);
  const exemptDenom = cvll.exemptCvlDenominatorOnCrossConsult !== false;
  const mandatoryQueue = cvll.enforceMandatoryOwnQueue !== false;

  const under2m = cvll.comboUnder2mBonus ?? cvl.comboUnder2mBonus ?? 50000;
  const step1m = cvll.comboStepPerMillionBonus ?? cvl.comboStepPerMillionBonus ?? 50000;
  const cvllMinCollected =
    cvll.comboMinCollectedAmount ?? cvl.comboMinCollectedAmount ?? DEFAULT_COMBO_MIN_COLLECTED_AMOUNT;
  const cvllMinLabel = fmtCompactThreshold(cvllMinCollected);
  const sample45m = calculateComboBonus(4500000, cvll);
  const serumOrig = cvll.serumOriginalPriceBonus ?? 100000;
  const cvllDebtMode =
    (cvll.comboDebtBonusMode ?? cvl.comboDebtBonusMode) === 'PERCENTAGE' ? 'PERCENTAGE' : 'TIER_LADDER';
  const cvllDebtRatePct = fmtPct(cvll.comboDebtBonusRate ?? cvl.comboDebtBonusRate ?? 0.015);
  const cvllDebtSample = calculateComboDebtBonus(4_158_000, {
    ...cvl,
    ...cvll,
    comboDebtBonusMode: cvllDebtMode,
  });
  const cvllDebtDesc =
    cvllDebtMode === 'PERCENTAGE'
      ? `thu nợ Combo tính ${cvllDebtRatePct} thực thu từ ${fmtVnd(cvllMinCollected)} trở lên (VD thu 4.158.000đ = ${fmtVnd(cvllDebtSample)})`
      : `thu nợ Combo tính theo bậc thang thực thu tối thiểu ${fmtVnd(cvllMinCollected)} (VD thu 4.158.000đ = ${fmtVnd(cvllDebtSample)})`;

  return {
    ...base,
    summary: `CVLL hưởng lương giờ ${fmtVnd(cvllWage)}/h (${deltaLabel} so với CVL), tư vấn hộ CV/CVL nhận ${cvllSharePct} Combo & Sản phẩm (đồng đội nhận ${partnerSharePct}), Tip 70+20 như CVL, ${mandatoryQueue ? 'bắt buộc đi tua khách mình' : 'hỗ trợ linh hoạt theo phân công'} và phải đạt 6 ải + ≥ ${promoComboPct} Combo trong ${promoMonths} tháng liên tiếp để lên hạng.`,
    commandments: [
      `Điều kiện Thăng Cấp lên CVLL (6 Ải + ${promoComboPct} × ${promoMonths} Tháng Liền): Phải đạt đầy đủ 6 ải cốt lõi (≥ ${minOrders} bộ mi/3 tháng, Fix ≤ ${maxFixPct}, Tip cao hơn TB shop ≥ +${tipAbovePct}, QA/QC ≥ ${qaAudits} lần/tháng và 0 lỗi FAILED, HI ≥ ${minHiPct}, ≥ ${minBananas} Chuối Yêu Thương) VÀ đạt tối thiểu ${promoComboPct} tỷ lệ tự chốt Combo trên khách Not Combo Live trong ${promoMonths} tháng liên tiếp.`,
      `Lương Giờ & Quyền Lợi Cơ Bản Như CVL: Lương giờ đạt ${fmtVnd(cvllWage)}/h (${deltaLabel} so với CVL ${fmtVnd(cvlWage)}/h). Công thức Combo bậc thang (tối thiểu thu ${fmtVnd(cvllMinCollected)}; ${cvllMinLabel}–<2M = ${fmtVnd(under2m)}, mỗi 1M kế tiếp = +${fmtVnd(step1m)}; gói 4.5M = ${fmtVnd(sample45m)}), ${cvllDebtDesc}, thưởng Dưỡng mi (tối đa ${fmtVnd(serumOrig)}/cây) và các quyền lợi cá nhân giữ nguyên như Điều răn CV-002.`,
      `Cơ Chế Tư Vấn Chéo (${cvllSharePct}/${partnerSharePct}) Cho CV và CVL Khác: Khi CVLL tư vấn hỗ trợ chốt đơn cho khách của CV hoặc CVL khác, CVLL nhận ${cvllSharePct} tiền thưởng Combo & Sản phẩm; CV hoặc CVL thực hiện ca đó nhận ${partnerSharePct} (${cvShareRate === 0 ? '0đ thưởng bán hàng' : 'chia theo cấu hình'}).`,
      `Quy Tắc Chia Tip 70+20 Giữ Nguyên Như CVL: Toàn bộ ca của bản thân hoặc ca hỗ trợ chéo đều áp dụng quy tắc Tip 70% làm mi + 10% Check-in + 10% Check-out (+ 10% Quỹ tiệm).`,
      exemptDenom
        ? `Miễn Trừ Mẫu Số % Combo Cho CVL (Đang Bật): Khi CVL nhờ CVLL tư vấn chốt hộ, đơn hàng đó được loại khỏi mẫu số Not Combo Live của CVL để không làm tụt tỷ lệ chốt Combo hàng tháng của CVL.`
        : `Mẫu Số % Combo Khi Nhờ CVLL (Đang Tắt Miễn Trừ): Ca CVL nhờ CVLL chốt hộ vẫn tính vào mẫu số Not Combo Live theo cấu hình Admin hiện hành.`,
      mandatoryQueue
        ? `Kỷ Luật Bắt Buộc Đi Tua Khách Mình (Đang Bật): CVLL bắt buộc phải nhận và phục vụ đầy đủ các lượt khách theo tua của mình (bao gồm khách đầu tua và khách book); bỏ tua để chạy sang hỗ trợ sảnh sẽ bị xử phạt theo quy định công ty.`
        : `Chế Độ Đi Tua Linh Hoạt (Đang Tắt Khóa Bắt Buộc): Cấu hình hiện hành đang cho phép điều phối ca linh hoạt theo sắp xếp của quản lý sảnh.`,
      `Ngưỡng Duy Trì Hàng Tháng & Giáng Cấp: Sau khi lên CVLL, ngưỡng duy trì hàng tháng là ≥ ${maintComboPct} Combo. Trượt 1 tháng sẽ bảo lưu Tip nhưng khóa phụ cấp lương giờ & thưởng bán hàng cá nhân; trượt ${demoteMonths} tháng liên tiếp sẽ giáng về CVL.`,
    ],
    effectiveFrom: config.updatedAt ? config.updatedAt.slice(0, 10) : base.effectiveFrom,
  };
}

function buildLiveCareerCvl001(base: MosBibleCommandment, config: CareerProgressionConfig): MosBibleCommandment {
  const cvl = config.cvToCvPlus || config.cvToCc;
  const cvlWage = cvl.hourlyWage ?? 27500;
  const minOrders = cvl.minOrders ?? 330;
  const maxFixPct = fmtPct(cvl.maxFixRate ?? 0.015);
  const minHiPct = fmtPct(cvl.minHappinessIndex ?? 0.7);
  const minBananas = cvl.minBananaCount ?? 20;
  const minComboPct = fmtPct(cvl.minSelfComboRate ?? 0.21);
  const under2m = cvl.comboUnder2mBonus ?? 50000;
  const step1m = cvl.comboStepPerMillionBonus ?? 50000;
  const minCollected = cvl.comboMinCollectedAmount ?? DEFAULT_COMBO_MIN_COLLECTED_AMOUNT;
  const minLabel = fmtCompactThreshold(minCollected);
  const sample45m = calculateComboBonus(4500000, cvl);
  const demoteMonths = config.maintenanceRules?.cvPlus?.consecutiveFailedMonthsToDemote ?? 2;

  const updatedCommandments = [...base.commandments];
  updatedCommandments[0] = `Phiên bản 1 · 30 Giây Tóm Tắt Siêu Ngắn: CVL là Chuyên Viên Tự Chủ — vừa làm mi đẹp, vừa tự tư vấn và tự bấm thanh toán. Để lên cấp: vượt 6 ải (${minOrders} bộ mi/3 tháng, fix ≤ ${maxFixPct}, khách tip đều, QA 0 lỗi, ${minBananas} chuối) và hoàn thành ${cvl.trialDurationDays ?? 30} ngày thử thách (tỷ lệ Combo ≥ ${minComboPct}). Khi lên cấp: lương giờ ${fmtVnd(cvlWage)}/h, trọn 90% Tip, thưởng combo (tối thiểu thu ${minLabel}; ${minLabel}–<2M = ${fmtVnd(under2m)}, mỗi +1M = +${fmtVnd(step1m)}, gói 4.5M = ${fmtVnd(sample45m)}) và dưỡng mi.`;
  updatedCommandments[2] = `Phiên bản 3 · Chi Tiết 6 Ải Cốt Lõi & Quy Tắc Giữ Lông: (1) ${minOrders} bộ mi / 3 tháng liền; (2) Fix ≤ ${maxFixPct}; (3) Tip cao hơn TB shop ≥ ${fmtPct(cvl.minTipRatioAboveShop ?? 0.05)}; (4) QA/QC ≥ ${cvl.minQaAudits ?? 4} lần/tháng và 0 bài FAILED; (5) HI ≥ ${minHiPct}; (6) ≥ ${minBananas} Chuối Yêu Thương. Vượt 6 ải mở khóa ${cvl.trialDurationDays ?? 30} ngày tự tư vấn đạt ≥ ${minComboPct}. Trượt ${demoteMonths} tháng liền quay về CV.`;

  return {
    ...base,
    commandments: updatedCommandments,
    effectiveFrom: config.updatedAt ? config.updatedAt.slice(0, 10) : base.effectiveFrom,
  };
}

function buildLiveFm001(base: MosBibleCommandment, config: CareerProgressionConfig): MosBibleCommandment {
  const fm = {
    ...DEFAULT_FM_FLOOR_FARM_CONFIG,
    ...(config.fmFloorFarm || {}),
  };
  // 8-Pillar / 24★ Star Pool totals (Maps uses configurable gmaps*StarBonus; other 7 pillars match FM-001 8★ specs)
  const star1Total = fm.gmaps1StarBonus + 350_000 + 200_000 + 150_000 * 5;
  const star2Total = fm.gmaps2StarBonus + 700_000 + 400_000 + 300_000 * 5;
  const star3Total = fm.gmaps3StarBonus + 1_000_000 + 600_000 + 450_000 * 5;
  const butterflyNote = fm.gmapsAllowButterflyRedemption
    ? ' và cơ chế Cầu Vồng (khách tự sửa 1–3★ lên 5★ xóa khỏi bộ đếm Mây Đen)'
    : ' (đang tắt Cầu Vồng)';
  const tipFunNote = fm.consultTipToFunFund
    ? 'toàn bộ 20% Tip tư vấn của FM chảy về Quỹ Shop / Chi Nhánh'
    : '20% Tip tư vấn phân bổ theo cấu hình lương hiện hành';
  const falGateNote = fm.requireAllFalThroughFm
    ? `100% ca FAL (Fix · Adjust · Log) bắt buộc đi qua cổng FM xác minh trong ${fm.falSlaHours}h (cấm tự duyệt Adjust của chính FM)`
    : `Ca FAL (Fix · Adjust · Log) xử lý theo phân quyền hiện hành trong ${fm.falSlaHours}h`;
  const activeClaimNote = fm.requireActiveClaimWallet
    ? 'Bấm nhận công & nhận thưởng kiểu Active Claim tiền mới nổ vào Ví (quên bấm công ngày cuối tháng vẫn auto trả đủ 100% theo luật lao động)'
    : 'Thưởng và công ngày tự động kết chuyển cuối kỳ';

  return {
    ...base,
    summary: `Floor Manager vận hành theo Mô Hình Tăng Trưởng Kép 8 Trụ Cột Sao (24★, tối đa +${fmtVnd(star3Total)}) với 3 bậc lương cứng (FM 1: ${fmtVnd(fm.fm1BaseSalary)} · FM 2: ${fmtVnd(fm.fm2BaseSalary)} · FM 3: ${fmtVnd(fm.fm3BaseSalary)} / ${fm.workingDaysPerMonth} công), % DT mượt 1.00%→1.40%/FM × hiệu suất REV/CV ÷ 48M, Google Maps chỉ tính 5★ & trần ≤ ${fm.gmapsMaxNegativeWormsPerMonth} Mây Đen/tháng, FAL (Fix · Adjust · Log) tối đa ${fmtPct(fm.falMaxRate3Star)}/${fmtPct(fm.falMaxRate2Star)}/${fmtPct(fm.falMaxRate1Star)}, giữ lửa ${fm.weeklyRegularConsultTarget} ca tư vấn/tuần và ${fm.requireActiveClaimWallet ? 'chế độ Active Claim bấm nhận tiền vào ví' : 'kết chuyển tự động'}.`,
    commandments: [
      `3 Bậc Lương Cứng FM 1–2–3 & Công Ngày + Active Claim: FM 1 nhận ${fmtVnd(fm.fm1BaseSalary)}, FM 2 nhận ${fmtVnd(fm.fm2BaseSalary)} (≥ 14/24★ liên tiếp ${fm.fm2PromotionMonths} tháng, FAL ≤ ${fmtPct(fm.falMaxRate2Star)}, HI Tua ≥ ${fmtPct(fm.minFairnessHi2Star)}, 0 tháng mất ≥ 2 khiên), FM 3 nhận ${fmtVnd(fm.fm3BaseSalary)} (≥ 18/24★ liên tiếp ${fm.fm3PromotionMonths} tháng, FAL ≤ ${fmtPct(fm.falMaxRate3Star)}, HI Tua ≥ ${fmtPct(fm.minFairnessHi3Star)}, kèm ≥ 1 CVLL hoặc FM 1) trên chuẩn ${fm.workingDaysPerMonth} công/tháng. Rớt chuẩn ${fm.demoteConsecutiveMonths} tháng liên tiếp lùi 1 bậc; vi phạm trung thực rút quyền FM ngay. ${activeClaimNote}; Tưới hộ đồng đội nghỉ thưởng +${fmtVnd(fm.coverShiftBonus)}/ca.`,
      `Quỹ % DT Tăng Trưởng Kép & Cổng Kép Tách 2 FM (Xóa Vực Thẳm 12→13 CV): Tỷ lệ % DT của mỗi FM tính mượt theo độ lấp giường từ 50%→100% (1.00% → 1.40% × DT) nhân hệ số hiệu suất clamp(REV/CV ÷ 48M, 0.70×, 1.15×), cộng cổng giường tối thiểu ≥ ${fmtPct(fm.targetBedCapacityRatio)} (ĐT ≥ 9 CV · EP ≥ 6 CV). Chỉ kích hoạt tách 2 FM khi đạt đồng thời ≥ ${fm.minCvsForSecondFm} CV chính thức VÀ doanh thu ≥ 650M/tháng.`,
      `Trụ 1 · Google Maps (Chỉ tính 5★ · 4★ = 0đ · 1–3★ = Mây Đen · Trần ≤ ${fm.gmapsMaxNegativeWormsPerMonth} Mây Đen/Tháng): 1★ = ${fm.gmaps1StarReviewsPerCv}% (${fm.gmaps1StarReviewsPerCv} rv/CV chính thức, +${fmtVnd(fm.gmaps1StarBonus)}); 2★ = ${fm.gmaps2StarReviewsPerCv}% (${fm.gmaps2StarReviewsPerCv} rv/CV, +${fmtVnd(fm.gmaps2StarBonus)}); 3★ = ${fm.gmaps3StarReviewsPerCv}% (${fm.gmaps3StarReviewsPerCv} rv/CV & 0 Mây Đen, +${fmtVnd(fm.gmaps3StarBonus)}). Trần Mây Đen: 0 Mây Đen mở 3★; 1 Mây Đen tối đa 2★; 2 Mây Đen tụt trần tối đa ${fm.gmapsTwoWormsMaxStar}★ & khóa Vòng Quay; ≥ ${fm.gmapsZeroBonusWormsThreshold} Mây Đen khóa thẳng 0★ (0đ)${butterflyNote}.`,
      `Trụ 2 · Kiểm Soát FAL (Fix · Adjust · Log): Đo theo % (Fix + Adjust + Log) ÷ tổng lượt phục vụ trong tháng (trên ${fmtPct(fm.falMaxRate1Star)} = 0★). 1★ (≤ ${fmtPct(fm.falMaxRate1Star)}) = +350.000đ · 2★ (≤ ${fmtPct(fm.falMaxRate2Star)}) = +700.000đ · 3★ (≤ ${fmtPct(fm.falMaxRate3Star)}) = +1.000.000đ. Riêng Weekly Quest tuần (Trần FAL tuần ≤ 1F·1A·1L) nới lên ≤ 2F·1A·1L khi shop ≥ ${fm.minCvsForSecondFm} CV chính thức.`,
      `Trụ 3 · Đội Ngũ Tự Lái (CVL & CVLL): Trần 60% CVL/CVLL & bắt buộc họp CEO & HR ≥ 3 buổi/tuần — 1★ (40–49% & ≥ 1 CVLL) = +200.000đ · 2★ (50–59% & ≥ 1 CVLL + 3/3 CEO/HR) = +400.000đ · 3★ (60% & ≥ 2 CVLL + 3/3 CEO/HR) = +600.000đ.`,
      `Trụ 4, 5, 6, 7 & 8 · Kho, Phòng 5 Giác Quan, Diện Mạo, Tua/HI & Gắn Kết: Kho (≤ 3%/2%/1%), Phòng (${fm.facMinScore1Star}/${fm.facMinScore2Star}/${fm.facMinScore3Star}đ), Diện Mạo (đồng phục · mi nối · son · tóc gọn), Tua/HI (≥ ${fmtPct(fm.minFairnessHi1Star)} / ${fmtPct(fm.minFairnessHi2Star)} / ${fmtPct(fm.minFairnessHi3Star)} & ${fm.weeklyRegularConsultTarget} ca TV/tuần) và Tiệc Tháng + Check-in MXH (70/80/90%) đều thưởng +150.000đ / +300.000đ / +450.000đ mỗi trụ. (Tổng Quỹ 8 Trụ 24★: 1★ = +${fmtVnd(star1Total)} · 2★ = +${fmtVnd(star2Total)} · 3★ = +${fmtVnd(star3Total)}).`,
      `Cổng Kiểm Định FAL & Giữ Lửa Nghề Tư Vấn: ${falGateNote}. FM thực hiện tối thiểu ${fm.weeklyRegularConsultTarget} ca tư vấn thường/tuần (tối thiểu ${fm.weeklyNewCustomerConsultMin} ca Khách Mới), duy trì Combo ≥ ${fmtPct(fm.consultMinComboRate)} (xuất sắc ≥ ${fmtPct(fm.consultExcellentComboRate)}). FM không nhận hoa hồng Combo/SP cá nhân; ${tipFunNote}.`,
      `Bậc Thang Phạt Xử Lý Trễ (Maps & Ca FAL) & 4 Khiên Tuần: Xử lý dứt điểm ≤ ${fm.falSlaHours}h = 0đ phạt. Trễ 24–48h: Mây Đen Google Maps 1–3★ trừ -${fmtVnd(fm.mapsWormLate24hPenalty)}/mây, ca FAL (Fix · Adjust · Log) xử lý trễ trừ -${fmtVnd(fm.falWormLate24hPenalty)}/ca. Trễ > 48h: Mây Đen Maps gây mất Khiên tuần (-25% Quỹ Sao) + khóa Vòng Quay; ca FAL xử lý trễ trừ -${fmtVnd(fm.falWormLate48hPenalty)}/ca + khóa Vòng Quay. Tiền phạt chỉ trừ trong Quỹ Sao/Thưởng, tuyệt đối không trừ lương cứng.`,
      `Đặc Quyền Nghỉ Lễ Tự Lái: Mở khóa khi Trụ Tự Lái đạt ≥ 2★ (≥ ${fmtPct(fm.holidayAutopilotMinCvlRatio)} CVL/CVLL, ≥ 1 CVLL trực lễ, đủ 3/3 buổi CEO & HR/tuần) và hoàn tất bàn giao T-1. FM nghỉ lễ hưởng trọn 100% gói tháng.`,
    ],
    effectiveFrom: config.updatedAt ? config.updatedAt.slice(0, 10) : base.effectiveFrom,
  };
}

/**
 * Đồng bộ trực tiếp các Điều răn Kinh Thánh mOS liên quan đến CVL / CVLL / FM theo cấu hình sống CAREER_PROGRESSION_RULES.
 */
export function hydrateMosBibleCommandmentsWithCareerConfig(
  commandments: readonly MosBibleCommandment[],
  config?: CareerProgressionConfig | null
): readonly MosBibleCommandment[] {
  if (!config) return commandments;

  return commandments.map((commandment) => {
    if (commandment.id === 'CV-002') {
      return buildLiveCv002(commandment, config);
    }
    if (commandment.id === 'CV-004') {
      return buildLiveCv004(commandment, config);
    }
    if (commandment.id === 'CAREER-CVL-001') {
      return buildLiveCareerCvl001(commandment, config);
    }
    if (commandment.id === 'FM-001') {
      return buildLiveFm001(commandment, config);
    }
    return commandment;
  });
}
