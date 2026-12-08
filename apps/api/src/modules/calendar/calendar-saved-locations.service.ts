import crypto from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import {
  isCalendarHttpUrl,
  removeVietnameseTones,
  type MosCalendarSavedLocation,
  type SaveMosCalendarLocationRequest,
} from '@mos-lab/shared';

const MAX_SAVED_LOCATIONS = 100;

function getSavedLocationsKey(staffId: number): string {
  return `cal_saved_locs_${staffId}`;
}

function normalizeLabelKey(label: string): string {
  return removeVietnameseTones(label.trim().toLowerCase()).replace(/\s+/g, ' ');
}

function sortSavedLocations(items: MosCalendarSavedLocation[]): MosCalendarSavedLocation[] {
  return [...items].sort((a, b) => {
    const countDiff = (b.useCount || 0) - (a.useCount || 0);
    if (countDiff !== 0) return countDiff;
    return new Date(b.lastUsedAt || 0).getTime() - new Date(a.lastUsedAt || 0).getTime();
  });
}

function safeParseSavedLocations(raw?: string | null): MosCalendarSavedLocation[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item): item is MosCalendarSavedLocation => Boolean(item && typeof item === 'object' && item.id))
      .map((item) => ({
        id: String(item.id),
        label: String(item.label || 'Địa điểm đã lưu').slice(0, 255),
        mapUrl: item.mapUrl ? String(item.mapUrl).slice(0, 512) : null,
        note: item.note ? String(item.note).slice(0, 255) : null,
        useCount: Number.isFinite(Number(item.useCount)) && Number(item.useCount) > 0 ? Number(item.useCount) : 1,
        lastUsedAt: item.lastUsedAt || item.createdAt || new Date().toISOString(),
        createdAt: item.createdAt || item.lastUsedAt || new Date().toISOString(),
      }));
  } catch {
    return [];
  }
}

async function readSavedLocationsRaw(fastify: FastifyInstance, staffId: number): Promise<MosCalendarSavedLocation[]> {
  const row = await fastify.prisma.crm.crmConfig.findUnique({
    where: { key: getSavedLocationsKey(staffId) },
    select: { value: true },
  });
  return sortSavedLocations(safeParseSavedLocations(row?.value));
}

async function writeSavedLocationsRaw(
  fastify: FastifyInstance,
  staffId: number,
  locations: MosCalendarSavedLocation[]
): Promise<MosCalendarSavedLocation[]> {
  const sorted = sortSavedLocations(locations).slice(0, MAX_SAVED_LOCATIONS);
  const key = getSavedLocationsKey(staffId);
  await fastify.prisma.crm.crmConfig.upsert({
    where: { key },
    create: { key, value: JSON.stringify(sorted) },
    update: { value: JSON.stringify(sorted) },
  });
  return sorted;
}

export async function listSavedLocationsForUser(
  fastify: FastifyInstance,
  staffId: number
): Promise<MosCalendarSavedLocation[]> {
  if (!Number.isFinite(staffId) || staffId <= 0) return [];
  return readSavedLocationsRaw(fastify, staffId);
}

export async function upsertSavedLocationForUser(
  fastify: FastifyInstance,
  staffId: number,
  body: SaveMosCalendarLocationRequest
): Promise<{ location: MosCalendarSavedLocation; locations: MosCalendarSavedLocation[] }> {
  let cleanLabel = String(body?.label || '').trim();
  let cleanMapUrl = String(body?.mapUrl || '').trim();
  const cleanNote = String(body?.note || '').trim() || null;

  if (isCalendarHttpUrl(cleanLabel) && !cleanMapUrl) {
    cleanMapUrl = cleanLabel;
    cleanLabel = '';
  }

  if (!cleanLabel && !cleanMapUrl) {
    throw Object.assign(new Error('Vui lòng nhập tên địa điểm hoặc link Google Maps.'), { statusCode: 400 });
  }

  if (!cleanLabel && cleanMapUrl) {
    cleanLabel = 'Địa điểm Google Maps';
  }

  const existing = await readSavedLocationsRaw(fastify, staffId);
  const nowIso = new Date().toISOString();
  const normLabel = normalizeLabelKey(cleanLabel);

  const matchIdx = existing.findIndex((item) => {
    const sameUrl = cleanMapUrl && item.mapUrl && item.mapUrl.trim() === cleanMapUrl;
    if (sameUrl) return true;
    return Boolean(normLabel) && normalizeLabelKey(item.label) === normLabel;
  });

  let saved: MosCalendarSavedLocation;
  const nextList = [...existing];
  if (matchIdx >= 0) {
    const prev = nextList[matchIdx];
    const shouldReplaceLabel =
      cleanLabel !== 'Địa điểm Google Maps' &&
      (prev.label === 'Địa điểm Google Maps' || normalizeLabelKey(prev.label) !== normLabel);
    saved = {
      ...prev,
      label: shouldReplaceLabel ? cleanLabel.slice(0, 255) : prev.label,
      mapUrl: cleanMapUrl ? cleanMapUrl.slice(0, 512) : (prev.mapUrl ?? null),
      note: cleanNote ?? prev.note ?? null,
      useCount: (prev.useCount || 0) + 1,
      lastUsedAt: nowIso,
    };
    nextList[matchIdx] = saved;
  } else {
    saved = {
      id: `loc-${crypto.randomUUID().slice(0, 8)}`,
      label: cleanLabel.slice(0, 255),
      mapUrl: cleanMapUrl ? cleanMapUrl.slice(0, 512) : null,
      note: cleanNote ? cleanNote.slice(0, 255) : null,
      useCount: 1,
      lastUsedAt: nowIso,
      createdAt: nowIso,
    };
    nextList.unshift(saved);
  }

  const persisted = await writeSavedLocationsRaw(fastify, staffId, nextList);
  return { location: saved, locations: persisted };
}

export async function deleteSavedLocationForUser(
  fastify: FastifyInstance,
  staffId: number,
  locationId: string
): Promise<MosCalendarSavedLocation[]> {
  const existing = await readSavedLocationsRaw(fastify, staffId);
  const filtered = existing.filter((item) => item.id !== locationId);
  return writeSavedLocationsRaw(fastify, staffId, filtered);
}

export async function bumpSavedLocationUsageIfMatched(
  fastify: FastifyInstance,
  staffId: number,
  locationLabel?: string | null,
  meetingUrl?: string | null
): Promise<void> {
  if (!Number.isFinite(staffId) || staffId <= 0) return;
  const cleanLabel = String(locationLabel || '').trim();
  const cleanUrl = String(meetingUrl || '').trim();
  if (!cleanLabel && !cleanUrl) return;

  const existing = await readSavedLocationsRaw(fastify, staffId);
  if (existing.length === 0) return;

  const normLabel = cleanLabel ? normalizeLabelKey(cleanLabel) : '';
  const matchIdx = existing.findIndex((item) => {
    if (cleanUrl && item.mapUrl && item.mapUrl.trim() === cleanUrl) return true;
    return Boolean(normLabel) && normalizeLabelKey(item.label) === normLabel;
  });
  if (matchIdx < 0) return;

  const nextList = [...existing];
  const prev = nextList[matchIdx];
  nextList[matchIdx] = {
    ...prev,
    useCount: (prev.useCount || 0) + 1,
    lastUsedAt: new Date().toISOString(),
  };
  await writeSavedLocationsRaw(fastify, staffId, nextList);
}
