import mysql from 'mysql2/promise';
import { FastifyInstance } from 'fastify';
import {
  canAccessIosConsultationApp,
  IOS_SIM_BOOKING_ID_MIN,
  IosBookingServiceCatalogItem,
  IosCustomerLookupCandidate,
  normalizeCustomerDateOfBirth,
} from '@mos-lab/shared';
import { getLegacyPool } from './db-pools.js';
import { IosAuthContext } from './ios-auth.service.js';
import { defaultIosOverrideRepo } from './ios-overrides.service.js';
import { formatPhoneNumberDots } from './ios-bookings-formatters.js';

export function normalizeTimeHm(raw: string | undefined): string {
  const cleaned = String(raw || '').trim();
  const match = cleaned.match(/^(\d{1,2}):(\d{2})/);
  if (!match) {
    return new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Ho_Chi_Minh',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(new Date());
  }
  const hh = Math.min(23, Math.max(0, Number(match[1])));
  const mm = Math.min(59, Math.max(0, Number(match[2])));
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

export function to12hFormat(hm: string): string {
  const [hhStr, mmStr] = hm.split(':');
  const hh = Number(hhStr || 10);
  const suffix = hh >= 12 ? 'PM' : 'AM';
  const h12 = hh % 12 || 12;
  return `${h12}:${mmStr || '00'} ${suffix}`;
}

export function formatSqlDateTimeRange(
  dateYmd: string,
  hm: string,
  durationMinutes: number
): { mysqlStart: string; mysqlEnd: string; startDate: Date } {
  const [y, m, d] = dateYmd.split('-').map(Number);
  const [hh, mm] = hm.split(':').map(Number);
  const startDate = new Date(Date.UTC(y, (m || 1) - 1, d || 1, hh || 10, mm || 0, 0));
  const endDate = new Date(startDate.getTime() + Math.max(30, durationMinutes) * 60_000);
  const fmt = (dt: Date) =>
    `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')} ` +
    `${String(dt.getUTCHours()).padStart(2, '0')}:${String(dt.getUTCMinutes()).padStart(2, '0')}:00`;
  return { mysqlStart: fmt(startDate), mysqlEnd: fmt(endDate), startDate };
}

export function nextSyntheticBookingId(): number {
  return IOS_SIM_BOOKING_ID_MIN + (Date.now() % 30_000_000) * 10 + Math.floor(Math.random() * 10);
}

export function nextSyntheticCustomerId(): number {
  return 950_000_000 + (Date.now() % 30_000_000) * 10 + Math.floor(Math.random() * 10);
}

export const FALLBACK_SERVICE_CATALOG: IosBookingServiceCatalogItem[] = [
  {
    serviceId: 8,
    serviceName: 'Tháo Mi (Removal)',
    serviceGroup: 'LashesTop',
    serviceType: 'Removal',
    price: 100000,
    durationMinute: 30,
  },
  {
    serviceId: 1,
    serviceName: 'Classic 1D',
    serviceGroup: 'LashesTop',
    serviceType: 'Normal',
    price: 550000,
    durationMinute: 90,
  },
  {
    serviceId: 2,
    serviceName: 'Flawless Mink 1D',
    serviceGroup: 'LashesTop',
    serviceType: 'Normal',
    price: 880000,
    durationMinute: 70,
  },
  {
    serviceId: 3,
    serviceName: 'HyperLight 3X',
    serviceGroup: 'LashesTop',
    serviceType: 'Normal',
    price: 660000,
    durationMinute: 70,
  },
  {
    serviceId: 4,
    serviceName: 'HyperLight 4X',
    serviceGroup: 'LashesTop',
    serviceType: 'Normal',
    price: 770000,
    durationMinute: 70,
  },
  {
    serviceId: 5,
    serviceName: 'UltraLight 3D',
    serviceGroup: 'LashesTop',
    serviceType: 'Normal',
    price: 550000,
    durationMinute: 60,
  },
  {
    serviceId: 127,
    serviceName: 'Flawless Under Mink 390K (Mi Dưới Mới)',
    serviceGroup: 'LashesUnder',
    serviceType: 'Normal',
    price: 390000,
    durationMinute: 25,
  },
  {
    serviceId: 128,
    serviceName: 'Dặm Mi Dưới 250K',
    serviceGroup: 'LashesUnder',
    serviceType: 'Retain',
    price: 250000,
    durationMinute: 20,
  },
];

export async function lookupIosCustomersForBooking(
  _fastify: FastifyInstance | null,
  authUser: IosAuthContext,
  queryText: string
): Promise<IosCustomerLookupCandidate[]> {
  if (!canAccessIosConsultationApp(authUser.role, authUser.teamCodes, authUser.isTrainingMentee)) {
    return [];
  }
  const q = String(queryText || '').trim();
  if (q.length < 2) {
    return [];
  }

  let pool: mysql.Pool;
  try {
    pool = getLegacyPool();
  } catch {
    return [];
  }

  try {
    const likePattern = `%${q}%`;
    const digitsOnly = q.replace(/\D/g, '');
    const normalizedPhonePattern = digitsOnly.length >= 3 ? `%${digitsOnly}%` : likePattern;
    const numericId = /^\d+$/.test(q) ? Number(q) : -1;
    const [rows] = await pool.query<mysql.RowDataPacket[]>(
      `SELECT
         u.id AS customerId,
         up.full_name AS fullName,
         up.last_order_booking AS lastVisitDate,
         DATE_FORMAT(u.date_of_birth, '%Y-%m-%d') AS dateOfBirth,
         (
           SELECT uc.phone_number
           FROM user_contact uc
           WHERE uc.user_id = u.id AND uc.is_disabled = 0
           ORDER BY uc.id DESC
           LIMIT 1
         ) AS rawPhone,
         (
           SELECT COUNT(*)
           FROM \`order\` o
           WHERE o.user_id = u.id AND o.order_state NOT IN ('Cancel', 'Deleted')
         ) AS customerVisits
       FROM user u
       INNER JOIN user_profile up ON up.user_id = u.id
       WHERE up.provider IN ('Customer', 'Client')
         AND up.is_disabled = 0
         AND (
           up.full_name LIKE ?
           OR u.id = ?
           OR EXISTS (
             SELECT 1 FROM user_contact uc2
             WHERE uc2.user_id = u.id
               AND uc2.is_disabled = 0
               AND (
                 uc2.phone_number LIKE ?
                 OR REPLACE(REPLACE(REPLACE(uc2.phone_number, '.', ''), '-', ''), ' ', '') LIKE ?
               )
           )
         )
       ORDER BY up.last_order_booking DESC, u.id DESC
       LIMIT 15`,
      [likePattern, numericId, likePattern, normalizedPhonePattern]
    );

    if (rows.length === 0) return [];
    const customerIds = rows.map((r) => Number(r.customerId)).filter((id) => id > 0);
    const [balanceRows] = await pool.query<mysql.RowDataPacket[]>(
      `SELECT
         usb.user_id,
         usb.service_id AS combo_service_id,
         s.service_key AS combo_service_key,
         (usb.normal_count + usb.retain_count) AS remaining_sessions,
         COALESCE(sl.service_name, s.service_key, 'Gói Combo Mi') AS combo_name
       FROM user_service_balance usb
       LEFT JOIN service s ON s.id = usb.service_id
       LEFT JOIN service_language sl ON sl.service_id = s.id AND sl.language_id = 1
       WHERE usb.user_id IN (${customerIds.map(() => '?').join(',')})
         AND (usb.normal_count + usb.retain_count) > 0
         AND (usb.date_expired IS NULL OR DATE(usb.date_expired) >= CURDATE())
       ORDER BY usb.id DESC`,
      customerIds
    );

    const balanceByCust = new Map<
      number,
      { comboName: string; remainingSessions: number; comboServiceId: number | null; comboServiceKey: string | null }
    >();
    for (const br of balanceRows) {
      const uid = Number(br.user_id);
      if (!balanceByCust.has(uid)) {
        balanceByCust.set(uid, {
          comboName: String(br.combo_name || 'Combo Mi'),
          remainingSessions: Number(br.remaining_sessions || 0),
          comboServiceId: br.combo_service_id ? Number(br.combo_service_id) : null,
          comboServiceKey: br.combo_service_key ? String(br.combo_service_key) : null,
        });
      }
    }

    const nlMap = await defaultIosOverrideRepo.loadCustomerNaturalLashProfilesBatch(customerIds);

    return rows.map((r) => {
      const cid = Number(r.customerId);
      const combo = balanceByCust.get(cid);
      const lastVisitRaw = r.lastVisitDate ? String(r.lastVisitDate).slice(0, 10) : null;
      return {
        customerId: cid,
        fullName: String(r.fullName || `Khách #${cid}`),
        maskedPhone: formatPhoneNumberDots(r.rawPhone ? String(r.rawPhone) : '', true),
        customerVisits: Math.max(1, Number(r.customerVisits || 1)),
        lastVisitDate: lastVisitRaw,
        hasActiveCombo: Boolean(combo),
        comboName: combo?.comboName || null,
        comboServiceId: combo?.comboServiceId ?? null,
        comboServiceKey: combo?.comboServiceKey ?? null,
        remainingSessions: combo?.remainingSessions,
        naturalLashRecorded: Boolean(nlMap[String(cid)]),
        dateOfBirth: normalizeCustomerDateOfBirth(r.dateOfBirth),
      };
    });
  } catch {
    return [];
  }
}

export async function fetchIosBookingServiceCatalog(
  _fastify: FastifyInstance | null
): Promise<IosBookingServiceCatalogItem[]> {
  try {
    const pool = getLegacyPool();
    const [rows] = await pool.query<mysql.RowDataPacket[]>(
      `SELECT
         s.id AS serviceId,
         s.service_key AS serviceKey,
         COALESCE(sl.service_name, s.service_key) AS serviceName,
         COALESCE(NULLIF(s.service_group, ''), 'LashesTop') AS serviceGroup,
         COALESCE(NULLIF(s.service_type, ''), 'Normal') AS serviceType,
         COALESCE(s.duration_minute_standard, 75) AS durationMinute,
         COALESCE(sp.service_price, 550000) AS price
       FROM service s
       LEFT JOIN service_language sl ON sl.service_id = s.id AND sl.language_id = 1
       LEFT JOIN service_price sp ON sp.service_id = s.id AND sp.service_price_package_key = 'single' AND sp.is_disabled = 0
       WHERE s.is_disabled = 0
         AND (s.service_group IS NULL OR s.service_group IN ('LashesTop', 'Lashes', 'LashesUnder', 'LashLift', ''))
         AND COALESCE(sl.service_name, '') <> ''
       ORDER BY
         (s.service_type = 'Removal' OR s.service_key = 'removal' OR s.id = 8) DESC,
         (COALESCE(sl.service_name, '') LIKE 'OLD %') ASC,
         (s.service_group = 'LashesUnder') ASC,
         s.id ASC
       LIMIT 150`
    );
    if (rows.length > 0) {
      const seen = new Set<number>();
      const catalog: IosBookingServiceCatalogItem[] = [];
      for (const r of rows) {
        const sid = Number(r.serviceId);
        if (!seen.has(sid) && sid > 0) {
          seen.add(sid);
          const rawName = String(r.serviceName);
          const isRemovalRow =
            String(r.serviceType || '').toLowerCase() === 'removal' ||
            String(r.serviceKey || '').toLowerCase() === 'removal' ||
            sid === 8;
          catalog.push({
            serviceId: sid,
            serviceName: isRemovalRow && /^removal$/i.test(rawName.trim()) ? 'Tháo Mi (Removal)' : rawName,
            serviceGroup: String(r.serviceGroup || 'LashesTop'),
            serviceType: isRemovalRow ? 'Removal' : String(r.serviceType || 'Normal'),
            price: Number(r.price ?? (isRemovalRow ? 100000 : 550000)),
            durationMinute: Number(r.durationMinute || (isRemovalRow ? 30 : 75)),
          });
        }
      }
      if (catalog.length > 0) return catalog;
    }
  } catch {
    // Fallback when running isolated tests
  }
  return FALLBACK_SERVICE_CATALOG;
}
