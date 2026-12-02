import mysql from 'mysql2/promise';
import {
  evaluateComboWalletStatus,
  formatComboName,
  getVietnamDateYmd,
  IosBookingItem,
  IosCustomerComboWalletItem,
  IosCustomerNoteItem,
  LashHistoryItem,
  matchComboCategoryAndVolumeFromBooking,
  resolveActiveBookingComboWallets,
} from '@mos-lab/shared';
import { attachLashHistoryProgressPhotos } from './ios-progress-sync.helper.js';
import { attachLashHistoryAttributesAndStaff, LashHistoryAttrMeta } from './ios-history-attributes.helper.js';
import { listIosCustomerCvlNotesBatch } from './ios-customer-notes.service.js';

export interface LastVisitSpecSummary {
  serviceKey?: string;
  material?: string;
  style?: string;
  volume?: string;
  count?: string;
  color?: string;
}

export interface IosCustomerEnrichmentContext {
  comboBalanceMap: Map<number, NonNullable<IosBookingItem['comboLiveStatus']>>;
  underMinkComboMap: Map<number, NonNullable<IosBookingItem['underMinkComboStatus']>>;
  comboWalletsMap: Map<number, IosCustomerComboWalletItem[]>;
  diamondBalanceMap: Map<number, number>;
  lashHistoryMap: Map<number, LashHistoryItem[]>;
  lastVisitSpecsMap: Map<number, LastVisitSpecSummary>;
  cvlNotesMap: Map<number, IosCustomerNoteItem[]>;
}

export function createEmptyCustomerEnrichmentContext(): IosCustomerEnrichmentContext {
  return {
    comboBalanceMap: new Map(),
    underMinkComboMap: new Map(),
    comboWalletsMap: new Map(),
    diamondBalanceMap: new Map(),
    lashHistoryMap: new Map(),
    lastVisitSpecsMap: new Map(),
    cvlNotesMap: new Map(),
  };
}

export interface RawComboBalanceRowInput {
  id?: number | null;
  user_id: number;
  service_id?: number | null;
  service_price_id?: number | null;
  remaining_sessions?: number | null;
  normal_remaining?: number | null;
  retain_remaining?: number | null;
  combo_name?: string | null;
  service_key?: string | null;
  package_key?: string | null;
  retain_days_limit?: number | null;
  expiry_after_day?: number | null;
  date_expired?: Date | string | null;
  note?: string | null;
}

export function buildWalletItemFromBalanceRow(
  row: RawComboBalanceRowInput,
  serviceGroup: 'upper' | 'under',
  todayYmd: string
): IosCustomerComboWalletItem | null {
  const normalRemaining = Math.max(0, Number(row.normal_remaining) || 0);
  const retainRemaining = Math.max(0, Number(row.retain_remaining) || 0);
  const remainingSessions =
    row.remaining_sessions !== undefined && row.remaining_sessions !== null
      ? Math.max(0, Number(row.remaining_sessions))
      : normalRemaining + retainRemaining;

  if (remainingSessions <= 0) return null;

  const pkgKey = String(row.package_key || '').trim();
  const fallbackName = serviceGroup === 'under' ? 'Under Mink 390' : 'Gói Combo Mi';
  const rawServiceName = String(row.combo_name || fallbackName);
  const comboName = formatComboName(rawServiceName, pkgKey);

  const status = evaluateComboWalletStatus({
    normalRemaining,
    retainRemaining,
    remainingSessions,
    dateExpired: row.date_expired,
    todayYmd,
  });

  return {
    balanceId: Number(row.id) || 0,
    ...(row.service_id ? { serviceId: Number(row.service_id) } : {}),
    ...(row.service_price_id ? { servicePriceId: Number(row.service_price_id) } : {}),
    serviceGroup,
    comboName,
    serviceKey: row.service_key ? String(row.service_key) : undefined,
    packageKey: pkgKey || undefined,
    normalRemaining,
    retainRemaining,
    remainingSessions,
    dateExpired: status.dateExpired,
    isFrozen: status.isFrozen,
    isExpired: status.isExpired,
    isExpiringSoon: status.isExpiringSoon,
    daysRemaining: status.daysRemaining,
    avgDaysPerSession: status.avgDaysPerSession,
    expiryState: status.expiryState,
    retainDaysLimit: Number(row.retain_days_limit) || 25,
    expiryAfterDay: row.expiry_after_day ? Number(row.expiry_after_day) : undefined,
    note: row.note ? String(row.note) : undefined,
  };
}

export function isUnderMinkComboDescriptor(comboName?: string | null, serviceKey?: string | null): boolean {
  const combined = `${comboName || ''} ${serviceKey || ''}`.toLowerCase();
  return (
    combined.includes('under') ||
    combined.includes('mi dưới') ||
    combined.includes('flawless.mink-390') ||
    combined.includes('flawless-mink-390')
  );
}

export function enrichCustomerComboMapsFromRows(params: {
  ctx: IosCustomerEnrichmentContext;
  upperRows: RawComboBalanceRowInput[];
  underRows: RawComboBalanceRowInput[];
  todayYmd?: string;
}): void {
  const { ctx, upperRows, underRows } = params;
  const todayYmd = params.todayYmd || getVietnamDateYmd();

  const normalizedUpperRows: RawComboBalanceRowInput[] = [];
  const normalizedUnderRows: RawComboBalanceRowInput[] = [...underRows];
  for (const row of upperRows) {
    if (isUnderMinkComboDescriptor(row.combo_name, row.service_key)) {
      normalizedUnderRows.push(row);
    } else {
      normalizedUpperRows.push(row);
    }
  }

  const upperWalletsByUser = new Map<number, IosCustomerComboWalletItem[]>();
  for (const row of normalizedUpperRows) {
    const uid = Number(row.user_id);
    if (!uid) continue;
    const wallet = buildWalletItemFromBalanceRow(row, 'upper', todayYmd);
    if (!wallet) continue;
    const list = upperWalletsByUser.get(uid) || [];
    list.push(wallet);
    upperWalletsByUser.set(uid, list);

    const allWallets = ctx.comboWalletsMap.get(uid) || [];
    allWallets.push(wallet);
    ctx.comboWalletsMap.set(uid, allWallets);
  }

  for (const [uid, wallets] of upperWalletsByUser.entries()) {
    const lastVisitSvcKey = (ctx.lastVisitSpecsMap.get(uid)?.serviceKey || '').replace(/-refill$/i, '');
    const resolved = resolveActiveBookingComboWallets({
      comboWallets: wallets,
      lastVisitServiceKey: lastVisitSvcKey || undefined,
      todayYmd,
    });
    if (resolved.effectiveComboLiveStatus && (resolved.displayUpperWallet || resolved.activeUpperWallet)) {
      ctx.comboBalanceMap.set(uid, resolved.effectiveComboLiveStatus);
    }
  }

  const underWalletsByUser = new Map<number, IosCustomerComboWalletItem[]>();
  for (const row of normalizedUnderRows) {
    const uid = Number(row.user_id);
    if (!uid) continue;
    const wallet = buildWalletItemFromBalanceRow(row, 'under', todayYmd);
    if (!wallet) continue;
    const list = underWalletsByUser.get(uid) || [];
    list.push(wallet);
    underWalletsByUser.set(uid, list);

    const allWallets = ctx.comboWalletsMap.get(uid) || [];
    allWallets.push(wallet);
    ctx.comboWalletsMap.set(uid, allWallets);
  }

  for (const [uid, wallets] of underWalletsByUser.entries()) {
    const resolved = resolveActiveBookingComboWallets({
      comboWallets: wallets,
      todayYmd,
    });
    if (resolved.effectiveUnderMinkComboStatus) {
      ctx.underMinkComboMap.set(uid, resolved.effectiveUnderMinkComboStatus);
    }
  }
}

export async function fetchCustomerEnrichmentContext(
  pool: mysql.Pool,
  customerIds: number[]
): Promise<IosCustomerEnrichmentContext> {
  const ctx = createEmptyCustomerEnrichmentContext();
  if (customerIds.length === 0) {
    return ctx;
  }

  try {
    const placeholders = customerIds.map(() => '?').join(',');

    const historyPromise = pool.query<mysql.RowDataPacket[]>(
      `SELECT
         h.user_id,
         h.order_id,
         h.os_id,
         h.service_id,
         h.service_group,
         h.attribute_group_key,
         h.visit_date,
         h.service_key,
         h.service_name,
         h.staff_name,
         h.booker_staff_id,
         h.assigned_staff_id,
         h.check_in_staff_id,
         h.check_out_staff_id,
         h.booking_note,
         h.ro_attr_volume,
         h.ro_lash_count
       FROM (
         SELECT
           o.user_id,
           o.id AS order_id,
           os.id AS os_id,
           os.service_id,
           os.service_group,
           os.attribute_group_key,
           o.booking_date_start AS sort_dt,
           DATE_FORMAT(o.booking_date_start, '%d/%m/%Y') AS visit_date,
           s.service_key,
           COALESCE(sl.service_name, s.service_key, 'Nối mi') AS service_name,
           COALESCE(up.full_name, 'Chuyên Viên') AS staff_name,
           COALESCE(NULLIF(os.created_staff_id, 0), o.created_staff_id) AS booker_staff_id,
           os.assigned_staff_id,
           os.check_in_staff_id,
           os.check_out_staff_id,
           o.booking_note,
           NULL AS ro_attr_volume,
           NULL AS ro_lash_count
         FROM \`order\` o
         JOIN order_service os ON os.order_id = o.id
         LEFT JOIN service s ON s.id = os.service_id
         LEFT JOIN service_language sl ON sl.service_id = s.id AND sl.language_id = 1
         LEFT JOIN user_profile up ON up.user_id = os.assigned_staff_id
         WHERE o.user_id IN (${placeholders})
           AND o.order_state = 'Completed'
         UNION ALL
         SELECT
           ro.user_id,
           ro.order_id AS order_id,
           ros.order_service_id AS os_id,
           ros.service_id,
           s.service_group,
           COALESCE(NULLIF(ros.check_out_attribute_group_key, ''), NULLIF(ros.assigned_attribute_group_key, '')) AS attribute_group_key,
           ro.booking_date_start AS sort_dt,
           DATE_FORMAT(ro.booking_date_start, '%d/%m/%Y') AS visit_date,
           s.service_key,
           COALESCE(sl.service_name, s.service_key, 'Nối mi') AS service_name,
           COALESCE(up.full_name, 'Chuyên Viên') AS staff_name,
           NULL AS booker_staff_id,
           ros.assigned_staff_id,
           ros.check_in_staff_id,
           ros.check_out_staff_id,
           NULL AS booking_note,
           ros.attribute_volume AS ro_attr_volume,
           ros.total_lashes_count_required AS ro_lash_count
         FROM report_order ro
         JOIN report_order_service ros ON ros.order_id = ro.order_id
         LEFT JOIN service s ON s.id = ros.service_id
         LEFT JOIN service_language sl ON sl.service_id = s.id AND sl.language_id = 1
         LEFT JOIN user_profile up ON up.user_id = ros.assigned_staff_id
         WHERE ro.user_id IN (${placeholders})
           AND NOT EXISTS (
             SELECT 1 FROM \`order\` o2 WHERE o2.id = ro.order_id
           )
       ) h
       ORDER BY h.sort_dt DESC, h.os_id ASC
       LIMIT 800`,
      [...customerIds, ...customerIds]
    );

    const balancePromise = pool.query<mysql.RowDataPacket[]>(
      `SELECT
         usb.id,
         usb.user_id,
         usb.service_id,
         usb.service_price_id,
         (usb.normal_count + usb.retain_count) AS remaining_sessions,
         usb.normal_count AS normal_remaining,
         usb.retain_count AS retain_remaining,
         usb.date_expired,
         usb.note,
         COALESCE(sl.service_name, s.service_key, 'Gói Combo Mi') AS combo_name,
         s.service_key AS service_key,
         sp.service_price_package_key AS package_key,
         sp.retain_last_day_required AS retain_days_limit,
         sp.expiry_after_day AS expiry_after_day
       FROM user_service_balance usb
       LEFT JOIN service s ON s.id = usb.service_id
       LEFT JOIN service_language sl ON sl.service_id = s.id AND sl.language_id = 1
       LEFT JOIN service_price sp ON sp.id = usb.service_price_id
       WHERE usb.user_id IN (${placeholders})
         AND (usb.normal_count > 0 OR usb.retain_count > 0)
         AND (usb.service_group IS NULL OR usb.service_group != 'LashesUnder')
         AND (s.service_type IS NULL OR s.service_type != 'LashesUnder')
         AND (s.service_key IS NULL OR (s.service_key NOT LIKE '%under%' AND s.service_key NOT LIKE '%flawless.mink-390%'))
         AND (sl.service_name IS NULL OR (sl.service_name NOT LIKE '%under%' AND sl.service_name NOT LIKE '%mi dưới%'))
       ORDER BY
         (usb.date_expired IS NULL OR DATE(usb.date_expired) >= CURDATE()) DESC,
         usb.id DESC`,
      customerIds
    );

    const underBalancePromise = pool.query<mysql.RowDataPacket[]>(
      `SELECT
         usb.id,
         usb.user_id,
         usb.service_id,
         usb.service_price_id,
         (usb.normal_count + usb.retain_count) AS remaining_sessions,
         usb.normal_count AS normal_remaining,
         usb.retain_count AS retain_remaining,
         usb.date_expired,
         usb.note,
         COALESCE(sl.service_name, s.service_key, 'Under Mink 390') AS combo_name,
         s.service_key AS service_key,
         sp.service_price_package_key AS package_key,
         sp.retain_last_day_required AS retain_days_limit,
         sp.expiry_after_day AS expiry_after_day
       FROM user_service_balance usb
       LEFT JOIN service s ON s.id = usb.service_id
       LEFT JOIN service_language sl ON sl.service_id = s.id AND sl.language_id = 1
       LEFT JOIN service_price sp ON sp.id = usb.service_price_id
       WHERE usb.user_id IN (${placeholders})
         AND (usb.normal_count > 0 OR usb.retain_count > 0)
         AND (
           usb.service_group = 'LashesUnder'
           OR s.service_type = 'LashesUnder'
           OR s.service_key LIKE '%under%'
           OR s.service_key LIKE '%flawless.mink-390%'
           OR sl.service_name LIKE '%under%'
           OR sl.service_name LIKE '%mi dưới%'
         )
       ORDER BY
         (usb.date_expired IS NULL OR DATE(usb.date_expired) >= CURDATE()) DESC,
         usb.id DESC`,
      customerIds
    );

    const diamondPromise = pool.query<mysql.RowDataPacket[]>(
      `SELECT user_id, amount FROM user_balance WHERE user_id IN (${placeholders}) AND currency_id = 3`,
      customerIds
    );

    const [[historyRows], [balanceRows], [underBalanceRows], [diamondRows], cvlNotesMap] = await Promise.all([
      historyPromise,
      balancePromise,
      underBalancePromise,
      diamondPromise,
      listIosCustomerCvlNotesBatch(pool, customerIds),
    ]);
    ctx.cvlNotesMap = cvlNotesMap;

    for (const dr of diamondRows) {
      ctx.diamondBalanceMap.set(Number(dr.user_id), Number(dr.amount || 0));
    }

    const latestUpperOsIds: number[] = [];
    const osToUserMap = new Map<number, { userId: number; serviceKey: string }>();
    const historyMetaByOrder = new Map<string, LashHistoryAttrMeta>();
    const historyMetaList: LashHistoryAttrMeta[] = [];

    for (const hr of historyRows) {
      const uid = Number(hr.user_id);
      const oid = Number(hr.order_id || 0);
      const osId = Number(hr.os_id || 0);
      const list = ctx.lashHistoryMap.get(uid) || [];
      const svcName = String(hr.service_name || 'Nối mi')
        .replace(
          /\b(?:New\s+)+(?=(?:Classic|Volume|Flawless|Hyper(?:light)?|Ultra(?:light)?|Ivy(?:light)?|Mink|Under)\b)/gi,
          ''
        )
        .replace(/\s{2,}/g, ' ')
        .trim();
      const svcKey = String(hr.service_key || '');
      const svcGroup = String(hr.service_group || '').trim();
      const isUnder =
        svcGroup === 'LashesUnder' ||
        svcKey.toLowerCase().includes('under') ||
        svcKey.toLowerCase().includes('flawless.mink-390') ||
        svcName.toLowerCase().includes('under') ||
        svcName.toLowerCase().includes('mi dưới');
      const orderMapKey = oid > 0 ? `${uid}:${oid}` : '';
      const existingMeta = orderMapKey ? historyMetaByOrder.get(orderMapKey) : undefined;
      const serviceId = hr.service_id ? Number(hr.service_id) : undefined;
      const attrGroupKey = hr.attribute_group_key ? String(hr.attribute_group_key).trim() : undefined;
      const bookerStaffId = hr.booker_staff_id ? Number(hr.booker_staff_id) : undefined;
      const assignedStaffId = hr.assigned_staff_id ? Number(hr.assigned_staff_id) : undefined;
      const checkInStaffId = hr.check_in_staff_id ? Number(hr.check_in_staff_id) : undefined;
      const checkOutStaffId = hr.check_out_staff_id ? Number(hr.check_out_staff_id) : undefined;
      const bookingNote = hr.booking_note ? String(hr.booking_note).trim() : undefined;
      const roAttrVolume = hr.ro_attr_volume ? String(hr.ro_attr_volume).trim() : undefined;
      const roLashCount = hr.ro_lash_count ? Number(hr.ro_lash_count) : undefined;

      if (existingMeta) {
        const existingItem = list[existingMeta.itemIndex];
        if (existingItem) {
          if (isUnder) {
            existingItem.underServiceName = svcName;
            if (!existingItem.serviceName.includes(svcName)) {
              existingItem.serviceName = `${existingItem.serviceName} + ${svcName}`;
            }
            if (osId > 0) existingMeta.underOsId = osId;
          } else {
            if (!existingItem.underServiceName && existingItem.serviceName !== svcName) {
              existingItem.underServiceName = existingItem.serviceName;
            }
            existingItem.serviceName =
              existingItem.underServiceName && !svcName.includes(existingItem.underServiceName)
                ? `${svcName} + ${existingItem.underServiceName}`
                : svcName;
            if (osId > 0) {
              if (!existingMeta.underOsId && existingMeta.upperOsId) {
                existingMeta.underOsId = existingMeta.upperOsId;
              }
              existingMeta.upperOsId = osId;
            }
            existingMeta.upperServiceId = serviceId;
            existingMeta.upperServiceKey = svcKey;
            existingMeta.upperServiceName = svcName;
            existingMeta.upperAttrGroupKey = attrGroupKey || existingMeta.upperAttrGroupKey;
            existingMeta.bookerStaffId = bookerStaffId || existingMeta.bookerStaffId;
            existingMeta.assignedStaffId = assignedStaffId || existingMeta.assignedStaffId;
            existingMeta.checkInStaffId = checkInStaffId || existingMeta.checkInStaffId;
            existingMeta.checkOutStaffId = checkOutStaffId || existingMeta.checkOutStaffId;
            existingMeta.roAttrVolume = roAttrVolume || existingMeta.roAttrVolume;
            existingMeta.roLashCount = roLashCount || existingMeta.roLashCount;
          }
        }
      } else if (list.length < 3) {
        const itemIndex = list.length;
        list.push({
          ...(oid > 0 ? { orderId: oid } : {}),
          date: String(hr.visit_date || ''),
          serviceName: svcName,
          staffName: String(hr.staff_name || 'Chuyên Viên'),
          ...(bookingNote ? { bookingNote } : {}),
          ...(isUnder ? { underServiceName: svcName } : {}),
        });
        ctx.lashHistoryMap.set(uid, list);
        const meta: LashHistoryAttrMeta = {
          userId: uid,
          itemIndex,
          ...(oid > 0 ? { orderId: oid } : {}),
          ...(osId > 0 ? (isUnder ? { underOsId: osId } : { upperOsId: osId }) : {}),
          ...(!isUnder
            ? {
                upperServiceId: serviceId,
                upperServiceKey: svcKey,
                upperServiceName: svcName,
                upperAttrGroupKey: attrGroupKey,
                roAttrVolume,
                roLashCount,
              }
            : {}),
          bookerStaffId,
          assignedStaffId,
          checkInStaffId,
          checkOutStaffId,
          bookingNote,
        };
        historyMetaList.push(meta);
        if (orderMapKey) historyMetaByOrder.set(orderMapKey, meta);
      }

      const isAnyHistory = svcKey.toLowerCase().includes('any') || svcName.toLowerCase().includes('any');
      if (!isUnder && !isAnyHistory && !ctx.lastVisitSpecsMap.has(uid) && hr.os_id) {
        const specOsId = Number(hr.os_id);
        const combinedLower = `${svcKey} ${svcName}`.toLowerCase();
        let mat = 'Flawless Mink';
        if (combinedLower.includes('hyperlight') || combinedLower.includes('hyper light')) mat = 'HyperLight';
        else if (combinedLower.includes('ivylight') || combinedLower.includes('ivy light')) mat = 'Ivylight';
        else if (combinedLower.includes('classic')) mat = 'Classic 1D';
        else if (combinedLower.includes('volume')) mat = 'Volume';
        else if (combinedLower.includes('ultralight') || combinedLower.includes('ultra light')) mat = 'UltraLight';

        const inferred = matchComboCategoryAndVolumeFromBooking({
          material: mat,
          serviceName: svcName,
          serviceKey: svcKey,
        });
        const rawRoVol = String(hr.ro_attr_volume || '')
          .trim()
          .toUpperCase();
        const roVolNormalized = /^\d+[DXL]$/.test(rawRoVol) ? rawRoVol : undefined;
        const defaultVol =
          roVolNormalized ||
          (mat === 'Classic 1D' || mat === 'Classic' || mat === 'Flawless Mink'
            ? '1D'
            : mat === 'Volume'
              ? inferred.categoryId === 'Volume_3D'
                ? '3D'
                : '2D'
              : inferred.categoryId.includes('_')
                ? inferred.categoryId.split('_')[1]
                : undefined);
        const unit =
          mat === 'Flawless Mink' || mat === 'Classic 1D' || mat === 'Classic'
            ? 'sợi'
            : mat === 'Ivylight'
              ? 'nhịp'
              : 'fan';
        const defaultCount =
          inferred.volumeMeta?.countPerEye && inferred.volume !== 'under'
            ? `${inferred.volumeMeta.countPerEye} ${unit}`
            : undefined;

        ctx.lastVisitSpecsMap.set(uid, {
          serviceKey: svcKey,
          material: mat,
          volume: defaultVol,
          count: defaultCount,
        });
        latestUpperOsIds.push(specOsId);
        osToUserMap.set(specOsId, { userId: uid, serviceKey: svcKey });
      }
    }

    const historyOverrides = await attachLashHistoryProgressPhotos(pool, ctx.lashHistoryMap, historyMetaList);
    await attachLashHistoryAttributesAndStaff({
      pool,
      historyByUser: ctx.lashHistoryMap,
      historyMeta: historyMetaList,
      overrides: historyOverrides,
      lastVisitSpecsMap: ctx.lastVisitSpecsMap,
      latestUpperOsIds,
      osToUserMap,
    });

    enrichCustomerComboMapsFromRows({
      ctx,
      upperRows: balanceRows as unknown as RawComboBalanceRowInput[],
      underRows: underBalanceRows as unknown as RawComboBalanceRowInput[],
      todayYmd: getVietnamDateYmd(),
    });
  } catch {
    // Non-blocking enrichment fallback to empty maps
  }

  return ctx;
}
