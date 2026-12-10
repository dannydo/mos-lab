'use client';

import React from 'react';
import { message } from 'antd';
import {
  isAcademyBuomCourse,
  isAcademyBuomUnlocked,
  resolveAcademyCourseSelectionKind,
  type AcademyCourse,
  type AcademyLead,
  type AcademySpecialDiscountMode,
  type AcademyTalentAssessment,
  type AcademyTalentAssessmentQuote,
  type AcademyTalentAssessmentScores,
  type AcademyTalentPaymentMethod,
} from '@mos-lab/shared';
import { apiClient } from '~/lib/api-client';
import { formatVND } from '~/lib/format-utils';
import { toAcademyTalentWorkshopView } from '../academy-talent-workshop.adapter';
import type { AcademyTalentAssessmentView } from '../academy-talent-workshop.types';

const ZERO_SCORES: AcademyTalentAssessmentScores = {
  eyeScore: 0,
  handScore: 0,
  strands5Min: 0,
  errorSkin: 0,
  errorRoot: 0,
  errorStickies: 0,
  errorDirection: 0,
};

export interface UseDirectEnrollmentControllerParams {
  open: boolean;
  lead: AcademyLead | null;
  courses: AcademyCourse[];
  canConfirmPayment: boolean;
  canApplySpecialDiscount: boolean;
  onSaved: () => void | Promise<void>;
}

export function useDirectEnrollmentController({
  open,
  lead,
  courses,
  canConfirmPayment,
  canApplySpecialDiscount,
  onSaved,
}: UseDirectEnrollmentControllerParams) {
  const [loading, setLoading] = React.useState(false);
  const [previewLoading, setPreviewLoading] = React.useState(false);
  const [submittingAction, setSubmittingAction] = React.useState<'qr' | 'confirm' | null>(null);
  const [assessments, setAssessments] = React.useState<AcademyTalentAssessment[]>([]);
  const [activeAssessment, setActiveAssessment] = React.useState<AcademyTalentAssessment | null>(null);

  const [selectedCourseIds, setSelectedCourseIds] = React.useState<number[]>([]);
  const [selectedSampleCourseIds, setSelectedSampleCourseIds] = React.useState<number[]>([]);
  const [selectedKitCourseIds, setSelectedKitCourseIds] = React.useState<number[]>([]);
  const [selectedInstructorIdsByCourse, setSelectedInstructorIdsByCourse] = React.useState<Record<string, number>>({});
  const [paymentMode, setPaymentMode] = React.useState<'DEPOSIT' | 'FULL'>('DEPOSIT');
  const [depositVnd, setDepositVnd] = React.useState<number | null>(1_000_000);
  const [inheritTalentScholarship, setInheritTalentScholarship] = React.useState(true);

  const [specialDiscountEnabled, setSpecialDiscountEnabled] = React.useState(false);
  const [specialDiscountMode, setSpecialDiscountMode] = React.useState<AcademySpecialDiscountMode>('VND');
  const [specialDiscountValue, setSpecialDiscountValue] = React.useState<number | null>(null);
  const [specialDiscountReason, setSpecialDiscountReason] = React.useState('');

  const [paymentMethod, setPaymentMethod] = React.useState<AcademyTalentPaymentMethod>('BANK_TRANSFER');
  const [paymentAmountVnd, setPaymentAmountVnd] = React.useState<number | null>(null);
  const [paymentReference, setPaymentReference] = React.useState('');
  const [paymentNote, setPaymentNote] = React.useState('');

  const [quote, setQuote] = React.useState<AcademyTalentAssessmentQuote | null>(null);
  const [invoicePreviewOpen, setInvoicePreviewOpen] = React.useState(false);
  const [printView, setPrintView] = React.useState<AcademyTalentAssessmentView | null>(null);
  const [quoteDirty, setQuoteDirty] = React.useState(false);

  const inheritableTalent = React.useMemo(
    () =>
      assessments.find(
        (item) =>
          item.quote?.enrollmentKind !== 'DIRECT' &&
          !item.quote?.isExpired &&
          (item.quote?.effectiveScholarshipPercent || 0) > 0
      ) ?? null,
    [assessments]
  );

  const buomUnlocked = React.useMemo(
    () => Boolean(inheritableTalent && isAcademyBuomUnlocked(inheritableTalent.quote.result)),
    [inheritableTalent]
  );

  const applySessionToForm = React.useCallback(
    (session: AcademyTalentAssessment | null, talentFallback: AcademyTalentAssessment | null) => {
      setActiveAssessment(session);
      setQuoteDirty(false);
      if (!session) {
        setSelectedCourseIds([]);
        setSelectedSampleCourseIds([]);
        setSelectedKitCourseIds([]);
        setSelectedInstructorIdsByCourse({});
        setPaymentMode('DEPOSIT');
        setDepositVnd(1_000_000);
        setInheritTalentScholarship(Boolean(talentFallback));
        setSpecialDiscountEnabled(false);
        setSpecialDiscountMode('VND');
        setSpecialDiscountValue(null);
        setSpecialDiscountReason('');
        setPaymentMethod('BANK_TRANSFER');
        setPaymentAmountVnd(null);
        setPaymentReference('');
        setPaymentNote('');
        setQuote(null);
        return;
      }
      setSelectedCourseIds(session.selectedCourseIds || []);
      setSelectedSampleCourseIds(session.selectedSampleCourseIds || []);
      setSelectedKitCourseIds(session.selectedKitCourseIds || []);
      setSelectedInstructorIdsByCourse(session.selectedInstructorIdsByCourse || {});
      setPaymentMode(session.paymentMode === 'FULL' ? 'FULL' : 'DEPOSIT');
      setDepositVnd(session.depositVnd || session.quote?.suggestedDepositVnd || 1_000_000);
      setInheritTalentScholarship(Boolean(talentFallback && session.scores.strands5Min > 0));
      const disc = session.quote?.specialDiscount;
      if (disc && disc.value > 0) {
        setSpecialDiscountEnabled(true);
        setSpecialDiscountMode(disc.mode);
        setSpecialDiscountValue(disc.value);
        setSpecialDiscountReason(disc.reason);
      } else {
        setSpecialDiscountEnabled(false);
        setSpecialDiscountMode('VND');
        setSpecialDiscountValue(null);
        setSpecialDiscountReason('');
      }
      setPaymentMethod('BANK_TRANSFER');
      const defaultPay =
        session.payment.totalPaidVnd > 0
          ? session.payment.remainingVnd
          : (session.quote?.dueNowVnd ?? session.payment.remainingVnd);
      setPaymentAmountVnd(Math.max(0, Math.round(defaultPay || 0)) || null);
      setPaymentReference('');
      setPaymentNote('');
      setQuote(session.quote ?? null);
    },
    []
  );

  React.useEffect(() => {
    if (!open || !lead?.id) return;
    let cancelled = false;
    setLoading(true);
    setInvoicePreviewOpen(false);
    setPrintView(null);
    apiClient.academySales
      .listTalentAssessments(lead.id)
      .then((res) => {
        if (cancelled) return;
        const rows = res.data || [];
        setAssessments(rows);
        const validTalent =
          rows.find(
            (item) =>
              item.quote?.enrollmentKind !== 'DIRECT' &&
              !item.quote?.isExpired &&
              (item.quote?.effectiveScholarshipPercent || 0) > 0
          ) ?? null;
        const openDirect =
          rows.find((item) => item.quote?.enrollmentKind === 'DIRECT' && item.payment.status !== 'PAID') ?? null;
        applySessionToForm(openDirect, validTalent);
      })
      .catch((error: any) => {
        if (!cancelled) {
          message.error(error?.response?.data?.message || 'Không thể tải dữ liệu khóa học & phiếu thu.');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [applySessionToForm, lead?.id, open]);

  const effectiveScores: AcademyTalentAssessmentScores = React.useMemo(() => {
    if (inheritTalentScholarship && inheritableTalent) {
      return inheritableTalent.scores;
    }
    return ZERO_SCORES;
  }, [inheritTalentScholarship, inheritableTalent]);

  const resolvedSpecialDiscountPayload = React.useMemo(() => {
    if (!canApplySpecialDiscount) return undefined;
    if (!specialDiscountEnabled) return null;
    const val = Math.round(Number(specialDiscountValue) || 0);
    const reason = specialDiscountReason.trim();
    if (val <= 0 || !reason) return undefined;
    return { mode: specialDiscountMode, value: val, reason };
  }, [
    canApplySpecialDiscount,
    specialDiscountEnabled,
    specialDiscountMode,
    specialDiscountReason,
    specialDiscountValue,
  ]);

  React.useEffect(() => {
    if (!open || !lead?.id || loading) return;
    if (selectedCourseIds.length === 0) {
      setQuote(null);
      return;
    }
    if (activeAssessment?.payment.status === 'PAID') return;

    let cancelled = false;
    const timer = window.setTimeout(() => {
      setPreviewLoading(true);
      apiClient.academySales
        .previewTalentAssessmentQuote(lead.id, {
          ...(activeAssessment?.id ? { assessmentId: activeAssessment.id } : {}),
          enrollmentKind: 'DIRECT',
          ...effectiveScores,
          selectedCourseIds,
          selectedSampleCourseIds,
          selectedKitCourseIds,
          selectedInstructorIdsByCourse,
          paymentMode,
          ...(paymentMode === 'DEPOSIT' && depositVnd !== null ? { depositVnd } : {}),
          ...(resolvedSpecialDiscountPayload !== undefined ? { specialDiscount: resolvedSpecialDiscountPayload } : {}),
        })
        .then((res) => {
          if (cancelled) return;
          setQuote(res.data);
          if (!activeAssessment || activeAssessment.payment.totalPaidVnd === 0) {
            setPaymentAmountVnd(Math.max(0, Math.round(res.data.dueNowVnd || 0)) || null);
          } else {
            const remaining = Math.max(0, res.data.finalPriceVnd - activeAssessment.payment.totalPaidVnd);
            setPaymentAmountVnd(remaining || null);
          }
        })
        .catch(() => {
          // Keep last valid quote on transient input state (e.g., typing deposit bounds)
        })
        .finally(() => {
          if (!cancelled) setPreviewLoading(false);
        });
    }, 150);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [
    activeAssessment,
    depositVnd,
    effectiveScores,
    lead?.id,
    loading,
    open,
    paymentMode,
    resolvedSpecialDiscountPayload,
    selectedCourseIds,
    selectedInstructorIdsByCourse,
    selectedKitCourseIds,
    selectedSampleCourseIds,
  ]);

  const markDirty = () => setQuoteDirty(true);

  const toggleCourse = React.useCallback(
    (courseId: number) => {
      const target = courses.find((c) => c.id === courseId);
      if (target && isAcademyBuomCourse(target) && !buomUnlocked) {
        message.warning('Khóa Bướm yêu cầu kết quả Tố Chất đạt Thiên Thần Bóng Tối.');
        return;
      }
      markDirty();
      setSelectedCourseIds((prev) => {
        if (prev.includes(courseId)) {
          const next = prev.filter((id) => id !== courseId);
          setSelectedSampleCourseIds((s) => s.filter((id) => id !== courseId));
          setSelectedKitCourseIds((k) => k.filter((id) => id !== courseId));
          setSelectedInstructorIdsByCourse((inst) => {
            const copy = { ...inst };
            delete copy[String(courseId)];
            return copy;
          });
          return next;
        }
        const clickedKind = target ? resolveAcademyCourseSelectionKind(target) : 'COURSE';
        if (clickedKind === 'COMBO') {
          setSelectedSampleCourseIds([]);
          setSelectedKitCourseIds([]);
          setSelectedInstructorIdsByCourse({});
          return [courseId];
        }
        const comboIds = new Set(
          courses.filter((c) => resolveAcademyCourseSelectionKind(c) === 'COMBO').map((c) => c.id)
        );
        const filtered = prev.filter((id) => !comboIds.has(id));
        setSelectedSampleCourseIds((s) => s.filter((id) => !comboIds.has(id)));
        setSelectedKitCourseIds((k) => k.filter((id) => !comboIds.has(id)));
        return [...filtered, courseId];
      });
    },
    [buomUnlocked, courses]
  );

  const toggleAddOn = React.useCallback((courseId: number, kind: 'SAMPLE' | 'KIT') => {
    markDirty();
    const setter = kind === 'SAMPLE' ? setSelectedSampleCourseIds : setSelectedKitCourseIds;
    setter((prev) => (prev.includes(courseId) ? prev.filter((id) => id !== courseId) : [...prev, courseId]));
  }, []);

  const setCourseInstructor = React.useCallback((courseId: number, instructorId: number) => {
    markDirty();
    setSelectedInstructorIdsByCourse((prev) => {
      const next = { ...prev };
      if (!instructorId || instructorId <= 0) delete next[String(courseId)];
      else next[String(courseId)] = instructorId;
      return next;
    });
  }, []);

  const persistAndIssueInvoice = React.useCallback(async (): Promise<AcademyTalentAssessment | null> => {
    if (!lead?.id) return null;
    if (selectedCourseIds.length === 0) {
      message.warning('Vui lòng chọn ít nhất một khóa học.');
      return null;
    }
    if (canApplySpecialDiscount && specialDiscountEnabled) {
      const val = Math.round(Number(specialDiscountValue) || 0);
      if (val <= 0) {
        message.warning('Vui lòng nhập mức giảm giá đặc biệt lớn hơn 0.');
        return null;
      }
      if (!specialDiscountReason.trim()) {
        message.warning('Vui lòng nhập lý do áp dụng giảm giá đặc biệt.');
        return null;
      }
    }
    if (paymentMode === 'DEPOSIT' && (!depositVnd || depositVnd <= 0)) {
      message.warning('Vui lòng nhập số tiền cọc hợp lệ.');
      return null;
    }
    const payload = {
      enrollmentKind: 'DIRECT' as const,
      ...effectiveScores,
      selectedCourseIds,
      selectedSampleCourseIds,
      selectedKitCourseIds,
      selectedInstructorIdsByCourse,
      paymentMode,
      ...(paymentMode === 'DEPOSIT' && depositVnd !== null ? { depositVnd } : {}),
      ...(canApplySpecialDiscount
        ? {
            specialDiscount:
              specialDiscountEnabled && specialDiscountValue && specialDiscountValue > 0
                ? {
                    mode: specialDiscountMode,
                    value: Math.round(specialDiscountValue),
                    reason: specialDiscountReason.trim(),
                  }
                : null,
          }
        : {}),
    };

    const savedRes = activeAssessment?.id
      ? await apiClient.academySales.updateTalentAssessment(activeAssessment.id, payload)
      : await apiClient.academySales.createTalentAssessment(lead.id, payload);
    let current = savedRes.data;
    if (!current.invoice || quoteDirty) {
      const printedRes = await apiClient.academySales.printTalentAssessmentInvoice(current.id);
      current = printedRes.data;
    }
    setActiveAssessment(current);
    setQuote(current.quote);
    setQuoteDirty(false);
    return current;
  }, [
    activeAssessment,
    canApplySpecialDiscount,
    depositVnd,
    effectiveScores,
    lead,
    paymentMode,
    quoteDirty,
    selectedCourseIds,
    selectedInstructorIdsByCourse,
    selectedKitCourseIds,
    selectedSampleCourseIds,
    specialDiscountEnabled,
    specialDiscountMode,
    specialDiscountReason,
    specialDiscountValue,
  ]);

  const handleIssueAndShowQr = React.useCallback(async () => {
    setSubmittingAction('qr');
    try {
      const issued = await persistAndIssueInvoice();
      if (!issued) return;
      setPrintView(toAcademyTalentWorkshopView(issued, 1));
      setInvoicePreviewOpen(true);
      await onSaved();
      message.success(`Đã lập phiếu ${issued.invoice?.documentNumber || ''}. Học viên có thể quét mã VietQR.`);
    } catch (error: any) {
      message.error(error?.response?.data?.message || error?.message || 'Không thể lập phiếu học phí.');
    } finally {
      setSubmittingAction(null);
    }
  }, [onSaved, persistAndIssueInvoice]);

  const handleIssueAndConfirmPayment = React.useCallback(async () => {
    if (!canConfirmPayment) return;
    const amountVnd = Math.round(Number(paymentAmountVnd) || 0);
    if (amountVnd <= 0) {
      message.warning('Vui lòng nhập số tiền thực thu lớn hơn 0đ.');
      return;
    }
    const maxRemaining = activeAssessment
      ? Math.max(
          0,
          (quote?.finalPriceVnd ?? activeAssessment.quote.finalPriceVnd) - activeAssessment.payment.totalPaidVnd
        )
      : (quote?.finalPriceVnd ?? Infinity);
    if (Number.isFinite(maxRemaining) && amountVnd > maxRemaining) {
      message.warning(`Số tiền thu không được vượt quá phần còn lại ${formatVND(maxRemaining)}.`);
      return;
    }
    setSubmittingAction('confirm');
    try {
      const issued = await persistAndIssueInvoice();
      if (!issued) return;
      const paidRes = await apiClient.academySales.recordTalentAssessmentPayment(issued.id, {
        amountVnd,
        method: paymentMethod,
        reference: paymentReference.trim() || null,
        note: paymentNote.trim() || 'Thu học phí trực tiếp từ Lead Manager',
      });
      const updated = paidRes.data;
      setActiveAssessment(updated);
      setQuote(updated.quote);
      setPrintView(toAcademyTalentWorkshopView(updated, 1));
      setPaymentAmountVnd(updated.payment.remainingVnd || null);
      setPaymentReference('');
      setPaymentNote('');
      await onSaved();
      message.success(
        updated.payment.status === 'PAID'
          ? `Đã xác nhận thu đủ ${formatVND(updated.payment.totalPaidVnd)}. Có thể bấm Bàn giao Giáo viên ngay.`
          : `Đã xác nhận thu ${formatVND(amountVnd)}. Có thể bấm Bàn giao Giáo viên hoặc thu tiếp phần còn lại.`
      );
    } catch (error: any) {
      message.error(error?.response?.data?.message || error?.message || 'Không thể xác nhận khoản thu.');
    } finally {
      setSubmittingAction(null);
    }
  }, [
    activeAssessment,
    canConfirmPayment,
    onSaved,
    paymentAmountVnd,
    paymentMethod,
    paymentNote,
    paymentReference,
    persistAndIssueInvoice,
    quote?.finalPriceVnd,
  ]);

  const remainingVnd = Math.max(
    0,
    (quote?.finalPriceVnd ?? activeAssessment?.quote.finalPriceVnd ?? 0) - (activeAssessment?.payment.totalPaidVnd ?? 0)
  );

  return {
    loading,
    previewLoading,
    submittingAction,
    activeAssessment,
    inheritableTalent,
    buomUnlocked,
    selectedCourseIds,
    selectedSampleCourseIds,
    selectedKitCourseIds,
    selectedInstructorIdsByCourse,
    paymentMode,
    setPaymentMode: (mode: 'DEPOSIT' | 'FULL') => {
      markDirty();
      setPaymentMode(mode);
    },
    depositVnd,
    setDepositVnd: (val: number | null) => {
      markDirty();
      setDepositVnd(val);
    },
    inheritTalentScholarship,
    setInheritTalentScholarship: (val: boolean) => {
      markDirty();
      setInheritTalentScholarship(val);
    },
    specialDiscountEnabled,
    setSpecialDiscountEnabled: (val: boolean) => {
      markDirty();
      setSpecialDiscountEnabled(val);
    },
    specialDiscountMode,
    setSpecialDiscountMode: (mode: AcademySpecialDiscountMode) => {
      markDirty();
      setSpecialDiscountMode(mode);
    },
    specialDiscountValue,
    setSpecialDiscountValue: (val: number | null) => {
      markDirty();
      setSpecialDiscountValue(val);
    },
    specialDiscountReason,
    setSpecialDiscountReason: (reason: string) => {
      markDirty();
      setSpecialDiscountReason(reason);
    },
    paymentMethod,
    setPaymentMethod,
    paymentAmountVnd,
    setPaymentAmountVnd,
    paymentReference,
    setPaymentReference,
    paymentNote,
    setPaymentNote,
    quote,
    remainingVnd,
    invoicePreviewOpen,
    setInvoicePreviewOpen,
    printView,
    setPrintView,
    toggleCourse,
    toggleAddOn,
    setCourseInstructor,
    startFreshDirectSession: () => applySessionToForm(null, inheritableTalent),
    handleIssueAndShowQr,
    handleIssueAndConfirmPayment,
  };
}
