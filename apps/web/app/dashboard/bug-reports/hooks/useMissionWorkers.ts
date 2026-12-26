import { useCallback, useEffect, useRef, useState } from 'react';
import type { MissionWorkerId, MissionWorkerState } from '@mos-lab/shared';
import { apiClient } from '../../../../lib/api-client';

export function useMissionWorkers() {
  const [workers, setWorkers] = useState<MissionWorkerState[]>([]);
  const [pending, setPending] = useState<MissionWorkerId | null>(null);
  const [error, setError] = useState('');
  const version = useRef(0);
  const saving = useRef(false);

  const refresh = useCallback(async () => {
    if (saving.current) return;
    const current = ++version.current;
    try {
      const next = await apiClient.bugReports.missionWorkers();
      if (current !== version.current) return;
      setWorkers(next);
      setError('');
    } catch {
      if (current === version.current) {
        setWorkers([]);
        setError('Chưa kết nối được bộ điều khiển Mission.');
      }
    }
  }, []);

  useEffect(() => {
    void refresh();
    const update = () => {
      if (!document.hidden) void refresh();
    };
    const interval = setInterval(update, 15000);
    document.addEventListener('visibilitychange', update);
    return () => {
      clearInterval(interval);
      document.removeEventListener('visibilitychange', update);
      version.current++;
    };
  }, [refresh]);

  const toggle = async (id: MissionWorkerId, enabled: boolean) => {
    if (saving.current) return;
    saving.current = true;
    version.current++;
    setPending(id);
    setError('');
    try {
      const next = await apiClient.bugReports.setMissionWorker(id, enabled);
      if (next.find((worker) => worker.id === id)?.enabled !== enabled) throw new Error('Unknown switch state');
      setWorkers(next);
    } catch {
      setError('Chưa xác nhận được thay đổi. Hãy tải lại trạng thái.');
    } finally {
      saving.current = false;
      setPending(null);
    }
  };
  return { workers, pending, error, toggle, refresh };
}
