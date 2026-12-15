import importlib.util
import json
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

BRIDGE_PATH = Path(__file__).with_name("mos-bridge.py")
spec = importlib.util.spec_from_file_location("mos_bridge", BRIDGE_PATH)
mos_bridge = importlib.util.module_from_spec(spec)
assert spec and spec.loader
sys.modules["mos_bridge"] = mos_bridge
spec.loader.exec_module(mos_bridge)


class MosBridgeTests(unittest.TestCase):
    def test_extract_office_peers_filters_tags_and_hostnames(self):
        ts = {
            "Peer": {
                "a": {
                    "HostName": "office-zorin-0889",
                    "Tags": ["tag:office-staff"],
                    "TailscaleIPs": ["100.126.190.80", "fd7a::1"],
                    "OS": "linux",
                    "Online": True,
                },
                "b": {
                    "HostName": "danny-b360-m-aorus-pro",
                    "Tags": [],
                    "TailscaleIPs": ["100.82.131.51"],
                    "OS": "linux",
                    "Online": True,
                },
                "c": {
                    "HostName": "office-mac-a1b2",
                    "Tags": ["tag:office-staff"],
                    "TailscaleIPs": ["100.120.1.2"],
                    "OS": "macOS",
                    "Online": False,
                },
                "d": {
                    "HostName": "rogue-pc",
                    "Tags": ["tag:office-staff"],
                    "TailscaleIPs": ["100.120.1.9"],
                    "OS": "linux",
                    "Online": True,
                },
            }
        }
        peers = mos_bridge.extract_office_peers(ts)
        self.assertEqual([p["hostname"] for p in peers], ["office-mac-a1b2", "office-zorin-0889"])
        self.assertEqual(peers[1]["tailscaleIp"], "100.126.190.80")
        self.assertTrue(peers[1]["online"])
        self.assertFalse(peers[0]["online"])

    def test_extract_office_peers_dedupes_reinstalled_and_offline_duplicates(self):
        ts = {
            "Peer": {
                "old_0889": {
                    "HostName": "office-zorin-0889",
                    "Tags": ["tag:office-staff"],
                    "TailscaleIPs": ["100.126.190.80"],
                    "OS": "linux",
                    "Online": False,
                    "LastSeen": "2026-12-15T15:59:09Z",
                },
                "new_0889": {
                    "HostName": "office-zorin-0889-1",
                    "Tags": ["tag:office-staff"],
                    "TailscaleIPs": ["100.100.200.5"],
                    "OS": "linux",
                    "Online": True,
                    "LastSeen": "0001-01-01T00:00:00Z",
                },
                "older_3a4c": {
                    "HostName": "office-zorin-3a4c",
                    "Tags": ["tag:office-staff"],
                    "TailscaleIPs": ["100.112.191.10"],
                    "OS": "linux",
                    "Online": False,
                    "LastSeen": "2026-12-14T10:00:00Z",
                },
                "newer_3a4c": {
                    "HostName": "office-zorin-3a4c-2",
                    "Tags": ["tag:office-staff"],
                    "TailscaleIPs": ["100.112.191.18"],
                    "OS": "linux",
                    "Online": False,
                    "LastSeen": "2026-12-15T18:00:00Z",
                },
            }
        }
        peers = mos_bridge.extract_office_peers(ts)
        self.assertEqual([p["hostname"] for p in peers], ["office-zorin-0889", "office-zorin-3a4c"])
        self.assertEqual(peers[0]["tailscaleIp"], "100.100.200.5")
        self.assertTrue(peers[0]["online"])
        self.assertIsNone(peers[0]["lastSeenAt"])
        self.assertEqual(peers[1]["tailscaleIp"], "100.112.191.18")
        self.assertFalse(peers[1]["online"])
        self.assertEqual(peers[1]["lastSeenAt"], "2026-12-15T18:00:00Z")

    def test_build_staff_users_payload_injects_local_fallback_password(self):
        desired = [
            {"username": "nhanvien", "email": "", "fullName": "Nhan Vien Chung", "state": "present", "hosts": ["all"]},
            {
                "username": "phuongpb04",
                "email": "phuongpb04@gmail.com",
                "fullName": "Bích Phượng",
                "initialPassword": "0901234567",
                "state": "present",
                "hosts": ["office-zorin-0889"],
            },
            {
                "username": "exstaff",
                "email": "exstaff@gmail.com",
                "fullName": "Ex Staff",
                "initialPassword": None,
                "state": "locked",
                "hosts": ["all"],
            },
        ]
        result = mos_bridge.build_staff_users_payload(desired, {"STAFF_DEFAULT_PASSWORD": "SharedLocalPw123"})
        self.assertEqual(result[0]["phone"], "SharedLocalPw123")
        self.assertEqual(result[1]["phone"], "0901234567")
        self.assertEqual(result[1]["hosts"], ["office-zorin-0889"])
        self.assertEqual(result[2]["state"], "locked")

    def test_scrub_secrets_redacts_tokens_and_passwords(self):
        raw = "Authorization: Bearer my-secret-token tskey-auth-xyz new_password=SuperSecret99"
        cleaned = mos_bridge.scrub_secrets(raw, ["SuperSecret99"])
        self.assertNotIn("my-secret-token", cleaned)
        self.assertNotIn("tskey-auth-xyz", cleaned)
        self.assertNotIn("SuperSecret99", cleaned)

    def test_sync_desired_staff_skips_when_revision_matches(self):
        with tempfile.TemporaryDirectory() as tmp:
            base = Path(tmp)
            (base / "state").mkdir()
            (base / "state" / "last-staff-revision.txt").write_text("rev123", encoding="utf-8")
            with mock.patch.object(mos_bridge, "api_request", return_value={"revision": "rev123", "staff": []}):
                ok, msg = mos_bridge.sync_desired_staff(base, "http://localhost:4001", "tok", {}, [], force=False)
                self.assertTrue(ok)
                self.assertIn("unchanged", msg)

    def test_execute_tick_fails_fast_when_target_offline(self):
        with tempfile.TemporaryDirectory() as tmp:
            base = Path(tmp)
            (base / "state").mkdir()
            ts_proc = mock.Mock(returncode=0, stdout=json.dumps({"Self": {"TailscaleIPs": ["100.82.131.51"]}, "Peer": {}}))

            calls = []

            def fake_api(base_url, token, method, path, body=None, timeout=15):
                calls.append((method, path, body))
                if path == "/api/company-assets/bridge/desired-staff":
                    return {"revision": "r1", "staff": []}
                if path == "/api/company-assets/bridge/jobs/claim":
                    if sum(1 for c in calls if c[1] == "/api/company-assets/bridge/jobs/claim") == 1:
                        return {"job": {"id": 42, "jobType": "LOCK_SCREEN", "targetHostname": "office-zorin-0889"}}
                    return {"job": None}
                return {"success": True}

            with (
                mock.patch.object(mos_bridge.subprocess, "run", return_value=ts_proc),
                mock.patch.object(mos_bridge, "fetch_beszel_metrics", return_value={}),
                mock.patch.object(mos_bridge, "api_request", side_effect=fake_api),
            ):
                mos_bridge.execute_tick(
                    base,
                    {"MOS_API_URL": "http://localhost:4001", "FLEET_BRIDGE_TOKEN": "tok", "AGENT_NAME": "zorin-ag"},
                    dry_run=True,
                )

            completes = [c for c in calls if c[1].endswith("/complete")]
            self.assertEqual(len(completes), 1)
            self.assertEqual(completes[0][2]["status"], "FAILED")
            self.assertIn("offline", completes[0][2]["outputLog"])

    def test_parse_linux_hardware_output_filters_oem_placeholders_and_formats_specs(self):
        raw = "\n".join(
            [
                "VENDOR=INTEL",
                "PRODUCT=AIO-H110D39M",
                "BOARD_VENDOR=INTEL",
                "BOARD_NAME=AIO-H110D39M",
                "SERIAL=To be filled by O.E.M",
                "BOARD_SERIAL=MB-202410102024",
                "CPU=Intel(R) Core(TM) i5-7400 CPU @ 3.00GHz",
                "CORES=4",
                "DMI_RAM_MB=",
                "MEM_KB=16148000",
                "DISK=238.5G faspeed K7-256G-CD sata",
                "OS=Zorin OS 18.2",
                "PROVISIONED_AT=provisioned 2026-12-15T16:29:30Z",
            ]
        )
        parsed = mos_bridge.parse_linux_hardware_output(raw)
        self.assertEqual(parsed["brand"], "Intel")
        self.assertEqual(parsed["model"], "AIO-H110D39M · Intel Core i5-7400 · 16 GB RAM")
        self.assertEqual(parsed["serialNumber"], "MB-202410102024")
        self.assertEqual(parsed["osInfo"], "Zorin OS 18.2")
        self.assertEqual(parsed["provisionedAt"], "2026-12-15T16:29:30Z")
        self.assertIn("CPU: Intel Core i5-7400 (4 nhân)", parsed["specsSummary"] or "")
        self.assertIn("RAM: 16 GB", parsed["specsSummary"] or "")
        self.assertIn("Ổ cứng: 238.5G faspeed K7-256G-CD sata", parsed["specsSummary"] or "")


if __name__ == "__main__":
    unittest.main()
