import assert from 'node:assert/strict';
import test from 'node:test';
import {
  CUSTOMER_OWNERSHIP_LOOKUP_MIN_DIGITS,
  extractPhoneLookupDigits,
  isEligiblePhoneLookupQuery,
  normalizeVietnamPhoneVariants,
} from './customer-ownership.types.js';

test('extractPhoneLookupDigits strips formatting characters', () => {
  assert.equal(extractPhoneLookupDigits('+84 901-234.567'), '84901234567');
  assert.equal(extractPhoneLookupDigits('(090) 123 4567'), '0901234567');
  assert.equal(extractPhoneLookupDigits(''), '');
});

test('normalizeVietnamPhoneVariants resolves 0xx, 84xx, and core variants', () => {
  const vnLocal = normalizeVietnamPhoneVariants('0901 234 567');
  assert.equal(vnLocal.rawDigits, '0901234567');
  assert.equal(vnLocal.coreDigits, '901234567');
  assert.deepEqual(vnLocal.variants, ['0901234567', '901234567', '84901234567']);

  const intl = normalizeVietnamPhoneVariants('+84 901 234 567');
  assert.equal(intl.rawDigits, '84901234567');
  assert.equal(intl.coreDigits, '901234567');
  assert.deepEqual(intl.variants, ['84901234567', '901234567', '0901234567']);

  const partial8 = normalizeVietnamPhoneVariants('01234567');
  assert.equal(partial8.rawDigits, '01234567');
  assert.equal(partial8.coreDigits, '01234567');
  assert.ok(partial8.variants.includes('01234567'));
});

test('isEligiblePhoneLookupQuery enforces min digits and excludes alphabetic names', () => {
  assert.equal(CUSTOMER_OWNERSHIP_LOOKUP_MIN_DIGITS, 8);
  assert.equal(isEligiblePhoneLookupQuery('0901234'), false);
  assert.equal(isEligiblePhoneLookupQuery('09012345'), true);
  assert.equal(isEligiblePhoneLookupQuery('+84 901-234-567'), true);
  assert.equal(isEligiblePhoneLookupQuery('Ngoc Anh 0901234567'), false);
  assert.equal(isEligiblePhoneLookupQuery('   '), false);
});
