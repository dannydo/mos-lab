import type { FastifyInstance } from 'fastify';
import {
  getVietnamDateYmd,
  type LocaCareDecision,
  type LocaCareTicket,
  type LocaCareSourceNote,
  type LocaCareBooking,
  type LocaCarePurchase,
  type LocaCareReport,
} from '@mos-lab/shared';
import { lashGroup } from './loca-care-rules.js';
import { reconcileLocaCare } from './loca-care-audit.js';
import { toSafeNoteIsoDate } from '../routes/customer-notes.helper.js';
import { LOCA_PHONE_SQL, buildRealUsbRowCondition } from './customer-bucket-sql.helper.js';
import { buildLocaCareWalletReports, type LocaCareLedgerUnit, type LocaCareWalletSource } from './loca-care-ledger.js';

const LEDGER_LIMIT = 3000;
const PURCHASE_LIMIT = 200;
const NOTE_LIMIT = 600;
const BOOKING_LIMIT = 400;

type BookingRow = Omit<LocaCareBooking, 'services'> & {
  rowId: number | null;
  serviceId: number;
  serviceGroup: string | null;
  paid: number;
  balancePaid: number;
  promo: string | null;
  walletId: number | null;
  creditedOn: string | null;
  name: string | null;
  serviceType: string | null;
  usageType: string | null;
  transactionId: number | null;
};

function groupBookings(rows: BookingRow[]) {
  const bookings = new Map<number, LocaCareBooking>();
  rows.sort(
    (a, b) => (b.at ?? '').localeCompare(a.at ?? '') || Number(b.id) - Number(a.id) || Number(a.rowId) - Number(b.rowId)
  );
  for (const row of rows) {
    const booking: LocaCareBooking = bookings.get(row.id) ?? {
      id: Number(row.id),
      at: row.at,
      state: row.state,
      note: row.note,
      staff: row.staff,
      services: [],
    };
    if (row.rowId != null) {
      booking.services.push({
        id: Number(row.rowId),
        serviceId: Number(row.serviceId),
        group: row.serviceGroup,
        paid: Number(row.paid || 0),
        balancePaid: Number(row.balancePaid || 0),
        promo: row.promo,
        walletId: row.walletId == null ? null : Number(row.walletId),
        creditedOn: row.creditedOn,
        name: row.name || 'Dịch vụ chưa định danh',
        serviceType: row.serviceType,
        usageType: row.usageType,
        transactionId: row.transactionId == null ? null : Number(row.transactionId),
      });
    }
    bookings.set(row.id, booking);
  }
  return { bookings: [...bookings.values()].slice(0, BOOKING_LIMIT), truncated: bookings.size > BOOKING_LIMIT };
}

type WalletRow = Omit<LocaCareWalletSource, 'recorded'> & LocaCareWalletSource['recorded'];

type Owned<T> = T & { ownerId: number };

export async function fetchLocaCareReport(
  fastify: FastifyInstance,
  customerId: number,
  decisions: LocaCareDecision[] = []
): Promise<LocaCareReport | null> {
  const [report] = await fetchLocaCareReports(fastify, [customerId], decisions);
  return report ?? null;
}

// Share the detail queries with the queue. Per-customer limits must apply before combining rows.
export async function fetchLocaCareReports(
  fastify: FastifyInstance,
  ids: number[],
  decisions: LocaCareDecision[] = []
): Promise<LocaCareReport[]> {
  if (!ids.length) return [];
  const db = fastify.prisma.legacy;
  const customers = await db.$queryRawUnsafe<LocaCareReport['customer'][]>(
    `SELECT user_id AS id, COALESCE(NULLIF(full_name, ''), CONCAT('#', user_id)) AS name,
            (SELECT ${LOCA_PHONE_SQL} FROM user_contact uc
             WHERE uc.user_id = up.user_id AND uc.is_disabled = 0) AS phone
     FROM user_profile up
     WHERE user_id IN (${ids.map(() => '?').join(',')}) AND COALESCE(is_deleted, 0) = 0`,
    ...ids
  );
  if (!customers.length) return [];
  async function query<T>(sql: string, limit?: number, idCount = 1) {
    const statement = customers.length === 1 ? sql : customers.map(() => '(' + sql + ')').join(' UNION ALL ');
    const params = customers.flatMap(({ id }) => {
      const values = Array<number>(idCount).fill(Number(id));
      if (limit !== undefined) values.push(limit);
      return values;
    });
    const rows = await db.$queryRawUnsafe<Owned<T>[]>(statement, ...params);
    const groups = new Map<number, T[]>();
    for (const row of rows) {
      const id = Number(row.ownerId);
      const group = groups.get(id) ?? [];
      const { ownerId: _ownerId, ...source } = row;
      group.push(source as T);
      groups.set(id, group);
    }
    return (id: number) => groups.get(id) ?? [];
  }
  const [walletsFor, ledgerFor, purchasesFor, notesFor, bookingsFor, ticketsFor] = await Promise.all([
    query<WalletRow>(
      `SELECT usb.user_id AS ownerId, usb.id, usb.service_id AS serviceId, COALESCE(sl.service_name, s.service_key, CONCAT('#', usb.service_id)) AS serviceName,
              usb.service_group AS serviceGroup, sp.service_price_package_key AS packageKey,
              DATE_FORMAT(usb.date_created, '%Y-%m-%d') AS createdOn,
              usb.normal_count AS normal, usb.retain_count AS refill,
              DATE_FORMAT(usb.date_expired, '%Y-%m-%d') AS expiresOn
       FROM user_service_balance usb
       LEFT JOIN service s ON s.id = usb.service_id
       LEFT JOIN service_language sl ON sl.service_id = usb.service_id AND sl.language_id = 1
       LEFT JOIN service_price sp ON sp.id = usb.service_price_id
       WHERE usb.user_id = ? AND ${buildRealUsbRowCondition('usb')}
       ORDER BY (usb.normal_count + usb.retain_count > 0) DESC, usb.date_created DESC, usb.id DESC`
    ),
    query<LocaCareLedgerUnit>(
      `SELECT t.user_id AS ownerId, t.id, t.user_service_balance_id AS walletId, t.normal_count AS normal, t.retain_count AS refill,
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
      LEDGER_LIMIT + 1
    ),
    query<LocaCarePurchase>(
      `SELECT o.user_id AS ownerId, purchased.id, o.id AS bookingId,
              DATE_FORMAT(o.booking_date_start, '%Y-%m-%d') AS purchasedOn,
              COALESCE(sl.service_name, s.service_key, CONCAT('#', purchased.serviceId)) AS serviceName,
              sp.service_price_package_key AS packageKey, purchased.quantity, purchased.serviceId,
              s.service_group AS serviceGroup, sp.normal_count AS normal, sp.retain_count AS refill,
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
      PURCHASE_LIMIT + 1,
      3
    ),

    query<LocaCareSourceNote>(
      `SELECT un.user_id AS ownerId, un.id, un.order_id AS bookingId, un.note AS text,
        COALESCE(up.full_name, 'System') AS author, un.date_created AS createdAt
        FROM user_note un LEFT JOIN user_profile up ON up.user_id=un.created_staff_id
        WHERE un.user_id=? AND (un.is_disabled=0 OR un.note_field_key='order_note')
        ORDER BY un.date_created DESC, un.id DESC LIMIT ?`,
      NOTE_LIMIT + 1
    ),
    query<BookingRow>(
      `SELECT b.user_id AS ownerId, b.id, DATE_FORMAT(b.booking_date_start, '%Y-%m-%dT%H:%i:%s') AS at,
            b.order_state AS state, b.booking_note AS note,
            staff.full_name AS staff, os.id AS rowId, os.service_id AS serviceId, os.service_group AS serviceGroup,
            os.total_price AS paid, os.balance_price AS balancePaid,
            COALESCE(pl.promotion_name, CONCAT('Promo #', NULLIF(os.promotion_id,0))) AS promo,
            tx.user_service_balance_id AS walletId, DATE_FORMAT(tx.date_created, '%Y-%m-%d') AS creditedOn, COALESCE(sl.service_name, CONCAT('#', os.service_id)) AS name,
            os.service_type AS serviceType, os.user_service_type AS usageType,
            os.user_service_balance_transaction_id AS transactionId
     FROM (
       SELECT id, user_id, assigned_staff_id, booking_date_start, order_state, booking_note FROM \`order\`
       WHERE user_id = ? ORDER BY booking_date_start DESC, id DESC LIMIT ?
     ) b
     LEFT JOIN order_service os ON os.order_id = b.id
     LEFT JOIN user_profile staff ON staff.user_id = b.assigned_staff_id
     LEFT JOIN promotion_language pl ON pl.promotion_id = os.promotion_id AND pl.language_id = 1
     LEFT JOIN user_service_balance_transaction tx ON tx.id = os.user_service_balance_transaction_id AND tx.user_id = b.user_id
     LEFT JOIN service_language sl ON sl.service_id = os.service_id AND sl.language_id = 1
     ORDER BY b.booking_date_start DESC, b.id DESC, os.id`,
      BOOKING_LIMIT + 1
    ),
    query<LocaCareTicket>(`SELECT r.owner_id AS ownerId, v.id, r.source_order AS bookingId, v.state,
      DATE_FORMAT(v.expires_on, '%Y-%m-%d') AS expiresOn,
      DATE_FORMAT(v.used_at, '%Y-%m-%d') AS usedOn, target.id AS targetBookingId,
      (target.user_id IS NOT NULL AND target.user_id <> r.owner_id) AS usedByOther
      FROM cc_gift_review r JOIN cc_gift_voucher v ON v.review_id=r.id AND v.business_id=r.business_id
      JOIN cc_gift_program p ON p.id=v.program_id AND p.business_id=r.business_id
      LEFT JOIN \`order\` target ON target.id=v.target_order AND target.order_state='Completed'
      WHERE r.owner_id=? AND LOWER(p.reward_name) LIKE '%buddy%' AND r.decision='issue'
      ORDER BY v.id`),
  ]);
  return customers.map((customer) => {
    const id = Number(customer.id);
    const walletRows = walletsFor(id);
    const ledgerRows = ledgerFor(id).sort((a, b) => Number(b.id) - Number(a.id));
    const purchaseRows = purchasesFor(id).sort(
      (a, b) =>
        String(a.purchasedOn).localeCompare(String(b.purchasedOn)) ||
        Number(a.bookingId) - Number(b.bookingId) ||
        Number(a.id) - Number(b.id)
    );
    const rawNotes = notesFor(id);
    const bookingSource = groupBookings(bookingsFor(id));
    const limits = {
      ledger: ledgerRows.length > LEDGER_LIMIT,
      purchases: purchaseRows.length > PURCHASE_LIMIT,
      notes: rawNotes.length > NOTE_LIMIT,
      bookings: bookingSource.truncated,
    };
    const sourceNotes = rawNotes
      .map((note) => ({
        id: Number(note.id),
        bookingId: note.bookingId == null ? null : Number(note.bookingId),
        text: note.text || '',
        author: note.author,
        createdAt: toSafeNoteIsoDate(note.createdAt),
      }))
      .sort((a, b) => (b.createdAt ?? '').localeCompare(a.createdAt ?? '') || b.id - a.id)
      .slice(0, NOTE_LIMIT);
    const wallets = walletRows
      .sort(
        (a, b) =>
          Number(b.normal + b.refill > 0) - Number(a.normal + a.refill > 0) ||
          (b.createdOn ?? '').localeCompare(a.createdOn ?? '') ||
          Number(b.id) - Number(a.id)
      )
      .map(({ normal, refill, expiresOn, ...wallet }) => ({
        ...wallet,
        id: Number(wallet.id),
        serviceId: Number(wallet.serviceId),
        serviceGroup: lashGroup(wallet.serviceName, wallet.serviceGroup),
        recorded: { normal, refill, expiresOn },
      }));
    const ledger = ledgerRows.slice(0, LEDGER_LIMIT).map(({ bookingId, bookingState, ...row }) => ({
      ...row,
      id: Number(row.id),
      walletId: Number(row.walletId),
      used: Boolean(row.used),
      changed: Boolean(row.changed),
      cancelled: Boolean(row.cancelled),
      bookingId: bookingState && bookingId ? Number(bookingId) : null,
      bookingState,
    }));

    const report: LocaCareReport = {
      customer: { ...customer, id: Number(customer.id), phone: customer.phone || undefined },
      buddyTickets: ticketsFor(id)
        .sort((a, b) => Number(a.id) - Number(b.id))
        .map((ticket) => ({
          id: Number(ticket.id),
          bookingId: Number(ticket.bookingId),
          state: ticket.state,
          expiresOn: ticket.expiresOn,
          usedOn: ticket.usedOn,
          targetBookingId: ticket.targetBookingId == null ? null : Number(ticket.targetBookingId),
          usedByOther: Boolean(ticket.usedByOther),
        })),
      reportDate: getVietnamDateYmd(),
      wallets: buildLocaCareWalletReports(wallets, ledger, sourceNotes, limits.ledger),
      purchases: purchaseRows.slice(0, PURCHASE_LIMIT).map((purchase) => ({
        ...purchase,
        serviceId: Number(purchase.serviceId),
        bookingId: Number(purchase.bookingId),
        id: Number(purchase.id),
        quantity: Number(purchase.quantity ?? 1),
        normal: purchase.normal == null ? null : Number(purchase.normal),
        refill: purchase.refill == null ? null : Number(purchase.refill),
        catalogValidityDays: purchase.catalogValidityDays == null ? null : Number(purchase.catalogValidityDays),
      })),
      sourceNotes,
      bookings: bookingSource.bookings,
      limits,
    };
    return reconcileLocaCare(report, decisions);
  });
}
