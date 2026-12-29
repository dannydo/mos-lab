import type { CallLog, CreateCallRequest } from '@mos-lab/shared';
import { safeStorage } from '../safe-storage';
import { api } from './base';

export async function saveCall(data: CreateCallRequest): Promise<CallLog> {
  const requestId = data.requestId ?? globalThis.crypto?.randomUUID?.();
  const payload = { ...data, requestId };
  const session = safeStorage.getItem('mos_token');
  // Cover a short gateway outage. A retry uses the original body and staff session.
  const delays = [750, 1800, 3500];
  for (let attempt = 0; ; attempt++) {
    try {
      const response = await api.post<CallLog>('/calls', payload);
      return response.data;
    } catch (error) {
      const { code, response } = error as { code?: string; response?: { status?: number } };
      const transient = response
        ? [502, 503, 504].includes(response.status ?? 0)
        : ['ERR_NETWORK', 'ECONNABORTED', 'ETIMEDOUT'].includes(code ?? '');
      if (!requestId || !transient || attempt >= delays.length) throw error;
      await new Promise((resolve) => setTimeout(resolve, delays[attempt]));
      if (session !== safeStorage.getItem('mos_token')) throw error;
    }
  }
}
