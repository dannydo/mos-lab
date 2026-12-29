import assert from 'node:assert/strict';
import test from 'node:test';
import type { LocaCareSourceNote } from '@mos-lab/shared';
import { buildLocaCareWalletReports, type LocaCareLedgerUnit, type LocaCareWalletSource } from './loca-care-ledger.js';

const wallet: LocaCareWalletSource = {
  id: 4,
  serviceName: 'HyperLight 660',
  serviceGroup: 'LashesTop',
  packageKey: '4+1',
  createdOn: '2026-01-01',
  recorded: { normal: 0, refill: 2, expiresOn: '2026-12-31' },
};
const unit = (id: number, fields: Partial<LocaCareLedgerUnit>): LocaCareLedgerUnit => ({
  id,
  walletId: 4,
  normal: 0,
  refill: 1,
  createdAt: '2026-01-01T09:00:00',
  usedAt: null,
  changedAt: null,
  cancelledAt: null,
  used: false,
  changed: false,
  cancelled: false,
  bookingId: null,
  serviceName: null,
  serviceType: null,
  bookingState: null,
  ...fields,
});

test('replays dated credits and usage per wallet without using the current balance as an opening balance', () => {
  const [report] = buildLocaCareWalletReports(
    [wallet],
    [
      unit(3, { createdAt: '2026-04-01T09:00:00', normal: 1, refill: 0 }),
      unit(2, { used: true, usedAt: '2026-02-01T09:00:00', bookingId: 77 }),
      unit(1, { normal: 1, refill: 0 }),
    ],
    [],
    false
  );
  assert.deepEqual(report.ledgerRemaining, { normal: 2, refill: 0 });
  assert.equal(report.phases.length, 2);
  assert.equal(report.phases[0].events.length, 2);
  assert.equal(report.phases[0].events[1].bookingId, 77);
  assert.deepEqual(report.phases[0].events[1].remaining, { normal: 1, refill: 0 });
  assert.deepEqual(report.issues, ['BALANCE_MISMATCH']);
});

test('does not claim a reconstructed balance for truncated or contradictory ledger history', () => {
  const [truncated] = buildLocaCareWalletReports([wallet], [unit(1, {})], [], true);
  assert.equal(truncated.ledgerRemaining, null);
  assert.equal(truncated.phases[0].events[0].remaining, null);
  const [contradictory] = buildLocaCareWalletReports(
    [wallet],
    [unit(1, { used: true, usedAt: '2026-02-01T09:00:00', cancelled: true, cancelledAt: '2026-03-01T09:00:00' })],
    [],
    false
  );
  assert.deepEqual(contradictory.issues, ['INCOMPLETE_LEDGER']);
  assert.equal(contradictory.ledgerRemaining, null);
});

test('attributes only unambiguous dated balance notes and rejects impossible dates', () => {
  const notes: LocaCareSourceNote[] = [
    { id: 8, bookingId: 77, text: 'CB: 99N 01/01/2027', author: 'CSKH', createdAt: '2026-06-02T01:00:00Z' },
    {
      id: 7,
      bookingId: 77,
      text: 'CB 660: 2N1R 31/02/27\nMD: 3N 31/12/26',
      author: 'CSKH',
      createdAt: '2026-06-01T01:00:00Z',
    },
  ];
  const [upper, under, other] = buildLocaCareWalletReports(
    [
      wallet,
      { ...wallet, id: 5, serviceGroup: 'LashesUnder', serviceName: 'Under Mink 390' },
      { ...wallet, id: 6, serviceName: 'HyperLight 880' },
    ],
    [],
    notes,
    false
  );
  assert.equal(upper.noteBalance?.source.id, 7);
  assert.equal(upper.noteBalance?.expiresOn, null);
  assert.equal(upper.noteBalance?.refill, 1);
  assert.equal(under.noteBalance?.expiresOn, '2026-12-31');
  assert.equal(other.noteBalance, null);
});
