"""Offline regression tests. No bridge, credentials, or running worker required."""
from copy import deepcopy
import hashlib
import importlib
import json
from pathlib import Path
import shlex
import subprocess
import sys
import tempfile
import time
import unittest
from unittest.mock import Mock, patch

from codex_runner import Codex
from mission_qa import Diagnostic, resume_draft, review_patch, run_checked, verified_tests


def result(command):
    return dict(summary='Đã sửa', risksAndRollback='Khôi phục bản nháp',
                tests=[dict(command=command, status='PASSED')])


def event(command, code=0):
    return dict(type='commandExecution', command=command, status='completed', exitCode=code)


class MissionTests(unittest.TestCase):
    def test_review_patch_across_git_abbreviations(self):
        with tempfile.TemporaryDirectory() as path:
            def git(*args):
                return subprocess.check_output(['git', '-c', 'user.name=Test', '-c',
                                                'user.email=test@example.invalid', *args], cwd=path, timeout=10)

            git('init', '-q')
            sample = Path(path) / 'sample.txt'
            sample.write_text('before\n')
            git('add', 'sample.txt')
            git('commit', '-qm', 'base')
            sample.write_text('after\n')
            git('config', 'core.abbrev', '8')
            legacy = git('diff', '--binary', '--no-ext-diff', '--no-renames', 'HEAD')
            original = review_patch(path)
            self.assertIn(b'index ' + git('rev-parse', 'HEAD:sample.txt').strip() + b'..', original)
            digest = hashlib.sha256(original.strip()).hexdigest()
            old_digest = hashlib.sha256(legacy.strip()).hexdigest()
            git('config', 'core.abbrev', '9')
            self.assertEqual(review_patch(path), original)
            self.assertEqual(review_patch(path, old_digest), legacy)
            git('add', 'sample.txt')
            self.assertEqual(review_patch(path, digest, staged=True), original)
            sample.write_text('other\n')
            self.assertIsNone(review_patch(path, digest))
            self.assertIsNone(review_patch(path, old_digest))
            git('add', 'sample.txt')
            self.assertIsNone(review_patch(path, digest, staged=True))

    def test_quoted_script_and_failed_replay(self):
        script = """node -e "console.log('abc')" """
        argv = ['/bin/bash', '-lc', script]
        for cmd in (argv, shlex.join(argv), script):
            self.assertIsNone(verified_tests(result(script), [event(cmd)], ['file'], True))
        for events in ([event('echo ' + script)], [event(script), event(script, 1)], [event(script, None)],
                       [event(script, False)], [dict(event(script), status='declined')], []):
            self.assertIsNotNone(verified_tests(result(script), events, ['file'], True))

    def test_turn_isolation(self):
        client = Codex('.')
        client.thread, client.turn_id = 'thread', 'turn'
        for thread, turn in [('other', 'turn'), ('thread', 'previous'), ('thread', 'turn')]:
            params = dict(threadId=thread, turnId=turn, item=event('pnpm test'))
            client.events.put(dict(method='item/completed', params=params))
            client.receive(time.monotonic() + 1)
        self.assertEqual(client.commands, [event('pnpm test')])

    def test_compiler_diagnostic(self):
        diag = Diagnostic('/work')
        diag.observe('@mos-lab/web:lint: /work/apps/web/billing.ts')
        diag.observe('@mos-lab/web:lint:   396:6  error  Existing memoization could not be preserved')
        self.assertEqual(diag.failure, ('LINT_FAILED', 'apps/web/billing.ts:396:6 · Existing memoization could not be preserved'))
        diag = Diagnostic('/work')
        diag.observe('src/secret.ts(1,2): error TS1000: token=abc')
        self.assertIsNone(diag.failure)
        diag.observe('src/file.ts(10,3): error TS2322: Type mismatch')
        self.assertEqual(diag.failure, ('TYPECHECK_FAILED', 'src/file.ts(10,3) · TS2322 · Type mismatch'))

    def test_streamed_diagnostics(self):
        diag = Diagnostic('.')
        cmd = [sys.executable, '-c', "import sys; print('listen EPERM',file=sys.stderr);sys.exit(1)"]
        self.assertEqual(run_checked(cmd, '.', 5, lambda: None, diag), 1)
        self.assertEqual(diag.failure[0], 'INFRA_EPERM')

    def test_draft_scope_and_integrity(self):
        with tempfile.TemporaryDirectory(dir='.') as directory:
            root = Path(directory).resolve()
            prior_id = 'a' * 36
            old = root / ('ide-' + prior_id)
            old.mkdir()
            receipt = dict(result=result('test'), patchHash='mismatch')
            prior = dict(jobId=prior_id, ticketKey='MOS-BUG-1', reportId=1, sourceVersion='s',
                         planVersion='p', stage='failed', receipt=receipt)
            state = root / ('job-' + prior_id + '.json')
            state.write_text(json.dumps(prior))
            job = dict(prior, jobId='b' * 36, retryOfJobId=prior_id)
            with patch('mission_qa.subprocess.check_output', side_effect=[b'', b'patch']) as git, \
                    patch('mission_qa.subprocess.run') as apply:
                resume_draft(dict(job, planVersion='new'), root, root, root)
                git.assert_not_called()
                resume_draft(job, root, root, root)
                apply.assert_not_called()

    def load_worker(self):
        config = 'MOS_AG_PROVISIONER_REPOSITORY=.\nMOS_AG_PROVISIONER_API_URL=https://api.lab.masteros.app/api'
        with patch.dict(sys.modules, control=Mock(HOST='ZORIN')), \
                patch.object(Path, 'stat', return_value=Mock(st_mode=0o600)), \
                patch.object(Path, 'is_symlink', return_value=False), \
                patch.object(Path, 'read_text', return_value=config):
            return importlib.import_module('mission')

    def test_same_approved_context_with_or_without_ticket_access(self):
        worker = self.load_worker()
        report = dict(key='MOS-BUG-1', comments=[dict(body='old v1:approved')])
        handoff = dict(missionContext=dict(approvedPlan='Current', nextAction='IMPLEMENT_AND_TEST'),
                       sourceVersion='s', planVersion='v1:approved', receiptNonce='private')
        mac = worker.context(dict(key=report['key']), handoff)
        self.assertEqual(mac, worker.context(report, handoff))
        self.assertNotIn('private', mac)
        self.assertNotIn('old', mac)
        self.assertEqual(json.loads(mac)['missionContext']['approvedPlan'], 'Current')
        stale = dict(handoff, phase='IDE_HANDOFF_READY', jobId='new', reportId=1)
        with patch.object(worker, 'api', return_value=stale):
            with self.assertRaisesRegex(RuntimeError, 'Stale handoff'):
                worker.handoff(dict(stale, thread='thread', jobId='old'))

    def test_lookup_uses_the_ticket_checkout_before_resume_and_reuses_it_on_retry(self):
        worker = self.load_worker()
        job = dict(ticketKey='MOS-BUG-1', title='Ticket', reportId=1, jobId='id', base='abc')
        mission = dict(approvedPlan='Test plan', nextAction='IMPLEMENT_AND_TEST', intent=dict(title='Title'))
        data = dict(missionContext=mission, sourceVersion='s', planVersion='p')
        with tempfile.TemporaryDirectory() as folder, patch.object(worker, 'NODE', 'MAC'), \
                patch.object(worker, 'handoff', return_value=data), patch.object(worker, 'prepare'), \
                patch.object(worker, 'save'), patch.object(worker, 'resume_draft', return_value=''), \
                patch.object(worker, 'run', return_value=''), patch.object(worker, 'code_and_verify') as verify, \
                patch.object(worker.subprocess, 'run', return_value=Mock(stdout='{"head":"abc","key":"ticket"}')) as lookup:
            path = Path(folder)
            source = path / 'scripts/mission-sources.ts'
            source.parent.mkdir()
            source.touch()
            worker.implement(Mock(), path, job)
            worker.implement(Mock(), path, job)
            lookup.assert_called_once()
            self.assertEqual(lookup.call_args.args[0][-1], str(source))
            self.assertIn('"key":"ticket"', verify.call_args.args[-1])
            mission['approvedPlan'] = None
            with self.assertRaisesRegex(RuntimeError, 'Missing current approved plan'):
                worker.implement(Mock(), path, job)

    def test_only_enabled_mac_schedules_one_review_transfer(self):
        worker = self.load_worker()
        pool = Mock()
        pool.submit.return_value.done.return_value = False
        active = {}
        with tempfile.TemporaryDirectory() as folder, patch.object(worker, 'STATE', Path(folder)), \
                patch.object(worker, 'api', return_value=None), patch.object(worker.control, 'enabled', return_value=True):
            worker.schedule(pool, active, [], True)
            pool.submit.assert_not_called()
            with patch.object(worker, 'NODE', 'MAC'):
                worker.schedule(pool, active, [], False)
                pool.submit.assert_not_called()
                worker.schedule(pool, active, [], True)
                worker.schedule(pool, active, [], True)
                pool.submit.assert_called_once_with(worker.sync_reviews, worker.REPO, worker.api, worker.log_failure)

    def test_independent_recheck_is_bounded_and_keeps_approved_criteria(self):
        worker = self.load_worker()
        mission = dict(acceptance=dict(criteria=['Booking', 'Done', 'Tip']))
        for failures, expected in [(['Tip', None], True), (['Booking', 'Tip', 'Done'], False)]:
            job = dict(jobId='305', ticketKey='MOS-FEAT-305')
            client = Mock(commands=[event('pnpm test')])
            client.run.side_effect = [deepcopy(result('pnpm test')) for _ in failures]
            with patch.object(worker, 'handoff'), patch.object(worker, 'save'), \
                    patch.object(worker, 'artifacts', return_value=dict(changedFiles=['file.ts'], patchHash='abc')), \
                    patch.object(worker, 'worker_tests', return_value=[]), \
                    patch.object(worker, 'independent_review', side_effect=failures) as review:
                worker.code_and_verify(client, Path('.'), job, 'start', mission=mission)
                self.assertEqual(review.call_count, len(failures))
                self.assertEqual(job['ok'], expected)
                self.assertIn('Booking', client.run.call_args.args[0])
                self.assertLessEqual(len(job['repairHistory']), 2)

    def test_repair_bound_and_fresh_gates(self):
        worker = self.load_worker()
        for causes, expected in [(['LINT_FAILED', None], True), (['INFRA_EPERM'], False),
                                 (['TEST_FAILED'] * 2, False), (['LINT_FAILED', 'TYPECHECK_FAILED', 'TEST_FAILED'], False)]:
            job = dict(jobId='123', ticketKey='MOS-BUG-1')
            client = Mock(commands=[event('pnpm test')])
            client.run.side_effect = [deepcopy(result('pnpm test')) for _ in causes]
            gates = [[dict(command='pnpm verify:quick', status='FAILED' if code else 'PASSED',
                           failureCode=code, failureSummary='file.ts:3:1')] for code in causes]
            with patch.object(worker, 'handoff'), patch.object(worker, 'save'), \
                    patch.object(worker, 'artifacts', return_value=dict(changedFiles=['file.ts'], patchHash='abc')), \
                    patch.object(worker, 'worker_tests', side_effect=gates) as qa:
                worker.code_and_verify(client, Path('.'), job, 'start')
                self.assertEqual(qa.call_count, len(causes))
                self.assertEqual(job['ok'], expected)
                self.assertEqual(job['stage'], 'submit')
                if len(causes) > 1:
                    self.assertIn('file.ts:3:1', client.run.call_args.args[0])
                if expected:
                    self.assertTrue(all(t['status'] == 'PASSED' for t in job['receipt']['result']['tests']))


if __name__ == '__main__':
    unittest.main()
