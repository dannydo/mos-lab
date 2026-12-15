import type { FastifyInstance } from 'fastify';
import {
  getUnconfiguredCare24hFields,
  interpolateCareTemplate,
  maskPhoneNumber,
  type CustomerCare24hSettings,
  type CustomerCare24hSuggestedTemplate,
  type CustomerCare24hWorkstationContext,
  type CustomerCare24hWorkstationProfile,
  type CustomerCareChannel,
  type CustomerCareIssueCategory,
  type CustomerCareIssueSeverity,
  type CustomerCareIssueStage,
  type CustomerCareOutcome,
  type CustomerCareSentiment,
  type CustomerCareTaskStatus,
  type SafeAny,
} from '@mos-lab/shared';
import { fetchCustomerProfileAndBalances } from '../customers/routes/detail/customer-detailed-balances.helper.js';
import { fetchStaffNameMap, mapTaskToSummary } from './customer-care-24h-enrichment.helper.js';

function mapRecentOrders(rows: SafeAny[]): CustomerCare24hWorkstationProfile['recentOrders'] {
  return rows.map((o) => ({
    orderId: Number(o.orderId),
    bookingDate: o.bookingDate ? new Date(o.bookingDate).toISOString() : null,
    totalPrice: Number(o.totalPrice || 0),
    serviceNames: String(o.serviceNames || 'Dịch vụ'),
    storeName: o.storeName ? String(o.storeName) : null,
    technicianName: o.technicianName ? String(o.technicianName) : null,
  }));
}

function mapPriorCareLogs(
  rows: SafeAny[],
  careStaffMap: Map<number, string>
): CustomerCare24hWorkstationProfile['priorCareLogs'] {
  return rows.map((c) => ({
    id: c.id,
    orderId: c.orderId,
    status: c.status as CustomerCareTaskStatus,
    careChannel: (c.careChannel as CustomerCareChannel) || null,
    careOutcome: (c.careOutcome as CustomerCareOutcome) || null,
    feedbackSentiment: (c.feedbackSentiment as CustomerCareSentiment) || null,
    careNote: c.careNote ?? null,
    handledByStaffName: c.handledByStaffId ? careStaffMap.get(c.handledByStaffId) || null : null,
    completedAt: c.completedAt ? c.completedAt.toISOString() : null,
    doneAt: c.doneAt.toISOString(),
  }));
}

function mapRecentIssues(rows: SafeAny[]): CustomerCare24hWorkstationProfile['recentIssues'] {
  return rows.map((i) => ({
    id: i.id,
    issueCode: i.issueCode,
    title: i.title,
    category: i.category as CustomerCareIssueCategory,
    severity: i.severity as CustomerCareIssueSeverity,
    stage: i.stage as CustomerCareIssueStage,
    createdAt: i.createdAt.toISOString(),
  }));
}

export async function loadWorkstationProfile(
  fastify: FastifyInstance,
  customerId: number,
  maskPhone: boolean
): Promise<CustomerCare24hWorkstationProfile> {
  let core: SafeAny = null;
  try {
    core = await fetchCustomerProfileAndBalances(fastify, customerId, customerId);
  } catch {
    core = null;
  }

  const [recentOrderRows, priorCareRows, recentIssueRows] = await Promise.all([
    fastify.prisma.legacy.$queryRawUnsafe<SafeAny[]>(
      `
      SELECT
        o.id AS orderId,
        COALESCE(ro.actual_booking_date_end, o.booking_date_start) AS bookingDate,
        o.total_price AS totalPrice,
        COALESCE(csl.client_store_name, CONCAT('CN #', COALESCE(o.client_store_id, 0))) AS storeName,
        GROUP_CONCAT(DISTINCT COALESCE(NULLIF(TRIM(sl.service_name), ''), s.service_key) ORDER BY os.id SEPARATOR ', ') AS serviceNames,
        SUBSTRING_INDEX(GROUP_CONCAT(NULLIF(TRIM(tech_up.full_name), '') ORDER BY os.id SEPARATOR '||'), '||', 1) AS technicianName
      FROM \`order\` o
      LEFT JOIN report_order ro ON ro.order_id = o.id
      LEFT JOIN order_service os ON os.order_id = o.id
      LEFT JOIN service s ON s.id = os.service_id
      LEFT JOIN service_language sl ON sl.service_id = s.id AND sl.language_id = 1
      LEFT JOIN client_store_language csl ON csl.client_store_id = o.client_store_id AND csl.language_id = 1
      LEFT JOIN user_profile tech_up ON tech_up.user_id = os.assigned_staff_id
      WHERE o.user_id = ? AND o.order_state = 'Completed'
      GROUP BY o.id, bookingDate, o.total_price, storeName
      ORDER BY bookingDate DESC, o.id DESC
      LIMIT 10
      `,
      customerId
    ),
    fastify.prisma.crm.crmCustomerCareTask.findMany({
      where: { customerId },
      orderBy: [{ doneAt: 'desc' }, { id: 'desc' }],
      take: 10,
    }),
    fastify.prisma.crm.crmCustomerCareIssue.findMany({
      where: { customerId },
      orderBy: [{ createdAt: 'desc' }],
      take: 10,
    }),
  ]);

  const careStaffMap = await fetchStaffNameMap(
    fastify,
    priorCareRows.map((c) => c.handledByStaffId)
  );

  if (!core || core.notFound) {
    return {
      customerId,
      name: `KH #${customerId}`,
      phone: '',
      email: null,
      avatar: null,
      totalVisits: recentOrderRows.length,
      totalSpent: 0,
      avgFrequency: 0,
      lastVisit: null,
      daysSinceLastVisit: null,
      onlineConsultant: 'Chưa phân bổ',
      comboEntitlements: {
        bucket: null,
        normalCount: 0,
        retainCount: 0,
        expiryDate: null,
        comboWalletBalance: 0,
        comboBalances: [],
        elsaReservation: null,
      },
      recentOrders: mapRecentOrders(recentOrderRows),
      priorCareLogs: mapPriorCareLogs(priorCareRows, careStaffMap),
      recentIssues: mapRecentIssues(recentIssueRows),
    };
  }

  const rawBalances: SafeAny[] = Array.isArray(core.comboBalances) ? core.comboBalances : [];
  const comboWalletBalance = rawBalances.reduce(
    (sum, cb) => sum + Number(cb.totalNormalBalanceAmount || 0) + Number(cb.totalRetainBalanceAmount || 0),
    0
  );

  const row = core.row || {};
  const rawPhone = String(row.phone || '');
  const lastCompleted =
    core.completedServiceOrders?.[0]?.bookingDate || core.completedOrders?.[0]?.bookingDate || row.lastVisit || null;

  return {
    customerId: Number(row.id || customerId),
    name: String(row.name || `KH #${customerId}`),
    phone: maskPhone ? maskPhoneNumber(rawPhone) : rawPhone,
    email: row.email ? String(row.email) : null,
    avatar: row.avatar ? String(row.avatar) : null,
    totalVisits: Number(core.totalVisits || 0),
    totalSpent: Number(core.totalSpent || 0),
    avgFrequency: Number(core.avgFrequency || 0),
    lastVisit: lastCompleted ? new Date(lastCompleted).toISOString() : null,
    daysSinceLastVisit:
      row.daysSinceLastVisit !== null && row.daysSinceLastVisit !== undefined ? Number(row.daysSinceLastVisit) : null,
    onlineConsultant: String(core.onlineConsultantName || 'Chưa phân bổ'),
    comboEntitlements: {
      bucket: row.bucket ? String(row.bucket) : null,
      normalCount: Number(row.normalCount || 0),
      retainCount: Number(row.retainCount || 0),
      expiryDate: row.expiryDate ? new Date(row.expiryDate).toISOString() : null,
      comboWalletBalance,
      comboBalances: rawBalances.map((cb, idx) => ({
        id: idx + 1,
        serviceName: String(cb.serviceName || cb.serviceKey || 'Combo'),
        normalRemaining: Number(cb.normalCount || 0),
        retainRemaining: Number(cb.retainCount || 0),
        totalNormalBalanceAmount: Number(cb.totalNormalBalanceAmount || 0),
        totalRetainBalanceAmount: Number(cb.totalRetainBalanceAmount || 0),
        expiryDate: cb.dateExpired ? new Date(cb.dateExpired).toISOString() : null,
      })),
      elsaReservation: core.elsaReservation
        ? {
            status: core.elsaReservation.status,
            reservationType: core.elsaReservation.reservationType,
            reason: core.elsaReservation.reason ?? null,
            endDate: core.elsaReservation.endDate ? core.elsaReservation.endDate.toISOString() : null,
          }
        : null,
    },
    recentOrders: mapRecentOrders(recentOrderRows),
    priorCareLogs: mapPriorCareLogs(priorCareRows, careStaffMap),
    recentIssues: mapRecentIssues(recentIssueRows),
  };
}

export function buildSuggestedTemplates(
  settings: CustomerCare24hSettings,
  task: SafeAny,
  profile: CustomerCare24hWorkstationProfile
): CustomerCare24hSuggestedTemplate[] {
  const comboSummary =
    profile.comboEntitlements.normalCount > 0 || profile.comboEntitlements.retainCount > 0
      ? `${profile.comboEntitlements.normalCount} lượt Mới · ${profile.comboEntitlements.retainCount} lượt Dặm`
      : 'chưa có gói Combo hoạt động';

  return settings.templates.careTemplates
    .filter((t) => t.isActive && (t.serviceCategory === 'ALL' || t.serviceCategory === task.serviceCategory))
    .map((t) => ({
      id: t.id,
      title: t.title,
      channel: t.channel,
      renderedBody: interpolateCareTemplate(t.body, {
        customerName: profile.name,
        branchName: task.storeName || 'Wings Lashes',
        serviceName: task.serviceNames || 'dịch vụ',
        technicianName: task.technicianName || 'Chuyên Viên',
        comboSummary,
      }),
    }));
}

export async function hydrateWorkstationContext(
  fastify: FastifyInstance,
  task: SafeAny | null,
  reusedActiveLock: boolean,
  poolReadyCount: number,
  settings: CustomerCare24hSettings
): Promise<CustomerCare24hWorkstationContext> {
  const unconfiguredFields = getUnconfiguredCare24hFields(settings);
  if (!task) {
    return {
      task: null,
      reusedActiveLock: false,
      poolReadyCount,
      customerProfile: null,
      suggestedTemplates: [],
      settingsSnapshot: settings,
      unconfiguredFields,
    };
  }

  const [staffMap, profile] = await Promise.all([
    fetchStaffNameMap(fastify, [task.lockedByStaffId, task.handledByStaffId]),
    loadWorkstationProfile(fastify, task.customerId, settings.general.maskCustomerPhone),
  ]);

  return {
    task: mapTaskToSummary(task, staffMap),
    reusedActiveLock,
    poolReadyCount,
    customerProfile: profile,
    suggestedTemplates: buildSuggestedTemplates(settings, task, profile),
    settingsSnapshot: settings,
    unconfiguredFields,
  };
}
