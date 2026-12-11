import type { FastifyInstance } from 'fastify';
import type {
  Cskh24hDataCoverageMeta,
  Cskh24hQueryParams,
  Cskh24hRangePreset,
  Cskh24hReportResponse,
  Cskh24hStoreOption,
  Cskh24hVisitRecord,
  Cskh24hVisitsQueryParams,
  Cskh24hVisitsResponse,
} from '@mos-lab/shared';
import { cachedOrCompute } from '../../plugins/cache.js';
import {
  aggregateCskh24hVisits,
  isMessageOnlyCallNote,
  matchesDrilldownFilter,
  type RawContactEvent,
  type RawFollowupOrder,
  type RawIssueTicket,
  type RawLashVisit,
  type RawLegacyIssueNote,
  type RawSurveyRating,
  type StaffTeamMeta,
} from './cskh-24h-classifier.js';

/* eslint-disable @typescript-eslint/no-explicit-any -- raw SQL query rows from Prisma $queryRawUnsafe are dynamically typed. */
type SafeAny = any;

const REPORT_CACHE_TTL_MS = 180_000;
const YMD_RE = /^\d{4}-\d{2}-\d{2}$/;

interface BaseDataset {
  dateFrom: string;
  dateTo: string;
  visits: RawLashVisit[];
  contacts: RawContactEvent[];
  followupOrders: RawFollowupOrder[];
  issueTickets: RawIssueTicket[];
  legacyIssueNotes: RawLegacyIssueNote[];
  surveyRatings: RawSurveyRating[];
  staffMap: Map<number, StaffTeamMeta>;
  stores: Cskh24hStoreOption[];
  dataCoverage: Cskh24hDataCoverageMeta;
}

function formatLocalYmd(dt: Date): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Ho_Chi_Minh',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(dt);
  const year = parts.find((p) => p.type === 'year')?.value || '2026';
  const month = parts.find((p) => p.type === 'month')?.value || '01';
  const day = parts.find((p) => p.type === 'day')?.value || '01';
  return `${year}-${month}-${day}`;
}

function shiftMonthStart(ymd: string, monthsBack: number): string {
  const [yStr, mStr] = ymd.split('-');
  const d = new Date(Date.UTC(Number(yStr), Number(mStr) - 1 - monthsBack, 1));
  return d.toISOString().slice(0, 10);
}

function addDaysYmd(ymd: string, days: number): string {
  const dt = new Date(`${ymd}T00:00:00Z`);
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString().slice(0, 10);
}

export function resolveCskh24hDateRange(params: Cskh24hQueryParams): {
  preset: Cskh24hRangePreset;
  dateFrom: string;
  dateTo: string;
} {
  const todayYmd = formatLocalYmd(new Date());
  const preset: Cskh24hRangePreset =
    params.preset && ['3m', '6m', '12m', 'custom'].includes(params.preset) ? params.preset : '6m';

  if (
    preset === 'custom' &&
    params.dateFrom &&
    params.dateTo &&
    YMD_RE.test(params.dateFrom) &&
    YMD_RE.test(params.dateTo)
  ) {
    return params.dateFrom <= params.dateTo
      ? { preset, dateFrom: params.dateFrom, dateTo: params.dateTo }
      : { preset, dateFrom: params.dateTo, dateTo: params.dateFrom };
  }

  const monthsBack = preset === '3m' ? 2 : preset === '12m' ? 11 : 5;
  return {
    preset: preset === 'custom' ? '6m' : preset,
    dateFrom: shiftMonthStart(todayYmd, monthsBack),
    dateTo: todayYmd,
  };
}

function normalizeStoreFilter(storeId?: number | string | 'ALL'): number | null {
  if (storeId === undefined || storeId === null || storeId === '' || storeId === 'ALL') return null;
  const parsed = Number(storeId);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : null;
}

function normalizeSearchTerm(input?: string): string {
  return (input || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd');
}

function escapeCsvCell(val: unknown): string {
  const str = val === null || val === undefined ? '' : String(val);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export class Cskh24hService {
  private async loadBaseDataset(
    fastify: FastifyInstance,
    dateFrom: string,
    dateTo: string,
    storeId: number | null
  ): Promise<BaseDataset> {
    const cacheKey = `cskh-24h:dataset:${dateFrom}:${dateTo}:${storeId ?? 'ALL'}`;
    return cachedOrCompute(
      fastify as SafeAny,
      cacheKey,
      REPORT_CACHE_TTL_MS,
      async () => {
        const contactEnd = addDaysYmd(dateTo, 4);
        const followupEnd = addDaysYmd(dateTo, 7);
        const storeWhere = storeId ? `AND o.client_store_id = ${storeId}` : '';

        const [
          visitRows,
          storeRows,
          followupRows,
          warrantyRows,
          legacyNoteRows,
          excludedSpeedRows,
          staffRows,
          teamMemberRows,
          crmCallRows,
          omicallRows,
          locaRows,
          crmTicketRows,
          surveyRows,
          coverageRows,
        ] = await Promise.all([
          // 1. Completed lash visits (Normal + Retain, LashesTop + LashesUnder)
          fastify.prisma.legacy.$queryRawUnsafe<SafeAny[]>(
            `
            SELECT
              o.id AS orderId,
              o.user_id AS customerId,
              COALESCE(NULLIF(TRIM(up.full_name), ''), NULLIF(TRIM(up.first_name), ''), up.username, CONCAT('KH #', o.user_id)) AS customerName,
              COALESCE(up.username, '') AS customerPhone,
              DATE_FORMAT(DATE(COALESCE(ro.actual_booking_date_start, o.booking_date_start)), '%Y-%m-%d') AS visitDate,
              COALESCE(o.client_store_id, 0) AS storeId,
              COALESCE(csl.client_store_name, CONCAT('CN #', COALESCE(o.client_store_id, 0))) AS storeName,
              MAX(CASE WHEN s.service_type = 'Normal' THEN 1 ELSE 0 END) AS hasNormal,
              GROUP_CONCAT(DISTINCT COALESCE(sl.service_name, s.service_key) ORDER BY os.id SEPARATOR ', ') AS serviceNames,
              SUBSTRING_INDEX(GROUP_CONCAT(NULLIF(TRIM(tech_up.full_name), '') ORDER BY os.id SEPARATOR '||'), '||', 1) AS technicianName
            FROM \`order\` o
            LEFT JOIN report_order ro ON ro.order_id = o.id
            JOIN order_service os ON os.order_id = o.id
            JOIN service s ON s.id = os.service_id
            LEFT JOIN service_language sl ON sl.service_id = s.id AND sl.language_id = 1
            LEFT JOIN client_store_language csl ON csl.client_store_id = o.client_store_id AND csl.language_id = 1
            LEFT JOIN user_profile up ON up.user_id = o.user_id
            LEFT JOIN user_profile tech_up ON tech_up.user_id = os.assigned_staff_id
            WHERE o.order_state = 'Completed'
              AND s.service_type IN ('Normal', 'Retain')
              AND s.service_group IN ('LashesTop', 'LashesUnder')
              AND DATE(COALESCE(ro.actual_booking_date_start, o.booking_date_start)) BETWEEN ? AND ?
              ${storeWhere}
            GROUP BY o.id, o.user_id, customerName, customerPhone, visitDate, storeId, storeName
            ORDER BY visitDate DESC, o.id DESC
            `,
            dateFrom,
            dateTo
          ),
          // 2. Stores list
          fastify.prisma.legacy.$queryRawUnsafe<SafeAny[]>(
            `
            SELECT cs.id, COALESCE(csl.client_store_name, CONCAT('CN #', cs.id)) AS name, cs.is_disabled AS isDisabled
            FROM client_store cs
            LEFT JOIN client_store_language csl ON csl.client_store_id = cs.id AND csl.language_id = 1
            WHERE cs.is_academy = 0
            ORDER BY cs.is_disabled ASC, cs.position ASC, cs.id ASC
            `
          ),
          // 3. Subsequent non-cancelled orders in [dateFrom, dateTo + 7d]
          fastify.prisma.legacy.$queryRawUnsafe<SafeAny[]>(
            `
            SELECT
              o2.id AS orderId,
              o2.user_id AS customerId,
              DATE_FORMAT(DATE(o2.date_created), '%Y-%m-%d') AS createdDate,
              DATE_FORMAT(DATE(o2.booking_date_start), '%Y-%m-%d') AS bookingDate
            FROM \`order\` o2
            WHERE o2.order_state NOT IN ('Cancelled', 'Cancel')
              AND DATE(o2.date_created) BETWEEN ? AND ?
            `,
            dateFrom,
            followupEnd
          ),
          // 4. Actual 6-day warranty return tickets (opt_id = 472 ONLY; excludes 471 speed issues)
          fastify.prisma.legacy.$queryRawUnsafe<SafeAny[]>(
            `
            SELECT DISTINCT ut.last_order_id AS orderId
            FROM user_ticket ut
            WHERE ut.type = 'order_issue'
              AND ut.ticket_type_attribute_option_id = 472
              AND ut.last_order_id IS NOT NULL
              AND DATE(ut.date_created) >= ?
            `,
            dateFrom
          ),
          // 5. Legacy issue notes (is_issue = 1)
          fastify.prisma.legacy.$queryRawUnsafe<SafeAny[]>(
            `
            SELECT user_id AS customerId, DATE_FORMAT(DATE(date_created), '%Y-%m-%d') AS noteDate
            FROM user_note
            WHERE is_issue = 1
              AND DATE(date_created) BETWEEN ? AND ?
            `,
            dateFrom,
            followupEnd
          ),
          // 6. Count excluded internal speed tickets (opt_id = 471) for transparency
          fastify.prisma.legacy.$queryRawUnsafe<SafeAny[]>(
            `
            SELECT COUNT(*) AS cnt
            FROM user_ticket
            WHERE type = 'order_issue'
              AND ticket_type_attribute_option_id = 471
              AND DATE(date_created) BETWEEN ? AND ?
            `,
            dateFrom,
            followupEnd
          ),
          // 7. CRM staff
          fastify.prisma.crm.crmStaff.findMany({
            select: { id: true, displayName: true, username: true, role: true, isActive: true },
          }),
          // 8. CRM team memberships
          fastify.prisma.crm.$queryRawUnsafe<SafeAny[]>(
            `
            SELECT tm.crm_staff_id AS staffId, t.code AS teamCode, tm.is_active AS isActive
            FROM crm_team_members tm
            JOIN crm_teams t ON t.id = tm.team_id
            WHERE tm.crm_staff_id IS NOT NULL
            `
          ),
          // 9. CRM call logs
          fastify.prisma.crm.$queryRawUnsafe<SafeAny[]>(
            `
            SELECT
              legacy_user_id AS customerId,
              DATE_FORMAT(DATE(created_at), '%Y-%m-%d') AS eventDate,
              call_result AS callResult,
              staff_id AS staffId,
              note,
              call_uuid AS callUuid
            FROM crm_call_logs
            WHERE call_type IN ('OUTBOUND', 'PHONE')
              AND DATE(created_at) BETWEEN ? AND ?
            `,
            dateFrom,
            contactEnd
          ),
          // 10. OmiCall outbound CDR logs
          fastify.prisma.crm.$queryRawUnsafe<SafeAny[]>(
            `
            SELECT
              legacy_user_id AS customerId,
              DATE_FORMAT(DATE(COALESCE(time_start_call, created_at)), '%Y-%m-%d') AS eventDate,
              status,
              duration,
              bill_sec AS billSec,
              staff_id AS staffId,
              call_uuid AS callUuid,
              customer_satisfaction_score AS csatScore
            FROM crm_omicall_logs
            WHERE direction = 'outbound'
              AND legacy_user_id IS NOT NULL
              AND DATE(COALESCE(time_start_call, created_at)) BETWEEN ? AND ?
            `,
            dateFrom,
            contactEnd
          ),
          // 11. LoCa 24h/now touchpoints
          fastify.prisma.crm.$queryRawUnsafe<SafeAny[]>(
            `
            SELECT
              legacy_user_id AS customerId,
              DATE_FORMAT(DATE(COALESCE(checked_at, updated_at)), '%Y-%m-%d') AS eventDate,
              status,
              checked_by_staff_id AS staffId,
              note
            FROM crm_loca_touchpoints
            WHERE touchpoint_key IN ('now', '24h')
              AND DATE(COALESCE(checked_at, updated_at)) BETWEEN ? AND ?
            `,
            dateFrom,
            contactEnd
          ),
          // 12. CRM CS tickets
          fastify.prisma.crm.$queryRawUnsafe<SafeAny[]>(
            `SELECT DISTINCT order_id AS orderId FROM crm_cs_tickets WHERE order_id IS NOT NULL`
          ),
          // 13. CRM survey ratings
          fastify.prisma.crm.$queryRawUnsafe<SafeAny[]>(
            `SELECT order_id AS orderId, overall_rating AS overallRating FROM crm_survey_ratings`
          ),
          // 14. Data coverage meta
          fastify.prisma.crm.$queryRawUnsafe<SafeAny[]>(
            `
            SELECT
              (SELECT DATE_FORMAT(MIN(DATE(created_at)), '%Y-%m-%d') FROM crm_call_logs) AS crmMin,
              (SELECT DATE_FORMAT(MAX(DATE(created_at)), '%Y-%m-%d') FROM crm_call_logs) AS crmMax,
              (SELECT DATE_FORMAT(MIN(DATE(COALESCE(time_start_call, created_at))), '%Y-%m-%d') FROM crm_omicall_logs WHERE direction = 'outbound' AND COALESCE(time_start_call, created_at) >= '2026-01-01') AS omiMin,
              (SELECT DATE_FORMAT(MAX(DATE(COALESCE(time_start_call, created_at))), '%Y-%m-%d') FROM crm_omicall_logs WHERE direction = 'outbound' AND COALESCE(time_start_call, created_at) >= '2026-01-01') AS omiMax,
              (SELECT COUNT(*) FROM crm_happy_call_tasks) AS hcTotal,
              (SELECT COUNT(*) FROM crm_happy_call_tasks WHERE status = 'COMPLETED') AS hcDone
            `
          ),
        ]);

        // Build staff map with active & all team codes
        const teamLookup = new Map<number, { active: string[]; all: string[] }>();
        for (const tm of teamMemberRows) {
          const sid = Number(tm.staffId);
          if (!sid) continue;
          const entry = teamLookup.get(sid) || { active: [], all: [] };
          entry.all.push(String(tm.teamCode || ''));
          if (Number(tm.isActive) === 1) {
            entry.active.push(String(tm.teamCode || ''));
          }
          teamLookup.set(sid, entry);
        }

        const staffMap = new Map<number, StaffTeamMeta>();
        for (const s of staffRows) {
          const teams = teamLookup.get(s.id) || { active: [], all: [] };
          staffMap.set(s.id, {
            staffId: s.id,
            staffName: s.displayName || s.username || `NV #${s.id}`,
            role: s.role || 'staff',
            isActive: Boolean(s.isActive),
            activeTeamCodes: teams.active,
            allTeamCodes: teams.all,
          });
        }

        // Index OmiCall events so linked crm_call_logs don't duplicate or downgrade OmiCall verification
        const omiUuidSet = new Set<string>();
        const omiCustDaySet = new Set<string>();
        const contacts: RawContactEvent[] = [];

        for (const row of omicallRows) {
          const customerId = Number(row.customerId);
          const eventDate = String(row.eventDate || '');
          if (!customerId || !eventDate) continue;
          if (row.callUuid) omiUuidSet.add(String(row.callUuid));
          omiCustDaySet.add(`${customerId}:${eventDate}`);
          const answered =
            String(row.status || '').toUpperCase() === 'ANSWER' &&
            (Number(row.billSec) > 0 || Number(row.duration) > 0);
          contacts.push({
            customerId,
            eventDate,
            channel: 'OMICALL',
            answered,
            staffId: row.staffId ? Number(row.staffId) : null,
            note: null,
            csatScore: row.csatScore !== null && row.csatScore !== undefined ? Number(row.csatScore) : null,
          });
        }

        for (const row of crmCallRows) {
          const customerId = Number(row.customerId);
          const eventDate = String(row.eventDate || '');
          if (!customerId || !eventDate) continue;
          const callResult = String(row.callResult || '').toUpperCase();
          const note = row.note ? String(row.note) : null;
          const hasOmiMatch =
            (row.callUuid && omiUuidSet.has(String(row.callUuid))) || omiCustDaySet.has(`${customerId}:${eventDate}`);
          const isMsgOnly = !hasOmiMatch && callResult === 'ANSWERED' && isMessageOnlyCallNote(note);

          contacts.push({
            customerId,
            eventDate,
            channel: isMsgOnly ? 'MESSAGE_ONLY' : hasOmiMatch ? 'OMICALL' : 'CRM_LOG',
            answered: !isMsgOnly && callResult === 'ANSWERED',
            staffId: row.staffId ? Number(row.staffId) : null,
            note,
            csatScore: null,
          });
        }

        for (const row of locaRows) {
          const customerId = Number(row.customerId);
          const eventDate = String(row.eventDate || '');
          if (!customerId || !eventDate) continue;
          const status = row.status ? String(row.status).toUpperCase() : null;
          const isMsgOnly = status === 'MESSAGED';
          contacts.push({
            customerId,
            eventDate,
            channel: isMsgOnly ? 'MESSAGE_ONLY' : 'LOCA_TOUCHPOINT',
            answered: status === 'SUCCESS' || status === 'BOOKED',
            staffId: row.staffId ? Number(row.staffId) : null,
            note: row.note ? String(row.note) : null,
            csatScore: null,
          });
        }

        const visits: RawLashVisit[] = visitRows.map((v) => ({
          orderId: Number(v.orderId),
          customerId: Number(v.customerId),
          customerName: String(v.customerName || ''),
          customerPhone: String(v.customerPhone || ''),
          visitDate: String(v.visitDate || ''),
          storeId: Number(v.storeId || 0),
          storeName: String(v.storeName || ''),
          serviceCategory: Number(v.hasNormal) === 1 ? 'NEW' : 'REFILL',
          serviceNames: String(v.serviceNames || ''),
          technicianName: v.technicianName ? String(v.technicianName) : null,
        }));

        const followupOrders: RawFollowupOrder[] = followupRows.map((r) => ({
          orderId: Number(r.orderId),
          customerId: Number(r.customerId),
          createdDate: String(r.createdDate || ''),
          bookingDate: String(r.bookingDate || ''),
        }));

        const issueTickets: RawIssueTicket[] = [
          ...warrantyRows.map((r) => ({ orderId: Number(r.orderId), kind: 'WARRANTY_6D' as const })),
          ...crmTicketRows.map((r) => ({ orderId: Number(r.orderId), kind: 'CRM_CS_TICKET' as const })),
        ];

        const legacyIssueNotes: RawLegacyIssueNote[] = legacyNoteRows.map((r) => ({
          customerId: Number(r.customerId),
          noteDate: String(r.noteDate || ''),
        }));

        const surveyRatings: RawSurveyRating[] = surveyRows.map((r) => ({
          orderId: Number(r.orderId),
          overallRating: Number(r.overallRating || 5),
        }));

        const stores: Cskh24hStoreOption[] = storeRows.map((s) => ({
          id: Number(s.id),
          name: String(s.name || `CN #${s.id}`),
          isDisabled: Boolean(s.isDisabled),
        }));

        const cov = coverageRows[0] || {};
        const dataCoverage: Cskh24hDataCoverageMeta = {
          dateFrom,
          dateTo,
          crmCallLogMinDate: cov.crmMin ? String(cov.crmMin) : null,
          crmCallLogMaxDate: cov.crmMax ? String(cov.crmMax) : null,
          omicallOutboundMinDate: cov.omiMin ? String(cov.omiMin) : null,
          omicallOutboundMaxDate: cov.omiMax ? String(cov.omiMax) : null,
          omicallOutboundRampDate: '2026-12-01',
          happyCallTasksTotal: Number(cov.hcTotal || 0),
          happyCallTasksCompleted: Number(cov.hcDone || 0),
          excludedSpeedTicketCount: Number(excludedSpeedRows[0]?.cnt || 0),
        };

        return {
          dateFrom,
          dateTo,
          visits,
          contacts,
          followupOrders,
          issueTickets,
          legacyIssueNotes,
          surveyRatings,
          staffMap,
          stores,
          dataCoverage,
        };
      },
      { swrMs: 60_000 }
    );
  }

  private async computeFiltered(fastify: FastifyInstance, params: Cskh24hQueryParams) {
    const { dateFrom, dateTo } = resolveCskh24hDateRange(params);
    const storeId = normalizeStoreFilter(params.storeId);
    const serviceType =
      params.serviceType && ['ALL', 'NEW', 'REFILL'].includes(params.serviceType) ? params.serviceType : 'ALL';
    const teamGroup =
      params.teamGroup && ['ALL', 'TELESALES', 'CSKH', 'OTHER'].includes(params.teamGroup) ? params.teamGroup : 'ALL';

    const dataset = await this.loadBaseDataset(fastify, dateFrom, dateTo, storeId);
    const filteredVisits =
      serviceType === 'ALL' ? dataset.visits : dataset.visits.filter((v) => v.serviceCategory === serviceType);

    const aggregated = aggregateCskh24hVisits({
      visits: filteredVisits,
      contacts: dataset.contacts,
      followupOrders: dataset.followupOrders,
      issueTickets: dataset.issueTickets,
      legacyIssueNotes: dataset.legacyIssueNotes,
      surveyRatings: dataset.surveyRatings,
      staffMap: dataset.staffMap,
      teamFilter: teamGroup,
    });

    return {
      ...aggregated,
      stores: dataset.stores,
      dataCoverage: dataset.dataCoverage,
    };
  }

  async getReport(fastify: FastifyInstance, params: Cskh24hQueryParams): Promise<Cskh24hReportResponse> {
    const res = await this.computeFiltered(fastify, params);
    return {
      summary: res.summary,
      monthly: res.monthly,
      staffStats: res.staffStats,
      issueBreakdown: res.issueBreakdown,
      stores: res.stores,
      dataCoverage: res.dataCoverage,
    };
  }

  private filterVisitRecords(records: Cskh24hVisitRecord[], params: Cskh24hVisitsQueryParams): Cskh24hVisitRecord[] {
    const month = params.month?.trim();
    const staffId = params.staffId ? Number(params.staffId) : null;
    const searchNorm = normalizeSearchTerm(params.search);

    return records.filter((v) => {
      if (month && v.month !== month) return false;
      if (staffId && v.primaryCallerStaffId !== staffId) return false;
      if (!matchesDrilldownFilter(v, params.drilldownFilter)) return false;
      if (searchNorm) {
        const hay = normalizeSearchTerm(
          `${v.customerName} ${v.customerPhone} ${v.orderId} ${v.serviceNames} ${v.technicianName || ''} ${v.primaryCallerName || ''} ${v.callNotesPreview || ''}`
        );
        if (!hay.includes(searchNorm)) return false;
      }
      return true;
    });
  }

  async listVisits(fastify: FastifyInstance, params: Cskh24hVisitsQueryParams): Promise<Cskh24hVisitsResponse> {
    const res = await this.computeFiltered(fastify, params);
    const filtered = this.filterVisitRecords(res.visitRecords, params);
    const page = Math.max(1, Number(params.page) || 1);
    const pageSize = Math.min(100, Math.max(10, Number(params.pageSize) || 20));
    const offset = (page - 1) * pageSize;

    return {
      data: filtered.slice(offset, offset + pageSize),
      total: filtered.length,
      page,
      pageSize,
    };
  }

  async exportVisitsCsv(fastify: FastifyInstance, params: Cskh24hVisitsQueryParams): Promise<string> {
    const res = await this.computeFiltered(fastify, params);
    const filtered = this.filterVisitRecords(res.visitRecords, params);

    const headers = [
      'Order ID',
      'Ngày làm mi',
      'Tháng',
      'Khách hàng',
      'SĐT',
      'Chi nhánh',
      'Nhóm dịch vụ',
      'Dịch vụ',
      'CV thực hiện',
      'Gọi D+1 (24h)',
      'Gọi D+2..3',
      'Đã gọi <=72h',
      'Chỉ nhắn tin',
      'Bốc máy',
      'Nguồn xác thực',
      'Ngày gọi chính',
      'Chênh lệch ngày',
      'Người gọi',
      'Nhóm người gọi',
      'Book ngay ngày gọi',
      'Book tại shop D+0',
      'Ngày hẹn mới',
      'Có vấn đề',
      'Vấn đề qua gọi',
      'Ticket BH <=6n',
      'Nhóm vấn đề',
      'Ghi chú cuộc gọi',
    ];

    const lines = [headers.map(escapeCsvCell).join(',')];
    for (const v of filtered) {
      lines.push(
        [
          v.orderId,
          v.visitDate,
          v.month,
          v.customerName,
          v.customerPhone,
          v.storeName,
          v.serviceCategory === 'NEW' ? 'Nối mới' : 'Dặm mi',
          v.serviceNames,
          v.technicianName || '',
          v.calledD1 ? 'Có' : 'Không',
          v.calledD2ToD3 ? 'Có' : 'Không',
          v.calledWithin72h ? 'Có' : 'Không',
          v.messageOnlyWithin72h ? 'Có' : 'Không',
          v.answeredWithin72h ? 'Bốc máy' : 'Không',
          v.callVerificationSource,
          v.primaryCallDate || '',
          v.primaryDayDiff ?? '',
          v.primaryCallerName || '',
          v.primaryCallerTeam || '',
          v.rebookedSameDayAsCall ? 'Có' : 'Không',
          v.rebookedAtShopD0 ? 'Có' : 'Không',
          v.nextBookingDate || '',
          v.hasAnyIssue ? 'Có' : 'Không',
          v.hasCallIssue ? 'Có' : 'Không',
          v.hasWarrantyTicket6d ? 'Có' : 'Không',
          v.issueCategories.join('; '),
          v.callNotesPreview || '',
        ]
          .map(escapeCsvCell)
          .join(',')
      );
    }

    return '\uFEFF' + lines.join('\r\n');
  }
}

export const cskh24hService = new Cskh24hService();
