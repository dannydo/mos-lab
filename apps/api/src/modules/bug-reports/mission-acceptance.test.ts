import { test } from 'node:test';
import assert from 'node:assert/strict';
import { analyzeMission, approveBrief } from '../chat/mission-bridge/mission-analysis.js';
import { approvedCriteria, checkedAcceptance } from './service/mission-acceptance.js';
import { inboxImplementationPlanVersion } from './inbox-implementation-version.js';

const source = {
  identity: ['305'],
  text: 'Anh đẹp dai, em xin 3 cục này trước này\nTeam 3 mem: Bảo Hân, Phương Giao, Ngọc Hân\nDanny: Clone 3 tabs Booking, Done, Tip của Báo Cáo BK cho đội CSKH, tạo menu link.',
  images: [{ fileName: 'tabs.png', mimeType: 'image/png' as const, sizeBytes: 3, dataBase64: 'YWJj' }],
  missing: 0,
};
const proposal = {
  outcome: 'Báo Cáo CSKH',
  audience: 'Admin theo dõi Bảo Hân, Phương Giao, Ngọc Hân',
  path: '/dashboard/cskh-report',
  criteria: ['Mở từ menu', 'Booking', 'Done', 'Tip'],
  questions: ['Ai được mở báo cáo?'],
};

test('MOS-FEAT-305 keeps the thread, image, edits and decisions bound to one plan', async (t) => {
  let request = '';
  t.mock.method(globalThis, 'fetch', async (_url: string, options: RequestInit) => {
    request = String(options.body);
    return Response.json({ candidates: [{ content: { parts: [{ text: JSON.stringify(proposal) }] } }] });
  });
  const draft = await analyzeMission(source, 'test');
  assert.match(request, /Clone 3 tabs/);
  assert.match(request, /YWJj/);
  assert.equal(draft.outcome, proposal.outcome);
  assert.throws(() => approveBrief(source, draft));
  const brief = { ...draft, answers: ['Chỉ quản trị viên'], outcome: 'Xem Báo Cáo CSKH' };
  assert.throws(() => approveBrief({ ...source, images: [] }, brief));
  assert.throws(() => approveBrief({ ...source, text: source.text + ' bổ sung' }, brief));
  assert.throws(() => approveBrief(source, { ...brief, questions: [], answers: [] }));
  assert.throws(() => approveBrief(source, { ...brief, path: '//invalid.test' }));
  assert.throws(() => approveBrief(source, { ...brief, criteria: ['Done', ' done '] }));
  const plan = approveBrief(source, brief);
  const sourceVersion = 'current';
  const planVersion = inboxImplementationPlanVersion(sourceVersion, plan);
  const job = { sourceVersion, planVersion, eventContextJson: JSON.stringify({ approvedPlan: plan }) };
  assert.equal(approvedCriteria(job)?.outcome, brief.outcome);
  assert.throws(() => approvedCriteria({ ...job, eventContextJson: null }));
  assert.throws(() => approvedCriteria(undefined, job.planVersion));
  assert.throws(() => approvedCriteria({ ...job, planVersion: 'old' }));
  const offline = await analyzeMission({ ...source, missing: 1 }, '');
  assert.ok(offline.warning);
  assert.throws(() => approveBrief(source, offline));
});

test('each criterion requires its own independent observation on the reviewed patch', () => {
  const brief = { ...proposal, sourceStamp: 'test', answers: ['Admin'] };
  const checks = brief.criteria.map((criterion) => ({
    criterion,
    passed: true,
    observed: 'Đã mở ' + criterion + ' từ báo cáo',
    probe: { steps: [criterion], visible: ['CSKH · ' + criterion] },
  }));
  const qa = { checks, patchHash: 'patch', reviewer: 'independent' };
  const verify = (data: typeof qa) => checkedAcceptance(brief, data, 'patch', 'dev');
  assert.equal(verify(qa)?.checks.length, 4);
  for (const change of [
    { reviewer: 'dev' },
    { patchHash: 'old' },
    { checks: checks.slice(1) },
    { checks: [checks[1], ...checks.slice(1)] },
    { checks: checks.map((row) => ({ ...row, passed: false })) },
    { checks: checks.map((row) => ({ ...row, observed: '' })) },
    { checks: checks.map((row) => ({ ...row, probe: { steps: [], visible: [] } })) },
  ]) {
    assert.equal(verify({ ...qa, ...change }), null);
  }
});
