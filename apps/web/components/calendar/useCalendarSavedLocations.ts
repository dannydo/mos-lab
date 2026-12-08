'use client';

import { useCallback, useEffect, useState } from 'react';
import { App } from 'antd';
import type { MosCalendarSavedLocation, SaveMosCalendarLocationRequest } from '@mos-lab/shared';
import { apiClient } from '../../lib/api-client';

export function useCalendarSavedLocations(enabled: boolean) {
  const { message } = App.useApp();
  const [savedLocations, setSavedLocations] = useState<MosCalendarSavedLocation[]>([]);

  useEffect(() => {
    if (!enabled) {
      setSavedLocations([]);
      return;
    }
    let active = true;
    apiClient.calendar
      .listSavedLocations?.()
      .then((res) => {
        if (active && res?.locations) {
          setSavedLocations(res.locations);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [enabled]);

  const saveLocation = useCallback(
    async (payload: SaveMosCalendarLocationRequest): Promise<MosCalendarSavedLocation | null> => {
      try {
        const res = await apiClient.calendar.saveLocation(payload);
        if (res?.locations) {
          setSavedLocations(res.locations);
        }
        if (res?.location) {
          message.success(`Đã lưu "${res.location.label}" vào địa điểm thường đến`);
          return res.location;
        }
        return null;
      } catch (err: unknown) {
        const errMsg =
          (err as { response?: { data?: { message?: string } }; message?: string })?.response?.data?.message ||
          'Không thể lưu địa điểm thường đến.';
        message.error(errMsg);
        return null;
      }
    },
    [message]
  );

  const deleteSavedLocation = useCallback(
    async (locationId: string) => {
      try {
        const res = await apiClient.calendar.deleteSavedLocation(locationId);
        if (res?.locations) {
          setSavedLocations(res.locations);
        } else {
          setSavedLocations((prev) => prev.filter((item) => item.id !== locationId));
        }
        message.success('Đã xóa địa điểm đã lưu');
      } catch {
        message.error('Không thể xóa địa điểm đã lưu.');
      }
    },
    [message]
  );

  return {
    savedLocations,
    saveLocation,
    deleteSavedLocation,
  };
}
