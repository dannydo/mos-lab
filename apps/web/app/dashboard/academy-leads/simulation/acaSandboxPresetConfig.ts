'use client';

import { useCallback, useState } from 'react';
import type {
  AcademySimulationChecklistItem,
  AcademySimulationPersonaId,
  AcademySimulationPresetMode,
} from '@mos-lab/shared';

export const ACA_SIM_PRESET_MODE_SESSION_KEY = 'mos_aca_sandbox_preset_mode';

export const INITIAL_ACA_HANDOVER_CHECKLIST: AcademySimulationChecklistItem[] = [
  { id: 'scores', label: 'Điểm Tố Chất & Học bổng', note: 'Đã chấm đủ Mắt / Tay / 5 phút', checked: true },
  { id: 'invoice', label: 'Phiếu học phí & Xác nhận cọc', note: 'Có chứng từ thu cọc hợp lệ', checked: true },
  { id: 'start_date', label: 'Ngày nhập học dự kiến', note: 'Đã thống nhất lịch với học viên', checked: false },
  { id: 'kit_models', label: 'Gói Kit & Mẫu thực hành', note: 'Đủ cốp / số mẫu cam kết', checked: false },
  { id: 'instructor', label: 'Giáo viên phụ trách khóa', note: 'Đã phân công đúng khóa học', checked: true },
];

export const ACA_SANDBOX_MODE_OPTIONS: Array<{
  id: AcademySimulationPresetMode;
  shortLabel: string;
  title: string;
  description: string;
}> = [
  {
    id: 'full',
    shortLabel: 'Full SOP',
    title: 'Quy trình chuẩn SOP 3 chặng (Mặc định)',
    description:
      'Diễn tập trọn vòng từ Lead → Tố Chất & Thu cọc → Bàn giao GV → Điểm danh buổi/mẫu & 0đ nợ → Tốt nghiệp.',
  },
  {
    id: 'sales',
    shortLabel: 'Sales Tố Chất',
    title: 'Sales Tố Chất · Báo giá · Chốt cọc & Bàn giao',
    description: 'Tập trung luyện chọn Combo khóa, mức học bổng Tố Chất, tính công nợ và bàn giao cho Giáo viên.',
  },
  {
    id: 'teaching',
    shortLabel: 'Lớp GV',
    title: 'Bàn giao · Nhận lớp GV · Điểm danh & Tốt nghiệp',
    description:
      'Đóng vai Giáo viên nhận lớp, gửi phản hồi thiếu thông tin cho Sales, điểm danh buổi/mẫu và kiểm tra điều kiện Tốt nghiệp.',
  },
];

export const ACA_SIM_PERSONA_OPTIONS: Array<{
  id: AcademySimulationPersonaId;
  label: string;
  badge: string;
  description: string;
}> = [
  {
    id: 'OVERSEAS_URGENT',
    label: 'Việt kiều gấp ngày bay',
    badge: 'Lead Hẹn test',
    description: 'Khách cần tư vấn & test gấp trong 10 ngày trước khi bay về Úc.',
  },
  {
    id: 'COMBO_DEPOSIT_HANDOVER',
    label: 'Combo đóng cọc · Còn nợ',
    badge: 'Chờ GV nhận',
    description: 'Đã chấm Tố Chất, in phiếu, đóng cọc 2tr & bàn giao (còn nợ học phí).',
  },
  {
    id: 'TEACHER_FEEDBACK_CASE',
    label: 'Case GV phản hồi thiếu thông tin',
    badge: 'Phản hồi GV',
    description: 'Giáo viên báo thiếu ngày nhập học & gói mẫu để Sales bổ sung.',
  },
];

export function useAcaSandboxPresets() {
  const [simPresetMode, setSimPresetModeState] = useState<AcademySimulationPresetMode>(() => {
    if (typeof window !== 'undefined') {
      try {
        const urlMode = new URLSearchParams(window.location.search).get('simMode');
        if (urlMode === 'full' || urlMode === 'sales' || urlMode === 'teaching') return urlMode;
        const saved = window.sessionStorage.getItem(ACA_SIM_PRESET_MODE_SESSION_KEY);
        if (saved === 'full' || saved === 'sales' || saved === 'teaching') return saved;
      } catch {
        // ignore storage errors
      }
    }
    return 'full';
  });

  const [handoverChecklist, setHandoverChecklist] =
    useState<AcademySimulationChecklistItem[]>(INITIAL_ACA_HANDOVER_CHECKLIST);

  const selectSimPresetMode = useCallback((nextMode: AcademySimulationPresetMode) => {
    setSimPresetModeState(nextMode);
    if (typeof window !== 'undefined') {
      try {
        window.sessionStorage.setItem(ACA_SIM_PRESET_MODE_SESSION_KEY, nextMode);
      } catch {
        // ignore storage errors
      }
    }
  }, []);

  const toggleChecklistItem = useCallback((id: string) => {
    setHandoverChecklist((prev) => prev.map((item) => (item.id === id ? { ...item, checked: !item.checked } : item)));
  }, []);

  return {
    simPresetMode,
    selectSimPresetMode,
    handoverChecklist,
    toggleChecklistItem,
  };
}
