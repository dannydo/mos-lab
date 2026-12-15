import type { FastifyInstance } from 'fastify';
import {
  createDefaultCustomerCare24hSettings,
  getUnconfiguredCare24hFields,
  type CustomerCare24hSettings,
  type CustomerCare24hSettingsResponse,
  type SafeAny,
} from '@mos-lab/shared';
import { recordCareAudit } from './customer-care-24h-audit.service.js';

export const CUSTOMER_CARE_24H_SETTINGS_KEY = 'CUSTOMER_CARE_24H_SETTINGS';

function normalizeNullablePositiveNumber(val: unknown, fallback: number | null): number | null {
  if (val === null || val === undefined || val === '') return null;
  const num = Number(val);
  if (!Number.isFinite(num) || num <= 0) {
    throw new Error('Các ngưỡng SLA / KPI / Follow Up / Cảnh báo phải lớn hơn 0 hoặc để trống (Chưa cấu hình).');
  }
  return num;
}

function normalizePositiveNumber(val: unknown, fallback: number, min = 1): number {
  if (val === undefined || val === null || val === '') return fallback;
  const num = Number(val);
  if (!Number.isFinite(num) || num < min) {
    throw new Error(`Giá trị cấu hình phải >= ${min}.`);
  }
  return num;
}

export function mergeCustomerCare24hSettings(
  raw: Partial<CustomerCare24hSettings> | null | undefined,
  strictValidate = false
): CustomerCare24hSettings {
  const defaults = createDefaultCustomerCare24hSettings();
  if (!raw || typeof raw !== 'object') return defaults;

  const g: SafeAny = raw.general || {};
  const dp: SafeAny = raw.dataPool || {};
  const sla: SafeAny = raw.sla || {};
  const tpl: SafeAny = raw.templates || {};
  const fb: SafeAny = raw.feedback || {};
  const al: SafeAny = raw.alerts || {};
  const perm: SafeAny = raw.permissions || {};

  const parseNullable = (v: unknown, d: number | null) => {
    if (strictValidate) return normalizeNullablePositiveNumber(v, d);
    if (v === null || v === undefined || v === '') return d;
    const n = Number(v);
    return Number.isFinite(n) && n > 0 ? n : d;
  };

  const parseRequired = (v: unknown, d: number, min = 1) => {
    if (strictValidate) return normalizePositiveNumber(v, d, min);
    const n = Number(v);
    return Number.isFinite(n) && n >= min ? n : d;
  };

  return {
    general: {
      enabled: typeof g.enabled === 'boolean' ? g.enabled : defaults.general.enabled,
      triggerDelayHours: parseRequired(g.triggerDelayHours, defaults.general.triggerDelayHours, 1),
      scanLookbackDays: Math.min(
        90,
        Math.round(parseRequired(g.scanLookbackDays, defaults.general.scanLookbackDays, 1))
      ),
      applyAllServices:
        typeof g.applyAllServices === 'boolean' ? g.applyAllServices : defaults.general.applyAllServices,
      applyAllBranches:
        typeof g.applyAllBranches === 'boolean' ? g.applyAllBranches : defaults.general.applyAllBranches,
      excludedStoreIds: Array.isArray(g.excludedStoreIds)
        ? g.excludedStoreIds.map(Number).filter((id: number) => Number.isInteger(id) && id > 0)
        : defaults.general.excludedStoreIds,
      maskCustomerPhone:
        typeof g.maskCustomerPhone === 'boolean' ? g.maskCustomerPhone : defaults.general.maskCustomerPhone,
    },
    dataPool: {
      priorityOrder:
        dp.priorityOrder === 'NEWEST_DONE_FIRST' || dp.priorityOrder === 'OLDEST_DUE_FIRST'
          ? dp.priorityOrder
          : defaults.dataPool.priorityOrder,
      maxActiveLocksPerStaff: Math.round(
        parseRequired(dp.maxActiveLocksPerStaff, defaults.dataPool.maxActiveLocksPerStaff, 1)
      ),
      lockTimeoutMinutes: parseNullable(dp.lockTimeoutMinutes, defaults.dataPool.lockTimeoutMinutes),
      followUpDefaultDelayHours: parseNullable(
        dp.followUpDefaultDelayHours,
        defaults.dataPool.followUpDefaultDelayHours
      ),
      followUpMaxAttempts: parseNullable(dp.followUpMaxAttempts, defaults.dataPool.followUpMaxAttempts),
      autoCreateFollowUpOnNoAnswer:
        typeof dp.autoCreateFollowUpOnNoAnswer === 'boolean'
          ? dp.autoCreateFollowUpOnNoAnswer
          : defaults.dataPool.autoCreateFollowUpOnNoAnswer,
    },
    sla: {
      careSlaHours: parseNullable(sla.careSlaHours, defaults.sla.careSlaHours),
      followUpSlaHours: parseNullable(sla.followUpSlaHours, defaults.sla.followUpSlaHours),
      issueFirstResponseHours: parseNullable(sla.issueFirstResponseHours, defaults.sla.issueFirstResponseHours),
      issueResolutionHours: parseNullable(sla.issueResolutionHours, defaults.sla.issueResolutionHours),
      dailyCareTargetPerStaff: parseNullable(sla.dailyCareTargetPerStaff, defaults.sla.dailyCareTargetPerStaff),
      answerRateTargetPct: parseNullable(sla.answerRateTargetPct, defaults.sla.answerRateTargetPct),
    },
    templates: {
      careTemplates: Array.isArray(tpl.careTemplates)
        ? tpl.careTemplates
            .filter((item: SafeAny) => item && typeof item.title === 'string' && typeof item.body === 'string')
            .map((item: SafeAny, idx: number) => ({
              id: String(item.id || `tpl-${idx + 1}`),
              title: String(item.title).trim(),
              serviceCategory: ['ALL', 'NEW', 'REFILL', 'OTHER'].includes(item.serviceCategory)
                ? item.serviceCategory
                : 'ALL',
              channel: ['CALL', 'ZALO', 'SMS', 'FACEBOOK', 'IN_PERSON', 'OTHER'].includes(item.channel)
                ? item.channel
                : 'CALL',
              body: String(item.body).trim(),
              isActive: typeof item.isActive === 'boolean' ? item.isActive : true,
            }))
        : defaults.templates.careTemplates,
    },
    feedback: {
      ratingScaleMax: parseNullable(fb.ratingScaleMax, defaults.feedback.ratingScaleMax),
      positiveTags: Array.isArray(fb.positiveTags)
        ? fb.positiveTags.map((t: unknown) => String(t).trim()).filter(Boolean)
        : defaults.feedback.positiveTags,
      issueTags: Array.isArray(fb.issueTags)
        ? fb.issueTags.map((t: unknown) => String(t).trim()).filter(Boolean)
        : defaults.feedback.issueTags,
      requireNoteOnNegativeFeedback:
        typeof fb.requireNoteOnNegativeFeedback === 'boolean'
          ? fb.requireNoteOnNegativeFeedback
          : defaults.feedback.requireNoteOnNegativeFeedback,
    },
    alerts: {
      overdueCareAlertCount: parseNullable(al.overdueCareAlertCount, defaults.alerts.overdueCareAlertCount),
      slaBreachAlertHours: parseNullable(al.slaBreachAlertHours, defaults.alerts.slaBreachAlertHours),
      unclaimedPoolAlertCount: parseNullable(al.unclaimedPoolAlertCount, defaults.alerts.unclaimedPoolAlertCount),
      notifyOnUrgentIssue:
        typeof al.notifyOnUrgentIssue === 'boolean' ? al.notifyOnUrgentIssue : defaults.alerts.notifyOnUrgentIssue,
    },
    permissions: {
      adminOnlyEnforced:
        typeof perm.adminOnlyEnforced === 'boolean' ? perm.adminOnlyEnforced : defaults.permissions.adminOnlyEnforced,
      roleMatrix: Array.isArray(perm.roleMatrix)
        ? perm.roleMatrix
            .filter((r: SafeAny) => r && typeof r.role === 'string')
            .map((r: SafeAny) => ({
              role: String(r.role).trim().toLowerCase(),
              canViewDashboard: Boolean(r.canViewDashboard),
              canWorkstation: Boolean(r.canWorkstation),
              canManageFollowUp: Boolean(r.canManageFollowUp),
              canManageIssues: Boolean(r.canManageIssues),
              canViewHistory: Boolean(r.canViewHistory),
              canEditSettings: Boolean(r.canEditSettings),
            }))
        : defaults.permissions.roleMatrix,
    },
  };
}

export async function getCustomerCare24hSettings(fastify: FastifyInstance): Promise<CustomerCare24hSettingsResponse> {
  const row = await fastify.prisma.crm.crmConfig.findUnique({
    where: { key: CUSTOMER_CARE_24H_SETTINGS_KEY },
  });

  let parsed: Partial<CustomerCare24hSettings> | null = null;
  if (row?.value) {
    try {
      parsed = JSON.parse(row.value) as Partial<CustomerCare24hSettings>;
    } catch {
      parsed = null;
    }
  }

  const settings = mergeCustomerCare24hSettings(parsed, false);
  return {
    settings,
    unconfiguredFields: getUnconfiguredCare24hFields(settings),
    updatedAt: row?.updatedAt ? row.updatedAt.toISOString() : null,
  };
}

export async function updateCustomerCare24hSettings(
  fastify: FastifyInstance,
  payload: Partial<CustomerCare24hSettings>,
  actor: { id: number; displayName: string }
): Promise<CustomerCare24hSettingsResponse> {
  const previous = await getCustomerCare24hSettings(fastify);
  const nextSettings = mergeCustomerCare24hSettings(payload, true);

  const saved = await fastify.prisma.crm.crmConfig.upsert({
    where: { key: CUSTOMER_CARE_24H_SETTINGS_KEY },
    create: {
      key: CUSTOMER_CARE_24H_SETTINGS_KEY,
      value: JSON.stringify(nextSettings),
    },
    update: {
      value: JSON.stringify(nextSettings),
    },
  });

  await recordCareAudit(fastify, {
    entityType: 'SETTINGS',
    entityId: saved.id,
    action: 'SETTINGS_UPDATED',
    actorStaffId: actor.id,
    actorName: actor.displayName,
    before: previous.settings,
    after: nextSettings,
  });

  return {
    settings: nextSettings,
    unconfiguredFields: getUnconfiguredCare24hFields(nextSettings),
    updatedAt: saved.updatedAt.toISOString(),
  };
}
