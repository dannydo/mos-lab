import { describe, it, expect } from 'vitest';
import { isCvFeatherTier as isTipFeatherTier } from '../cv-tip-tab/cvTipUtils';
import { buildCvXoayLeaderboard, isCvFeatherTier as isXoayFeatherTier } from '../cv-xoay-tab/cvXoayUtils';

describe('CV Feather badge dynamic tier resolution', () => {
  it('only renders CVL/CVLL badge when careerTier is explicitly CVL or CVLL', () => {
    expect(isTipFeatherTier(null)).toBe(false);
    expect(isTipFeatherTier(undefined)).toBe(false);
    expect(isTipFeatherTier('CVL')).toBe(true);
    expect(isTipFeatherTier('CVLL')).toBe(true);

    expect(isXoayFeatherTier(null)).toBe(false);
    expect(isXoayFeatherTier(undefined)).toBe(false);
    expect(isXoayFeatherTier('CVL')).toBe(true);
    expect(isXoayFeatherTier('CVLL')).toBe(true);
  });

  it('propagates careerTier in buildCvXoayLeaderboard without hardcoding Khanh Cao', () => {
    const leaderboard = buildCvXoayLeaderboard([
      {
        orderServiceId: 1,
        checkin: '2026-12-02 12:00:00',
        checkinTime: '12:00:00',
        clientName: 'Khách A',
        store: 'DT',
        serviceName: 'Classic 1D',
        serviceType: 'Normal',
        techId: 13783,
        techName: 'Khanh Cao',
        careerTier: null,
        techLevel: 1,
        techBonus: 1000,
        pointsAccu: 21,
        techPoints: 21,
        ccInName: 'Thục Nghi',
        ccOutName: 'Thục Nghi',
        classPts: 0,
        fanPts: 0,
        typePts: 0,
        lashPts: 0,
        designPts: 0,
        colorPts: 0,
      },
      {
        orderServiceId: 2,
        checkin: '2026-12-02 13:00:00',
        checkinTime: '13:00:00',
        clientName: 'Khách B',
        store: 'DT',
        serviceName: 'Volume 3D',
        serviceType: 'Normal',
        techId: 46272,
        techName: 'Thảo Ly',
        careerTier: 'CVL',
        techLevel: 2,
        techBonus: 2000,
        pointsAccu: 120,
        techPoints: 20,
        ccInName: 'Thảo Ly',
        ccOutName: 'Thảo Ly',
        classPts: 0,
        fanPts: 0,
        typePts: 0,
        lashPts: 0,
        designPts: 0,
        colorPts: 0,
      },
    ]);

    const khanh = leaderboard.find((row) => row.techName === 'Khanh Cao');
    const ly = leaderboard.find((row) => row.techName === 'Thảo Ly');
    expect(isXoayFeatherTier(khanh?.careerTier)).toBe(false);
    expect(isXoayFeatherTier(ly?.careerTier)).toBe(true);
  });
});
