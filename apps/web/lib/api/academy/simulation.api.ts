import type {
  AcademySimulationAttemptSummary,
  AcademySimulationContextResponse,
  ExecuteAcademySimulationActionRequest,
  ExecuteAcademySimulationActionResponse,
  SeedAcademySimulationPresetRequest,
  SeedAcademySimulationPresetResponse,
} from '@mos-lab/shared';
import { api, invalidateAcademySalesReadCache } from '../base';

export const academySimulationApi = {
  getContext: async (): Promise<AcademySimulationContextResponse> => {
    const response = await api.get<{ data: AcademySimulationContextResponse }>('/academy-sales/simulation/context');
    return response.data.data;
  },
  listLeadAttempts: async (leadId: number): Promise<AcademySimulationAttemptSummary[]> => {
    const response = await api.get<{ data: AcademySimulationAttemptSummary[] }>(
      `/academy-sales/simulation/leads/${leadId}/attempts`
    );
    return response.data.data;
  },
  seedPreset: async (dto: SeedAcademySimulationPresetRequest): Promise<SeedAcademySimulationPresetResponse> => {
    const response = await api.post<SeedAcademySimulationPresetResponse>('/academy-sales/simulation/seed-preset', dto);
    invalidateAcademySalesReadCache();
    return response.data;
  },
  executeAction: async (
    dto: ExecuteAcademySimulationActionRequest
  ): Promise<ExecuteAcademySimulationActionResponse> => {
    const response = await api.post<ExecuteAcademySimulationActionResponse>('/academy-sales/simulation/action', dto);
    invalidateAcademySalesReadCache();
    return response.data;
  },
};
