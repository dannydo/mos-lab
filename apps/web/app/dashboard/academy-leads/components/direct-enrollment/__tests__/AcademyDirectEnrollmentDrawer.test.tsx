import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AcademyCourse, AcademyLead, AcademyTalentAssessment } from '@mos-lab/shared';
import { apiClient } from '~/lib/api-client';
import { AcademyDirectEnrollmentDrawer } from '../AcademyDirectEnrollmentDrawer';

vi.mock('~/lib/api-client', () => ({
  apiClient: {
    academySales: {
      listTalentAssessments: vi.fn(),
      previewTalentAssessmentQuote: vi.fn(),
      createTalentAssessment: vi.fn(),
      updateTalentAssessment: vi.fn(),
      printTalentAssessmentInvoice: vi.fn(),
      recordTalentAssessmentPayment: vi.fn(),
    },
  },
}));

beforeAll(() => {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    value: vi.fn().mockImplementation((query) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  });
});

const SAMPLE_LEAD = {
  id: 88,
  name: 'Trần Thị Hoa',
  phone: '0901234567',
  email: null,
  source: 'Facebook',
  sourceSystem: 'MANUAL',
  course: null,
  goal: null,
  scheduledAt: null,
  flightDate: null,
  status: 'NEW',
  revenueVnd: 0,
  confirmedPaidVnd: 0,
  isHot: false,
  note: null,
  owner: null,
  pendingFollowUpCount: 0,
  nextFollowUp: null,
  canHandoverToInstructor: false,
  createdAt: '2026-12-10T00:00:00Z',
  updatedAt: '2026-12-10T00:00:00Z',
} as unknown as AcademyLead;

const COURSES: AcademyCourse[] = [
  {
    id: 11,
    code: 'basic_mi',
    name: 'Khóa Cơ Bản Wings',
    nameEn: null,
    tag: 'Nền tảng',
    description: null,
    market: 'DOMESTIC',
    coverImageUrl: null,
    listPriceVnd: 12_000_000,
    promoPriceVnd: 10_000_000,
    teacherBonusVnd: 500_000,
    kitName: 'Cốp Cơ Bản',
    kitUrl: null,
    kitPriceVnd: 1_500_000,
    samplePriceVnd: 500_000,
    lessonCount: 8,
    lashModelCount: 3,
    syllabusHtml: null,
    syllabus: [],
    sortOrder: 1,
    isActive: true,
    updatedAt: '2026-12-10T00:00:00Z',
  },
  {
    id: 99,
    code: 'khoa_buom',
    name: 'Khóa Bướm - Tiêu chuẩn, Thiết Kế và Quy Trình Wings',
    nameEn: null,
    tag: null,
    description: null,
    market: 'DOMESTIC',
    coverImageUrl: null,
    listPriceVnd: 25_000_000,
    promoPriceVnd: 25_000_000,
    teacherBonusVnd: 0,
    kitName: null,
    kitUrl: null,
    kitPriceVnd: 0,
    samplePriceVnd: 0,
    lessonCount: 6,
    lashModelCount: 4,
    syllabusHtml: null,
    syllabus: [],
    sortOrder: 2,
    isActive: true,
    updatedAt: '2026-12-10T00:00:00Z',
  },
];

const MOCK_QUOTE: AcademyTalentAssessment['quote'] = {
  enrollmentKind: 'DIRECT',
  specialDiscount: null,
  specialDiscountVnd: 0,
  result: {
    qualified: false,
    tier: null,
    rankLabel: 'Chưa đánh giá',
    scholarshipPercent: 0,
    rewardLabel: '0%',
    totalErrors: 0,
  },
  expiresAt: '2026-12-10T16:59:59Z',
  isExpired: false,
  effectiveScholarshipPercent: 0,
  materialRewardPercent: 0,
  sampleRewardPercent: 0,
  kitRewardPercent: 0,
  listPriceVnd: 12_000_000,
  promoPriceVnd: 10_000_000,
  scholarshipVnd: 0,
  finalPriceVnd: 10_000_000,
  courseListPriceVnd: 12_000_000,
  coursePromoPriceVnd: 10_000_000,
  courseScholarshipVnd: 0,
  courseFinalPriceVnd: 10_000_000,
  sampleListPriceVnd: 0,
  sampleScholarshipVnd: 0,
  sampleFinalPriceVnd: 0,
  kitListPriceVnd: 0,
  kitScholarshipVnd: 0,
  kitFinalPriceVnd: 0,
  teacherSurchargeVnd: 0,
  recommendedCourseIds: [],
  recommendation: { title: 'Đăng ký trực tiếp', summary: 'Ghi danh trực tiếp' },
  suggestedDepositVnd: 1_000_000,
  dueNowVnd: 1_000_000,
  courses: [
    {
      courseId: 11,
      code: 'basic_mi',
      name: 'Khóa Cơ Bản Wings',
      nameEn: null,
      listPriceVnd: 12_000_000,
      promoPriceVnd: 10_000_000,
      kitName: 'Cốp Cơ Bản',
      kitPriceVnd: 1_500_000,
      samplePriceVnd: 500_000,
      lessonCount: 8,
      lashModelCount: 3,
      scholarshipPercent: 0,
      scholarshipVnd: 0,
      finalPriceVnd: 10_000_000,
      instructor: {
        id: 0,
        code: 'auto',
        staffId: null,
        displayName: 'Tự động phân bổ giảng viên',
        description: null,
        avatarUrl: null,
        surchargePercent: 0,
        isActive: true,
        sortOrder: 0,
      },
      instructorSurchargeVnd: 0,
    },
  ],
  addOns: [],
};

function makeAssessment(overrides: Partial<AcademyTalentAssessment> = {}): AcademyTalentAssessment {
  return {
    id: 501,
    leadId: 88,
    status: 'QUOTED',
    scores: {
      eyeScore: 0,
      handScore: 0,
      strands5Min: 0,
      errorSkin: 0,
      errorRoot: 0,
      errorStickies: 0,
      errorDirection: 0,
    },
    quote: MOCK_QUOTE,
    selectedCourseIds: [11],
    selectedSampleCourseIds: [],
    selectedKitCourseIds: [],
    selectedInstructorIdsByCourse: {},
    paymentMode: 'DEPOSIT',
    depositVnd: 1_000_000,
    payment: { status: 'UNPAID', totalPaidVnd: 0, remainingVnd: 10_000_000, payments: [] },
    notes: null,
    evaluator: { id: 1, displayName: 'Admin' },
    createdAt: '2026-12-10T08:00:00Z',
    updatedAt: '2026-12-10T08:00:00Z',
    invoice: null,
    ...overrides,
  };
}

describe('AcademyDirectEnrollmentDrawer', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(apiClient.academySales.listTalentAssessments).mockResolvedValue({ data: [], latest: null });
    vi.mocked(apiClient.academySales.previewTalentAssessmentQuote).mockResolvedValue({ data: MOCK_QUOTE });
    vi.mocked(apiClient.academySales.createTalentAssessment).mockResolvedValue({
      success: true,
      data: makeAssessment(),
      message: 'ok',
    });
    vi.mocked(apiClient.academySales.printTalentAssessmentInvoice).mockResolvedValue({
      success: true,
      data: makeAssessment({
        status: 'PRINTED',
        invoice: {
          documentNumber: 'WA-20261210-000501',
          printedAt: '2026-12-10T08:01:00Z',
          printCount: 1,
          printedBy: { id: 1, displayName: 'Admin' },
          snapshot: {
            documentNumber: 'WA-20261210-000501',
            paymentMode: 'DEPOSIT',
            depositVnd: 1_000_000,
            quote: MOCK_QUOTE,
            issuedAt: '2026-12-10T08:01:00Z',
          },
        },
      }),
      message: 'ok',
    });
    vi.mocked(apiClient.academySales.recordTalentAssessmentPayment).mockResolvedValue({
      success: true,
      data: makeAssessment({
        status: 'DEPOSIT_RECEIVED',
        payment: { status: 'DEPOSIT_RECEIVED', totalPaidVnd: 1_000_000, remainingVnd: 9_000_000, payments: [] },
        invoice: {
          documentNumber: 'WA-20261210-000501',
          printedAt: '2026-12-10T08:01:00Z',
          printCount: 1,
          printedBy: { id: 1, displayName: 'Admin' },
          snapshot: {
            documentNumber: 'WA-20261210-000501',
            paymentMode: 'DEPOSIT',
            depositVnd: 1_000_000,
            quote: MOCK_QUOTE,
            issuedAt: '2026-12-10T08:01:00Z',
          },
        },
      }),
      message: 'ok',
    });
  });

  it('Admin can issue invoice and confirm payment in one click while Khóa Bướm stays locked', async () => {
    const onSaved = vi.fn();
    render(
      <AcademyDirectEnrollmentDrawer
        open={true}
        lead={SAMPLE_LEAD}
        courses={COURSES}
        instructors={[]}
        canConfirmPayment={true}
        canApplySpecialDiscount={true}
        onClose={vi.fn()}
        onSaved={onSaved}
      />
    );

    const basicCheckbox = await screen.findByLabelText('Chọn khóa Khóa Cơ Bản Wings');
    const buomCheckbox = screen.getByLabelText(
      'Chọn khóa Khóa Bướm - Tiêu chuẩn, Thiết Kế và Quy Trình Wings'
    ) as HTMLInputElement;
    expect(buomCheckbox.disabled).toBe(true);
    expect(screen.getByText(/Giảm giá đặc biệt \(Admin\)/i)).toBeDefined();

    fireEvent.click(basicCheckbox);

    await waitFor(() => {
      expect(apiClient.academySales.previewTalentAssessmentQuote).toHaveBeenCalled();
    });

    const confirmBtn = screen.getByRole('button', { name: /Lập phiếu & Xác nhận Đã thu tiền/i });
    fireEvent.click(confirmBtn);

    await waitFor(() => {
      expect(apiClient.academySales.createTalentAssessment).toHaveBeenCalledWith(
        88,
        expect.objectContaining({ enrollmentKind: 'DIRECT', selectedCourseIds: [11] })
      );
      expect(apiClient.academySales.printTalentAssessmentInvoice).toHaveBeenCalledWith(501);
      expect(apiClient.academySales.recordTalentAssessmentPayment).toHaveBeenCalledWith(
        501,
        expect.objectContaining({ amountVnd: 1_000_000 })
      );
      expect(onSaved).toHaveBeenCalled();
    });
  });

  it('Sales hides special discount & confirm button and only issues invoice + QR slip', async () => {
    const onSaved = vi.fn();
    render(
      <AcademyDirectEnrollmentDrawer
        open={true}
        lead={SAMPLE_LEAD}
        courses={COURSES}
        instructors={[]}
        canConfirmPayment={false}
        canApplySpecialDiscount={false}
        onClose={vi.fn()}
        onSaved={onSaved}
      />
    );

    const basicCheckbox = await screen.findByLabelText('Chọn khóa Khóa Cơ Bản Wings');
    expect(screen.queryByText(/Giảm giá đặc biệt \(Admin\)/i)).toBeNull();
    expect(screen.queryByRole('button', { name: /Lập phiếu & Xác nhận Đã thu tiền/i })).toBeNull();

    fireEvent.click(basicCheckbox);

    await waitFor(() => {
      expect(apiClient.academySales.previewTalentAssessmentQuote).toHaveBeenCalled();
    });

    const qrBtn = screen.getByRole('button', { name: /Lập phiếu & Hiện QR \/ In phiếu/i });
    fireEvent.click(qrBtn);

    await waitFor(() => {
      expect(apiClient.academySales.createTalentAssessment).toHaveBeenCalledTimes(1);
      expect(apiClient.academySales.printTalentAssessmentInvoice).toHaveBeenCalledWith(501);
      expect(apiClient.academySales.recordTalentAssessmentPayment).not.toHaveBeenCalled();
      expect(onSaved).toHaveBeenCalled();
    });
  });
});
