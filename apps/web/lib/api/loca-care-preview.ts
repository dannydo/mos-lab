import type { LocaCareDecision, LocaCareReport, LocaCareStatus } from '@mos-lab/shared';
import { api, type ApiRequestOptions } from './base';

export async function getLocaCareStatuses(ids: number[], options?: ApiRequestOptions): Promise<LocaCareStatus[]> {
  const response = await api.post<LocaCareStatus[]>('/loca-care/statuses', ids, { signal: options?.signal });
  return response.data;
}

export async function getLocaCareReport(id: number, options?: ApiRequestOptions): Promise<LocaCareReport> {
  const response = await api.get<LocaCareReport>(`/loca-care/customers/${id}/report`, { signal: options?.signal });
  return response.data;
}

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
