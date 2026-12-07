import type {
  BkBookingDetailsParams,
  BkBookingLeaderboardParams,
  BkBookingLeaderboardResponse,
  BkBookingResponse,
  BkConfigResponse,
  BkDoneDetailsParams,
  BkDoneLeaderboardResponse,
  BkDoneResponse,
  BkPaystubResponse,
  BkRevenueLeaderboardResponse,
  BkRevenueResponse,
  BkSalaryConfig,
  BkTipLeaderboardResponse,
  BkTipResponse,
  BkWorkLogResponse,
  TelesalesAttendanceExceptionType,
  TelesalesAttendanceExceptionItem,
  TelesalesAttendanceExceptionAuditLog,
  BkGame,
  BkGameCheerInput,
  BkGameCheerResponse,
  BkGameCloneInput,
  BkGameCreateInput,
  BkGameOptInResponse,
  BkGameStage,
  BkGameStagePenaltyUpdateInput,
  BkGameUpdateInput,
  BkGameDetailResponse,
  BkGameDoneBonusRecord,
  BkGameTeamBookingDoneBonusRecord,
  BkGameTeamBookingDoneBonusSummary,
  BkGameFinalizeInput,
  BkGameListResponse,
  CcConfigResponse,
  CcDiamondDetailsResponse,
  CcDiamondResponse,
  CcLeaderboardResponse,
  CcPaystubResponse,
  CcQueryParams,
  CcTipLeaderboardResponse,
  CcTipQueryParams,
  CcTipResponse,
  CcWorkLogDetailResponse,
  CcXoayReportResponse,
  CsTipQueryParams,
  CsTipResponse,
  CvConfigResponse,
  CvDisciplineResponse,
  CvPaystubResponse,
  CvSpeedDetail,
  CvSpeedMatrix,
  CvSpeedMonthlyTrend,
  CvSpeedPrediction,
  CvSpeedProfile,
  CvSpeedRanking,
  CvSpeedSeedResult,
  CvSpeedSeedStatus,
  CvSpeedStyles,
  CvTipCustomerHistoryResponse,
  CvTipLeaderboardResponse,
  CvTipResponse,
  CvWorkLogDetailResponse,
  CvXoayReportResponse,
  CvlTrainingMentorshipConfig,
  CvlTrainingMentorshipConfigResponse,
  DailySalesBonusConfig,
  DailySalesBonusConsultantResponse,
  DailySalesBonusQueryParams,
  DailySalesBonusTransaction,
  DailySalesBonusTransactionsQueryParams,
  KPISummary,
  LeaderboardEntry,
  PackageAuditListParams,
  PackageAuditListResponse,
  ReviewPackageAuditParams,
  SalaryConfig,
  TrendsResponse,
  TelesaleTargetOverview,
  TelesaleTargetConfigDto,
  TelesaleTargetCloneDto,
  TelesaleCustomerPoolResponse,
  TelesaleTvJournalOverview,
  TelesaleTvEventLog,
  TelesaleTvPersonaDto,
  TelesaleTvPersonaKey,
  TelesaleTvEdginessLevel,
  TelesaleTvQuoteItem,
  TelesaleTvQuotesConfig,
  TelesaleTvQuotesOverviewResponse,
  CbLiveTelemetryResponse,
  CbTelemetryQueryParams,
  CbTargetConfig,
  CbDrilldownItem,
} from '@mos-lab/shared';
import { getCurrentVietnamMonth } from '@mos-lab/shared';

import { api, invalidateApiGetCache, swrApiGet } from './base';

export const kpiApi = {
  kpi: {
    getSummary: async (params: {
      startDate: string;
      endDate: string;
      staffId?: string;
      role?: string;
    }): Promise<KPISummary> => {
      return swrApiGet<KPISummary>('/kpi/summary', params, { ttlMs: 25_000, swrMs: 60_000 });
    },
    getTrends: async (params: {
      startDate: string;
      endDate: string;
      staffId?: string;
      role?: string;
    }): Promise<TrendsResponse> => {
      return swrApiGet<TrendsResponse>('/kpi/trends', params, { ttlMs: 30_000, swrMs: 60_000 });
    },
    getLeaderboard: async (params: {
      date_from?: string;
      date_to?: string;
      startDate?: string;
      endDate?: string;
      role?: string;
      staffIds?: string;
    }): Promise<LeaderboardEntry[]> => {
      return swrApiGet<LeaderboardEntry[]>('/kpi/leaderboard', params, { ttlMs: 25_000, swrMs: 60_000 });
    },
    getSalaryConfig: async (): Promise<SalaryConfig> => {
      return swrApiGet<SalaryConfig>('/kpi/salary-config', undefined, { ttlMs: 45_000, swrMs: 120_000 });
    },
    updateSalaryConfig: async (config: SalaryConfig): Promise<{ success: boolean; message: string }> => {
      const response = await api.post('/kpi/salary-config', config);
      invalidateApiGetCache(['/kpi/']);
      return response.data;
    },
    getPackageAudits: async (params?: PackageAuditListParams): Promise<PackageAuditListResponse> => {
      const response = await api.get('/kpi/package-audit/list', { params });
      return response.data;
    },
    reviewPackageAudit: async (
      data: ReviewPackageAuditParams
    ): Promise<{ success: boolean; message: string; reviewStatus: string }> => {
      const response = await api.post('/kpi/package-audit/review', data);
      invalidateApiGetCache(['/kpi/']);
      return response.data;
    },
    getBookerAppointments: async (params: Record<string, unknown>): Promise<unknown> => {
      const response = await api.get('/kpi/booker-appointments', { params });
      return response.data;
    },
    getStaffLevels: async (): Promise<unknown> => {
      return swrApiGet<unknown>('/kpi/staff-levels', undefined, { ttlMs: 45_000, swrMs: 120_000 });
    },
    updateStaffLevels: async (data: Record<string, unknown>): Promise<unknown> => {
      const response = await api.post('/kpi/staff-levels', data);
      invalidateApiGetCache(['/kpi/']);
      return response.data;
    },
    getCcXoayReport: async (params?: CcQueryParams): Promise<CcXoayReportResponse> => {
      return swrApiGet<CcXoayReportResponse>('/kpi/cc-xoay', params as Record<string, unknown>, {
        ttlMs: 20_000,
        swrMs: 60_000,
      });
    },
    getCcLeaderboard: async (params?: CcQueryParams): Promise<CcLeaderboardResponse> => {
      return swrApiGet<CcLeaderboardResponse>('/kpi/cc-leaderboard', params as Record<string, unknown>, {
        ttlMs: 25_000,
        swrMs: 60_000,
      });
    },
    getCcConfig: async (): Promise<CcConfigResponse> => {
      return swrApiGet<CcConfigResponse>('/kpi/cc-config', undefined, { ttlMs: 45_000, swrMs: 120_000 });
    },
    updateCcConfig: async (activeCcIds: number[]): Promise<{ success: boolean; message: string }> => {
      const response = await api.post('/kpi/cc-config', { activeCcIds });
      invalidateApiGetCache(['/kpi/']);
      return response.data;
    },
    getCcPaystub: async (params?: CcQueryParams): Promise<CcPaystubResponse> => {
      return swrApiGet<CcPaystubResponse>('/kpi/cc-paystub', params as Record<string, unknown>, {
        ttlMs: 25_000,
        swrMs: 60_000,
      });
    },
    getCvlTrainingMentorshipConfig: async (): Promise<CvlTrainingMentorshipConfigResponse> => {
      const response = await api.get('/kpi/cvl-training-mentorship/config');
      return response.data;
    },
    updateCvlTrainingMentorshipConfig: async (
      payload: Pick<CvlTrainingMentorshipConfig, 'pairs'>
    ): Promise<CvlTrainingMentorshipConfigResponse> => {
      const response = await api.put('/kpi/cvl-training-mentorship/config', payload);
      return response.data;
    },
    resolveCvlTrainingMentorship: async (payload: {
      pairId: string;
      action: 'GRADUATE' | 'EXTEND' | 'RETURN_TO_CV';
      newStartDate?: string;
      newEndDate?: string;
      mentorLegacyStaffId?: number;
      mentorDisplayName?: string;
      mentorRoleGroup?: 'CC' | 'CVL' | 'CVLL';
      note?: string;
    }): Promise<CvlTrainingMentorshipConfigResponse> => {
      const response = await api.post('/kpi/cvl-training-mentorship/resolve', payload);
      return response.data;
    },
    getCcWorkLogs: async (params: {
      consultantId?: number;
      userId?: number;
      dateFrom?: string;
      dateTo?: string;
      storeId?: string;
    }): Promise<CcWorkLogDetailResponse> => {
      const response = await api.get('/kpi/cc-work-logs', { params });
      return response.data;
    },
    getCcTipLeaderboard: async (params?: CcQueryParams): Promise<CcTipLeaderboardResponse> => {
      return swrApiGet<CcTipLeaderboardResponse>('/kpi/cc-tip/leaderboard', params as Record<string, unknown>, {
        ttlMs: 25_000,
        swrMs: 60_000,
      });
    },
    getCcTipRecords: async (params?: CcTipQueryParams): Promise<CcTipResponse> => {
      return swrApiGet<CcTipResponse>('/kpi/cc-tip/records', params as Record<string, unknown>, {
        ttlMs: 20_000,
        swrMs: 45_000,
      });
    },
    getCcDiamondData: async (params?: {
      month?: string;
      date_from?: string;
      date_to?: string;
      comparisonMode?: 'month' | 'week' | 'day';
    }): Promise<CcDiamondResponse> => {
      const response = await api.get('/kpi/export-diamond', { params: { ...params, format: 'json' } });
      return response.data;
    },
    getCcDiamondDetails: async (params: {
      ccId: number;
      month?: string;
      date_from?: string;
      date_to?: string;
    }): Promise<CcDiamondDetailsResponse> => {
      const response = await api.get('/kpi/export-diamond/details', { params });
      return response.data;
    },
    getCvXoayReport: async (params?: Record<string, unknown>): Promise<CvXoayReportResponse> => {
      return swrApiGet<CvXoayReportResponse>('/kpi/cv-xoay', params, { ttlMs: 20_000, swrMs: 60_000 });
    },
    getCvTipLeaderboard: async (params?: Record<string, unknown>): Promise<CvTipLeaderboardResponse> => {
      return swrApiGet<CvTipLeaderboardResponse>('/kpi/cv-tip/leaderboard', params, { ttlMs: 25_000, swrMs: 60_000 });
    },
    getCvTipRecords: async (params?: Record<string, unknown>): Promise<CvTipResponse> => {
      return swrApiGet<CvTipResponse>('/kpi/cv-tip/records', params, { ttlMs: 20_000, swrMs: 45_000 });
    },
    getCvTipCustomerHistory: async (params: {
      clientId: number;
      limit?: number;
    }): Promise<CvTipCustomerHistoryResponse> => {
      const response = await api.get('/kpi/cv-tip/customer-history', { params });
      return response.data;
    },
    getCvPaystub: async (params?: Record<string, unknown>): Promise<CvPaystubResponse> => {
      return swrApiGet<CvPaystubResponse>('/kpi/cv-paystub', params, { ttlMs: 25_000, swrMs: 60_000 });
    },
    getCvWorkLogs: async (params: {
      staffId: number;
      dateFrom?: string;
      dateTo?: string;
    }): Promise<CvWorkLogDetailResponse> => {
      const response = await api.get('/kpi/cv-paystub/work-logs', { params });
      return response.data;
    },
    getCvDiscipline: async (params?: {
      dateFrom?: string;
      dateTo?: string;
      store?: string;
    }): Promise<CvDisciplineResponse> => {
      return swrApiGet<CvDisciplineResponse>('/kpi/cv-discipline', params, { ttlMs: 25_000, swrMs: 60_000 });
    },
    getCvConfig: async (): Promise<CvConfigResponse> => {
      return swrApiGet<CvConfigResponse>('/kpi/cv-config', undefined, { ttlMs: 45_000, swrMs: 120_000 });
    },
    updateCvConfig: async (activeCvIds: number[]): Promise<{ success: boolean; activeCvIds: number[] }> => {
      const response = await api.post('/kpi/cv-config', { activeCvIds });
      invalidateApiGetCache(['/kpi/']);
      return response.data;
    },
    getCvSeniorityConfig: async (): Promise<{ minMonths: number; bonusPercent: number }[]> => {
      return swrApiGet('/kpi/cv-seniority-config', undefined, { ttlMs: 45_000, swrMs: 120_000 });
    },
    updateCvSeniorityConfig: async (
      rules: { minMonths: number; bonusPercent: number }[]
    ): Promise<{ success: boolean; rules: { minMonths: number; bonusPercent: number }[] }> => {
      const response = await api.post('/kpi/cv-seniority-config', { rules });
      invalidateApiGetCache(['/kpi/']);
      return response.data;
    },
    cvSpeed: {
      getProfiles: async (params?: {
        staffId?: number;
        lashStyle?: string;
        serviceMode?: string;
        speedRating?: string;
      }): Promise<CvSpeedProfile[]> => {
        const response = await api.get('/kpi/cv-speed/profiles', { params });
        return response.data;
      },
      getMatrix: async (params?: { lashStyle?: string; serviceMode?: string }): Promise<CvSpeedMatrix> => {
        const response = await api.get('/kpi/cv-speed/matrix', { params });
        return response.data;
      },
      getRanking: async (params?: {
        lashStyle?: string;
        serviceMode?: string;
        lashCount?: number;
      }): Promise<CvSpeedRanking[]> => {
        const response = await api.get('/kpi/cv-speed/ranking', { params });
        return response.data;
      },
      getTrend: async (
        staffId: number,
        params?: { lashStyle?: string; serviceMode?: string }
      ): Promise<CvSpeedMonthlyTrend[]> => {
        const response = await api.get(`/kpi/cv-speed/trend/${staffId}`, { params });
        return response.data;
      },
      getDetail: async (
        staffId: number,
        params?: { dateFrom?: string; dateTo?: string; limit?: number }
      ): Promise<CvSpeedDetail> => {
        const response = await api.get(`/kpi/cv-speed/detail/${staffId}`, { params });
        return response.data;
      },
      predict: async (params: {
        staffId: number;
        lashStyle: string;
        serviceMode: string;
        lashCount: number;
      }): Promise<CvSpeedPrediction> => {
        const response = await api.get('/kpi/cv-speed/predict', { params });
        return response.data;
      },
      seed: async (): Promise<CvSpeedSeedResult> => {
        const response = await api.post('/kpi/cv-speed/seed');
        return response.data;
      },
      getSeedStatus: async (): Promise<CvSpeedSeedStatus> => {
        const response = await api.get('/kpi/cv-speed/seed/status');
        return response.data;
      },
      getStyles: async (): Promise<CvSpeedStyles> => {
        const response = await api.get('/kpi/cv-speed/styles');
        return response.data;
      },
    },
    getCbLiveTelemetry: async (params?: CbTelemetryQueryParams): Promise<CbLiveTelemetryResponse> => {
      const response = await api.get('/kpi/cb-live-telemetry', { params });
      return response.data?.data || response.data;
    },
    saveCbTargetConfig: async (
      target: Partial<CbTargetConfig> & { month: string; storeScope?: string }
    ): Promise<CbTargetConfig> => {
      const response = await api.post('/kpi/cb-live-telemetry/target-config', target);
      return response.data?.data || response.data;
    },
    getCbDrilldown: async (params: {
      category: CbDrilldownItem['category'];
      month?: string;
      storeScope?: string;
      limit?: number;
    }): Promise<CbDrilldownItem[]> => {
      const response = await api.get('/kpi/cb-live-telemetry/drilldown', { params });
      return response.data?.data || response.data;
    },
  },
  gamification: {
    getDailySalesBonusConsultants: async (
      params: DailySalesBonusQueryParams
    ): Promise<DailySalesBonusConsultantResponse> => {
      const response = await api.get('/gamification/daily-sales-bonus/consultant', { params });
      return response.data;
    },
    getDailySalesBonusConfig: async (): Promise<DailySalesBonusConfig> => {
      const response = await api.get('/gamification/daily-sales-bonus/config');
      return response.data;
    },
    saveDailySalesBonusConfig: async (data: DailySalesBonusConfig): Promise<{ success: boolean; message: string }> => {
      const response = await api.post('/gamification/daily-sales-bonus/config', data);
      return response.data;
    },
    getDailySalesBonusTransactions: async (
      params: DailySalesBonusTransactionsQueryParams
    ): Promise<{ data: DailySalesBonusTransaction[]; total: number }> => {
      const response = await api.get('/gamification/daily-sales-bonus/transactions', { params });
      return response.data;
    },
  },
  bk: {
    create: async (data: Record<string, unknown>): Promise<unknown> => {
      const response = await api.post('/customers/booking', data);
      return response.data;
    },
    getBookingLeaderboard: async (params?: BkBookingLeaderboardParams): Promise<BkBookingLeaderboardResponse> => {
      return swrApiGet<BkBookingLeaderboardResponse>('/kpi/bk/booking/leaderboard', params as Record<string, unknown>, {
        ttlMs: 25_000,
        swrMs: 60_000,
      });
    },
    getBookingDetails: async (params?: BkBookingDetailsParams): Promise<BkBookingResponse> => {
      return swrApiGet<BkBookingResponse>('/kpi/bk/booking/details', params as Record<string, unknown>, {
        ttlMs: 20_000,
        swrMs: 45_000,
      });
    },
    getDoneLeaderboard: async (params?: Record<string, unknown>): Promise<BkDoneLeaderboardResponse> => {
      return swrApiGet<BkDoneLeaderboardResponse>('/kpi/bk/done/leaderboard', params, {
        ttlMs: 25_000,
        swrMs: 60_000,
      });
    },
    getDoneDetails: async (params?: BkDoneDetailsParams): Promise<BkDoneResponse> => {
      return swrApiGet<BkDoneResponse>('/kpi/bk/done/details', params as Record<string, unknown>, {
        ttlMs: 20_000,
        swrMs: 45_000,
      });
    },
    getTipLeaderboard: async (params?: Record<string, unknown>): Promise<BkTipLeaderboardResponse> => {
      return swrApiGet<BkTipLeaderboardResponse>('/kpi/bk/tip/leaderboard', params, {
        ttlMs: 25_000,
        swrMs: 60_000,
      });
    },
    getTipDetails: async (params?: Record<string, unknown>): Promise<BkTipResponse> => {
      return swrApiGet<BkTipResponse>('/kpi/bk/tip/details', params, { ttlMs: 20_000, swrMs: 45_000 });
    },
    getRevenueLeaderboard: async (params?: Record<string, unknown>): Promise<BkRevenueLeaderboardResponse> => {
      return swrApiGet<BkRevenueLeaderboardResponse>('/kpi/bk/revenue/leaderboard', params, {
        ttlMs: 25_000,
        swrMs: 60_000,
      });
    },
    getRevenueDetails: async (params?: Record<string, unknown>): Promise<BkRevenueResponse> => {
      return swrApiGet<BkRevenueResponse>('/kpi/bk/revenue/details', params, { ttlMs: 20_000, swrMs: 45_000 });
    },
    getPaystub: async (params?: Record<string, unknown>): Promise<BkPaystubResponse> => {
      return swrApiGet<BkPaystubResponse>('/kpi/bk/paystub', params, { ttlMs: 25_000, swrMs: 60_000 });
    },
    getWorkLogs: async (params: {
      staffId: number;
      dateFrom?: string;
      dateTo?: string;
    }): Promise<BkWorkLogResponse> => {
      const response = await api.get('/kpi/bk/work-logs', { params });
      return response.data;
    },
    saveAttendanceException: async (data: {
      staffId: number;
      workDate: string;
      exceptionType: TelesalesAttendanceExceptionType | 'CLEAR';
      reason?: string;
      manualInTime?: string;
      manualOutTime?: string;
      note?: string;
    }): Promise<{ success: boolean; message: string; exception?: TelesalesAttendanceExceptionItem | null }> => {
      const response = await api.post('/kpi/bk/attendance-exception', data);
      return response.data;
    },
    getAttendanceExceptionAuditLogs: async (params?: {
      staffId?: number;
      dateFrom?: string;
      dateTo?: string;
    }): Promise<{ data: TelesalesAttendanceExceptionAuditLog[]; total: number }> => {
      const response = await api.get('/kpi/bk/attendance-exception/audit-logs', { params });
      return response.data;
    },
    getConfig: async (): Promise<BkConfigResponse> => {
      const response = await api.get('/kpi/bk/config');
      return response.data;
    },
    saveConfig: async (data: {
      activeBkIds?: number[];
      config?: Partial<BkSalaryConfig>;
    }): Promise<{ success: boolean; message: string }> => {
      const response = await api.post('/kpi/bk/config', data);
      return response.data;
    },
    getGames: async (params?: { status?: string; includeTemplates?: boolean }): Promise<BkGameListResponse> => {
      const response = await api.get('/kpi/bk/games', { params });
      return response.data;
    },
    getGameDetail: async (id: number): Promise<BkGameDetailResponse> => {
      const response = await api.get(`/kpi/bk/games/${id}`);
      return response.data;
    },
    getGameDoneBonuses: async (id: number): Promise<{ data: BkGameDoneBonusRecord[]; total: number }> => {
      const response = await api.get(`/kpi/bk/games/${id}/done-bonuses`);
      return response.data;
    },
    getGameTeamBookingDoneBonuses: async (
      id: number
    ): Promise<{
      summary: BkGameTeamBookingDoneBonusSummary | null;
      data: BkGameTeamBookingDoneBonusRecord[];
      total: number;
    }> => {
      const response = await api.get(`/kpi/bk/games/${id}/team-booking-done-bonuses`);
      return response.data;
    },
    createGame: async (data: BkGameCreateInput): Promise<{ success: boolean; game: BkGame }> => {
      const response = await api.post('/kpi/bk/games', data);
      return response.data;
    },
    updateGame: async (id: number, data: BkGameUpdateInput): Promise<{ success: boolean; game: BkGame }> => {
      const response = await api.patch(`/kpi/bk/games/${id}`, data);
      return response.data;
    },
    cloneGame: async (id: number, data: BkGameCloneInput): Promise<{ success: boolean; game: BkGame }> => {
      const response = await api.post(`/kpi/bk/games/${id}/clone`, data);
      return response.data;
    },
    optInGame: async (id: number): Promise<{ success: boolean } & BkGameOptInResponse> => {
      const response = await api.post(`/kpi/bk/games/${id}/opt-in`);
      return response.data;
    },
    cheerParticipant: async (
      id: number,
      data: BkGameCheerInput
    ): Promise<{ success: boolean } & BkGameCheerResponse> => {
      const response = await api.post(`/kpi/bk/games/${id}/cheer`, data);
      return response.data;
    },
    updateStagePenalty: async (
      gameId: number,
      stageId: number,
      data: BkGameStagePenaltyUpdateInput
    ): Promise<{ success: boolean; stage: BkGameStage }> => {
      const response = await api.patch(`/kpi/bk/games/${gameId}/stages/${stageId}/penalty`, data);
      return response.data;
    },
    updateParticipantFee: async (
      gameId: number,
      participantId: number,
      feePaid: boolean
    ): Promise<{ success: boolean; participantId: number; feePaid: boolean }> => {
      const response = await api.patch(`/kpi/bk/games/${gameId}/participants/${participantId}/fee`, { feePaid });
      return response.data;
    },
    finalizeGame: async (id: number, data?: BkGameFinalizeInput): Promise<{ success: boolean; game: BkGame }> => {
      const response = await api.post(`/kpi/bk/games/${id}/finalize`, data);
      return response.data;
    },
    cancelGame: async (id: number): Promise<{ success: boolean; message: string }> => {
      const response = await api.delete(`/kpi/bk/games/${id}`);
      return response.data;
    },
  },
  cs: {
    getTip: async (params?: CsTipQueryParams): Promise<CsTipResponse> => {
      const response = await api.get('/kpi/cs-tip', { params });
      return response.data;
    },
  },
  telesaleTarget: {
    getOverview: async (month?: string): Promise<TelesaleTargetOverview> => {
      return swrApiGet<TelesaleTargetOverview>('/kpi/telesale-target', { month }, { ttlMs: 25_000, swrMs: 60_000 });
    },
    saveConfig: async (
      data: TelesaleTargetConfigDto
    ): Promise<{ success: boolean; config: TelesaleTargetConfigDto }> => {
      const response = await api.post('/kpi/telesale-target/config', data);
      invalidateApiGetCache(['/kpi/telesale-target']);
      return response.data;
    },
    cloneConfig: async (
      data: TelesaleTargetCloneDto
    ): Promise<{ success: boolean; config: TelesaleTargetConfigDto }> => {
      const response = await api.post('/kpi/telesale-target/clone', data);
      invalidateApiGetCache(['/kpi/telesale-target']);
      return response.data;
    },
    selectTeam: async (data: {
      month: string;
      teamCode: string;
    }): Promise<{ success: boolean; config: TelesaleTargetConfigDto }> => {
      const response = await api.post('/kpi/telesale-target/select-team', data);
      invalidateApiGetCache(['/kpi/telesale-target']);
      return response.data;
    },
    getMonths: async (): Promise<string[]> => {
      const data = await swrApiGet<{ months?: string[] }>('/kpi/telesale-target/months', undefined, {
        ttlMs: 45_000,
        swrMs: 120_000,
      });
      return data?.months || [getCurrentVietnamMonth()];
    },
    getCustomerPool: async (params: {
      stage: string;
      bookerId?: string;
      limit?: number;
      offset?: number;
    }): Promise<TelesaleCustomerPoolResponse> => {
      const response = await api.get('/kpi/telesale-target/pool', { params });
      return response.data;
    },
    getCelebrationQuote: async (data: {
      type: 'BOOK' | 'DONE' | 'CHECKIN' | 'COMBO' | 'TIP';
      staffName: string;
      tipAmount?: number;
      comboPackageName?: string;
      comboPrice?: number;
      cvStaffName?: string;
      ccStaffName?: string;
      customerName?: string;
      personaKey?: string;
      edginessLevel?: TelesaleTvEdginessLevel;
      streakCount?: number;
      hourOfDay?: number;
      isMorningFirstOrder?: boolean;
      isLateNightShift?: boolean;
    }): Promise<{ quote: string; source: 'gemini' | 'fallback'; persona?: TelesaleTvPersonaDto }> => {
      const response = await api.post('/kpi/telesale-target/live-celebration-quote', data);
      return response.data;
    },
    getTvJournal: async (params?: { date?: string }): Promise<TelesaleTvJournalOverview> => {
      const response = await api.get('/kpi/telesale-target/tv-journal', { params });
      return response.data;
    },
    syncTvJournal: async (records: TelesaleTvEventLog[]): Promise<{ success: boolean; count: number }> => {
      const response = await api.post('/kpi/telesale-target/tv-journal/sync', { records });
      return response.data;
    },
    getCelebrationQuotes: async (): Promise<TelesaleTvQuotesOverviewResponse> => {
      const response = await api.get('/kpi/telesale-target/celebration-quotes');
      return response.data;
    },
    saveCelebrationQuotes: async (quotes: TelesaleTvQuoteItem[]): Promise<TelesaleTvQuotesConfig> => {
      const response = await api.put('/kpi/telesale-target/celebration-quotes', { quotes });
      return response.data;
    },
    resetCelebrationQuotes: async (personaKey?: string): Promise<TelesaleTvQuotesConfig> => {
      const response = await api.post('/kpi/telesale-target/celebration-quotes/reset', { personaKey });
      return response.data;
    },
  },
};
