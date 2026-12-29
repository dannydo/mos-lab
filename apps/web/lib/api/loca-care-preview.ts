import type { LocaCareDecision, LocaCareReport } from '@mos-lab/shared';
import { api, type ApiRequestOptions } from './base';

export async function previewLocaCareReport(
  id: number,
  decisions: LocaCareDecision[],
  options?: ApiRequestOptions
): Promise<LocaCareReport> {
  const response = await api.post<LocaCareReport>(`/loca-care/customers/${id}/report`, decisions, {
    signal: options?.signal,
  });
  return response.data;
}
