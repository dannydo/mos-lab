import { describe, expect, it } from 'vitest';
import { CALL_RESULT_LABELS, type Customer } from '@mos-lab/shared';
import { formatCallStatusFilterLabel, normalizeCallStatusFilterTokens } from '../../customer-filters/constants';
import { getCallResult } from '../customer-table-utils';

const makeCustomer = (lastCall: Customer['lastCall']): Customer =>
  ({
    id: 1,
    name: 'Test',
    phone: '0900000001',
    bucket: 'SINGLE',
    lastCall,
  }) as Customer;

describe('getCallResult', () => {
  it('prioritizes Vietnamese outcome badge with tooltip when callResult is ANSWERED', () => {
    const booked = getCallResult(
      makeCustomer({
        createdAt: '2026-12-13T00:00:00Z',
        durationSec: 45,
        callResult: 'ANSWERED',
        outcome: 'BOOKED',
        note: null,
      }),
      CALL_RESULT_LABELS
    );
    expect(booked).toEqual({
      status: 'success',
      label: 'Đã đặt lịch',
      tooltip: 'Có bắt máy · Đã đặt lịch hẹn mới',
    });

    const pending = getCallResult(
      makeCustomer({
        createdAt: '2026-12-13T00:00:00Z',
        durationSec: 30,
        callResult: 'ANSWERED',
        outcome: 'PENDING',
        note: null,
      }),
      CALL_RESULT_LABELS
    );
    expect(pending).toEqual({
      status: 'warning',
      label: 'Đang suy nghĩ',
      tooltip: 'Có bắt máy · Đang suy nghĩ/Chưa chốt',
    });

    const callback = getCallResult(
      makeCustomer({
        createdAt: '2026-12-13T00:00:00Z',
        durationSec: 20,
        callResult: 'ANSWERED',
        outcome: 'CALL_BACK',
        note: null,
      }),
      CALL_RESULT_LABELS
    );
    expect(callback?.status).toBe('processing');
    expect(callback?.label).toBe('Hẹn gọi lại');
  });

  it('maps legacy raw callResult codes to clean Vietnamese labels', () => {
    expect(
      getCallResult(
        makeCustomer({
          createdAt: '2026-12-13T00:00:00Z',
          durationSec: null,
          callResult: 'BOOKED',
          outcome: null,
          note: null,
        }),
        CALL_RESULT_LABELS
      )?.label
    ).toBe('Đã đặt lịch (Campaign)');
    expect(
      getCallResult(
        makeCustomer({
          createdAt: '2026-12-13T00:00:00Z',
          durationSec: null,
          callResult: 'THINKING',
          outcome: null,
          note: null,
        }),
        CALL_RESULT_LABELS
      )?.label
    ).toBe('Đang suy nghĩ');
    expect(
      getCallResult(
        makeCustomer({
          createdAt: '2026-12-13T00:00:00Z',
          durationSec: null,
          callResult: 'NO_ANSWER',
          outcome: null,
          note: null,
        }),
        CALL_RESULT_LABELS
      )
    ).toEqual({ status: 'warning', label: 'Không trả lời (Gọi nhỡ)' });
  });
});

describe('callStatus filter helpers', () => {
  it('normalizes legacy saved tokens and formats Vietnamese labels', () => {
    expect(normalizeCallStatusFilterTokens(['CALLBACK', 'CONSIDERING', 'REJECTED', 'ERROR', 'CALL_BACK'])).toEqual([
      'CALL_BACK',
      'PENDING',
      'REFUSED',
      'FAILED',
    ]);
    expect(formatCallStatusFilterLabel('NO_ANSWER')).toBe('Gọi nhỡ');
    expect(formatCallStatusFilterLabel('BOOKED')).toBe('Đã đặt lịch');
    expect(formatCallStatusFilterLabel('PENDING')).toBe('Đang suy nghĩ');
  });
});
