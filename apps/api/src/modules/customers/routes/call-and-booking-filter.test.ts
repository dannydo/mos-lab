import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildBookingStatusWhereClauses,
  buildCallLogWhereClauses,
  resolveBookingStatusMode,
} from './call-and-booking-filter.helper.js';
import { isDefaultCustomerStatsView } from './customer-stats-routes/customer-stats-default-view.helper.js';

test('buildCallLogWhereClauses maps canonical connection and outcome statuses accurately', () => {
  const missedOnly = buildCallLogWhereClauses({ callStatuses: 'NO_ANSWER,NOT_CALLED' });
  assert.equal(missedOnly.clauses.length, 1);
  assert.match(missedOnly.clauses[0], /ccl_latest\.call_result IN \(\?\)/);
  assert.match(missedOnly.clauses[0], /NOT EXISTS \(\s*SELECT 1 FROM mos_lab\.crm_call_logs ccl_all/);
  assert.deepEqual(missedOnly.params, ['NO_ANSWER']);

  // PENDING must guard call_result = ANSWERED so NO_ANSWER+PENDING / BUSY+PENDING do not leak in
  const pendingResult = buildCallLogWhereClauses({ callStatuses: 'PENDING' });
  assert.equal(pendingResult.clauses.length, 1);
  assert.match(
    pendingResult.clauses[0],
    /\(\(ccl_latest\.call_result = \? AND ccl_latest\.outcome = \?\) OR ccl_latest\.call_result = \?\)/
  );
  assert.deepEqual(pendingResult.params, ['ANSWERED', 'PENDING', 'THINKING']);

  // BOOKED, CALL_BACK, NO_NEED, REFUSED, FAILED, RENEWED
  const multi = buildCallLogWhereClauses({
    callStatuses: 'FAILED,BOOKED,CALL_BACK,NO_NEED,REFUSED,RENEWED',
  });
  assert.equal(multi.clauses.length, 1);
  assert.match(multi.clauses[0], /ccl_latest\.call_result IN \(\?,\?\)/);
  assert.deepEqual(multi.params, [
    'FAILED',
    'ERROR',
    'ANSWERED',
    'BOOKED',
    'BOOKED',
    'ANSWERED',
    'CALL_BACK',
    'CALLBACK',
    'ANSWERED',
    'NO_NEED',
    'NO_NEED',
    'ANSWERED',
    'REFUSED',
    'REJECTED',
    'ANSWERED',
    'RENEWED',
  ]);
});

test('buildCallLogWhereClauses supports legacy aliases and deduplicates predicates', () => {
  const legacyCombined = buildCallLogWhereClauses({
    callStatuses: 'CALLBACK,CALL_BACK,CONSIDERING,PENDING,REJECTED,REFUSED',
  });
  assert.equal(legacyCombined.clauses.length, 1);
  assert.deepEqual(legacyCombined.params, [
    'ANSWERED',
    'CALL_BACK',
    'CALLBACK',
    'ANSWERED',
    'PENDING',
    'THINKING',
    'ANSWERED',
    'REFUSED',
    'REJECTED',
  ]);
});

test('buildBookingStatusWhereClauses resolves BOOKED, NO_BOOKING, MISSED, and hasFutureBooking fallback', () => {
  assert.equal(resolveBookingStatusMode({ bookingStatus: 'ALL' }), null);
  assert.equal(resolveBookingStatusMode({ bookingStatus: 'booked' }), 'BOOKED');
  assert.equal(resolveBookingStatusMode({ hasFutureBooking: 'true' }), 'BOOKED');
  assert.equal(resolveBookingStatusMode({ hasFutureBooking: 'false' }), 'NO_BOOKING');

  const booked = buildBookingStatusWhereClauses({ bookingStatus: 'BOOKED' });
  assert.equal(booked.clauses.length, 1);
  assert.match(booked.clauses[0], /EXISTS \(\s*SELECT 1 FROM `order` o_bk[\s\S]*o_bk\.booking_date_start > NOW\(\)/);

  const noBooking = buildBookingStatusWhereClauses({ bookingStatus: 'NO_BOOKING' });
  assert.equal(noBooking.clauses.length, 1);
  assert.match(noBooking.clauses[0], /NOT EXISTS \(\s*SELECT 1 FROM `order` o_bk/);

  const missed = buildBookingStatusWhereClauses({ bookingStatus: 'MISSED' });
  assert.equal(missed.clauses.length, 1);
  assert.match(
    missed.clauses[0],
    /o_miss\.id = \(SELECT MAX\(id\) FROM `order` WHERE user_id = u\.id\)[\s\S]*o_miss\.booking_date_start < NOW\(\)/
  );
  assert.match(missed.clauses[0], /NOT IN \('Completed', 'ServiceCompleted', 'CheckIn', 'CheckOut', 'ServiceStart'\)/);
});

test('isDefaultCustomerStatsView bypasses default cache when bookingStatus or call filters are active', () => {
  const baseInput = {
    query: {},
    effectiveAssignedStaffId: 'all',
    needSpent: false,
    needVisits: false,
    needServiceUsage: false,
    needPromo: false,
    needReferrals: false,
  };

  assert.equal(isDefaultCustomerStatsView(baseInput), true);
  assert.equal(isDefaultCustomerStatsView({ ...baseInput, query: { bookingStatus: 'ALL' } }), true);
  assert.equal(isDefaultCustomerStatsView({ ...baseInput, query: { bookingStatus: 'BOOKED' } }), false);
  assert.equal(isDefaultCustomerStatsView({ ...baseInput, query: { bookingStatus: 'MISSED' } }), false);
  assert.equal(isDefaultCustomerStatsView({ ...baseInput, query: { hasFutureBooking: 'true' } }), false);
  assert.equal(isDefaultCustomerStatsView({ ...baseInput, query: { callStatuses: 'PENDING' } }), false);
});
