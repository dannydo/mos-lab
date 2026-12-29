"""Exercise Mac review intake with real Git objects and an offline SSH transport."""
import hashlib
from pathlib import Path
import tempfile
import unittest
from unittest.mock import Mock, patch
from uuid import uuid4

from mission_qa import review_patch
from mission_transfer import git, receive_review, sync_reviews


class TransferTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.repo = Path(temp.name).resolve()
        git(self.repo, 'init', '-q')
        (self.repo / 'one.txt').write_text('before\n')
        git(self.repo, 'add', 'one.txt')
        git(self.repo, '-c', 'user.name=Test', '-c', 'user.email=test@example.invalid', 'commit', '-qm', 'base')
        (self.repo / 'one.txt').write_text('after\n')
        (self.repo / 'ảnh.bin').write_bytes(b'\x00\x01\xff')
        git(self.repo, 'add', '-N', 'ảnh.bin')
        self.patch = review_patch(self.repo)
        self.review = dict(reportId=37, jobId=str(uuid4()), sourceVersion='v1:source', planVersion='v1:plan',
                           baseCommit=git(self.repo, 'rev-parse', 'HEAD').decode().strip(),
                           patchHash=hashlib.sha256(self.patch.strip()).hexdigest(),
                           changedFiles=['one.txt', 'ảnh.bin'])
        self.target = self.repo / 'output' / ('mission-review-37-' + self.review['jobId'])

    def test_transfer_once_and_preserve_local_edits(self):
        api = Mock(return_value=[self.review])
        error = Mock()
        with patch('mission_transfer.download', return_value=self.patch) as download:
            sync_reviews(self.repo, api, error)
            self.assertEqual(review_patch(self.target, staged=True), self.patch)
            self.assertEqual((self.target / 'ảnh.bin').read_bytes(), b'\x00\x01\xff')
            (self.target / 'one.txt').write_text('reviewer edits')
            sync_reviews(self.repo, api, error)
            download.assert_called_once()
        error.assert_not_called()
        self.assertEqual((self.target / 'one.txt').read_text(), 'reviewer edits')
        self.assertEqual((self.repo / 'one.txt').read_text(), 'after\n')

    def test_pre_full_index_receipt_on_a_different_mac_abbreviation(self):
        legacy = git(self.repo, '-c', 'core.quotePath=false', 'diff', '--binary', '--no-ext-diff',
                     '--no-renames', '--abbrev=8', 'HEAD')
        self.assertNotEqual(legacy, self.patch)
        review = dict(self.review, patchHash=hashlib.sha256(legacy.strip()).hexdigest())
        with patch('mission_transfer.download', return_value=legacy):
            receive_review(self.repo, review, Mock(return_value=[review]))
        self.assertEqual(review_patch(self.target), self.patch)

    def test_stale_candidate_and_file_mismatch_leave_no_partial_checkout(self):
        with patch('mission_transfer.download', return_value=self.patch):
            with self.assertRaisesRegex(RuntimeError, 'changed during transfer'):
                receive_review(self.repo, self.review, Mock(return_value=[dict(self.review, planVersion='other')]))
            with self.assertRaisesRegex(RuntimeError, 'checkout differs'):
                receive_review(self.repo, dict(self.review, changedFiles=['one.txt']), Mock())
        self.assertEqual(list((self.repo / 'output').iterdir()), [])

    def test_reject_invalid_identity_before_ssh_and_changed_contents_before_apply(self):
        with patch('mission_transfer.subprocess.run') as run:
            for field in ('jobId', 'baseCommit', 'patchHash', 'reportId'):
                with self.assertRaisesRegex(RuntimeError, 'Invalid Mission review'):
                    receive_review(self.repo, dict(self.review, **{field: '../other'}), Mock())
            run.assert_not_called()
            run.return_value.stdout = self.patch.replace(b'+after', b'+other')
            with self.assertRaisesRegex(RuntimeError, 'Zorin patch differs'):
                receive_review(self.repo, self.review, Mock())
            self.assertEqual(run.call_count, 2)
        self.assertFalse(self.target.exists())
