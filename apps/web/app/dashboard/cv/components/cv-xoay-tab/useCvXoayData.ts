'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import dayjs from 'dayjs';
import type { CvXoayRecord, ReportComparisonMode } from '@mos-lab/shared';
import { apiClient } from '~/lib/api-client';
import { usePreviousReportPeriod } from '~/hooks/usePreviousReportPeriod';
import { useCcMobilePortrait } from '~/app/dashboard/cc/components/useCcMobilePortrait';
import {
  buildCvXoayLeaderboard,
  cvXoayKey,
  type CvLeaderboardRow,
  computeCvXoayForecast,
  DEFAULT_CV_XOAY_PAGE_SIZE,
  EMPTY_CV_XOAY_SUMMARY,
  filterCvXoayRecords,
  readSavedCvXoayPageSize,
  saveCvXoayPageSize,
  type CvXoaySummary,
} from './cvXoayUtils';

interface UseCvXoayDataParams {
  dateRange?: [dayjs.Dayjs, dayjs.Dayjs];
  selectedStore: string;
  selectedConsultant: string;
  comparisonMode: ReportComparisonMode;
}

export function useCvXoayData({ dateRange, selectedStore, selectedConsultant, comparisonMode }: UseCvXoayDataParams) {
  const { showMobilePortrait } = useCcMobilePortrait();
  const isMobile = showMobilePortrait;
  const previousPeriod = usePreviousReportPeriod(dateRange, comparisonMode);

  const [loading, setLoading] = useState(false);
  const [data, setData] = useState<CvXoayRecord[]>([]);
  const [searchText, setSearchText] = useState('');
  const [isCompact, setIsCompact] = useState(false);
  const [summary, setSummary] = useState<CvXoaySummary>(EMPTY_CV_XOAY_SUMMARY);
  const [previousSummary, setPreviousSummary] = useState<CvXoaySummary | null>(null);
  const [pageSize, setPageSize] = useState<number>(DEFAULT_CV_XOAY_PAGE_SIZE);
  const [selectedCv, setSelectedCv] = useState<CvLeaderboardRow | null>(null);

  useEffect(() => {
    setPageSize(readSavedCvXoayPageSize());
  }, []);

  useEffect(() => {
    setSelectedCv(null);
  }, [selectedConsultant]);

  const fetchData = useCallback(async () => {
    setLoading(true);
    try {
      const dateFrom = dateRange ? dateRange[0].format('YYYY-MM-DD') : dayjs().startOf('month').format('YYYY-MM-DD');
      const dateTo = dateRange ? dateRange[1].format('YYYY-MM-DD') : dayjs().endOf('month').format('YYYY-MM-DD');

      const query = {
        storeId: selectedStore,
        consultantId: selectedConsultant,
        limit: 10000,
      };
      const [res, previousRes] = await Promise.all([
        apiClient.kpi.getCvXoayReport({ dateFrom, dateTo, ...query }),
        previousPeriod
          ? apiClient.kpi.getCvXoayReport({ ...previousPeriod.params, ...query, limit: 1, summaryOnly: true })
          : Promise.resolve(null),
      ]);

      if (res) {
        setData(res.data || []);
        setSummary(res.summary || EMPTY_CV_XOAY_SUMMARY);
        setPreviousSummary(previousRes?.summary || null);
      }
    } catch (err) {
      console.error('Error fetching CV Xoay report:', err);
    } finally {
      setLoading(false);
    }
  }, [dateRange, previousPeriod, selectedStore, selectedConsultant]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const leaderboard = useMemo(() => buildCvXoayLeaderboard(data), [data]);

  const forecast = useMemo(
    () => computeCvXoayForecast(dateRange, comparisonMode, summary, leaderboard),
    [dateRange, comparisonMode, summary, leaderboard]
  );

  const filteredData = useMemo(() => filterCvXoayRecords(data, selectedCv, searchText), [data, selectedCv, searchText]);

  const toggleCompact = useCallback(() => {
    setIsCompact((prev) => !prev);
  }, []);

  const toggleSelectedCv = useCallback((row: CvLeaderboardRow) => {
    setSelectedCv((prev) => (prev && cvXoayKey(prev) === cvXoayKey(row) ? null : row));
  }, []);

  const clearSelectedCv = useCallback(() => {
    setSelectedCv(null);
  }, []);

  const handlePageSizeChange = useCallback((size: number) => {
    setPageSize(size);
    saveCvXoayPageSize(size);
  }, []);

  return {
    loading,
    isMobile,
    showMobilePortrait,
    previousPeriod,
    summary,
    previousSummary,
    leaderboard,
    forecast,
    allRecords: data,
    filteredData,
    searchText,
    setSearchText,
    isCompact,
    toggleCompact,
    pageSize,
    handlePageSizeChange,
    selectedCv,
    toggleSelectedCv,
    clearSelectedCv,
    fetchData,
  };
}
