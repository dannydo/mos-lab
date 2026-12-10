'use client';

import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import type {
  AcademyCourse,
  AcademyLeadTaxonomyOption,
  AcademyStudent,
  AcademyStudentStatus,
  AcademyStudentSummary,
  AcademyTalentInstructor,
} from '@mos-lab/shared';
import { apiClient } from '~/lib/api-client';
import { invalidateAcademySalesReadCache } from '~/lib/api/base';
import { ACA_SIM_CHANGED_EVENT } from '~/lib/academy-simulation-transport';

const STORAGE_PREFIX = 'academy-students-workspace';

const DEFAULT_SUMMARY: AcademyStudentSummary = {
  total: 0,
  pendingTeacherCount: 0,
  enrolledWaitingCount: 0,
  activeCount: 0,
  graduatedCount: 0,
  pausedCount: 0,
  debtStudentCount: 0,
  totalDebtVnd: 0,
};

function readStorage<T>(key: string, fallback: T): T {
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(`${STORAGE_PREFIX}:${key}`);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function writeStorage(key: string, value: unknown) {
  if (typeof window !== 'undefined') {
    window.localStorage.setItem(`${STORAGE_PREFIX}:${key}`, JSON.stringify(value));
  }
}

export function useAcademyStudentsWorkspace(enabled: boolean) {
  const [hydrated, setHydrated] = useState(false);
  const [page, setPageState] = useState(1);
  const [pageSize, setPageSizeState] = useState(20);
  const [search, setSearchState] = useState('');
  const [status, setStatusState] = useState<AcademyStudentStatus | 'ALL'>('ALL');
  const [instructorId, setInstructorIdState] = useState<number | 'ALL'>('ALL');
  const [courseId, setCourseIdState] = useState<number | 'ALL'>('ALL');
  const [categoryId, setCategoryIdState] = useState<number | 'ALL'>('ALL');
  const [tuitionStatus, setTuitionStatusState] = useState<'ALL' | 'PAID' | 'DEBT'>('ALL');
  const [mineOnly, setMineOnlyState] = useState(false);

  const [students, setStudents] = useState<AcademyStudent[]>([]);
  const [summary, setSummary] = useState<AcademyStudentSummary>(DEFAULT_SUMMARY);
  const [total, setTotal] = useState(0);
  const [currentInstructorId, setCurrentInstructorId] = useState<number | null>(null);
  const [instructors, setInstructors] = useState<AcademyTalentInstructor[]>([]);
  const [courses, setCourses] = useState<AcademyCourse[]>([]);
  const [categories, setCategories] = useState<AcademyLeadTaxonomyOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const deferredSearch = useDeferredValue(search);
  const requestVersionRef = useRef(0);

  useEffect(() => {
    setPageState(readStorage<number>('page', 1));
    setPageSizeState(readStorage<number>('page-size', 20));
    setStatusState(readStorage<AcademyStudentStatus | 'ALL'>('status', 'ALL'));
    setHydrated(true);
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    writeStorage('page', page);
    writeStorage('page-size', pageSize);
    writeStorage('status', status);
  }, [hydrated, page, pageSize, status]);

  const setPage = useCallback((next: number) => setPageState(Math.max(1, next)), []);
  const setPageSize = useCallback((next: number) => {
    setPageSizeState(next);
    setPageState(1);
  }, []);
  const setSearch = useCallback((next: string) => {
    setSearchState(next);
    setPageState(1);
  }, []);
  const setStatus = useCallback((next: AcademyStudentStatus | 'ALL') => {
    setStatusState(next);
    setPageState(1);
  }, []);
  const setInstructorId = useCallback((next: number | 'ALL') => {
    setInstructorIdState(next);
    setPageState(1);
  }, []);
  const setCourseId = useCallback((next: number | 'ALL') => {
    setCourseIdState(next);
    setPageState(1);
  }, []);
  const setCategoryId = useCallback((next: number | 'ALL') => {
    setCategoryIdState(next);
    setPageState(1);
  }, []);
  const setTuitionStatus = useCallback((next: 'ALL' | 'PAID' | 'DEBT') => {
    setTuitionStatusState(next);
    setPageState(1);
  }, []);
  const setMineOnly = useCallback((next: boolean) => {
    setMineOnlyState(next);
    setPageState(1);
  }, []);

  const loadMetadata = useCallback(async () => {
    if (!enabled) return;
    const [instRes, courseRes, catRes] = await Promise.all([
      apiClient.academySales.listTalentInstructors(),
      apiClient.academySales.listCourses(),
      apiClient.academySales.listLeadCategories(),
    ]);
    setInstructors(instRes.data);
    setCourses(courseRes);
    setCategories(catRes);
  }, [enabled]);

  const loadStudents = useCallback(async () => {
    if (!enabled) return;
    const version = ++requestVersionRef.current;
    setLoading(true);
    try {
      const result = await apiClient.academySales.listStudents({
        page,
        limit: pageSize,
        search: deferredSearch || undefined,
        status,
        instructorId,
        courseId,
        categoryId,
        tuitionStatus,
        mineOnly: mineOnly || undefined,
      });
      if (version !== requestVersionRef.current) return;
      setStudents(result.data);
      setTotal(result.total);
      setSummary(result.summary || DEFAULT_SUMMARY);
      setCurrentInstructorId(result.currentInstructorId ?? null);
      setError(null);
    } catch {
      if (version !== requestVersionRef.current) return;
      setError('Không thể tải danh sách Học viên Academy. Vui lòng thử lại.');
    } finally {
      if (version === requestVersionRef.current) setLoading(false);
    }
  }, [categoryId, courseId, deferredSearch, enabled, instructorId, mineOnly, page, pageSize, status, tuitionStatus]);

  useEffect(() => {
    if (!hydrated || !enabled) return;
    void loadMetadata().catch(() => {
      setInstructors([]);
      setCourses([]);
      setCategories([]);
    });
  }, [enabled, hydrated, loadMetadata]);

  useEffect(() => {
    if (!hydrated || !enabled) return;
    void loadStudents();
  }, [enabled, hydrated, loadStudents]);

  useEffect(() => {
    if (!hydrated || !enabled || typeof window === 'undefined') return;
    const onSimChanged = () => {
      invalidateAcademySalesReadCache();
      void loadStudents();
    };
    window.addEventListener(ACA_SIM_CHANGED_EVENT, onSimChanged);
    return () => window.removeEventListener(ACA_SIM_CHANGED_EVENT, onSimChanged);
  }, [enabled, hydrated, loadStudents]);

  const activeFilterCount = useMemo(
    () =>
      [
        search.trim(),
        status !== 'ALL',
        instructorId !== 'ALL',
        courseId !== 'ALL',
        categoryId !== 'ALL',
        tuitionStatus !== 'ALL',
        mineOnly,
      ].filter(Boolean).length,
    [categoryId, courseId, instructorId, mineOnly, search, status, tuitionStatus]
  );

  return {
    page,
    setPage,
    pageSize,
    setPageSize,
    search,
    setSearch,
    status,
    setStatus,
    instructorId,
    setInstructorId,
    courseId,
    setCourseId,
    categoryId,
    setCategoryId,
    tuitionStatus,
    setTuitionStatus,
    mineOnly,
    setMineOnly,
    students,
    summary,
    total,
    currentInstructorId,
    instructors,
    courses,
    categories,
    loading,
    error,
    refresh: loadStudents,
    activeFilterCount,
  };
}
