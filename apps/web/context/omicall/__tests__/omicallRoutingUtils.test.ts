import { describe, expect, it } from 'vitest';
import {
  detectVietnamCarrier,
  formatOmiCallRejectError,
  normalizeOmiCallHotlines,
  normalizeVietnamPhone,
  pickNextTeamCallHotline,
  resolveTeamCallHotlineLabel,
} from '../omicallRoutingUtils';

describe('omicallRoutingUtils', () => {
  it('normalizes Vietnamese phone numbers including +84 prefix', () => {
    expect(normalizeVietnamPhone('+84 989-062-401')).toBe('0989062401');
    expect(normalizeVietnamPhone('84901234567')).toBe('0901234567');
    expect(normalizeVietnamPhone('0702 610 128')).toBe('0702610128');
  });

  it('detects Vietnamese carriers accurately', () => {
    expect(detectVietnamCarrier('0989062401').key).toBe('viettel');
    expect(detectVietnamCarrier('0355175680').key).toBe('viettel');
    expect(detectVietnamCarrier('0908698383').key).toBe('mobifone');
    expect(detectVietnamCarrier('0702610128').key).toBe('mobifone');
    expect(detectVietnamCarrier('0919777599').key).toBe('vinaphone');
    expect(detectVietnamCarrier('0888283015').key).toBe('vinaphone');
    expect(detectVietnamCarrier('0921234567').key).toBe('vietnamobile');
    expect(detectVietnamCarrier('02866810755').key).toBe('landline');
  });

  it('normalizes OmiCall getSipNumbers responses, excludes 1800 inbound-only, and restricts non-admin to Team Call 1 & 2', () => {
    const rawPayload = {
      payload: [
        { number: '0967525290', provider: 'viettel4', other_configs: { name: 'Team Call 1' }, network_list: null },
        { number: '0968900390', provider: 'viettel4', other_configs: { name: 'Team Call 2' }, network_list: null },
        { number: '02866810755', provider: 'viettel4', network_list: ['viettel', 'mobifone'] },
        { number: '18008154', provider: 'viettel4', network_list: [] },
      ],
    };

    const telesalesHotlines = normalizeOmiCallHotlines(rawPayload, '02866810755', { isAdmin: false });
    expect(telesalesHotlines.map((h) => h.number)).toEqual(['0967525290', '0968900390']);

    const adminHotlines = normalizeOmiCallHotlines(rawPayload, '02866810755', { isAdmin: true });
    expect(adminHotlines.map((h) => h.number)).toEqual(['0967525290', '0968900390', '02866810755']);
  });

  it('alternates Team Call 1 & 2 in ROTATE mode and respects pinned hotline', () => {
    expect(resolveTeamCallHotlineLabel('0967525290')).toBe('Team Call 1');
    expect(resolveTeamCallHotlineLabel('0968900390')).toBe('Team Call 2');

    expect(pickNextTeamCallHotline('ROTATE', null)).toEqual({ number: '0967525290', label: 'Team Call 1' });
    expect(pickNextTeamCallHotline('ROTATE', '0967525290')).toEqual({ number: '0968900390', label: 'Team Call 2' });
    expect(pickNextTeamCallHotline('ROTATE', '0968900390')).toEqual({ number: '0967525290', label: 'Team Call 1' });
    expect(pickNextTeamCallHotline('0968900390', '0967525290')).toEqual({ number: '0968900390', label: 'Team Call 2' });
  });

  it('translates SIP reject codes and ignores selfHangUp', () => {
    expect(formatOmiCallRejectError('selfHangUp', null, '0989062401')).toBeNull();
    const err = formatOmiCallRejectError('ALL_NUMBER_NOT_AVAILABLE', 'Viettel', '0989062401');
    expect(err).not.toBeNull();
    expect(err?.code).toBe('ALL_NUMBER_NOT_AVAILABLE');
    expect(err?.blockedProvider).toBe('Viettel');
    expect(err?.message).toContain('Viettel');
  });
});
