import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { checkAcademyGraduationEligibility } from '@mos-lab/shared';
import {
  getAcademySimCacheSuffix,
  getAcademySimTransportState,
  setAcademySimTransportState,
} from '../../../../../lib/academy-simulation-transport';
import { AcaSimToggleButton } from '../AcaSimToggleButton';
import { AcaSimulationWorkspaceBar } from '../AcaSimulationWorkspaceBar';

const mockToggle = vi.fn();
const mockSetModeOpen = vi.fn();
const mockOpenHistory = vi.fn();
const mockSelectStaff = vi.fn();
const mockSelectRolePlay = vi.fn();
const mockSeedPreset = vi.fn();
const mockExecAction = vi.fn();
const mockFastForward = vi.fn();

let mockSimEnabled = false;

vi.mock('next/navigation', () => ({
  usePathname: () => '/dashboard/academy-leads/lead-manager',
  useRouter: () => ({ push: vi.fn() }),
}));

vi.mock('../AcademySimulationContext', () => ({
  useAcademySimulation: () => ({
    isSimulationMode: mockSimEnabled,
    isBusy: false,
    simContext: {
      actorStaffId: 1,
      actorStaffName: 'Admin',
      targetStaffId: 1,
      targetStaffName: 'Admin',
      isReadOnlyMentorView: false,
      canInspectOthers: true,
      canSwitchRolePlay: true,
      lockedToInstructor: false,
      effectiveRolePlay: 'AUTO',
      effectiveInstructorId: null,
      mentees: [
        {
          staffId: 50,
          displayName: 'Sales Thảo',
          email: null,
          instructorId: null,
          roleLabel: 'TELESALES',
          activeAttemptsCount: 2,
          draftLeadsCount: 1,
        },
      ],
      draftLeadCount: 1,
      overrideCount: 0,
    },
    instructors: [
      {
        id: 7,
        code: 'co_linh',
        staffId: 207,
        displayName: 'Cô Linh',
        surchargePercent: 0,
        isActive: true,
        sortOrder: 1,
      },
    ],
    targetStaffId: null,
    rolePlay: 'AUTO',
    rolePlayInstructorId: null,
    isReadOnlyMentorView: false,
    activeEntity: {
      leadId: 900001001,
      studentId: null,
      name: 'Minh Anh Sandbox',
      attemptCount: 1,
      fastForwardUnlocked: true,
    },
    attempts: [],
    attemptsLoading: false,
    isHistoryOpen: false,
    isModeModalOpen: false,
    simPresetMode: 'full',
    handoverChecklist: [],
    setActiveEntity: vi.fn(),
    setIsHistoryOpen: vi.fn(),
    setIsModeModalOpen: mockSetModeOpen,
    toggleSimulationMode: mockToggle,
    selectTargetStaff: mockSelectStaff,
    selectRolePlay: mockSelectRolePlay,
    selectSimPresetMode: vi.fn(),
    toggleChecklistItem: vi.fn(),
    refreshContext: vi.fn(),
    loadAttemptsForLead: vi.fn(),
    openHistoryForEntity: mockOpenHistory,
    seedPresetPersona: mockSeedPreset,
    executeSimAction: mockExecAction,
    fastForwardActive: mockFastForward,
  }),
}));

describe('checkAcademyGraduationEligibility', () => {
  it('blocks when pending teacher, incomplete lessons/models, or remaining tuition debt exist', () => {
    const res = checkAcademyGraduationEligibility({
      tuitionDebtVnd: 5_000_000,
      courses: [
        {
          id: 1,
          courseName: 'Combo Chuyên Nghiệp',
          status: 'PENDING_TEACHER',
          lessonsDone: 6,
          lessonsTotal: 10,
          modelsDone: 2,
          modelsTotal: 5,
        },
      ],
    });
    expect(res.eligible).toBe(false);
    expect(res.missingLessons).toBe(4);
    expect(res.missingModels).toBe(3);
    expect(res.tuitionDebtVnd).toBe(5_000_000);
    expect(res.reasons.length).toBe(4);
  });

  it('passes when confirmed, 100% lessons & models done, and 0 debt', () => {
    const res = checkAcademyGraduationEligibility({
      tuitionDebtVnd: 0,
      courses: [
        {
          id: 1,
          courseName: 'Combo Chuyên Nghiệp',
          status: 'ACTIVE',
          lessonsDone: 10,
          lessonsTotal: 10,
          modelsDone: 5,
          modelsTotal: 5,
        },
      ],
    });
    expect(res.eligible).toBe(true);
    expect(res.reasons).toEqual([]);
  });
});

describe('ACA Simulation Transport & Workspace Bar', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.sessionStorage.clear();
    mockSimEnabled = false;
  });

  it('isolates cache suffix when simulation transport is enabled', () => {
    expect(getAcademySimCacheSuffix()).toBe('');
    setAcademySimTransportState({ enabled: true, targetStaffId: 50, rolePlay: 'INSTRUCTOR', rolePlayInstructorId: 7 });
    const state = getAcademySimTransportState();
    expect(state.enabled).toBe(true);
    expect(state.targetStaffId).toBe(50);
    expect(state.rolePlay).toBe('INSTRUCTOR');
    expect(getAcademySimCacheSuffix()).toBe('sim=1&t=50&r=INSTRUCTOR&i=7');
  });

  it('renders toggle button and triggers mode toggle on click', () => {
    render(<AcaSimToggleButton />);
    const btn = screen.getByRole('button', { name: /Mô phỏng/i });
    fireEvent.click(btn);
    expect(mockToggle).toHaveBeenCalledTimes(1);
  });

  it('renders workspace bar, active entity PA badge, and viewport border when active', () => {
    mockSimEnabled = true;
    render(<AcaSimulationWorkspaceBar />);
    expect(screen.getByTestId('aca-simulation-workspace-bar')).toBeTruthy();
    expect(screen.getByTestId('aca-simulation-screen-border')).toBeTruthy();
    expect(screen.getByText('Minh Anh Sandbox')).toBeTruthy();
    expect(screen.getByText(/PA #2/)).toBeTruthy();

    fireEvent.click(screen.getByText(/Lịch sử PA/i));
    expect(mockOpenHistory).toHaveBeenCalledTimes(1);
  });
});
