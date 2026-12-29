import assert from 'node:assert/strict';
import test from 'node:test';
import type { LocaCareBooking, LocaCarePurchase, LocaCareReport, LocaCareDecision } from '@mos-lab/shared';
import { reconcileLocaCare } from './loca-care-audit.js';
import { packageMonths } from './loca-care-rules.js';

function fixture(start: string) {
  const report: LocaCareReport = {
    customer: { id: 1, name: 'Kiểm thử' },
    reportDate: '2026-12-26',
    purchases: [],
    sourceNotes: [],
    bookings: [],
    wallets: [
      {
        id: 8,
        serviceId: 4,
        serviceGroup: 'LashesTop',
        serviceName: 'Mink 770',
        createdOn: start,
        packageKey: '4+1',
        recorded: { normal: 3, refill: 0, expiresOn: '2027-04-18' },
        noteBalance: null,
        issues: [],
        phases: [],
        ledgerRemaining: null,
      },
    ],
    limits: { ledger: false, notes: false, bookings: false, purchases: false },
  };
  function book(day: string, type = 'Normal', note = '', fields: Partial<LocaCareBooking['services'][number]> = {}) {
    const id = report.bookings.length + 1;
    const booking: LocaCareBooking = {
      id,
      at: day,
      state: 'Completed',
      note: null,
      services: [
        {
          id,
          serviceId: 4,
          name: 'Mink 770',
          group: 'LashesTop',
          serviceType: type,
          usageType: 'combo',
          transactionId: id,
          ...fields,
        },
      ],
    };
    report.bookings.unshift(booking);
    if (note) report.sourceNotes.unshift({ id, bookingId: id, text: note, author: 'CSKH', createdAt: day });
    return booking;
  }
  function sell(b: LocaCareBooking, key = '4+1', normal = 5, refill = 0) {
    const sale: LocaCarePurchase = {
      id: b.id,
      bookingId: b.id,
      serviceId: 4,
      serviceName: 'Mink 770',
      serviceGroup: 'LashesTop',
      packageKey: key,
      purchasedOn: b.at!,
      normal,
      refill,
      quantity: 1,
      catalogValidityDays: 441,
    };
    report.purchases.push(sale);
    return sale;
  }
  const audit = (decisions: LocaCareDecision[] = []) => reconcileLocaCare(report, decisions).wallets[0].audit!;
  return { report, book, sell, audit };
}

test('replays service upgrades, identifies the first expiry drift and credits a gift only once', () => {
  const { book, sell, audit } = fixture('2026-04-16');
  const use = { name: 'Hyperlight 770', serviceId: 77, walletId: 8, creditedOn: '2026-04-16' };
  sell(book('2026-04-16', 'Normal', 'Cb 4n 16/11/26', use));
  const june = book('2026-06-09', 'Normal', 'Cb 3n 6/11/26\nMd tặng sn', use);
  june.services.push({
    ...june.services[0],
    walletId: null,
    transactionId: null,
    name: 'Flawless Under Mink 390',
    promo: 'Sinh nhật',
  });
  sell(book('2026-07-05', 'Normal', 'Cb 7n 6/7/27\nKh gói 3m tặng c 1 gift card', use));
  book('2026-08-25', 'Normal', 'Cb 6n 6/7/27\nKh c còn 1 giftcard', use);
  book('2026-10-06', 'Normal', 'Cb 5n 6/7/27\nKh c còn 1 giftcard', use);
  book('2026-11-10', 'Normal', 'Cb 4n 6/7/27', use);
  book('2026-12-10', 'Normal', 'Cb 3n 6/7/27', use);
  const result = audit();
  assert.deepEqual(result.result, { normal: 3, refill: 0, expiresOn: '2027-07-16' });
  assert.equal(result.lines.find((l) => l.differences.length)?.day, '2026-06-09');
  assert.equal(result.lines[1].note?.source.author, 'CSKH');
  assert.deepEqual(result.benefits, [{ kind: 'Gift Card', count: 1, issuedOn: '2026-07-05', expiresOn: '2027-01-05' }]);
});

test('mixed 10+6, missing note, approved late refill, two gifted R, and corrected Duo Ticket booking', () => {
  const { book, sell, audit } = fixture('2026-04-25');
  sell(book('2026-04-25', 'Retain', 'CB 770: 6N9R 23/07/26'), '10+6', 7, 9);
  book('2026-05-20', 'Retain');
  book('2026-05-28', 'Retain');
  book('2026-06-30');
  book('2026-07-24', 'Retain');
  book('2026-08-20', 'Normal', 'Hỗ trợ dặm trễ');
  book('2026-09-11', 'Retain');
  sell(book('2026-10-06', 'Retain', 'Tặng thêm 2R và tặng 1 Duo Ticket', { creditedOn: '2026-04-25' }), '10+6', 7, 9);
  const ticket = book('2026-11-12', 'Normal', 'Tặng thêm 2R và tặng 1 Duo Ticket');
  book('2026-12-06', 'Retain');
  book('2026-12-26', 'Retain');
  const initial = audit();
  assert.deepEqual(initial.lines[0].after, { normal: 7, refill: 8, expiresOn: '2027-07-25' });
  assert.deepEqual(initial.result, { normal: 12, refill: 11, expiresOn: '2029-01-14' });
  assert.equal(initial.benefits[0].count, 1);
  assert.equal(initial.lines.find((l) => l.bookingId === ticket.id)?.giftRefill, 0);
  const corrected = audit([{ walletId: 8, bookingId: ticket.id, use: 'CARD', card: 'Duo Ticket' }]);
  assert.deepEqual(corrected.result, { normal: 13, refill: 11, expiresOn: '2029-02-04' });
  assert.equal(corrected.benefits.length, 0);
});

test('uses the verified prior balance for renewals and distinguishes an unknown promotion from a voucher', () => {
  const { book, sell, audit } = fixture('2025-01-01');
  book('2025-05-06');
  sell(book('2025-06-05', 'Normal', '', { creditedOn: '2025-01-01' }));
  sell(book('2025-09-14', 'Normal', 'Dùng voucher', { transactionId: null }), '7+3', 10, 0);
  sell(book('2026-09-11', 'Normal', '', { creditedOn: '2025-09-14' }), '7+6', 13, 0);
  book('2026-12-22', 'Normal', '', { transactionId: null, promo: 'Mã KM' });
  assert.equal(audit().result, null);
  const result = audit([{ walletId: 8, bookingId: 1, closing: { normal: 1, refill: 4, expiresOn: '2027-05-04' } }]);
  assert.deepEqual(
    result.lines.map((l) => l.after?.expiresOn),
    ['2027-05-04', '2028-01-04', '2029-05-25', '2030-04-25', '2030-04-25']
  );
  assert.equal(result.lines.at(-1)?.use, null);
  assert.equal(result.needsReview, true);
});

test('paid retail and separate promotions add 21 days each, conversion, exchange and warranty stay distinct', () => {
  const { book, sell, audit } = fixture('2026-01-31');
  sell(book('2026-01-31', 'Retain', 'Tặng 1 Gift Card'), '10+6', 7, 9);
  book('2026-02-11', 'Normal', '', { transactionId: null, paid: 250000 });
  book('2026-03-09', 'Normal', 'Đi promo', { transactionId: null, promo: 'KM' });
  book('2026-04-15', 'Normal', 'Đổi Gift Card thành 1N', { transactionId: null });
  book('2026-05-16', 'Normal', 'Đổi 2R');
  book('2026-05-17', 'Warranty');
  book('2026-05-18').state = 'Cancelled';
  const result = audit();
  assert.deepEqual(
    result.lines.map((l) => l.use),
    ['REFILL', 'RETAIL', 'PROMO', 'CONVERT', 'TWO_REFILLS', 'NONE']
  );
  assert.deepEqual(result.result, { normal: 8, refill: 6, expiresOn: '2027-07-11' });
  assert.equal(result.benefits.length, 0);
});

test('uses package quantities as sold, leaves unknown terms open and avoids spreading one service across wallets', () => {
  const { book, sell, report, audit } = fixture('2026-03-01');
  const sale = sell(book('2026-03-01', 'Normal', '', { walletId: 8 }), 'FLEXI', 5, 0);
  assert.equal(packageMonths(sale), null);
  assert.equal(packageMonths({ ...sale, packageKey: '4+1', normal: 2, refill: 3 }), 5);
  assert.equal(packageMonths({ ...sale, packageKey: '4+1', normal: 5, refill: 0 }), 7);
  report.wallets.push({ ...report.wallets[0], id: 9, serviceId: 9 });
  book('2026-05-01', 'Normal', '', { serviceId: 17 });
  assert.equal(audit().result?.expiresOn, null);
  assert.equal(report.unresolved?.length, 1);
  assert.equal(report.wallets[1].audit?.result, null);
  assert.equal(audit([{ walletId: 8, bookingId: 1, months: 6 }]).result?.expiresOn, '2026-09-01');
});
