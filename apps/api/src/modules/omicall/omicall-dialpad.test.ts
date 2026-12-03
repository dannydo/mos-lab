import assert from 'node:assert/strict';
import test from 'node:test';
import type { FastifyInstance } from 'fastify';
import { validateVietnamDialpadPhone } from '@mos-lab/shared';
import {
  clearOmiCallIntentsForTest,
  recordOmiCallIntent,
  resolveMatchingOmiCallIntentDetail,
} from './omicall-call-intent.service.js';
import { upsertOmicallCdrRecord } from './omicall-cdr-sync.service.js';
import type { ParsedOmicallWebhookPayload } from './webhook-parser.js';

test('validateVietnamDialpadPhone accepts valid VN mobile and landline numbers with paste normalization', () => {
  const mobile = validateVietnamDialpadPhone('0909123456');
  assert.equal(mobile.valid, true);
  assert.equal(mobile.normalized, '0909123456');

  const pastedPlus84 = validateVietnamDialpadPhone('+84 909.123.456');
  assert.equal(pastedPlus84.valid, true);
  assert.equal(pastedPlus84.normalized, '0909123456');

  const pasted84Dash = validateVietnamDialpadPhone('84 909-123-456');
  assert.equal(pasted84Dash.valid, true);
  assert.equal(pasted84Dash.normalized, '0909123456');

  const landline10 = validateVietnamDialpadPhone('(028) 3822 1234');
  assert.equal(landline10.valid, true);
  assert.equal(landline10.normalized, '02838221234'.slice(0, 11));

  const landline11 = validateVietnamDialpadPhone('02838221234');
  assert.equal(landline11.valid, true);
  assert.equal(landline11.normalized, '02838221234');
});

test('validateVietnamDialpadPhone rejects 1900, 1800, international, and invalid short numbers', () => {
  assert.equal(validateVietnamDialpadPhone('19001234').valid, false);
  assert.equal(validateVietnamDialpadPhone('19001234').code, 'PREMIUM_1900');

  assert.equal(validateVietnamDialpadPhone('18008154').valid, false);
  assert.equal(validateVietnamDialpadPhone('18008154').code, 'TOLLFREE_1800');

  assert.equal(validateVietnamDialpadPhone('+14155550123').valid, false);
  assert.equal(validateVietnamDialpadPhone('+14155550123').code, 'INTERNATIONAL');

  assert.equal(validateVietnamDialpadPhone('0084909123456').valid, false);
  assert.equal(validateVietnamDialpadPhone('0084909123456').code, 'INTERNATIONAL');

  assert.equal(validateVietnamDialpadPhone('12345').valid, false);
  assert.equal(validateVietnamDialpadPhone('12345').code, 'INVALID_FORMAT');

  assert.equal(validateVietnamDialpadPhone('0123456789').valid, false);
  assert.equal(validateVietnamDialpadPhone('0123456789').code, 'INVALID_FORMAT');
});

test('recordOmiCallIntent preserves staffId, legacyUserId, and dialSource with UUID -> ext+phone -> phone precedence', () => {
  clearOmiCallIntentsForTest();
  const baseNow = Date.now();

  recordOmiCallIntent({
    staffId: 11,
    phone: '0988777666',
    extension: '104',
    legacyUserId: 5001,
    dialSource: 'ALTERNATE_PHONE',
    now: baseNow,
  });

  recordOmiCallIntent({
    staffId: 12,
    phone: '0988777666',
    extension: '106',
    callUuid: 'uuid-106-exact',
    legacyUserId: 5002,
    dialSource: 'DIALPAD',
    now: baseNow + 1000,
  });

  const exactUuid = resolveMatchingOmiCallIntentDetail({
    callUuid: 'uuid-106-exact',
    extension: '104',
    customerPhone: '0988777666',
    now: baseNow + 2000,
  });
  assert.deepEqual(exactUuid, {
    staffId: 12,
    legacyUserId: 5002,
    dialSource: 'DIALPAD',
  });

  const extAndPhone = resolveMatchingOmiCallIntentDetail({
    extension: '104',
    customerPhone: '0988777666',
    now: baseNow + 2000,
  });
  assert.deepEqual(extAndPhone, {
    staffId: 11,
    legacyUserId: 5001,
    dialSource: 'ALTERNATE_PHONE',
  });
  clearOmiCallIntentsForTest();
});

test('upsertOmicallCdrRecord attributes an unstored alternate phone number to attached legacyUserId and persists dialSource', async () => {
  clearOmiCallIntentsForTest();
  const upsertedRows: SafeAny[] = [];

  recordOmiCallIntent({
    staffId: 25,
    phone: '0911222333',
    extension: '104',
    callUuid: 'dialpad-uuid-001',
    legacyUserId: 77889,
    dialSource: 'ALTERNATE_PHONE',
  });

  const mockFastify = {
    log: { error: () => {}, warn: () => {} },
    prisma: {
      crm: {
        crmOmicallConfig: { findMany: async () => [] },
        crmCallLog: { findFirst: async () => null, update: async () => ({}) },
        crmOmicallLog: {
          findUnique: async () => null,
          upsert: async ({ create }: SafeAny) => {
            upsertedRows.push(create);
            return {
              id: 401,
              callLogId: null,
              analysisStatus: create.analysisStatus,
              staffSelfSatisfactionScore: null,
              staffSelfNote: null,
              customerSatisfactionScore: null,
              customerSentiment: null,
              happyCallStatus: 'NONE',
              satisfactionAnalysis: null,
              transcript: null,
            };
          },
        },
        crmOmicallSipPool: { findFirst: async () => null },
        crmOmicallSipLeaseLog: { findFirst: async () => null, findMany: async () => [] },
        crmStaff: { findUnique: async () => ({ branchId: 1 }) },
      },
      legacy: {
        user_contact: {
          // Brand new alternate phone NOT saved in legacy user_contact yet
          findFirst: async () => null,
        },
        order: { findFirst: async () => null },
        user_profile: { findFirst: async () => null },
      },
    },
  } as unknown as FastifyInstance;

  const parsed: ParsedOmicallWebhookPayload = {
    callUuid: 'dialpad-uuid-001',
    direction: 'outbound',
    status: 'ANSWER',
    sourceNumber: '0967525290',
    destinationNumber: '0911222333',
    extensionToMatch: '104',
    customerPhone: '0911222333',
    duration: 42,
    billSec: 36,
    recordingUrl: null,
    timeStartCall: new Date(),
    timeEndCall: new Date(),
  };

  await upsertOmicallCdrRecord(mockFastify, parsed, { autoAnalyze: true });

  assert.equal(upsertedRows.length, 1);
  assert.equal(upsertedRows[0].staffId, 25);
  assert.equal(upsertedRows[0].legacyUserId, 77889);
  assert.equal(upsertedRows[0].dialSource, 'ALTERNATE_PHONE');
  clearOmiCallIntentsForTest();
});
