'use client';

import { apiClient } from '~/lib/api-client';

export interface OfflineAction {
  id: string;
  action: string;
  bookingId: number;
  payload: Record<string, any>;
  createdAt: string;
  retryCount: number;
}

const OFFLINE_ACTIONS_STORAGE_KEY = 'mos_ios_offline_actions';
const PROGRESS_STORAGE_PREFIX = 'mos_ios_progress_booking_';
const SIM_PROGRESS_STORAGE_PREFIX = 'mos_ios_sim_progress_booking_';
export const ACTIVE_SERVICING_BOOKING_KEY = 'mos_ios_active_servicing_id';
export const ACTIVE_SERVICING_STEP_KEY = 'mos_ios_active_servicing_step';
export const SIM_ACTIVE_SERVICING_BOOKING_KEY = 'mos_ios_sim_active_servicing_id';
export const SIM_ACTIVE_SERVICING_STEP_KEY = 'mos_ios_sim_active_servicing_step';

let simulationNamespaceEnabled = false;

export function setOfflineSyncSimulationNamespace(enabled: boolean) {
  simulationNamespaceEnabled = Boolean(enabled);
}

export function isOfflineSyncSimulationNamespace(): boolean {
  return simulationNamespaceEnabled;
}

function getActiveBookingKey(simOverride?: boolean): string {
  return (simOverride ?? simulationNamespaceEnabled) ? SIM_ACTIVE_SERVICING_BOOKING_KEY : ACTIVE_SERVICING_BOOKING_KEY;
}

function getActiveStepKey(simOverride?: boolean): string {
  return (simOverride ?? simulationNamespaceEnabled) ? SIM_ACTIVE_SERVICING_STEP_KEY : ACTIVE_SERVICING_STEP_KEY;
}

function getProgressPrefix(simOverride?: boolean): string {
  return (simOverride ?? simulationNamespaceEnabled) ? SIM_PROGRESS_STORAGE_PREFIX : PROGRESS_STORAGE_PREFIX;
}

const DB_NAME = 'mos_ios_app_db';
const DB_VERSION = 1;
const STORE_NAME = 'service_progress';

function openIndexedDb(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || !window.indexedDB) return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const request = window.indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: 'key' });
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function saveToIndexedDb(key: string, value: any): Promise<void> {
  const db = await openIndexedDb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.put({ key, value, updatedAt: Date.now() });
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function getFromIndexedDb(key: string): Promise<any> {
  const db = await openIndexedDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(key);
      req.onsuccess = () => resolve(req.result ? req.result.value : null);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

/**
 * Lấy ID ca làm đang phục vụ dở dang của CVL
 */
export function getActiveServicingBookingId(): number | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(getActiveBookingKey());
    return raw ? Number(raw) : null;
  } catch {
    return null;
  }
}

/**
 * Lấy ID ca làm đang phục vụ dở dang của CVL bất đồng bộ (IndexedDB fallback)
 */
export async function getActiveServicingBookingIdAsync(): Promise<number | null> {
  const syncId = getActiveServicingBookingId();
  if (syncId) return syncId;
  try {
    const idbId = await getFromIndexedDb(getActiveBookingKey());
    if (idbId) {
      const num = Number(idbId);
      setActiveServicingBookingId(num);
      return num;
    }
  } catch {
    // ignore
  }
  return null;
}

/**
 * Lấy bước tiến trình (step: 6..15) ca làm đang phục vụ dở dang của CVL
 */
export function getActiveServicingStep(): number | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(getActiveStepKey());
    return raw ? Number(raw) : null;
  } catch {
    return null;
  }
}

/**
 * Lấy bước tiến trình (step: 6..15) ca làm đang phục vụ dở dang của CVL bất đồng bộ (IndexedDB fallback)
 */
export async function getActiveServicingStepAsync(): Promise<number | null> {
  const syncStep = getActiveServicingStep();
  if (syncStep) return syncStep;
  try {
    const idbStep = await getFromIndexedDb(getActiveStepKey());
    if (idbStep) {
      const num = Number(idbStep);
      setActiveServicingStep(num);
      return num;
    }
  } catch {
    // ignore
  }
  return null;
}

/**
 * Lưu hoặc xóa ID ca làm đang phục vụ dở dang của CVL
 */
export function setActiveServicingBookingId(bookingId: number | null) {
  if (typeof window === 'undefined') return;
  try {
    const bkKey = getActiveBookingKey();
    const stepKey = getActiveStepKey();
    if (bookingId) {
      window.localStorage.setItem(bkKey, String(bookingId));
      void saveToIndexedDb(bkKey, bookingId);
    } else {
      window.localStorage.removeItem(bkKey);
      window.localStorage.removeItem(stepKey);
      void saveToIndexedDb(bkKey, null);
      void saveToIndexedDb(stepKey, null);
    }
  } catch (err) {
    console.warn('[OfflineSync] Failed to set active servicing booking ID:', err);
  }
}

/**
 * Lưu bước tiến trình ca làm đang phục vụ
 */
export function setActiveServicingStep(step: number | null) {
  if (typeof window === 'undefined') return;
  try {
    const stepKey = getActiveStepKey();
    if (step) {
      window.localStorage.setItem(stepKey, String(step));
      void saveToIndexedDb(stepKey, step);
    } else {
      window.localStorage.removeItem(stepKey);
      void saveToIndexedDb(stepKey, null);
    }
  } catch (err) {
    console.warn('[OfflineSync] Failed to set active servicing step:', err);
  }
}

/**
 * Lấy danh sách các action đang chờ đồng bộ từ localStorage
 */
export function getPendingActions(): OfflineAction[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(OFFLINE_ACTIONS_STORAGE_KEY);
    if (!raw) return [];
    return JSON.parse(raw);
  } catch (err) {
    console.warn('[OfflineSync] Failed to read pending actions:', err);
    return [];
  }
}

/**
 * Lưu một action vào hàng đợi offline
 */
export function enqueueOfflineAction(action: string, bookingId: number, payload: Record<string, any>): OfflineAction {
  const item: OfflineAction = {
    id: `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    action,
    bookingId,
    payload,
    createdAt: new Date().toISOString(),
    retryCount: 0,
  };

  if (typeof window === 'undefined') return item;
  // Never mix Simulation actions into the live offline queue
  if (simulationNamespaceEnabled || payload?.simulationMode || String(action || '').startsWith('SIM_')) {
    return item;
  }

  try {
    const current = getPendingActions();
    current.push(item);
    window.localStorage.setItem(OFFLINE_ACTIONS_STORAGE_KEY, JSON.stringify(current));
  } catch (err) {
    console.warn('[OfflineSync] Failed to enqueue offline action:', err);
  }

  return item;
}

/**
 * Xóa một action đã sync thành công khỏi hàng đợi
 */
export function removeOfflineAction(id: string) {
  if (typeof window === 'undefined') return;
  try {
    const current = getPendingActions();
    const updated = current.filter((item) => item.id !== id);
    window.localStorage.setItem(OFFLINE_ACTIONS_STORAGE_KEY, JSON.stringify(updated));
  } catch (err) {
    console.warn('[OfflineSync] Failed to remove offline action:', err);
  }
}

// In-memory cache to guarantee synchronous reads never lose data even if localStorage throws QuotaExceededError
const progressMemoryCache = new Map<number, any>();
const simProgressMemoryCache = new Map<number, any>();

const persistedIdsIndex = {
  live: null as Set<number> | null,
  liveLsLen: -1,
  sim: null as Set<number> | null,
  simLsLen: -1,
};

function getProgressMemoryCache(simOverride?: boolean): Map<number, any> {
  return (simOverride ?? simulationNamespaceEnabled) ? simProgressMemoryCache : progressMemoryCache;
}

function syncPersistedIdsLen(simOverride?: boolean): void {
  if (typeof window === 'undefined') return;
  const isSim = simOverride ?? simulationNamespaceEnabled;
  if (isSim) persistedIdsIndex.simLsLen = window.localStorage.length;
  else persistedIdsIndex.liveLsLen = window.localStorage.length;
}

function getPersistedBookingIdsSet(simOverride?: boolean): Set<number> {
  const isSim = simOverride ?? simulationNamespaceEnabled;
  const prefix = getProgressPrefix(isSim);
  const lsLen = window.localStorage.length;
  const existing = isSim ? persistedIdsIndex.sim : persistedIdsIndex.live;
  const existingLen = isSim ? persistedIdsIndex.simLsLen : persistedIdsIndex.liveLsLen;

  if (existing && existingLen === lsLen) {
    return existing;
  }

  const rebuilt = new Set<number>();
  for (let i = 0; i < lsLen; i++) {
    const key = window.localStorage.key(i);
    if (key && key.startsWith(prefix)) {
      const id = Number(key.slice(prefix.length));
      if (Number.isFinite(id) && id > 0) rebuilt.add(id);
    }
  }

  if (isSim) {
    persistedIdsIndex.sim = rebuilt;
    persistedIdsIndex.simLsLen = lsLen;
  } else {
    persistedIdsIndex.live = rebuilt;
    persistedIdsIndex.liveLsLen = lsLen;
  }
  return rebuilt;
}

/**
 * Lưu snapshot tiến độ ca làm vào memory, IndexedDB và localStorage phòng vệ
 */
export function saveLocalProgressSnapshot(bookingId: number, progress: any) {
  if (typeof window === 'undefined' || !bookingId) return;
  try {
    const cacheMap = getProgressMemoryCache();
    const prefix = getProgressPrefix();
    const existing = cacheMap.get(bookingId) || getLocalProgressSnapshot(bookingId) || {};
    const merged = {
      ...existing,
      ...progress,
      bookingId,
      savedAt: new Date().toISOString(),
    };

    // 1. Luôn cập nhật bộ nhớ RAM ngay tức thì
    cacheMap.set(bookingId, merged);
    getPersistedBookingIdsSet().add(Number(bookingId));

    // 2. Lưu vào IndexedDB (dung lượng gigabytes, lưu trữ an toàn ảnh base64 mà không sợ tràn quota)
    void saveToIndexedDb(`${prefix}${bookingId}`, merged);

    // 3. Lưu phòng vệ vào localStorage (có cơ chế dọn dẹp chống QuotaExceededError)
    try {
      window.localStorage.setItem(`${prefix}${bookingId}`, JSON.stringify(merged));
      syncPersistedIdsLen();
    } catch (lsErr) {
      console.warn('[OfflineSync] LocalStorage quota exceeded, pruning old keys and retrying:', lsErr);
      try {
        // Dọn dẹp snapshot của các ca làm khác khỏi localStorage để nhường chỗ
        for (let i = 0; i < window.localStorage.length; i++) {
          const k = window.localStorage.key(i);
          if (k && k.startsWith(prefix) && k !== `${prefix}${bookingId}`) {
            window.localStorage.removeItem(k);
          }
        }
        if (!simulationNamespaceEnabled) {
          window.localStorage.removeItem(OFFLINE_ACTIONS_STORAGE_KEY);
        }
        window.localStorage.setItem(`${prefix}${bookingId}`, JSON.stringify(merged));
      } catch {
        // Nếu vẫn đầy, lưu bản metadata nhẹ vào localStorage (ảnh thật đã nằm an toàn trong IndexedDB và RAM)
        try {
          const lightweight = {
            ...merged,
            beforePhotoUrl: merged.beforePhotoUrl ? '[persisted_in_idb]' : undefined,
            cleanedPhotoUrl: merged.cleanedPhotoUrl ? '[persisted_in_idb]' : undefined,
            afterPhotoUrl: merged.afterPhotoUrl ? '[persisted_in_idb]' : undefined,
            underBeforePhotoUrl: merged.underBeforePhotoUrl ? '[persisted_in_idb]' : undefined,
            underCleanedPhotoUrl: merged.underCleanedPhotoUrl ? '[persisted_in_idb]' : undefined,
            underAfterPhotoUrl: merged.underAfterPhotoUrl ? '[persisted_in_idb]' : undefined,
          };
          window.localStorage.setItem(`${prefix}${bookingId}`, JSON.stringify(lightweight));
        } catch {
          // ignore
        }
      }
    }

    // 4. Nếu có currentStep, đồng bộ vào ACTIVE_SERVICING_STEP
    if (progress.currentStep) {
      setActiveServicingStep(progress.currentStep);
    }

    // 5. Tự động neo active servicing booking ID nếu ca làm đang thực hiện
    if (progress.status !== 'DONE' && progress.currentStep && progress.currentStep >= 6) {
      setActiveServicingBookingId(bookingId);
    }
  } catch (err) {
    console.warn('[OfflineSync] Failed to save local progress snapshot:', err);
  }
}

function sanitizeProgressSnapshot<T extends Record<string, unknown>>(snap: T): T {
  const draft = snap?.consultationDraft as Record<string, unknown> | undefined;
  if (!draft || typeof draft !== 'object') return snap;
  const attrs = draft.attributes as Record<string, unknown> | undefined;
  const stripNew = (val: unknown) =>
    typeof val === 'string'
      ? val
          .replace(
            /\b(?:New\s+)+(?=(?:Classic|Volume|Flawless|Hyper(?:light)?|Ultra(?:light)?|Ivy(?:light)?|Mink|Under)\b)/gi,
            ''
          )
          .trim()
      : val;
  let changed = false;
  let nextDraft = draft;
  if (typeof draft.serviceName === 'string') {
    const cleaned = stripNew(draft.serviceName) as string;
    if (cleaned !== draft.serviceName) {
      nextDraft = { ...nextDraft, serviceName: cleaned };
      changed = true;
    }
  }
  if (attrs && typeof attrs.material === 'string') {
    let cleanedMat = stripNew(attrs.material) as string;
    if (/^Classic$/i.test(cleanedMat)) cleanedMat = 'Classic 1D';
    if (cleanedMat !== attrs.material) {
      nextDraft = { ...nextDraft, attributes: { ...attrs, material: cleanedMat } };
      changed = true;
    }
  }
  if (typeof snap.serviceName === 'string') {
    const cleanedTop = stripNew(snap.serviceName) as string;
    if (cleanedTop !== snap.serviceName) {
      return { ...snap, serviceName: cleanedTop, ...(changed ? { consultationDraft: nextDraft } : {}) };
    }
  }
  return changed ? { ...snap, consultationDraft: nextDraft } : snap;
}

/**
 * Đọc snapshot tiến độ ca làm từ RAM cache hoặc local storage
 */
export function getLocalProgressSnapshot(bookingId: number) {
  if (typeof window === 'undefined' || !bookingId) return null;
  const cacheMap = getProgressMemoryCache();
  const prefix = getProgressPrefix();
  // Ưu tiên đọc từ RAM cache trước
  const inMem = cacheMap.get(bookingId);
  if (inMem) return sanitizeProgressSnapshot(inMem);
  // Skip expensive synchronous localStorage.getItem for booking IDs with no local snapshot
  if (!getPersistedBookingIdsSet().has(Number(bookingId))) {
    return null;
  }
  try {
    const raw = window.localStorage.getItem(`${prefix}${bookingId}`);
    if (raw) {
      const parsed = sanitizeProgressSnapshot(JSON.parse(raw));
      if (parsed.beforePhotoUrl === '[persisted_in_idb]') delete parsed.beforePhotoUrl;
      if (parsed.cleanedPhotoUrl === '[persisted_in_idb]') delete parsed.cleanedPhotoUrl;
      if (parsed.afterPhotoUrl === '[persisted_in_idb]') delete parsed.afterPhotoUrl;
      if (parsed.underBeforePhotoUrl === '[persisted_in_idb]') delete parsed.underBeforePhotoUrl;
      if (parsed.underCleanedPhotoUrl === '[persisted_in_idb]') delete parsed.underCleanedPhotoUrl;
      if (parsed.underAfterPhotoUrl === '[persisted_in_idb]') delete parsed.underAfterPhotoUrl;
      cacheMap.set(bookingId, parsed);
      return parsed;
    }
  } catch (err) {
    console.warn('[OfflineSync] Failed to get local progress snapshot:', err);
  }
  return null;
}

/**
 * Đọc snapshot tiến độ ca làm bất đồng bộ (luôn load từ IndexedDB để phục hồi 100% ảnh After/Before kể cả khi localStorage bị đầy)
 */
export async function getLocalProgressSnapshotAsync(bookingId: number) {
  const cacheMap = getProgressMemoryCache();
  const prefix = getProgressPrefix();
  const memOrLs = getLocalProgressSnapshot(bookingId) || {};
  try {
    const idbSnap = await getFromIndexedDb(`${prefix}${bookingId}`);
    if (idbSnap) {
      const merged = sanitizeProgressSnapshot({
        ...memOrLs,
        ...idbSnap,
      });
      cacheMap.set(bookingId, merged);
      return merged;
    }
  } catch {
    // ignore
  }
  return Object.keys(memOrLs).length > 0 ? memOrLs : null;
}

/**
 * Xóa hoàn toàn snapshot tiến độ của một booking khi Admin hủy ca hoặc trả về Chờ đón
 */
export function clearLocalProgressSnapshot(bookingId: number) {
  if (typeof window === 'undefined' || !bookingId) return;
  try {
    const idNum = Number(bookingId);
    const cacheMap = getProgressMemoryCache();
    const prefix = getProgressPrefix();
    cacheMap.delete(idNum);
    getPersistedBookingIdsSet().delete(idNum);
    window.localStorage.removeItem(`${prefix}${idNum}`);
    syncPersistedIdsLen();
    void saveToIndexedDb(`${prefix}${idNum}`, null);
    const activeId = getActiveServicingBookingId();
    if (activeId && Number(activeId) === idNum) {
      setActiveServicingBookingId(null);
      setActiveServicingStep(null);
    }
  } catch (err) {
    console.warn('[OfflineSync] Failed to clear local progress snapshot:', err);
  }
}

/**
 * Đồng bộ toàn bộ các action đang chờ lên máy chủ qua SDK apiClient.ios
 */
export async function syncPendingActions(actorInfo?: {
  staffId?: number;
  name?: string;
  tier?: string;
}): Promise<{ syncedCount: number; remainingCount: number }> {
  if (typeof window === 'undefined') return { syncedCount: 0, remainingCount: 0 };
  if (!navigator.onLine) {
    return { syncedCount: 0, remainingCount: getPendingActions().length };
  }

  const actions = getPendingActions();
  if (actions.length === 0) return { syncedCount: 0, remainingCount: 0 };

  let syncedCount = 0;

  for (const item of actions) {
    try {
      const data = await apiClient.ios.executeBookingAction({
        bookingId: item.bookingId,
        action: item.action as any,
        actorStaffId: actorInfo?.staffId,
        actorStaffName: actorInfo?.name,
        actorStaffTier: actorInfo?.tier,
        ...item.payload,
        isOfflineSynced: true,
        offlineSyncedAt: new Date().toISOString(),
      });

      if (data?.success !== false) {
        removeOfflineAction(item.id);
        syncedCount += 1;
      } else {
        item.retryCount += 1;
      }
    } catch (err: any) {
      if (err?.response) {
        item.retryCount += 1;
      } else {
        console.warn(`[OfflineSync] Network error syncing action ${item.id}:`, err);
        break; // Mạng vẫn chưa ổn định, dừng vòng lặp
      }
    }
  }

  return { syncedCount, remainingCount: getPendingActions().length };
}
