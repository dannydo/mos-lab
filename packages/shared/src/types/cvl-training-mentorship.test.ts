import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  calculateCcMentorTrainingBonus,
  DEFAULT_CVL_TRAINING_MENTORSHIP_CONFIG,
  intersectDateRanges,
  isDateRangeOverlapping,
  resolveCvlStatusForPeriod,
  resolveCvlTrainingLifecycleStatus,
  validateStrictOneToOneMentorshipPairs,
} from './cvl-training-mentorship.js';
import { resolveMenuKeysForApiPath } from './menu-access.js';

describe('CVL Training Mentorship Shared Rules & Zero-Trust Access', () => {
  const defaultPair = DEFAULT_CVL_TRAINING_MENTORSHIP_CONFIG.pairs[0];

  it('unlocks 1M + 50% of all 4 CVL additional income items when combo conversion rate is >= 20.0%', () => {
    const breakdown = calculateCcMentorTrainingBonus({
      pair: defaultPair,
      combosSoldCount: 2,
      notComboLiveOrders: 10, // exact 20.0% boundary
      comboLiveOrders: 5,
      menteeDeltaHourlyWage: 400_000,
      menteeDeltaTipBonus: 600_000,
      menteeComboBonusTotal: 1_500_000,
      menteeSerumBonusTotal: 300_000,
    });

    assert.equal(breakdown.isUnlocked, true);
    assert.equal(breakdown.actualComboRate, 0.2);
    assert.equal(breakdown.menteeTotalAdditionalIncome, 2_800_000);
    assert.equal(breakdown.mentorFixedEarned, 1_000_000);
    assert.equal(breakdown.mentorShareEarned, 1_400_000);
    assert.equal(breakdown.mentorTotalBonus, 2_400_000);
  });

  it('forfeits both 1M fixed allowance and 50% bonus (returns 0 VND) when mentee combo conversion is < 20.0%', () => {
    const breakdown = calculateCcMentorTrainingBonus({
      pair: defaultPair,
      combosSoldCount: 3,
      notComboLiveOrders: 16, // 18.75% < 20.0%
      comboLiveOrders: 4,
      menteeDeltaHourlyWage: 400_000,
      menteeDeltaTipBonus: 500_000,
      menteeComboBonusTotal: 800_000,
      menteeSerumBonusTotal: 100_000,
    });

    assert.equal(breakdown.isUnlocked, false);
    assert.equal(breakdown.mentorFixedEarned, 0);
    assert.equal(breakdown.mentorShareEarned, 0);
    assert.equal(breakdown.mentorTotalBonus, 0);
  });

  it('computes date range overlap and intersection accurately', () => {
    assert.equal(isDateRangeOverlapping('2026-11-01', '2026-11-30', '2026-11-10', '2026-12-05'), true);
    assert.equal(isDateRangeOverlapping('2026-11-01', '2026-11-30', '2026-10-01', '2026-10-31'), false);
    assert.deepEqual(intersectDateRanges('2026-11-01', '2026-11-30', '2026-11-08', '2026-12-02'), {
      startDate: '2026-11-08',
      endDate: '2026-11-30',
    });
  });

  it('locks /api/kpi/cvl-training-mentorship and /api/cvl-training-mentorship strictly to __ADMIN_ONLY_DEFAULT__', () => {
    assert.deepEqual(resolveMenuKeysForApiPath('/api/kpi/cvl-training-mentorship/config'), ['__ADMIN_ONLY_DEFAULT__']);
    assert.deepEqual(resolveMenuKeysForApiPath('/api/cvl-training-mentorship/config'), ['__ADMIN_ONLY_DEFAULT__']);
  });

  it('enforces strict 1-on-1 pairing per overlapping period while preserving non-overlapping history', () => {
    const validPairs = [
      {
        ...defaultPair,
        id: 'nov-pair',
        mentorLegacyStaffId: 37790,
        menteeLegacyStaffId: 46272,
        startDate: '2026-11-01',
        endDate: '2026-11-30',
      },
      {
        ...defaultPair,
        id: 'dec-pair',
        mentorLegacyStaffId: 37790,
        menteeLegacyStaffId: 50001,
        startDate: '2026-12-01',
        endDate: '2026-12-31',
      },
    ];
    assert.equal(validateStrictOneToOneMentorshipPairs(validPairs).valid, true);

    const sameMentorOverlap = [
      {
        ...defaultPair,
        id: 'p1',
        mentorLegacyStaffId: 13783,
        menteeLegacyStaffId: 50001,
        startDate: '2026-12-01',
        endDate: '2026-12-31',
      },
      {
        ...defaultPair,
        id: 'p2',
        mentorLegacyStaffId: 13783,
        menteeLegacyStaffId: 50002,
        startDate: '2026-12-10',
        endDate: '2026-12-31',
      },
    ];
    const mentorConflict = validateStrictOneToOneMentorshipPairs(sameMentorOverlap);
    assert.equal(mentorConflict.valid, false);
    assert.equal(mentorConflict.errors.length, 1);

    const sameMenteeOverlap = [
      {
        ...defaultPair,
        id: 'p1',
        mentorLegacyStaffId: 13783,
        menteeLegacyStaffId: 50001,
        startDate: '2026-12-01',
        endDate: '2026-12-31',
      },
      {
        ...defaultPair,
        id: 'p2',
        mentorLegacyStaffId: 46272,
        menteeLegacyStaffId: 50001,
        startDate: '2026-12-05',
        endDate: '2026-12-20',
      },
    ];
    assert.equal(validateStrictOneToOneMentorshipPairs(sameMenteeOverlap).valid, false);
  });

  it('resolves CVL training lifecycle status accurately', () => {
    const novPair = {
      ...defaultPair,
      outcome: undefined,
      menteeLegacyStaffId: 13783,
      startDate: '2026-11-01',
      endDate: '2026-11-30',
    };
    assert.equal(
      resolveCvlTrainingLifecycleStatus({
        legacyStaffId: 13783,
        currentRole: 'CV',
        pairs: [novPair],
        todayYmd: '2026-11-15',
      }).status,
      'TRAINING'
    );
    assert.equal(
      resolveCvlTrainingLifecycleStatus({
        legacyStaffId: 13783,
        currentRole: 'CV',
        pairs: [novPair],
        todayYmd: '2026-12-01',
      }).status,
      'PENDING_GRADUATION'
    );
    assert.equal(
      resolveCvlTrainingLifecycleStatus({
        legacyStaffId: 13783,
        currentRole: 'CV_PLUS',
        pairs: [{ ...novPair, outcome: 'GRADUATED' }],
        todayYmd: '2026-12-01',
      }).status,
      'OFFICIAL'
    );
  });

  it('includes graduated Nov 2026 DT pairs and active Dec 2026 EP pairs in default config without 1-on-1 conflicts', () => {
    assert.equal(DEFAULT_CVL_TRAINING_MENTORSHIP_CONFIG.pairs.length, 4);
    assert.equal(validateStrictOneToOneMentorshipPairs(DEFAULT_CVL_TRAINING_MENTORSHIP_CONFIG.pairs).valid, true);

    const { pairs } = DEFAULT_CVL_TRAINING_MENTORSHIP_CONFIG;
    assert.equal(
      resolveCvlTrainingLifecycleStatus({
        legacyStaffId: 46272,
        currentRole: 'CV_PLUS',
        pairs,
        todayYmd: '2026-12-01',
      }).status,
      'OFFICIAL'
    );
    assert.equal(
      resolveCvlTrainingLifecycleStatus({
        legacyStaffId: 13783,
        currentRole: 'CV_PLUS',
        pairs,
        todayYmd: '2026-12-01',
      }).status,
      'OFFICIAL'
    );
    const hanLifecycle = resolveCvlTrainingLifecycleStatus({
      legacyStaffId: 47510,
      currentRole: 'CV',
      pairs,
      todayYmd: '2026-12-01',
    });
    assert.equal(hanLifecycle.status, 'TRAINING');
    assert.equal(hanLifecycle.activePair?.mentorLegacyStaffId, 46092);
    assert.equal(hanLifecycle.activePair?.storeCode, 'EP');

    const ngocLifecycle = resolveCvlTrainingLifecycleStatus({
      legacyStaffId: 45515,
      currentRole: 'CV',
      pairs,
      todayYmd: '2026-12-01',
    });
    assert.equal(ngocLifecycle.status, 'TRAINING');
    assert.equal(ngocLifecycle.activePair?.mentorLegacyStaffId, 48026);
    assert.equal(ngocLifecycle.activePair?.storeCode, 'EP');
  });

  it('scopes HânEmBé (47510) and Tuyết Ngọc (45515) as regular CV in Nov 2026 and TRAINING in Dec 2026', () => {
    const { pairs } = DEFAULT_CVL_TRAINING_MENTORSHIP_CONFIG;

    for (const staffId of [47510, 45515]) {
      // Nov 2026: regular CV regardless of whether role is CV or mistakenly CV_PLUS
      const novNormal = resolveCvlStatusForPeriod({
        legacyStaffId: staffId,
        officialRole: 'CV',
        pairs,
        periodStartYmd: '2026-11-01',
        periodEndYmd: '2026-11-30',
        todayYmd: '2026-12-03',
      });
      assert.equal(novNormal.isCvlInPeriod, false);
      assert.equal(novNormal.status, 'CV');
      assert.equal(novNormal.trainingPair, undefined);

      const novEvenIfOfficial = resolveCvlStatusForPeriod({
        legacyStaffId: staffId,
        officialRole: 'CV_PLUS',
        promotedAtYmd: '2026-11-28',
        pairs,
        periodStartYmd: '2026-11-01',
        periodEndYmd: '2026-11-30',
        todayYmd: '2026-12-03',
      });
      assert.equal(novEvenIfOfficial.isCvlInPeriod, false);
      assert.equal(novEvenIfOfficial.status, 'CV');

      // Dec 2026: active TRAINING
      const decStatus = resolveCvlStatusForPeriod({
        legacyStaffId: staffId,
        officialRole: 'CV',
        pairs,
        periodStartYmd: '2026-12-01',
        periodEndYmd: '2026-12-31',
        todayYmd: '2026-12-03',
      });
      assert.equal(decStatus.isCvlInPeriod, true);
      assert.equal(decStatus.status, 'TRAINING');
      assert.equal(decStatus.trainingPair?.mentorDisplayName, staffId === 47510 ? 'Quang Khải CC' : 'Yến Vy');
    }
  });

  it('scopes Thảo Ly (46272) and Khanh Cao (13783) across Oct (CV) -> Nov (TRAINING) -> Dec (OFFICIAL)', () => {
    const { pairs } = DEFAULT_CVL_TRAINING_MENTORSHIP_CONFIG;
    const expectedMentors: Record<number, string> = {
      46272: 'Diễm Hương',
      13783: 'Thục Nghi',
    };

    for (const staffId of [46272, 13783]) {
      const oct = resolveCvlStatusForPeriod({
        legacyStaffId: staffId,
        officialRole: 'CV_PLUS',
        promotedAtYmd: '2026-12-01',
        pairs,
        periodStartYmd: '2026-10-01',
        periodEndYmd: '2026-10-31',
        todayYmd: '2026-12-03',
      });
      assert.equal(oct.isCvlInPeriod, false);
      assert.equal(oct.status, 'CV');

      const nov = resolveCvlStatusForPeriod({
        legacyStaffId: staffId,
        officialRole: 'CV_PLUS',
        promotedAtYmd: '2026-12-01',
        pairs,
        periodStartYmd: '2026-11-01',
        periodEndYmd: '2026-11-30',
        todayYmd: '2026-12-03',
      });
      assert.equal(nov.isCvlInPeriod, true);
      assert.equal(nov.status, 'TRAINING');
      assert.equal(nov.trainingPair?.mentorDisplayName, expectedMentors[staffId]);

      const dec = resolveCvlStatusForPeriod({
        legacyStaffId: staffId,
        officialRole: 'CV_PLUS',
        promotedAtYmd: '2026-12-03',
        pairs,
        periodStartYmd: '2026-12-01',
        periodEndYmd: '2026-12-31',
        todayYmd: '2026-12-03',
      });
      assert.equal(dec.isCvlInPeriod, true);
      assert.equal(dec.status, 'OFFICIAL');
    }
  });

  it('handles direct-promoted CVL and unresolved training pairs across periods', () => {
    // Direct-promoted CVL without mentorship history
    const directOct = resolveCvlStatusForPeriod({
      legacyStaffId: 99001,
      officialRole: 'CV_PLUS',
      promotedAtYmd: '2026-11-15',
      pairs: [],
      periodStartYmd: '2026-10-01',
      periodEndYmd: '2026-10-31',
      todayYmd: '2026-12-03',
    });
    assert.equal(directOct.isCvlInPeriod, false);
    assert.equal(directOct.status, 'CV');

    const directNov = resolveCvlStatusForPeriod({
      legacyStaffId: 99001,
      officialRole: 'CV_PLUS',
      promotedAtYmd: '2026-11-15',
      pairs: [],
      periodStartYmd: '2026-11-01',
      periodEndYmd: '2026-11-30',
      todayYmd: '2026-12-03',
    });
    assert.equal(directNov.isCvlInPeriod, true);
    assert.equal(directNov.status, 'OFFICIAL');

    // Unresolved Nov training pair viewed on Dec 3
    const unresolvedNovPair = {
      ...defaultPair,
      id: 'unresolved-nov',
      menteeLegacyStaffId: 99002,
      startDate: '2026-11-01',
      endDate: '2026-11-30',
      outcome: 'ACTIVE' as const,
    };
    const uOct = resolveCvlStatusForPeriod({
      legacyStaffId: 99002,
      officialRole: 'CV',
      pairs: [unresolvedNovPair],
      periodStartYmd: '2026-10-01',
      periodEndYmd: '2026-10-31',
      todayYmd: '2026-12-03',
    });
    assert.equal(uOct.isCvlInPeriod, false);
    assert.equal(uOct.status, 'CV');

    const uNov = resolveCvlStatusForPeriod({
      legacyStaffId: 99002,
      officialRole: 'CV',
      pairs: [unresolvedNovPair],
      periodStartYmd: '2026-11-01',
      periodEndYmd: '2026-11-30',
      todayYmd: '2026-12-03',
    });
    assert.equal(uNov.isCvlInPeriod, true);
    assert.equal(uNov.status, 'TRAINING');

    const uDec = resolveCvlStatusForPeriod({
      legacyStaffId: 99002,
      officialRole: 'CV',
      pairs: [unresolvedNovPair],
      periodStartYmd: '2026-12-01',
      periodEndYmd: '2026-12-31',
      todayYmd: '2026-12-03',
    });
    assert.equal(uDec.isCvlInPeriod, false);
    assert.equal(uDec.status, 'PENDING_GRADUATION');
    assert.equal(uDec.pendingPair?.id, 'unresolved-nov');
  });

  it('recognizes graduated Nov 2026 CVLs as OFFICIAL in Dec 2026 even when crm_career_progressions is unsynced (CV)', () => {
    const { pairs } = DEFAULT_CVL_TRAINING_MENTORSHIP_CONFIG;

    for (const staffId of [46272, 13783]) {
      const oct = resolveCvlStatusForPeriod({
        legacyStaffId: staffId,
        officialRole: 'CV',
        pairs,
        periodStartYmd: '2026-10-01',
        periodEndYmd: '2026-10-31',
        todayYmd: '2026-12-18',
      });
      assert.equal(oct.isCvlInPeriod, false);
      assert.equal(oct.status, 'CV');

      const nov = resolveCvlStatusForPeriod({
        legacyStaffId: staffId,
        officialRole: 'CV',
        pairs,
        periodStartYmd: '2026-11-01',
        periodEndYmd: '2026-11-30',
        todayYmd: '2026-12-18',
      });
      assert.equal(nov.isCvlInPeriod, true);
      assert.equal(nov.status, 'TRAINING');

      const dec = resolveCvlStatusForPeriod({
        legacyStaffId: staffId,
        officialRole: null,
        pairs,
        periodStartYmd: '2026-12-01',
        periodEndYmd: '2026-12-31',
        todayYmd: '2026-12-18',
      });
      assert.equal(dec.isCvlInPeriod, true);
      assert.equal(dec.status, 'OFFICIAL');

      assert.equal(
        resolveCvlTrainingLifecycleStatus({
          legacyStaffId: staffId,
          currentRole: 'CV',
          pairs,
          todayYmd: '2026-12-18',
        }).status,
        'OFFICIAL'
      );
    }

    // Subsequent RETURNED_TO_CV overrides prior GRADUATED fallback
    const demotedPairs: CvlTrainingMentorshipPair[] = [
      ...pairs,
      {
        ...defaultPair,
        id: 'dt-2026-12-demote-khanh',
        menteeLegacyStaffId: 13783,
        startDate: '2026-12-01',
        endDate: '2026-12-15',
        outcome: 'RETURNED_TO_CV',
        isActive: true,
      },
    ];
    const janAfterDemote = resolveCvlStatusForPeriod({
      legacyStaffId: 13783,
      officialRole: 'CV',
      pairs: demotedPairs,
      periodStartYmd: '2027-01-01',
      periodEndYmd: '2027-01-31',
      todayYmd: '2027-01-10',
    });
    assert.equal(janAfterDemote.isCvlInPeriod, false);
    assert.equal(janAfterDemote.status, 'CV');
  });
});
