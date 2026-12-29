import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { shampooFixture } from './__tests__/shampoo-fixture.js';
import { emptyCare } from '../services/dark-shampoo.service.js';

const url = '/api/customers/501/dark-shampoo';
const metrics = '/api/customers/dark-shampoo/metrics';
const dashboard = '/api/customers/dark-shampoo/sessions';
const booking = {
  branch: 'QA',
  technician: 'CV',
  minutes: 30,
  scheduledAt: '2027-06-10T09:00:00+07:00',
  requestId: randomUUID(),
};
const photo = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAgAAAQABAAD/2Q==';
const care = {
  ...emptyCare,
  scalp: 'Khô',
  hair: 'Mảnh',
  beforePhoto: photo,
  afterPhoto: photo,
  materials: 'Dầu gội 5 ml',
  revenue: 200000,
  materialCost: 12000,
  technicianCost: 50000,
  feedback: 'Tốt',
  rating: 5,
};

test('shampoo booking, ordered SOP, CRM history, isolation and completed metrics', async (t) => {
  const app = await shampooFixture();
  t.after(() => app.close());
  for (const minutes of [30, 60, 90]) {
    const payload = { ...booking, minutes, requestId: randomUUID() };
    const created = await app.inject({ url, method: 'POST', payload });
    assert.equal(created.statusCode, 200, created.body);
    const { id, steps } = created.json();
    assert.equal(steps.length, minutes / 30 + 2);
    assert.equal((await app.inject({ url, method: 'POST', payload })).json().id, id);
    const detail = url + '/' + id;
    const patch = (version: number, action: string, values: typeof emptyCare = care) =>
      app.inject({ url: detail, method: 'PATCH', payload: { version, action, care: values } });
    assert.equal((await patch(1, 'NEXT')).statusCode, 400);
    assert.equal((await patch(1, 'CHECK_IN')).statusCode, 200);
    assert.equal((await patch(1, 'SAVE')).statusCode, 409);
    assert.equal((await patch(2, 'NEXT', { ...care, hair: ' ' })).statusCode, 400);
    assert.equal((await patch(2, 'SAVE', { ...care, beforePhoto: 'bad' })).statusCode, 400);
    assert.equal((await patch(2, 'COMPLETE')).statusCode, 400);
    let version = 2;
    for (let index = 0; index <= steps.length; index++) {
      const result = await patch(version++, 'NEXT');
      assert.equal(result.statusCode, 200, result.body);
      if (index < steps.length) assert.ok(result.json().steps[index].startedAt);
    }
    assert.equal((await patch(version++, 'COMPLETE')).json().status, 'COMPLETED');
    assert.equal((await patch(version, 'SAVE', { ...care, revenue: 0, followUp: 'Hẹn lại' })).statusCode, 200);
    const saved = (await app.inject(detail)).json();
    assert.equal(saved.revenue, 200000);
    assert.equal(saved.followUp, 'Hẹn lại');
    assert.equal(saved.hair, care.hair);
    assert.equal(saved.beforePhoto, photo);
    assert.equal(saved.afterPhoto, photo);
    assert.equal(saved.materials, care.materials);
    assert.ok(saved.steps.every((step: { finishedAt: string }) => step.finishedAt));
    assert.equal((await app.inject(detail.replace('501', '502'))).statusCode, 404);
  }
  assert.equal((await app.inject(url)).json().length, 3);
  const rows = (await app.inject(dashboard)).json();
  assert.equal(rows.length, 3);
  assert.deepEqual(rows.find((row: { minutes: number }) => row.minutes === 30), {
    id: 1,
    customerId: 501,
    customerName: 'Khách QA',
    customerPhone: '0900000501',
    minutes: 30,
    branch: 'QA',
    technician: 'CV',
    scheduledAt: '2027-06-10T02:00:00.000Z',
    status: 'COMPLETED',
    revenue: 200000,
    rating: 5,
    hasFollowUp: true,
  });
  const cancelled = await app.inject({ url, method: 'POST', payload: booking });
  const cancelUrl = url + '/' + cancelled.json().id;
  const change = (version: number, action: string) =>
    app.inject({
      url: cancelUrl,
      method: 'PATCH',
      payload: { action, version, care: { ...care, rating: null } },
    });
  assert.equal((await change(1, 'CHECK_IN')).statusCode, 200);
  assert.equal((await change(2, 'NEXT')).statusCode, 200);
  const stopped = (await change(3, 'CANCEL')).json();
  assert.ok(stopped.steps[0].finishedAt);
  assert.equal((await change(4, 'NEXT')).statusCode, 400);
  await app.inject({ url, method: 'POST', payload: { ...booking, requestId: randomUUID() } });
  assert.deepEqual(
    (await app.inject(metrics)).json(),
    [30, 60, 90].map((minutes) => ({
      minutes,
      completed: 1,
      revenue: 200000,
      totalDirectCost: 62000,
      contributionMargin: 138000,
      csat: 5,
    }))
  );
});

test('shampoo rejects invalid packages and inaccessible customers', async (t) => {
  const app = await shampooFixture('super_admin');
  t.after(() => app.close());
  assert.equal((await app.inject({ url, method: 'POST', payload: { ...booking, minutes: 45 } })).statusCode, 400);
  assert.equal(
    (await app.inject({ url: url.replace('501', '502'), method: 'POST', payload: booking })).statusCode,
    404
  );
  const denied = await shampooFixture('telesales');
  t.after(() => denied.close());
  assert.deepEqual((await app.inject(dashboard)).json(), []);
  for (const path of [url, metrics, dashboard, url + '/1']) assert.equal((await denied.inject(path)).statusCode, 403);
});
