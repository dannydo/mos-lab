import { FastifyInstance } from 'fastify';
import { TelesaleTargetConfigDto, getCurrentVietnamMonth } from '@mos-lab/shared';
import {
  DEFAULT_OCTOBER_CONFIG,
  TELESALE_CONFIG_KEY_PREFIX,
  getTelesaleConfigKey,
  parseVietnamDateToIso,
  formatVietnamTime,
  type ActiveTelesaleStaffItem,
  type FallbackStaffTargetItem,
  type OverviewCacheInvalidator,
} from './telesale-target-config/config-helpers.js';
import {
  getActiveTelesalesStaffFromHr as resolveActiveTelesalesStaffFromHr,
  getTeamNameByCode as resolveTeamNameByCode,
  getActiveStaffFromTeam as resolveActiveStaffFromTeam,
} from './telesale-target-config/team-staff-resolver.js';
import {
  calculateTeamWorkDaysPacing as computeTeamWorkDaysPacing,
  type TeamWorkDaysPacingResult,
} from './telesale-target-config/workdays-pacing.js';

export { DEFAULT_OCTOBER_CONFIG, parseVietnamDateToIso, formatVietnamTime, type OverviewCacheInvalidator };

export class TelesaleTargetConfigService {
  private static cacheInvalidators: OverviewCacheInvalidator[] = [];

  static registerCacheInvalidator(invalidator: OverviewCacheInvalidator): void {
    if (!this.cacheInvalidators.includes(invalidator)) {
      this.cacheInvalidators.push(invalidator);
    }
  }

  static invalidateOverview(month?: string): void {
    for (const inv of this.cacheInvalidators) {
      try {
        inv(month);
      } catch {
        // ignore
      }
    }
  }

  static getConfigKey(month: string): string {
    return getTelesaleConfigKey(month);
  }

  static async getActiveTelesalesStaffFromHr(
    fastify: FastifyInstance,
    fallbackStaffTargets?: FallbackStaffTargetItem[]
  ): Promise<ActiveTelesaleStaffItem[]> {
    return resolveActiveTelesalesStaffFromHr(fastify, fallbackStaffTargets);
  }

  static async getTeamNameByCode(fastify: FastifyInstance, teamCode: string): Promise<string> {
    return resolveTeamNameByCode(fastify, teamCode);
  }

  static async getActiveStaffFromTeam(
    fastify: FastifyInstance,
    teamCode = 'BK_TELESALES',
    fallbackStaffTargets?: FallbackStaffTargetItem[]
  ): Promise<ActiveTelesaleStaffItem[]> {
    return resolveActiveStaffFromTeam(fastify, teamCode, fallbackStaffTargets, (f, fb) =>
      this.getActiveTelesalesStaffFromHr(f, fb)
    );
  }

  static async getConfig(fastify: FastifyInstance, month = getCurrentVietnamMonth()): Promise<TelesaleTargetConfigDto> {
    let baseConfig: TelesaleTargetConfigDto = { ...DEFAULT_OCTOBER_CONFIG, month };
    let hasSavedRow = false;
    try {
      const row = await fastify.prisma.crm.crmConfig.findUnique({
        where: { key: this.getConfigKey(month) },
      });
      if (row?.value) {
        hasSavedRow = true;
        const parsed = JSON.parse(row.value) as TelesaleTargetConfigDto;
        if (!parsed.dailyCallPerStaff) parsed.dailyCallPerStaff = 83;
        if (!parsed.dailyPickupPerStaff) parsed.dailyPickupPerStaff = 25;
        if (parsed.missedRatePct === undefined) parsed.missedRatePct = 20;
        if (parsed.plannedWorkDays === undefined) parsed.plannedWorkDays = 27;
        if (parsed.dailyHappyCallPerStaff === undefined) parsed.dailyHappyCallPerStaff = 10;
        if (parsed.targetPickupRatePct === undefined) parsed.targetPickupRatePct = 30;
        if (parsed.targetBookingPer100Pickup === undefined) parsed.targetBookingPer100Pickup = 15;
        if (parsed.targetHappyCallRatePct === undefined) parsed.targetHappyCallRatePct = 25;
        baseConfig = parsed;
      }
    } catch (err) {
      fastify.log.warn(`Failed to read telesale config for ${month}, using default: ${err}`);
    }

    const appliedTeamCode = baseConfig.teamCode || 'BK_TELESALES';
    const appliedTeamName = baseConfig.teamName || (await this.getTeamNameByCode(fastify, appliedTeamCode));

    // Nguồn nhân sự của War Room = thành viên hiện tại của Team được chọn (MOS-BUG-93)
    const activeStaff = await this.getActiveStaffFromTeam(fastify, appliedTeamCode, baseConfig.staffTargets);
    const existingStaffTargets = baseConfig.staffTargets || [];
    const existingTargetMap = new Map(existingStaffTargets.map((st) => [Number(st.legacyStaffId), st]));

    const defaultDoneTarget =
      activeStaff.length > 0 ? Math.round(Number(baseConfig.teamDoneTarget || 450) / activeStaff.length) : 100;

    const reconciledStaffTargets = activeStaff.map((s) => {
      const staffId = Number(s.legacyStaffId);
      const existingItem = existingTargetMap.get(staffId);
      const customTarget = existingItem ? Number(existingItem.doneTarget) : undefined;
      return {
        legacyStaffId: staffId,
        name: s.name,
        doneTarget:
          customTarget !== undefined && !isNaN(customTarget) && customTarget > 0 ? customTarget : defaultDoneTarget,
        avatarUrl: s.avatarUrl || null,
        staffTag: existingItem?.staffTag || 'ACTIVE',
        onboardingDate: existingItem?.onboardingDate ?? null,
        plannedWorkDays: existingItem?.plannedWorkDays ?? null,
        dailyCallTarget: existingItem?.dailyCallTarget ?? null,
        dailyHappyCallTarget: existingItem?.dailyHappyCallTarget ?? null,
      };
    });

    // Tự động chuẩn hóa dữ liệu crmConfig nếu có staffTargets không thuộc Team hoặc thiếu thành viên
    if (hasSavedRow && fastify?.prisma?.crm?.crmConfig?.update) {
      const activeIdsSet = new Set(activeStaff.map((hr) => Number(hr.legacyStaffId)));
      const existingIdsSet = new Set(existingStaffTargets.map((st) => Number(st.legacyStaffId)));

      const hasInvalidStaff = existingStaffTargets.some((st) => !activeIdsSet.has(Number(st.legacyStaffId)));
      const hasMissingStaff = activeStaff.some((hr) => !existingIdsSet.has(Number(hr.legacyStaffId)));
      const missingTeamInfo = !baseConfig.teamCode;

      if (hasInvalidStaff || hasMissingStaff || missingTeamInfo) {
        const updatedValue = JSON.stringify({
          ...baseConfig,
          teamCode: appliedTeamCode,
          teamName: appliedTeamName,
          staffTargets: reconciledStaffTargets,
        });
        fastify.prisma.crm.crmConfig
          .update({
            where: { key: this.getConfigKey(month) },
            data: { value: updatedValue, updatedAt: new Date() },
          })
          .catch((err) => fastify.log.warn(`Auto-repair telesale config error: ${err}`));
      }
    }

    return {
      ...baseConfig,
      month,
      teamCode: appliedTeamCode,
      teamName: appliedTeamName,
      missedRatePct: baseConfig.missedRatePct ?? 20,
      plannedWorkDays: baseConfig.plannedWorkDays ?? 27,
      dailyHappyCallPerStaff: baseConfig.dailyHappyCallPerStaff ?? 10,
      targetPickupRatePct: baseConfig.targetPickupRatePct ?? 30,
      targetBookingPer100Pickup: baseConfig.targetBookingPer100Pickup ?? 15,
      targetHappyCallRatePct: baseConfig.targetHappyCallRatePct ?? 25,
      staffTargets: reconciledStaffTargets,
    };
  }

  static async saveConfig(
    fastify: FastifyInstance,
    config: TelesaleTargetConfigDto,
    options?: { autoScaleStages?: boolean }
  ): Promise<TelesaleTargetConfigDto> {
    const teamDoneTarget = Number(config.teamDoneTarget);
    let stageTargets = {
      '0_30': Number(config.stageTargets?.['0_30'] || 0),
      '31_60': Number(config.stageTargets?.['31_60'] || 0),
      '61_120': Number(config.stageTargets?.['61_120'] || 0),
      gt_120: Number(config.stageTargets?.gt_120 || 0),
    };
    const sumStages = stageTargets['0_30'] + stageTargets['31_60'] + stageTargets['61_120'] + stageTargets.gt_120;

    if (sumStages !== teamDoneTarget) {
      if (options?.autoScaleStages && teamDoneTarget > 0) {
        const base = sumStages > 0 ? stageTargets : DEFAULT_OCTOBER_CONFIG.stageTargets;
        const baseSum = base['0_30'] + base['31_60'] + base['61_120'] + base.gt_120 || 1;
        const s1 = Math.round((base['0_30'] / baseSum) * teamDoneTarget);
        const s2 = Math.round((base['31_60'] / baseSum) * teamDoneTarget);
        const s3 = Math.round((base['61_120'] / baseSum) * teamDoneTarget);
        const s4 = Math.max(0, teamDoneTarget - s1 - s2 - s3);
        stageTargets = { '0_30': s1, '31_60': s2, '61_120': s3, gt_120: s4 };
      } else {
        throw new Error(
          `Tổng mục tiêu Done của 4 nhóm khách hàng (${sumStages}) phải khớp chính xác với KPI Done của Team (${config.teamDoneTarget})!`
        );
      }
    }

    const appliedTeamCode = config.teamCode || 'BK_TELESALES';
    const appliedTeamName = config.teamName || (await this.getTeamNameByCode(fastify, appliedTeamCode));

    // Đảm bảo staffTargets lấy toàn bộ thành viên hiện tại của Team (MOS-BUG-93)
    const activeStaff = await this.getActiveStaffFromTeam(fastify, appliedTeamCode, config.staffTargets);
    const incomingTargetMap = new Map((config.staffTargets || []).map((st) => [Number(st.legacyStaffId), st]));
    const defaultDoneTarget = activeStaff.length > 0 ? Math.round(teamDoneTarget / activeStaff.length) : 100;

    const cleanStaffTargets = activeStaff.map((s) => {
      const staffId = Number(s.legacyStaffId);
      const incoming = incomingTargetMap.get(staffId);
      const customTarget = incoming ? Number(incoming.doneTarget) : undefined;
      return {
        legacyStaffId: staffId,
        name: s.name,
        doneTarget:
          customTarget !== undefined && !isNaN(customTarget) && customTarget > 0 ? customTarget : defaultDoneTarget,
        avatarUrl: s.avatarUrl || null,
        staffTag: incoming?.staffTag || 'ACTIVE',
        onboardingDate: incoming?.onboardingDate ?? null,
        plannedWorkDays: incoming?.plannedWorkDays ?? null,
        dailyCallTarget: incoming?.dailyCallTarget ?? null,
        dailyHappyCallTarget: incoming?.dailyHappyCallTarget ?? null,
      };
    });

    const cleanConfig: TelesaleTargetConfigDto = {
      ...config,
      teamCode: appliedTeamCode,
      teamName: appliedTeamName,
      missedRatePct: config.missedRatePct ?? 20,
      plannedWorkDays: config.plannedWorkDays ?? 27,
      dailyHappyCallPerStaff: config.dailyHappyCallPerStaff ?? 10,
      targetPickupRatePct: config.targetPickupRatePct ?? 30,
      targetBookingPer100Pickup: config.targetBookingPer100Pickup ?? 15,
      targetHappyCallRatePct: config.targetHappyCallRatePct ?? 25,
      stageTargets,
      staffTargets: cleanStaffTargets,
    };

    const key = this.getConfigKey(config.month);
    const value = JSON.stringify(cleanConfig);

    await fastify.prisma.crm.crmConfig.upsert({
      where: { key },
      update: { value, updatedAt: new Date() },
      create: { key, value },
    });

    // Invalidate cached overview for this month
    fastify.cache?.invalidatePattern(`^kpi:telesale-target:overview:${config.month}`);
    this.invalidateOverview(config.month);

    return cleanConfig;
  }

  static async selectTeam(fastify: FastifyInstance, month: string, teamCode: string): Promise<TelesaleTargetConfigDto> {
    if (!teamCode || typeof teamCode !== 'string') {
      throw new Error('Mã team không hợp lệ');
    }
    const currentConfig = await this.getConfig(fastify, month);
    const teamName = await this.getTeamNameByCode(fastify, teamCode);

    const activeStaff = await this.getActiveStaffFromTeam(fastify, teamCode);
    const defaultDoneTarget =
      activeStaff.length > 0 ? Math.round(Number(currentConfig.teamDoneTarget || 450) / activeStaff.length) : 100;

    const newStaffTargets = activeStaff.map((s) => ({
      legacyStaffId: Number(s.legacyStaffId),
      name: s.name,
      doneTarget: defaultDoneTarget,
      avatarUrl: s.avatarUrl || null,
    }));

    const updatedConfig: TelesaleTargetConfigDto = {
      ...currentConfig,
      teamCode,
      teamName,
      staffTargets: newStaffTargets,
    };

    const key = this.getConfigKey(month);
    const value = JSON.stringify(updatedConfig);

    await fastify.prisma.crm.crmConfig.upsert({
      where: { key },
      update: { value, updatedAt: new Date() },
      create: { key, value },
    });

    // Invalidate cached overview for this month
    fastify.cache?.invalidatePattern(`^kpi:telesale-target:overview:${month}`);
    this.invalidateOverview(month);

    return updatedConfig;
  }

  static async cloneConfig(
    fastify: FastifyInstance,
    sourceMonth: string,
    targetMonth: string,
    overwrite = false
  ): Promise<TelesaleTargetConfigDto> {
    const monthRegex = /^\d{4}-\d{2}$/;
    if (!monthRegex.test(sourceMonth) || !monthRegex.test(targetMonth)) {
      throw new Error('Định dạng tháng không hợp lệ (cần định dạng YYYY-MM, ví dụ: 2026-11)');
    }
    if (sourceMonth === targetMonth) {
      throw new Error('Tháng đích phải khác tháng nguồn');
    }

    const targetKey = this.getConfigKey(targetMonth);
    const existing = await fastify.prisma.crm.crmConfig.findUnique({
      where: { key: targetKey },
    });

    if (existing?.value && !overwrite) {
      throw new Error(`Kế hoạch tháng ${targetMonth} đã tồn tại! Vui lòng chọn ghi đè nếu bạn muốn thay thế.`);
    }

    const sourceConfig = await this.getConfig(fastify, sourceMonth);
    const clonedConfig: TelesaleTargetConfigDto = {
      ...sourceConfig,
      month: targetMonth,
    };

    return await this.saveConfig(fastify, clonedConfig);
  }

  static async listConfiguredMonths(fastify: FastifyInstance): Promise<string[]> {
    try {
      const rows = await fastify.prisma.crm.crmConfig.findMany({
        where: {
          key: {
            startsWith: TELESALE_CONFIG_KEY_PREFIX,
          },
        },
        select: { key: true },
      });
      const months = rows
        .map((r) => r.key.replace(TELESALE_CONFIG_KEY_PREFIX, ''))
        .filter((m) => /^\d{4}-\d{2}$/.test(m));

      const currentMonth = getCurrentVietnamMonth();
      if (!months.includes('2026-10')) {
        months.push('2026-10');
      }
      if (!months.includes(currentMonth)) {
        months.push(currentMonth);
      }

      return Array.from(new Set(months)).sort();
    } catch (err) {
      fastify.log.warn(`Failed to list configured telesale months: ${err}`);
      return Array.from(new Set(['2026-10', getCurrentVietnamMonth()])).sort();
    }
  }

  static async calculateTeamWorkDaysPacing(
    fastify: FastifyInstance,
    month: string,
    targetStaffIds: number[],
    nowIct: Date,
    doneTarget: number,
    doneActual: number,
    bookTarget: number,
    bookActual: number,
    incomingTarget?: number,
    incomingActual?: number
  ): Promise<TeamWorkDaysPacingResult> {
    return computeTeamWorkDaysPacing(
      fastify,
      month,
      targetStaffIds,
      nowIct,
      doneTarget,
      doneActual,
      bookTarget,
      bookActual,
      incomingTarget,
      incomingActual
    );
  }
}
