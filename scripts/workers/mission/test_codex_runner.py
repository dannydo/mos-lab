import unittest
from pathlib import Path
from unittest.mock import Mock

from codex_runner import Codex, SandboxMismatch, provisioning_failure


class CodexSessionTest(unittest.TestCase):
    def client(self, readonly=False, **policy):
        client = Codex(Path.cwd(), readonly=readonly)
        client.send = Mock()
        client.rpc = Mock(return_value={
            'cwd': str(client.cwd), 'approvalPolicy': 'never', 'thread': {'id': 'test'},
            'sandbox': {'type': 'readOnly' if readonly else 'workspaceWrite',
                        'networkAccess': False, 'writableRoots': [], **policy},
        })
        return client

    def test_session_override_for_start_and_resume(self):
        for readonly in (False, True):
            for existing in (None, 'test'):
                client = self.client(readonly)
                client.open('test', existing, ephemeral=True)
                method, params = client.rpc.call_args.args
                self.assertEqual(method, 'thread/resume' if existing else 'thread/start')
                self.assertEqual(params['sandbox'], 'read-only' if readonly else 'workspace-write')
                self.assertIs(params['config']['sandbox_workspace_write']['network_access'], False)

    def test_reject_unexpected_permissions_before_binding(self):
        for policy in ({'networkAccess': True}, {'writableRoots': ['/']}, {'type': 'dangerFullAccess'}):
            client = self.client(**policy)
            with self.assertRaises(SandboxMismatch) as failure:
                client.open('test')
            self.assertIsNone(client.thread)
            self.assertEqual(provisioning_failure(failure.exception), 'CODEX_SANDBOX_MISMATCH')
        self.assertEqual(provisioning_failure(TimeoutError()), 'CODEX_START_TIMEOUT')
        self.assertEqual(provisioning_failure(RuntimeError()), 'CODEX_APP_SERVER_UNAVAILABLE')
