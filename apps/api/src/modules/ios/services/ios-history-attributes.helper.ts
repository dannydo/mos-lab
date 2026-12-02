import type mysql from 'mysql2/promise';
import { IosBookingAttributes, LashHistoryItem, matchComboCategoryAndVolumeFromBooking } from '@mos-lab/shared';
import type { BookingOverrideRecord } from './ios-overrides.service.js';
import { normalizeLashMaterialLabel, resolveStaffAvatar } from './ios-bookings-formatters.js';

export interface LashHistoryAttrMeta {
  userId: number;
  itemIndex: number;
  orderId?: number;
  upperOsId?: number;
  underOsId?: number;
  upperServiceId?: number;
  upperServiceKey?: string;
  upperServiceName?: string;
  upperAttrGroupKey?: string;
  bookerStaffId?: number;
  assignedStaffId?: number;
  checkInStaffId?: number;
  checkOutStaffId?: number;
  bookingNote?: string;
  roAttrVolume?: string;
  roLashCount?: number;
}

export interface LastVisitSpecSummaryTarget {
  serviceKey?: string;
  material?: string;
  style?: string;
  volume?: string;
  count?: string;
  color?: string;
}

function resolveHistoryUnit(serviceKey: string, serviceName: string): 'sợi' | 'nhịp' | 'fan' {
  const combined = `${serviceKey} ${serviceName}`.toLowerCase();
  if (combined.includes('ivy')) return 'nhịp';
  if (combined.includes('classic') || combined.includes('mink') || combined.includes('flawless')) return 'sợi';
  return 'fan';
}

function normalizeStyleLabel(raw: string): string {
  const k = raw.trim().toLowerCase();
  if (k === 'doll') return 'Doll';
  if (k === 'wing') return 'Wing';
  if (k === 'kim-k' || k === 'kim k' || k === 'katun') return 'Katun';
  if (k === 'natural') return 'Natural';
  return raw.trim();
}

function normalizeColorLabel(raw: string): string {
  const k = raw.trim().toLowerCase();
  if (k === 'black' || k === 'đen') return 'Đen Tuyền (Jet Black)';
  if (k === 'brown' || k === 'nâu' || k === 'purple' || k === 'blue') return 'Nâu Tự Nhiên (Choco Brown)';
  return raw.trim();
}

function normalizeVolumeLabel(raw: string, serviceKey: string, serviceName: string): string {
  const k = raw.trim().toLowerCase();
  const svcLower = `${serviceKey} ${serviceName}`.toLowerCase();
  const numMatch = k.match(/\d+/);
  const dNum = numMatch ? numMatch[0] : '';
  if (svcLower.includes('hyperlight') || svcLower.includes('hyper light')) {
    return dNum === '1' || dNum === '2' ? '2X' : `${dNum || '4'}X`;
  }
  if (svcLower.includes('ivylight') || svcLower.includes('ivy light')) {
    return `${dNum || '4'}L`;
  }
  if (svcLower.includes('ultralight') || svcLower.includes('ultra light') || svcLower.includes('volume')) {
    return `${dNum || '4'}D`;
  }
  return dNum ? `${dNum}D` : raw.trim().toUpperCase();
}

function formatCountWithUnit(rawCount: string, unit: 'sợi' | 'nhịp' | 'fan'): string {
  const trimmed = rawCount.trim();
  if (!trimmed) return '';
  return /^\d+$/.test(trimmed) ? `${trimmed} ${unit}` : trimmed;
}

function formatThicknessValue(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  return /mm/i.test(trimmed) ? trimmed : `${trimmed} mm`;
}

function parseLegacyAttrRows(
  rows: mysql.RowDataPacket[],
  serviceId: number,
  svcKey: string,
  svcName: string
): Partial<NonNullable<LashHistoryItem['attributes']>> {
  const styles: string[] = [];
  const curls: string[] = [];
  const thicknesses: string[] = [];
  const lengths: string[] = [];
  const counts: string[] = [];
  const volumes: string[] = [];
  const colors: string[] = [];

  const isUnderService = serviceId === 127 || serviceId === 128;
  const filtered = rows.some((r) => serviceId > 0 && Number(r.itemGroupId || 0) === serviceId)
    ? rows.filter((r) => !r.itemGroupId || Number(r.itemGroupId) === serviceId)
    : isUnderService
      ? rows
      : rows.filter((r) => {
          const ig = Number(r.itemGroupId || 0);
          return ig !== 127 && ig !== 128;
        });

  for (const a of filtered) {
    const val = String(a.val || '').trim();
    if (!val) continue;
    const attrId = Number(a.attribute_id);
    if (attrId === 10) {
      const norm = normalizeStyleLabel(val);
      if (!styles.includes(norm)) styles.push(norm);
    } else if (attrId === 9 && !curls.includes(val)) {
      curls.push(val);
    } else if (attrId === 15) {
      const fmt = formatThicknessValue(val);
      if (fmt && !thicknesses.includes(fmt)) thicknesses.push(fmt);
    } else if (attrId === 11 && !lengths.includes(val)) {
      lengths.push(val);
    } else if (attrId === 12 && !counts.includes(val)) {
      counts.push(val);
    } else if (attrId === 13) {
      const vol = normalizeVolumeLabel(val, svcKey, svcName);
      if (vol && !volumes.includes(vol)) volumes.push(vol);
    } else if (attrId === 14) {
      const col = normalizeColorLabel(val);
      if (col && !colors.includes(col)) colors.push(col);
    }
  }

  lengths.sort((x, y) => {
    const nx = parseFloat(x);
    const ny = parseFloat(y);
    return !Number.isNaN(nx) && !Number.isNaN(ny) ? nx - ny : x.localeCompare(y);
  });

  const unit = resolveHistoryUnit(svcKey, svcName);
  const out: Partial<NonNullable<LashHistoryItem['attributes']>> = {};
  if (styles.length > 0) out.style = styles.join(', ');
  if (curls.length > 0) out.curl = curls.join(', ');
  if (thicknesses.length > 0) out.thickness = thicknesses.join(', ');
  if (lengths.length > 0) out.length = `${lengths.join('-')} mm`;
  if (counts.length > 0) out.fanCount = formatCountWithUnit(counts[0], unit);
  if (volumes.length > 0) out.volume = volumes[0];
  if (colors.length > 0) out.color = colors.join(', ');
  return out;
}

function parseBonusRows(
  rows: mysql.RowDataPacket[],
  svcKey: string,
  svcName: string
): Partial<NonNullable<LashHistoryItem['attributes']>> {
  const unit = resolveHistoryUnit(svcKey, svcName);
  const out: Partial<NonNullable<LashHistoryItem['attributes']>> = {};
  for (const bar of rows) {
    const t = String(bar.type || '');
    const k = String(bar.opt_key || '').trim();
    const kLower = k.toLowerCase();
    if (t === 'OrderServiceAttributeLashes' && /^\d+$/.test(kLower)) {
      out.fanCount = `${kLower} ${unit}`;
    } else if (t === 'OrderServiceAttributeFan' && kLower) {
      out.volume = normalizeVolumeLabel(kLower, svcKey, svcName);
    } else if (t === 'OrderServiceAttributeDesign' && kLower) {
      out.style = normalizeStyleLabel(kLower);
    } else if (t === 'OrderServiceAttributeColor' && kLower) {
      out.color = normalizeColorLabel(kLower);
    }
  }
  return out;
}

function inferCountFromServiceOrReport(meta: LashHistoryAttrMeta): string | undefined {
  const svcKey = String(meta.upperServiceKey || '');
  const svcName = String(meta.upperServiceName || '');
  const combined = `${svcKey} ${svcName}`.toLowerCase();
  if (!combined.trim() || combined.includes('any')) return undefined;
  const unit = resolveHistoryUnit(svcKey, svcName);

  const hasExplicitSkuOrCount =
    /\b(390|440|550|660|770|880|990|1110|1220|1330|1440|1550|1770|2110)\b/.test(combined) ||
    /\b\d{2,3}\s*(?:sợi|fan|nhịp|trụ)\b/i.test(combined);
  if (hasExplicitSkuOrCount) {
    const matched = matchComboCategoryAndVolumeFromBooking({
      serviceName: svcName,
      serviceKey: svcKey,
      volume: meta.roAttrVolume,
    });
    if (matched.volume !== 'under' && matched.volumeMeta?.countPerEye) {
      return `${matched.volumeMeta.countPerEye} ${unit}`;
    }
  }

  const roTotal = Number(meta.roLashCount || 0);
  if (roTotal >= 60 && roTotal <= 320 && unit === 'sợi') {
    return `${Math.round(roTotal / 2)} ${unit}`;
  }
  return undefined;
}

export async function attachLashHistoryAttributesAndStaff(params: {
  pool: mysql.Pool;
  historyByUser: Map<number, LashHistoryItem[]>;
  historyMeta: LashHistoryAttrMeta[];
  overrides: Record<string, BookingOverrideRecord>;
  lastVisitSpecsMap: Map<number, LastVisitSpecSummaryTarget>;
  latestUpperOsIds: number[];
  osToUserMap: Map<number, { userId: number; serviceKey: string }>;
}): Promise<void> {
  const { pool, historyByUser, historyMeta, overrides, lastVisitSpecsMap, latestUpperOsIds, osToUserMap } = params;
  if (historyMeta.length === 0 && latestUpperOsIds.length === 0) return;

  const uniqueGroupKeys = Array.from(
    new Set(historyMeta.map((m) => String(m.upperAttrGroupKey || '').trim()).filter(Boolean))
  );
  const uniqueOrderIds = Array.from(
    new Set(historyMeta.map((m) => Number(m.orderId || 0)).filter((id) => id > 0))
  );
  const uniqueOsIds = Array.from(
    new Set(
      [
        ...historyMeta.map((m) => Number(m.upperOsId || 0)),
        ...latestUpperOsIds.map((id) => Number(id || 0)),
      ].filter((id) => id > 0)
    )
  );
  const uniqueStaffIds = Array.from(
    new Set(
      historyMeta
        .flatMap((m) => [m.bookerStaffId, m.checkInStaffId, m.assignedStaffId, m.checkOutStaffId])
        .map((id) => Number(id || 0))
        .filter((id) => id > 0)
    )
  );

  const emptyRows = [] as mysql.RowDataPacket[];

  const [attrRows, bonusRows, noteRows, staffRows] = await Promise.all([
    uniqueGroupKeys.length > 0
      ? pool
          .query<mysql.RowDataPacket[]>(
            `SELECT
               iav.group_key AS groupKey,
               iav.item_group_id AS itemGroupId,
               iav.attribute_id AS attribute_id,
               COALESCE(
                 NULLIF(aol2.attribute_option_value, ''),
                 NULLIF(aol1.attribute_option_value, ''),
                 NULLIF(iav.attribute_option_value, '')
               ) AS val
             FROM item_attribute_value iav
             LEFT JOIN attribute_option_language aol1 ON iav.attribute_option_id = aol1.attribute_option_id AND aol1.language_id = 1
             LEFT JOIN attribute_option_language aol2 ON iav.attribute_option_id = aol2.attribute_option_id AND aol2.language_id = 2
             WHERE iav.group_key IN (${uniqueGroupKeys.map(() => '?').join(',')})
               AND iav.attribute_id IN (9, 10, 11, 12, 13, 14, 15)
             ORDER BY iav.id ASC`,
            uniqueGroupKeys
          )
          .then(([rows]) => rows)
          .catch(() => emptyRows)
      : Promise.resolve(emptyRows),
    uniqueOsIds.length > 0
      ? pool
          .query<mysql.RowDataPacket[]>(
            `SELECT
               sb.order_service_id,
               sbr.type,
               COALESCE(ao.attribute_option_key, sbr.value_required, '') AS opt_key
             FROM staff_bonus sb
             JOIN staff_bonus_rule sbr ON sbr.id = sb.staff_bonus_rule_id
             LEFT JOIN attribute_option ao ON sbr.value_required REGEXP '^[0-9]+$' AND ao.id = CAST(sbr.value_required AS UNSIGNED)
             WHERE sb.order_service_id IN (${uniqueOsIds.map(() => '?').join(',')})
               AND sb.bonus_type = 'BonusPoint'`,
            uniqueOsIds
          )
          .then(([rows]) => rows)
          .catch(() => emptyRows)
      : Promise.resolve(emptyRows),
    uniqueOrderIds.length > 0
      ? pool
          .query<mysql.RowDataPacket[]>(
            `SELECT order_id, note
             FROM user_note
             WHERE order_id IN (${uniqueOrderIds.map(() => '?').join(',')})
               AND note_field_key = 'order_note'
             ORDER BY date_created DESC, id DESC`,
            uniqueOrderIds
          )
          .then(([rows]) => rows)
          .catch(() => emptyRows)
      : Promise.resolve(emptyRows),
    uniqueStaffIds.length > 0
      ? pool
          .query<mysql.RowDataPacket[]>(
            `SELECT user_id, full_name, avatar
             FROM user_profile
             WHERE user_id IN (${uniqueStaffIds.map(() => '?').join(',')})`,
            uniqueStaffIds
          )
          .then(([rows]) => rows)
          .catch(() => emptyRows)
      : Promise.resolve(emptyRows),
  ]);

  const attrRowsByGroupKey = new Map<string, mysql.RowDataPacket[]>();
  for (const r of attrRows) {
    const gk = String(r.groupKey || '').trim();
    if (!gk) continue;
    const list = attrRowsByGroupKey.get(gk) || [];
    list.push(r);
    attrRowsByGroupKey.set(gk, list);
  }

  const bonusByOsId = new Map<number, mysql.RowDataPacket[]>();
  for (const r of bonusRows) {
    const osId = Number(r.order_service_id || 0);
    if (osId <= 0) continue;
    const list = bonusByOsId.get(osId) || [];
    list.push(r);
    bonusByOsId.set(osId, list);
  }

  const noteByOrderId = new Map<number, string>();
  for (const r of noteRows) {
    const oid = Number(r.order_id || 0);
    const txt = String(r.note || '').trim();
    if (oid > 0 && txt && !noteByOrderId.has(oid)) {
      noteByOrderId.set(oid, txt);
    }
  }

  const staffById = new Map<number, { name: string; avatar?: string }>();
  for (const r of staffRows) {
    const uid = Number(r.user_id || 0);
    const name = String(r.full_name || '').trim();
    if (uid > 0 && name) {
      staffById.set(uid, { name, avatar: resolveStaffAvatar(r.avatar) });
    }
  }

  for (const meta of historyMeta) {
    const item = historyByUser.get(meta.userId)?.[meta.itemIndex];
    if (!item) continue;

    const svcKey = String(meta.upperServiceKey || '');
    const svcName = String(meta.upperServiceName || item.serviceName || '');
    const gKey = String(meta.upperAttrGroupKey || '').trim();
    const osId = Number(meta.upperOsId || 0);
    const ovrAttrs = meta.orderId ? (overrides[String(meta.orderId)]?.attributes as Partial<IosBookingAttributes> | undefined) : undefined;

    const legacyParsed =
      gKey && attrRowsByGroupKey.has(gKey)
        ? parseLegacyAttrRows(attrRowsByGroupKey.get(gKey)!, Number(meta.upperServiceId || 0), svcKey, svcName)
        : {};
    const bonusParsed = osId > 0 && bonusByOsId.has(osId) ? parseBonusRows(bonusByOsId.get(osId)!, svcKey, svcName) : {};
    const inferredCount = inferCountFromServiceOrReport(meta);
    const orderNote = meta.orderId ? noteByOrderId.get(meta.orderId) : undefined;
    const rawMaterial = ovrAttrs?.material || normalizeLashMaterialLabel(svcName) || undefined;

    const mergedAttrs: NonNullable<LashHistoryItem['attributes']> = {
      ...(legacyParsed.style ? { style: legacyParsed.style } : bonusParsed.style ? { style: bonusParsed.style } : {}),
      ...(legacyParsed.curl ? { curl: legacyParsed.curl } : {}),
      ...(legacyParsed.length ? { length: legacyParsed.length } : {}),
      ...(legacyParsed.thickness ? { thickness: legacyParsed.thickness } : {}),
      ...(legacyParsed.fanCount
        ? { fanCount: legacyParsed.fanCount }
        : bonusParsed.fanCount
          ? { fanCount: bonusParsed.fanCount }
          : inferredCount
            ? { fanCount: inferredCount }
            : {}),
      ...(legacyParsed.volume ? { volume: legacyParsed.volume } : bonusParsed.volume ? { volume: bonusParsed.volume } : {}),
      ...(legacyParsed.color ? { color: legacyParsed.color } : bonusParsed.color ? { color: bonusParsed.color } : {}),
      ...(rawMaterial ? { material: rawMaterial } : {}),
      ...(orderNote || meta.bookingNote ? { notes: orderNote || meta.bookingNote } : {}),
      ...(ovrAttrs?.style ? { style: ovrAttrs.style } : {}),
      ...(ovrAttrs?.curl ? { curl: ovrAttrs.curl } : {}),
      ...(ovrAttrs?.length ? { length: ovrAttrs.length } : {}),
      ...(ovrAttrs?.thickness ? { thickness: ovrAttrs.thickness } : {}),
      ...(ovrAttrs?.count ? { fanCount: ovrAttrs.count } : {}),
      ...(ovrAttrs?.volume ? { volume: ovrAttrs.volume } : {}),
      ...(ovrAttrs?.color ? { color: ovrAttrs.color } : {}),
      ...(ovrAttrs?.eyeShape ? { eyeShape: ovrAttrs.eyeShape } : {}),
      ...(ovrAttrs?.naturalLashLength ? { naturalLashLength: ovrAttrs.naturalLashLength } : {}),
      ...(ovrAttrs?.naturalLashThickness ? { naturalLashThickness: ovrAttrs.naturalLashThickness } : {}),
      ...(ovrAttrs?.notes ? { notes: ovrAttrs.notes } : {}),
    };

    if (Object.keys(mergedAttrs).length > 0) {
      item.attributes = mergedAttrs;
    }
    if (!item.bookingNote && (meta.bookingNote || orderNote)) {
      item.bookingNote = meta.bookingNote || orderNote;
    }

    const booked = meta.bookerStaffId ? staffById.get(meta.bookerStaffId) : undefined;
    const checkIn = meta.checkInStaffId ? staffById.get(meta.checkInStaffId) : undefined;
    const lashed = meta.assignedStaffId ? staffById.get(meta.assignedStaffId) : undefined;
    const checkOut = meta.checkOutStaffId ? staffById.get(meta.checkOutStaffId) : undefined;
    if (booked || checkIn || lashed || checkOut) {
      item.staffMembers = {
        ...(booked ? { bookedBy: { role: 'Booker', name: booked.name, avatar: booked.avatar } } : {}),
        ...(checkIn ? { checkInBy: { role: 'Đón khách', name: checkIn.name, avatar: checkIn.avatar } } : {}),
        ...(lashed ? { lashedBy: { role: 'CV', name: lashed.name, avatar: lashed.avatar } } : {}),
        ...(checkOut ? { checkOutBy: { role: 'Checkout', name: checkOut.name, avatar: checkOut.avatar } } : {}),
      };
    }
  }

  for (const osId of latestUpperOsIds) {
    const info = osToUserMap.get(osId);
    if (!info) continue;
    const current = lastVisitSpecsMap.get(info.userId) || { serviceKey: info.serviceKey };
    const metaForLatest = historyMeta.find((m) => m.upperOsId === osId);
    const gKey = String(metaForLatest?.upperAttrGroupKey || '').trim();
    const legacyParsed =
      gKey && attrRowsByGroupKey.has(gKey)
        ? parseLegacyAttrRows(
            attrRowsByGroupKey.get(gKey)!,
            Number(metaForLatest?.upperServiceId || 0),
            info.serviceKey,
            metaForLatest?.upperServiceName || ''
          )
        : {};
    const bonusParsed = bonusByOsId.has(osId)
      ? parseBonusRows(bonusByOsId.get(osId)!, info.serviceKey, metaForLatest?.upperServiceName || '')
      : {};

    if (legacyParsed.fanCount || bonusParsed.fanCount) {
      current.count = legacyParsed.fanCount || bonusParsed.fanCount;
    }
    if (legacyParsed.volume || bonusParsed.volume) {
      current.volume = legacyParsed.volume || bonusParsed.volume;
    }
    if (legacyParsed.style || bonusParsed.style) {
      current.style = legacyParsed.style || bonusParsed.style;
    }
    if (legacyParsed.color || bonusParsed.color) {
      current.color = legacyParsed.color || bonusParsed.color;
    }
    lastVisitSpecsMap.set(info.userId, current);
  }
}
