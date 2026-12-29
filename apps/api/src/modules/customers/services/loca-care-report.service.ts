import type { FastifyInstance } from 'fastify';
import { getVietnamDateYmd, type LocaCareBooking, type LocaCarePurchase, type LocaCareReport } from '@mos-lab/shared';
import { fetchLegacyUserNotes } from '../routes/customer-notes.helper.js';
import { buildRealUsbRowCondition } from './customer-bucket-sql.helper.js';
import { buildLocaCareWalletReports, type LocaCareLedgerUnit, type LocaCareWalletSource } from './loca-care-ledger.js';

const LEDGER_LIMIT = 3000;
const PURCHASE_LIMIT = 200;
const NOTE_LIMIT = 100;
const BOOKING_LIMIT = 200;

type BookingRow = Omit<LocaCareBooking, 'services'> & {
  serviceId: number | null;
  name: string | null;
  serviceType: string | null;
  usageType: string | null;
  transactionId: number | null;
};

async function fetchBookingSource(fastify: FastifyInstance, customerId: number) {
  const rows = await fastify.prisma.legacy.$queryRawUnsafe<BookingRow[]>(
    `SELECT b.id, DATE_FORMAT(b.booking_date_start, '%Y-%m-%dT%H:%i:%s') AS at,
            b.order_state AS state, b.booking_note AS note,
            os.id AS serviceId, COALESCE(sl.service_name, CONCAT('#', os.service_id)) AS name,
            os.service_type AS serviceType, os.user_service_type AS usageType,
            os.user_service_balance_transaction_id AS transactionId
     FROM (
       SELECT id, booking_date_start, order_state, booking_note FROM \`order\`
       WHERE user_id = ? ORDER BY id DESC LIMIT ?
     ) b
     LEFT JOIN order_service os ON os.order_id = b.id
     LEFT JOIN service_language sl ON sl.service_id = os.service_id AND sl.language_id = 1
     ORDER BY b.id DESC, os.id`,
    customerId,
    BOOKING_LIMIT + 1
  );
  const bookings = new Map<number, LocaCareBooking>();
  for (const row of rows) {
    const booking: LocaCareBooking = bookings.get(row.id) ?? {
      id: row.id,
      at: row.at,
      state: row.state,
      note: row.note,
      services: [],
    };
    if (row.serviceId != null) {
      booking.services.push({
        id: row.serviceId,
        name: row.name || 'Dịch vụ chưa định danh',
        serviceType: row.serviceType,
        usageType: row.usageType,
        transactionId: row.transactionId,
      });
    }
    bookings.set(row.id, booking);
  }
  return { bookings: [...bookings.values()].slice(0, BOOKING_LIMIT), truncated: bookings.size > BOOKING_LIMIT };
}

type WalletRow = Omit<LocaCareWalletSource, 'recorded'> & LocaCareWalletSource['recorded'];

export async function fetchLocaCareReport(
  fastify: FastifyInstance,
  customerId: number
): Promise<LocaCareReport | null> {
  const db = fastify.prisma.legacy;

  const [customer] = await db.$queryRawUnsafe<LocaCareReport['customer'][]>(
    `SELECT user_id AS id, COALESCE(NULLIF(full_name, ''), CONCAT('#', user_id)) AS name
     FROM user_profile
     WHERE user_id = ? AND COALESCE(is_deleted, 0) = 0
     LIMIT 1`,
    customerId
  );
  if (!customer) return null;

  const [walletRows, ledgerRows, purchaseRows, rawNotes, bookingSource] = await Promise.all([
    db.$queryRawUnsafe<WalletRow[]>(
      `SELECT usb.id, COALESCE(sl.service_name, s.service_key, CONCAT('#', usb.service_id)) AS serviceName,
              usb.service_group AS serviceGroup, sp.service_price_package_key AS packageKey,
              DATE_FORMAT(usb.date_created, '%Y-%m-%d') AS createdOn,
              usb.normal_count AS normal, usb.retain_count AS refill,
              DATE_FORMAT(usb.date_expired, '%Y-%m-%d') AS expiresOn
       FROM user_service_balance usb
       LEFT JOIN service s ON s.id = usb.service_id
       LEFT JOIN service_language sl ON sl.service_id = usb.service_id AND sl.language_id = 1
       LEFT JOIN service_price sp ON sp.id = usb.service_price_id
       WHERE usb.user_id = ? AND ${buildRealUsbRowCondition('usb')}
       ORDER BY (usb.normal_count + usb.retain_count > 0) DESC, usb.date_created DESC, usb.id DESC`,
      customerId
    ),
    db.$queryRawUnsafe<LocaCareLedgerUnit[]>(
      `SELECT t.id, t.user_service_balance_id AS walletId, t.normal_count AS normal, t.retain_count AS refill,
              DATE_FORMAT(t.date_created, '%Y-%m-%dT%H:%i:%s') AS createdAt,
              DATE_FORMAT(t.date_used, '%Y-%m-%dT%H:%i:%s') AS usedAt,
              DATE_FORMAT(t.date_changed, '%Y-%m-%dT%H:%i:%s') AS changedAt,
              DATE_FORMAT(t.date_cancelled, '%Y-%m-%dT%H:%i:%s') AS cancelledAt,
              (t.used_staff_id IS NOT NULL) AS used, (t.changed_staff_id IS NOT NULL) AS changed,
              (t.cancelled_staff_id IS NOT NULL) AS cancelled, t.order_id AS bookingId,
              sl.service_name AS serviceName, os.service_type AS serviceType, o.order_state AS bookingState
       FROM user_service_balance_transaction t
       INNER JOIN user_service_balance usb ON usb.id = t.user_service_balance_id AND usb.user_id = t.user_id
       LEFT JOIN \`order\` o ON o.id = t.order_id AND o.user_id = t.user_id
       LEFT JOIN order_service os ON os.id = t.order_service_id AND os.order_id = o.id
       LEFT JOIN service_language sl ON sl.service_id = os.service_id AND sl.language_id = 1
       WHERE t.user_id = ? AND ${buildRealUsbRowCondition('usb')}
       ORDER BY t.id DESC LIMIT ?`,
      customerId,
      LEDGER_LIMIT + 1
    ),
    db.$queryRawUnsafe<LocaCarePurchase[]>(
      `SELECT purchased.id, o.id AS bookingId,
              DATE_FORMAT(o.booking_date_start, '%Y-%m-%d') AS purchasedOn,
              COALESCE(sl.service_name, s.service_key, CONCAT('#', purchased.serviceId)) AS serviceName,
              sp.service_price_package_key AS packageKey, purchased.quantity,
              NULLIF(ROUND(sp.expiry_after_day), 0) AS catalogValidityDays
       FROM (
         SELECT osc.id, osc.order_id AS orderId, osc.service_id AS serviceId, osc.service_price_id AS priceId, osc.quantity
         FROM order_service_combo osc
         WHERE osc.user_id = ? AND osc.total_price > 0
         UNION ALL
         SELECT -os.id, os.order_id, os.service_id, os.service_price_id, NULL AS quantity
         FROM order_service os
         INNER JOIN \`order\` sale_order ON sale_order.id = os.order_id AND sale_order.user_id = ?
         INNER JOIN service_price sale_price ON sale_price.id = os.service_price_id
         WHERE os.total_price > 0 AND (os.user_service_type = 'combo' OR os.service_group = 'combo')
           AND (sale_price.normal_count > 0 OR sale_price.retain_count > 0)
           AND NOT EXISTS (
             SELECT 1 FROM order_service_combo osc
             WHERE osc.order_id = os.order_id AND osc.service_price_id = os.service_price_id AND osc.total_price > 0
           )
       ) purchased
       INNER JOIN \`order\` o ON o.id = purchased.orderId AND o.user_id = ? AND o.order_state = 'Completed'
       LEFT JOIN service s ON s.id = purchased.serviceId
       LEFT JOIN service_language sl ON sl.service_id = purchased.serviceId AND sl.language_id = 1
       LEFT JOIN service_price sp ON sp.id = purchased.priceId
       WHERE o.booking_date_start IS NOT NULL
         AND (sp.service_price_package_key IS NULL OR LOWER(sp.service_price_package_key) NOT REGEXP 'single|refill|balance')
       ORDER BY o.booking_date_start, o.id, purchased.id
       LIMIT ?`,
      customerId,
      customerId,
      customerId,
      PURCHASE_LIMIT + 1
    ),
    fetchLegacyUserNotes(fastify, customerId, NOTE_LIMIT + 1),
    fetchBookingSource(fastify, customerId),
  ]);

  const limits = {
    ledger: ledgerRows.length > LEDGER_LIMIT,
    purchases: purchaseRows.length > PURCHASE_LIMIT,
    notes: rawNotes.length > NOTE_LIMIT,
    bookings: bookingSource.truncated,
  };
  const sourceNotes = rawNotes.slice(0, NOTE_LIMIT).map((note) => ({
    id: note.id,
    bookingId: note.orderId ?? null,
    text: note.note,
    author: note.staffName,
    createdAt: note.dateCreated,
  }));
  const wallets = walletRows.map(({ normal, refill, expiresOn, ...wallet }) => ({
    ...wallet,
    recorded: { normal, refill, expiresOn },
  }));
  const ledger = ledgerRows.slice(0, LEDGER_LIMIT).map(({ bookingId, bookingState, ...row }) => ({
    ...row,
    used: Boolean(row.used),
    changed: Boolean(row.changed),
    cancelled: Boolean(row.cancelled),
    bookingId: bookingState ? bookingId : null,
    bookingState,
  }));

  return {
    customer,
    reportDate: getVietnamDateYmd(),
    wallets: buildLocaCareWalletReports(wallets, ledger, sourceNotes, limits.ledger),
    purchases: purchaseRows.slice(0, PURCHASE_LIMIT).map((purchase) => ({
      ...purchase,
      id: Number(purchase.id),
      catalogValidityDays: purchase.catalogValidityDays == null ? null : Number(purchase.catalogValidityDays),
    })),
    sourceNotes,
    bookings: bookingSource.bookings,
    limits,
  };
}
