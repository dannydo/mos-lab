'use client';

import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { message } from 'antd';
import type {
  AcademySimulationAttemptSummary,
  AcademySimulationChecklistItem,
  AcademySimulationContextResponse,
  AcademySimulationFastForwardTarget,
  AcademySimulationPersonaId,
  AcademySimulationPresetMode,
  AcademySimulationRolePlay,
  AcademyTalentInstructor,
  ExecuteAcademySimulationActionRequest,
} from '@mos-lab/shared';
import { apiClient } from '~/lib/api-client';
import {
  ACA_SIM_CHANGED_EVENT,
  getAcademySimTransportState,
  notifyAcademySimDataChanged,
  setAcademySimTransportState,
} from '~/lib/academy-simulation-transport';
import { useAcaSandboxPresets } from './acaSandboxPresetConfig';

export interface ActiveSimEntity {
  leadId: number;
  studentId?: number | null;
  name: string;
  attemptCount?: number;
  fastForwardUnlocked?: boolean;
}

export interface AcademySimulationContextValue {
  isSimulationMode: boolean;
  isBusy: boolean;
  simContext: AcademySimulationContextResponse | null;
  instructors: AcademyTalentInstructor[];
  targetStaffId: number | null;
  rolePlay: AcademySimulationRolePlay;
  rolePlayInstructorId: number | null;
  isReadOnlyMentorView: boolean;
  activeEntity: ActiveSimEntity | null;
  attempts: AcademySimulationAttemptSummary[];
  attemptsLoading: boolean;
  isHistoryOpen: boolean;
  isModeModalOpen: boolean;
  simPresetMode: AcademySimulationPresetMode;
  handoverChecklist: AcademySimulationChecklistItem[];
  setActiveEntity: (entity: ActiveSimEntity | null) => void;
  setIsHistoryOpen: (open: boolean) => void;
  setIsModeModalOpen: (open: boolean) => void;
  toggleSimulationMode: (next?: boolean) => void;
  selectTargetStaff: (staffId: number | null) => void;
  selectRolePlay: (role: AcademySimulationRolePlay, instructorId?: number | null) => void;
  selectSimPresetMode: (mode: AcademySimulationPresetMode) => void;
  toggleChecklistItem: (id: string) => void;
  refreshContext: () => Promise<void>;
  loadAttemptsForLead: (leadId: number) => Promise<AcademySimulationAttemptSummary[]>;
  openHistoryForEntity: (entity?: ActiveSimEntity | null) => Promise<void>;
  seedPresetPersona: (personaId: AcademySimulationPersonaId) => Promise<void>;
  executeSimAction: (req: ExecuteAcademySimulationActionRequest) => Promise<boolean>;
  fastForwardActive: (target: AcademySimulationFastForwardTarget) => Promise<boolean>;
}

const DEFAULT_CTX: AcademySimulationContextValue = {
  isSimulationMode: false,
  isBusy: false,
  simContext: null,
  instructors: [],
  targetStaffId: null,
  rolePlay: 'AUTO',
  rolePlayInstructorId: null,
  isReadOnlyMentorView: false,
  activeEntity: null,
  attempts: [],
  attemptsLoading: false,
  isHistoryOpen: false,
  isModeModalOpen: false,
  simPresetMode: 'full',
  handoverChecklist: [],
  setActiveEntity: () => undefined,
  setIsHistoryOpen: () => undefined,
  setIsModeModalOpen: () => undefined,
  toggleSimulationMode: () => undefined,
  selectTargetStaff: () => undefined,
  selectRolePlay: () => undefined,
  selectSimPresetMode: () => undefined,
  toggleChecklistItem: () => undefined,
  refreshContext: async () => undefined,
  loadAttemptsForLead: async () => [],
  openHistoryForEntity: async () => undefined,
  seedPresetPersona: async () => undefined,
  executeSimAction: async () => false,
  fastForwardActive: async () => false,
};

const AcademySimulationContext = createContext<AcademySimulationContextValue>(DEFAULT_CTX);

export function useAcademySimulation() {
  return useContext(AcademySimulationContext);
}

const ROUTE_MAP = {
  'lead-manager': '/dashboard/academy-leads/lead-manager',
  payments: '/dashboard/academy-leads/payments',
  students: '/dashboard/academy-leads',
} as const;

export function AcademySimulationProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const [transport, setTransport] = useState(getAcademySimTransportState);
  const [simContext, setSimContext] = useState<AcademySimulationContextResponse | null>(null);
  const [instructors, setInstructors] = useState<AcademyTalentInstructor[]>([]);
  const [isBusy, setIsBusy] = useState(false);
  const [activeEntity, setActiveEntity] = useState<ActiveSimEntity | null>(null);
  const [attempts, setAttempts] = useState<AcademySimulationAttemptSummary[]>([]);
  const [attemptsLoading, setAttemptsLoading] = useState(false);
  const [isHistoryOpen, setIsHistoryOpen] = useState(false);
  const [isModeModalOpen, setIsModeModalOpen] = useState(false);
  const { simPresetMode, selectSimPresetMode, handoverChecklist, toggleChecklistItem } = useAcaSandboxPresets();

  useEffect(() => {
    const initial = getAcademySimTransportState();
    setTransport(initial);
    if (typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('sim') === '1') {
      setAcademySimTransportState({ enabled: true });
    }
    const handler = () => setTransport(getAcademySimTransportState());
    window.addEventListener(ACA_SIM_CHANGED_EVENT, handler);
    return () => window.removeEventListener(ACA_SIM_CHANGED_EVENT, handler);
  }, []);

  const refreshContext = useCallback(async () => {
    if (!transport.enabled) {
      setSimContext(null);
      return;
    }
    try {
      const [ctx, instRes] = await Promise.all([
        apiClient.academySales.simulation.getContext(),
        apiClient.academySales.listTalentInstructors(),
      ]);
      setSimContext(ctx);
      setInstructors(instRes.data || []);
    } catch {
      // keep existing context if transient
    }
  }, [transport.enabled]);

  useEffect(() => {
    void refreshContext();
  }, [refreshContext, transport.targetStaffId, transport.rolePlay, transport.rolePlayInstructorId]);

  const loadAttemptsForLead = useCallback(async (leadId: number) => {
    if (!leadId) return [];
    setAttemptsLoading(true);
    try {
      const list = await apiClient.academySales.simulation.listLeadAttempts(leadId);
      setAttempts(list);
      setActiveEntity((prev) =>
        prev && prev.leadId === leadId
          ? { ...prev, attemptCount: list.length, fastForwardUnlocked: list.length >= 1 }
          : prev
      );
      return list;
    } catch {
      setAttempts([]);
      return [];
    } finally {
      setAttemptsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (transport.enabled && activeEntity?.leadId) {
      void loadAttemptsForLead(activeEntity.leadId);
    }
  }, [transport.enabled, activeEntity?.leadId, loadAttemptsForLead]);

  const toggleSimulationMode = useCallback((next?: boolean) => {
    const current = getAcademySimTransportState();
    const nextEnabled = typeof next === 'boolean' ? next : !current.enabled;
    const updated = setAcademySimTransportState({
      enabled: nextEnabled,
      ...(nextEnabled ? {} : { targetStaffId: null, rolePlay: 'AUTO', rolePlayInstructorId: null }),
    });
    setTransport(updated);
    if (!nextEnabled) {
      setIsHistoryOpen(false);
      setIsModeModalOpen(false);
      setActiveEntity(null);
      setAttempts([]);
      message.info('Đã thoát Chế độ Mô phỏng ACA, quay về dữ liệu thực tế.');
    } else {
      message.success('Đã bật Phòng Tập Luyện Mô Phỏng ACA (Sandbox an toàn).');
    }
  }, []);

  const selectTargetStaff = useCallback((staffId: number | null) => {
    const updated = setAcademySimTransportState({ targetStaffId: staffId });
    setTransport(updated);
    setActiveEntity(null);
    setAttempts([]);
  }, []);

  const selectRolePlay = useCallback((role: AcademySimulationRolePlay, instructorId?: number | null) => {
    const updated = setAcademySimTransportState({
      rolePlay: role,
      rolePlayInstructorId: role === 'INSTRUCTOR' ? (instructorId ?? null) : null,
    });
    setTransport(updated);
  }, []);

  const openHistoryForEntity = useCallback(
    async (entity?: ActiveSimEntity | null) => {
      const target = entity ?? activeEntity;
      if (entity) setActiveEntity(entity);
      setIsHistoryOpen(true);
      if (target?.leadId) {
        await loadAttemptsForLead(target.leadId);
      }
    },
    [activeEntity, loadAttemptsForLead]
  );

  const seedPresetPersona = useCallback(
    async (personaId: AcademySimulationPersonaId) => {
      setIsBusy(true);
      try {
        const res = await apiClient.academySales.simulation.seedPreset({ personaId });
        message.success(res.message);
        setActiveEntity({
          leadId: res.leadId,
          studentId: res.studentId,
          name: 'Hồ sơ mẫu Sandbox',
          attemptCount: 0,
          fastForwardUnlocked: false,
        });
        notifyAcademySimDataChanged();
        await refreshContext();
        const targetRoute = ROUTE_MAP[res.recommendedRoute];
        if (res.studentId && res.recommendedRoute === 'students') {
          router.push(`${targetRoute}?studentId=${res.studentId}`);
        } else {
          router.push(targetRoute);
        }
      } catch (err: any) {
        message.error(err?.response?.data?.message || 'Không thể nạp hồ sơ mẫu.');
      } finally {
        setIsBusy(false);
      }
    },
    [refreshContext, router]
  );

  const executeSimAction = useCallback(
    async (req: ExecuteAcademySimulationActionRequest): Promise<boolean> => {
      setIsBusy(true);
      try {
        const res = await apiClient.academySales.simulation.executeAction({
          leadId: activeEntity?.leadId,
          studentId: activeEntity?.studentId,
          ...req,
        });
        if (res.message) message.success(res.message);
        if (res.data?.attempts) {
          setAttempts(res.data.attempts);
        }
        if (req.action === 'SIM_CLEAR_MY_SANDBOX') {
          setActiveEntity(null);
          setAttempts([]);
        } else if (res.data?.leadId) {
          setActiveEntity((prev) => ({
            leadId: res.data!.leadId!,
            studentId: res.data!.studentId ?? null,
            name: prev?.name || `Lead #${res.data!.leadId}`,
            attemptCount: res.data!.simulationAttemptCount ?? prev?.attemptCount ?? 0,
            fastForwardUnlocked: res.data!.simulationFastForwardUnlocked ?? prev?.fastForwardUnlocked ?? false,
          }));
        }
        notifyAcademySimDataChanged();
        await refreshContext();
        if (res.data?.nextRoute) {
          router.push(ROUTE_MAP[res.data.nextRoute]);
        }
        return true;
      } catch (err: any) {
        message.error(err?.response?.data?.message || 'Không thể thực hiện thao tác mô phỏng.');
        return false;
      } finally {
        setIsBusy(false);
      }
    },
    [activeEntity, refreshContext, router]
  );

  const fastForwardActive = useCallback(
    async (target: AcademySimulationFastForwardTarget) =>
      executeSimAction({ action: 'SIM_FAST_FORWARD', fastForwardTarget: target }),
    [executeSimAction]
  );

  const contextValue = useMemo<AcademySimulationContextValue>(
    () => ({
      isSimulationMode: transport.enabled,
      isBusy,
      simContext,
      instructors,
      targetStaffId: transport.targetStaffId,
      rolePlay: simContext?.effectiveRolePlay ?? transport.rolePlay,
      rolePlayInstructorId: simContext?.effectiveInstructorId ?? transport.rolePlayInstructorId,
      isReadOnlyMentorView: Boolean(simContext?.isReadOnlyMentorView),
      activeEntity,
      attempts,
      attemptsLoading,
      isHistoryOpen,
      isModeModalOpen,
      simPresetMode,
      handoverChecklist,
      setActiveEntity,
      setIsHistoryOpen,
      setIsModeModalOpen,
      toggleSimulationMode,
      selectTargetStaff,
      selectRolePlay,
      selectSimPresetMode,
      toggleChecklistItem,
      refreshContext,
      loadAttemptsForLead,
      openHistoryForEntity,
      seedPresetPersona,
      executeSimAction,
      fastForwardActive,
    }),
    [
      activeEntity,
      attempts,
      attemptsLoading,
      executeSimAction,
      fastForwardActive,
      handoverChecklist,
      instructors,
      isBusy,
      isHistoryOpen,
      isModeModalOpen,
      loadAttemptsForLead,
      openHistoryForEntity,
      refreshContext,
      seedPresetPersona,
      selectRolePlay,
      selectSimPresetMode,
      selectTargetStaff,
      simContext,
      simPresetMode,
      toggleChecklistItem,
      toggleSimulationMode,
      transport.enabled,
      transport.rolePlay,
      transport.rolePlayInstructorId,
      transport.targetStaffId,
    ]
  );

  return <AcademySimulationContext.Provider value={contextValue}>{children}</AcademySimulationContext.Provider>;
}
