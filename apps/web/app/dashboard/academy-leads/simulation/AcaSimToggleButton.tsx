'use client';

import React from 'react';
import { Button, Tooltip } from 'antd';
import { FlaskConical } from 'lucide-react';
import { AppIcon } from '~/components/ui';
import { useAcademySimulation } from './AcademySimulationContext';

export function AcaSimToggleButton() {
  const { isSimulationMode, toggleSimulationMode } = useAcademySimulation();

  return (
    <Tooltip
      title={
        isSimulationMode
          ? 'Đang bật Phòng Tập Luyện Mô Phỏng ACA (nhấn để tắt về dữ liệu thật)'
          : 'Bật Chế độ Mô phỏng ACA để luyện quy trình Sales · Thu học phí · Giáo viên trên Sandbox an toàn'
      }
    >
      <Button
        type={isSimulationMode ? 'primary' : 'default'}
        onClick={() => toggleSimulationMode()}
        className={
          isSimulationMode
            ? '!bg-pink-600 hover:!bg-pink-500 !border-pink-500 !text-white font-semibold'
            : 'border-pink-300 dark:border-pink-500/40 text-pink-700 dark:text-pink-300 hover:!border-pink-400 hover:!text-pink-600'
        }
        icon={<AppIcon icon={FlaskConical} className="w-3.5 h-3.5" />}
      >
        {isSimulationMode ? 'Đang Mô phỏng' : 'Mô phỏng'}
      </Button>
    </Tooltip>
  );
}
