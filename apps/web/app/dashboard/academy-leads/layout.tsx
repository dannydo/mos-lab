'use client';

import './academy-leads.css';
import React from 'react';
import AcademyAccessGate from './components/AcademyAccessGate';
import { AcademySimulationProvider } from './simulation/AcademySimulationContext';
import { AcaSimulationWorkspaceBar } from './simulation/AcaSimulationWorkspaceBar';
import { AcaSimulationModeModal } from './simulation/AcaSimulationModeModal';
import { AcaSimulationHistoryDrawer } from './simulation/AcaSimulationHistoryDrawer';

export default function AcademyLeadsLayout({ children }: { children: React.ReactNode }) {
  return (
    <AcademyAccessGate>
      <AcademySimulationProvider>
        <AcaSimulationWorkspaceBar />
        {children}
        <AcaSimulationModeModal />
        <AcaSimulationHistoryDrawer />
      </AcademySimulationProvider>
    </AcademyAccessGate>
  );
}
