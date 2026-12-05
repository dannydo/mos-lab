import { describe, expect, it } from 'vitest';
import type { BkDoneRecord } from '@mos-lab/shared';
import { resolveBkDoneRecordStatus } from './bkDoneUtils';

function buildRecord(overrides: Partial<BkDoneRecord> = {}): BkDoneRecord {
  return {
    orderId: 1001,
    orderKey: 'ORD-1001',
    orderDate: '2026-12-05T02:00:00.000Z', // 09:00 ICT
    clientName: 'Nguyễn Thị A',
    clientPhone: '0901234567',
    store: 'PXL',
    serviceName: 'Nối mi Classic',
    totalPrice: 0,
    basicDoneBonus: 0,
    promoBonus: 0,
    promoLevel: 'Single (0đ)',
    milestoneBonus: 0,
    doneRatePenaltyBonus: 0,
    totalDoneBonus: 0,
    status: 'New',
    ...overrides,
  };
}

describe('resolveBkDoneRecordStatus', () => {
  const fixedNow = new Date('2026-12-05T07:00:00.000Z'); // 14:00 ICT on 2026-12-05

  it('treats today New/Confirmed appointments (even earlier today) as Incoming / Sắp tới', () => {
    expect(resolveBkDoneRecordStatus(buildRecord({ status: 'New' }), fixedNow)).toEqual({
      kind: 'future',
      statusType: 'processing',
      label: 'Sắp tới',
    });

    expect(
      resolveBkDoneRecordStatus(buildRecord({ status: 'Confirmed', orderDate: '2026-12-06T03:00:00.000Z' }), fixedNow)
    ).toEqual({
      kind: 'future',
      statusType: 'processing',
      label: 'Sắp tới',
    });
  });

  it('treats yesterday New/Confirmed appointments as Missed', () => {
    expect(
      resolveBkDoneRecordStatus(buildRecord({ status: 'New', orderDate: '2026-12-04T09:00:00.000Z' }), fixedNow)
    ).toEqual({
      kind: 'missed',
      statusType: 'orange',
      label: 'Missed',
    });
  });

  it('handles Cancelled, Missed, Completed, and in-service states cleanly', () => {
    expect(resolveBkDoneRecordStatus(buildRecord({ status: 'Cancelled' }), fixedNow)).toEqual({
      kind: 'cancelled',
      statusType: 'error',
      label: 'Đã hủy',
    });

    expect(resolveBkDoneRecordStatus(buildRecord({ status: 'Missed' }), fixedNow)).toEqual({
      kind: 'missed',
      statusType: 'orange',
      label: 'Missed',
    });

    expect(resolveBkDoneRecordStatus(buildRecord({ status: 'Completed', netRevenue: 350000 }), fixedNow)).toEqual({
      kind: 'done',
      statusType: 'success',
      label: 'Done',
    });

    expect(resolveBkDoneRecordStatus(buildRecord({ status: 'Parking' }), fixedNow)).toEqual({
      kind: 'future',
      statusType: 'processing',
      label: 'Đang phục vụ',
    });

    expect(resolveBkDoneRecordStatus(buildRecord({ status: 'CheckIn' }), fixedNow)).toEqual({
      kind: 'future',
      statusType: 'processing',
      label: 'Đang phục vụ',
    });
  });
});
