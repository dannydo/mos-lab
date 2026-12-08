import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { FastifyInstance } from 'fastify';
import {
  bumpSavedLocationUsageIfMatched,
  deleteSavedLocationForUser,
  listSavedLocationsForUser,
  upsertSavedLocationForUser,
} from './calendar-saved-locations.service.js';

function makeMockFastify() {
  const store = new Map<string, string>();
  const fastify = {
    prisma: {
      crm: {
        crmConfig: {
          findUnique: async ({ where }: { where: { key: string } }) => {
            const val = store.get(where.key);
            return val !== undefined ? { key: where.key, value: val } : null;
          },
          upsert: async ({
            where,
            create,
            update,
          }: {
            where: { key: string };
            create: { value: string };
            update: { value: string };
          }) => {
            const val = store.has(where.key) ? update.value : create.value;
            store.set(where.key, val);
            return { key: where.key, value: val };
          },
        },
      },
    },
  } as unknown as FastifyInstance;
  return { fastify, store };
}

describe('calendar-saved-locations.service', () => {
  it('saves, deduplicates, sorts by useCount, bumps usage on match, and deletes locations', async () => {
    const { fastify } = makeMockFastify();

    const first = await upsertSavedLocationForUser(fastify, 1, {
      label: 'Highlands Coffee Q1',
      mapUrl: 'https://maps.app.goo.gl/F43rxDoWZ6F9pZo99',
    });
    assert.equal(first.locations.length, 1);
    assert.equal(first.location.label, 'Highlands Coffee Q1');
    assert.equal(first.location.useCount, 1);

    // Pasting a raw Google Maps URL as label should promote it to mapUrl with clean label
    const second = await upsertSavedLocationForUser(fastify, 1, {
      label: 'https://maps.app.goo.gl/AnotherPlace',
    });
    assert.equal(second.locations.length, 2);
    assert.equal(second.location.label, 'Địa điểm Google Maps');
    assert.equal(second.location.mapUrl, 'https://maps.app.goo.gl/AnotherPlace');

    // Re-saving same location by Vietnamese tone-insensitive label increments useCount and sorts first
    const updated = await upsertSavedLocationForUser(fastify, 1, {
      label: 'highlands coffee q1',
    });
    assert.equal(updated.locations.length, 2);
    assert.equal(updated.locations[0].label, 'Highlands Coffee Q1');
    assert.equal(updated.locations[0].useCount, 2);

    // Scheduling an event with matched Google Maps URL bumps useCount from 2 -> 3
    await bumpSavedLocationUsageIfMatched(fastify, 1, '', 'https://maps.app.goo.gl/F43rxDoWZ6F9pZo99');
    // One-off unsaved location does not create a new saved entry
    await bumpSavedLocationUsageIfMatched(fastify, 1, 'Một quán ngẫu nhiên', null);

    const listed = await listSavedLocationsForUser(fastify, 1);
    assert.equal(listed.length, 2);
    assert.equal(listed[0].useCount, 3);

    const afterDelete = await deleteSavedLocationForUser(fastify, 1, second.location.id);
    assert.equal(afterDelete.length, 1);
    assert.equal(afterDelete[0].label, 'Highlands Coffee Q1');
  });
});
