#!/usr/bin/env python3
"""
Zorin AG Pull-Based 2-Way Fleet Bridge (mos-bridge.py)

Runs periodically on Zorin AG (systemd timer `office-fleet-bridge.timer`, every 2 minutes).
- Phase A: Collects Tailscale peers (`office-(zorin|mac)-<4hex>`, `tag:office-staff`) and
           optional Beszel metrics, then POSTs heartbeat to mOS API.
- Phase B: Fetches `/api/company-assets/bridge/desired-staff`; when `revision` changes,
           renders an ephemeral chmod 600 staff YAML and runs `sync_staff.yml`.
- Phase C: Claims up to 3 queued jobs from `/api/company-assets/bridge/jobs/claim`,
           executes Ansible playbooks locally (SSH keys never leave Zorin AG),
           scrubs secrets from output, and reports results back to mOS API.
"""

from __future__ import annotations

import argparse
import fcntl
import json
import os
import re
import subprocess
import tempfile
import time
import urllib.error
import urllib.request
from pathlib import Path
from typing import Any

HOST_NAME_RE = re.compile(r"^(office-(zorin|mac)-[0-9a-f]{4})(?:-\d+)?$")
MAX_LOG_CHARS = 24000
MAX_JOBS_PER_TICK = 3
HW_CACHE_TTL_SECONDS = 86400
OEM_PLACEHOLDER_RE = re.compile(
    r"^(to be filled by o\.?e\.?m\.?|default string|system (manufacturer|product name|serial number|version)"
    r"|not (specified|applicable|available)|none|null|n/a|na|unknown|0+|123456789+)$",
    re.IGNORECASE,
)
BRAND_ALIASES = {
    "INTEL": "Intel",
    "GIGABYTE": "Gigabyte",
    "GIGABYTE TECHNOLOGY CO., LTD.": "Gigabyte",
    "DELL": "Dell",
    "DELL INC.": "Dell",
    "LENOVO": "Lenovo",
    "ASUS": "ASUS",
    "ASUSTEK COMPUTER INC.": "ASUS",
    "HP": "HP",
    "HEWLETT-PACKARD": "HP",
    "MSI": "MSI",
    "MICRO-STAR INTERNATIONAL CO., LTD.": "MSI",
    "ASROCK": "ASRock",
    "APPLE": "Apple",
    "APPLE INC.": "Apple",
    "ACER": "Acer",
}
STANDARD_RAM_GB = (4, 8, 12, 16, 24, 32, 48, 64, 96, 128)

JOB_PLAYBOOK_MAP = {
    "SYNC_STAFF": "playbooks/sync_staff.yml",
    "PROVISION": "playbooks/provision.yml",
    "WEEKLY_UPDATE": "playbooks/weekly_update.yml",
    "LOCK_SCREEN": "playbooks/lock_screen.yml",
    "RESET_PASSWORD": "playbooks/reset_staff_password.yml",
    "AUDIT": "playbooks/inventory_audit.yml",
}


def parse_env_file(path: Path) -> dict[str, str]:
    values: dict[str, str] = {}
    if not path.is_file():
        return values
    for raw_line in path.read_text(encoding="utf-8").splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, val = line.split("=", 1)
        val = val.strip()
        if (val.startswith('"') and val.endswith('"')) or (val.startswith("'") and val.endswith("'")):
            val = val[1:-1]
        values[key.strip()] = val
    return values


def scrub_secrets(text: str, extra_secrets: list[str] | None = None) -> str:
    cleaned = re.sub(r"Bearer\s+[A-Za-z0-9._-]+", "Bearer [REDACTED]", text, flags=re.IGNORECASE)
    cleaned = re.sub(r"tskey-[A-Za-z0-9-]+", "tskey-[REDACTED]", cleaned, flags=re.IGNORECASE)
    cleaned = re.sub(
        r"(password|initialPassword|initial_password|new_password|token|secret)\s*[:=]\s*[\"']?[^\"'\s\n,}]+[\"']?",
        r"\1=[REDACTED]",
        cleaned,
        flags=re.IGNORECASE,
    )
    for secret in extra_secrets or []:
        s = (secret or "").strip()
        if len(s) >= 6:
            cleaned = cleaned.replace(s, "[REDACTED]")
    if len(cleaned) > MAX_LOG_CHARS:
        cleaned = f"{cleaned[:MAX_LOG_CHARS]}\n... [truncated {len(cleaned) - MAX_LOG_CHARS} chars]"
    return cleaned


def _normalize_last_seen(raw: Any) -> str | None:
    """Normalize Tailscale LastSeen timestamps, dropping Go's zero-time placeholder."""
    val = str(raw or "").strip()
    if not val or val.startswith("0001-01-01"):
        return None
    return val


def extract_office_peers(tailscale_json: dict[str, Any]) -> list[dict[str, Any]]:
    by_canonical: dict[str, tuple[tuple[int, str, int], dict[str, Any]]] = {}
    for peer in (tailscale_json.get("Peer") or {}).values():
        raw_hostname = (peer.get("HostName") or "").strip()
        match = HOST_NAME_RE.match(raw_hostname)
        if not match:
            continue
        hostname = match.group(1)
        tags = peer.get("Tags") or []
        if "tag:office-staff" not in tags:
            continue
        ips = peer.get("TailscaleIPs") or []
        ipv4 = next((ip for ip in ips if "." in ip), "")
        if not ipv4:
            continue
        os_name = (peer.get("OS") or "").strip() or None
        online = bool(peer.get("Online"))
        last_seen = _normalize_last_seen(peer.get("LastSeen"))
        rank = (
            1 if online else 0,
            "9999-99-99T99:99:99Z" if (online and not last_seen) else (last_seen or ""),
            1 if raw_hostname == hostname else 0,
        )
        candidate = {
            "hostname": hostname,
            "tailscaleIp": ipv4,
            "osInfo": os_name,
            "online": online,
            "lastSeenAt": last_seen,
        }
        existing = by_canonical.get(hostname)
        if existing is None or rank > existing[0]:
            by_canonical[hostname] = (rank, candidate)

    peers = [entry[1] for entry in by_canonical.values()]
    peers.sort(key=lambda item: item["hostname"])
    return peers


def fetch_beszel_metrics(beszel_url: str) -> dict[str, dict[str, Any]]:
    url = (beszel_url or "").strip().rstrip("/")
    if not url:
        return {}
    req = urllib.request.Request(f"{url}/api/collections/systems/records?perPage=100", method="GET")
    try:
        with urllib.request.urlopen(req, timeout=3) as resp:
            data = json.loads(resp.read().decode("utf-8"))
    except Exception:
        return {}

    metrics_by_host: dict[str, dict[str, Any]] = {}
    for rec in data.get("items") or []:
        name = str(rec.get("name") or rec.get("host") or "").strip()
        info = rec.get("info") or {}
        if not name:
            continue
        metrics_by_host[name] = {
            "cpuPct": info.get("cpu"),
            "memPct": info.get("mp"),
            "diskPct": info.get("dp"),
            "beszelStatus": rec.get("status") or "unknown",
        }
    return metrics_by_host


def _clean_hw_val(val: str | None) -> str | None:
    cleaned = str(val or "").strip()
    if not cleaned or OEM_PLACEHOLDER_RE.match(cleaned):
        return None
    return cleaned


def _normalize_brand(val: str | None) -> str | None:
    cleaned = _clean_hw_val(val)
    if not cleaned:
        return None
    return BRAND_ALIASES.get(cleaned.upper(), cleaned)[:80]


def _shorten_cpu(val: str | None) -> str | None:
    cleaned = _clean_hw_val(val)
    if not cleaned:
        return None
    cleaned = re.sub(r"\((?:R|TM)\)", "", cleaned, flags=re.IGNORECASE)
    cleaned = re.sub(r"\bCPU\b", "", cleaned)
    cleaned = re.sub(r"@\s*[\d.]+\s*[GM]Hz", "", cleaned, flags=re.IGNORECASE)
    return re.sub(r"\s+", " ", cleaned).strip() or None


def _compute_ram_gb(dmi_ram_mb_raw: str | None, mem_kb_raw: str | None) -> int | None:
    try:
        dmi_mb = int(str(dmi_ram_mb_raw or "").strip())
        if dmi_mb > 0:
            return max(1, round(dmi_mb / 1024))
    except ValueError:
        pass
    try:
        mem_kb = int(str(mem_kb_raw or "").strip())
        if mem_kb > 0:
            gib = mem_kb / 1048576.0
            for std in STANDARD_RAM_GB:
                if std * 0.88 <= gib <= std * 1.05:
                    return std
            return max(1, round(gib))
    except ValueError:
        pass
    return None


def parse_linux_hardware_output(raw: str) -> dict[str, str | None]:
    """Parse KEY=VALUE output from the remote Linux hardware probe into Asset fields."""
    kv: dict[str, str] = {}
    for line in raw.splitlines():
        if "=" not in line:
            continue
        k, v = line.split("=", 1)
        kv[k.strip()] = v.strip()

    brand = _normalize_brand(kv.get("VENDOR")) or _normalize_brand(kv.get("BOARD_VENDOR"))
    product = _clean_hw_val(kv.get("PRODUCT")) or _clean_hw_val(kv.get("BOARD_NAME"))
    board_name = _clean_hw_val(kv.get("BOARD_NAME"))
    cpu = _shorten_cpu(kv.get("CPU"))
    cores = _clean_hw_val(kv.get("CORES"))
    ram_gb = _compute_ram_gb(kv.get("DMI_RAM_MB"), kv.get("MEM_KB"))
    disk = _clean_hw_val((kv.get("DISK") or "").rstrip("; "))
    serial = _clean_hw_val(kv.get("SERIAL")) or _clean_hw_val(kv.get("BOARD_SERIAL"))
    os_info = _clean_hw_val(kv.get("OS"))

    prov_raw = (kv.get("PROVISIONED_AT") or "").strip()
    provisioned_at: str | None = None
    if prov_raw.startswith("provisioned "):
        provisioned_at = prov_raw.split(" ", 1)[1].strip() or None

    model_parts = [p for p in (product, cpu, f"{ram_gb} GB RAM" if ram_gb else None) if p]
    model = " · ".join(model_parts)[:120] if model_parts else None

    specs_parts: list[str] = []
    if cpu:
        specs_parts.append(f"CPU: {cpu} ({cores} nhân)" if cores else f"CPU: {cpu}")
    if ram_gb:
        specs_parts.append(f"RAM: {ram_gb} GB")
    if disk:
        specs_parts.append(f"Ổ cứng: {disk}")
    board_desc = " ".join(p for p in (brand, board_name or product) if p)
    if board_desc:
        specs_parts.append(f"Mainboard: {board_desc}")

    return {
        "brand": brand[:80] if brand else None,
        "model": model,
        "serialNumber": serial[:100] if serial else None,
        "osInfo": os_info[:120] if os_info else None,
        "specsSummary": " · ".join(specs_parts) if specs_parts else None,
        "provisionedAt": provisioned_at,
    }


_LINUX_HW_PROBE_SCRIPT = """
VENDOR=$(cat /sys/class/dmi/id/sys_vendor 2>/dev/null || true)
PRODUCT=$(cat /sys/class/dmi/id/product_name 2>/dev/null || true)
BOARD_VENDOR=$(cat /sys/class/dmi/id/board_vendor 2>/dev/null || true)
BOARD_NAME=$(cat /sys/class/dmi/id/board_name 2>/dev/null || true)
SERIAL=$(sudo -n cat /sys/class/dmi/id/product_serial 2>/dev/null || true)
BOARD_SERIAL=$(sudo -n cat /sys/class/dmi/id/board_serial 2>/dev/null || true)
CPU=$(LC_ALL=C lscpu 2>/dev/null | awk -F: '/Model name/ {gsub(/^[ \\t]+/, "", $2); print $2; exit}')
CORES=$(nproc 2>/dev/null || true)
DMI_RAM_MB=$(sudo -n dmidecode -t 17 2>/dev/null | awk '/Size: [0-9]+ (MB|GB)/ {val=$2; if ($3=="GB") val*=1024; sum+=val} END {if (sum>0) printf "%d", sum}')
MEM_KB=$(awk '/MemTotal/ {print $2; exit}' /proc/meminfo 2>/dev/null || true)
DISK=$(LC_ALL=C lsblk -d -o SIZE,MODEL,TRAN -n 2>/dev/null | awk '$1!="0B" && $0 !~ /usb/ {gsub(/ +/, " "); sub(/^ /, ""); items[++n]=$0} END {for(i=1;i<=n && i<=3;i++) printf "%s%s", items[i], (i<n && i<3 ? "; " : "")}')
OS=$(. /etc/os-release 2>/dev/null && printf '%s' "$PRETTY_NAME" || true)
PROVISIONED_AT=$(cat /etc/office-fleet-provisioned 2>/dev/null | head -n 1 || true)
printf 'VENDOR=%s\\nPRODUCT=%s\\nBOARD_VENDOR=%s\\nBOARD_NAME=%s\\nSERIAL=%s\\nBOARD_SERIAL=%s\\nCPU=%s\\nCORES=%s\\nDMI_RAM_MB=%s\\nMEM_KB=%s\\nDISK=%s\\nOS=%s\\nPROVISIONED_AT=%s\\n' \
  "$VENDOR" "$PRODUCT" "$BOARD_VENDOR" "$BOARD_NAME" "$SERIAL" "$BOARD_SERIAL" "$CPU" "$CORES" "$DMI_RAM_MB" "$MEM_KB" "$DISK" "$OS" "$PROVISIONED_AT"
"""


def probe_linux_hardware(tailscale_ip: str, ssh_key: Path) -> dict[str, str | None] | None:
    cmd = [
        "ssh",
        "-i",
        str(ssh_key),
        "-o",
        "IdentitiesOnly=yes",
        "-o",
        "BatchMode=yes",
        "-o",
        "ConnectTimeout=4",
        "-o",
        "StrictHostKeyChecking=no",
        "-o",
        "UserKnownHostsFile=/dev/null",
        f"itadmin@{tailscale_ip}",
        "LC_ALL=C bash -s",
    ]
    try:
        proc = subprocess.run(cmd, input=_LINUX_HW_PROBE_SCRIPT, text=True, capture_output=True, timeout=12)
    except Exception:
        return None
    if proc.returncode != 0 or not proc.stdout.strip():
        return None
    parsed = parse_linux_hardware_output(proc.stdout)
    return parsed if any(parsed.values()) else None


def _is_macos_peer(peer: dict[str, Any]) -> bool:
    os_l = (peer.get("osInfo") or "").lower()
    return "macos" in os_l or "darwin" in os_l or (peer.get("hostname") or "").startswith("office-mac-")


def load_hw_cache(base_dir: Path) -> dict[str, Any]:
    cache_path = base_dir / "state" / "hw-cache.json"
    if not cache_path.is_file():
        return {}
    try:
        data = json.loads(cache_path.read_text(encoding="utf-8"))
        return data if isinstance(data, dict) else {}
    except Exception:
        return {}


def save_hw_cache(base_dir: Path, cache: dict[str, Any]) -> None:
    cache_path = base_dir / "state" / "hw-cache.json"
    cache_path.parent.mkdir(parents=True, exist_ok=True)
    tmp_path = cache_path.with_suffix(".tmp")
    tmp_path.write_text(json.dumps(cache, ensure_ascii=False, indent=2), encoding="utf-8")
    os.chmod(tmp_path, 0o600)
    os.replace(tmp_path, cache_path)


def enrich_peers_with_hardware(base_dir: Path, peers: list[dict[str, Any]], dry_run: bool = False) -> None:
    cache = load_hw_cache(base_dir)
    ssh_key = Path.home() / ".ssh" / "id_ed25519_office_fleet"
    now = time.time()
    dirty = False

    for p in peers:
        hostname = p["hostname"]
        ip = p.get("tailscaleIp")
        entry = cache.get(hostname)
        valid_cache = (
            isinstance(entry, dict)
            and entry.get("tailscaleIp") == ip
            and (now - float(entry.get("probedAt") or 0)) < HW_CACHE_TTL_SECONDS
            and isinstance(entry.get("data"), dict)
        )
        if not valid_cache and p.get("online") and not dry_run and not _is_macos_peer(p) and ssh_key.is_file():
            probed = probe_linux_hardware(str(ip), ssh_key)
            if probed:
                cache[hostname] = {"tailscaleIp": ip, "probedAt": now, "data": probed}
                entry = cache[hostname]
                dirty = True

        hw_data = (entry or {}).get("data") if isinstance(entry, dict) else None
        if isinstance(hw_data, dict):
            for field in ("brand", "model", "serialNumber", "specsSummary", "provisionedAt", "osInfo"):
                val = hw_data.get(field)
                if val:
                    p[field] = val

    if dirty:
        save_hw_cache(base_dir, cache)


def build_staff_users_payload(desired_staff: list[dict[str, Any]], secrets: dict[str, str]) -> list[dict[str, Any]]:
    staff_users: list[dict[str, Any]] = []
    shared_pw = secrets.get("STAFF_DEFAULT_PASSWORD", "")

    for item in desired_staff:
        username = (item.get("username") or "").strip()
        email = (item.get("email") or "").strip()
        state = item.get("state") or "locked"
        hosts = item.get("hosts") or ["all"]
        full_name = (item.get("fullName") or email or username).strip()

        if username == "nhanvien" and not email:
            staff_users.append(
                {
                    "username": "nhanvien",
                    "full_name": full_name or "Nhan Vien Chung",
                    "email": "",
                    "phone": shared_pw,
                    "state": "present",
                    "hosts": hosts,
                }
            )
            continue

        entry: dict[str, Any] = {
            "email": email,
            "full_name": full_name,
            "phone": item.get("initialPassword") or "",
            "state": "present" if state == "present" else "locked",
            "hosts": hosts,
        }
        if username:
            entry["username"] = username
        staff_users.append(entry)

    return staff_users


def _yaml_scalar(value: Any) -> str:
    return json.dumps(value, ensure_ascii=False)


def dump_yaml_safe(payload: dict[str, Any]) -> str:
    try:
        import yaml  # type: ignore

        return yaml.safe_dump(payload, allow_unicode=True, sort_keys=False)
    except ImportError:
        # Pure-stdlib deterministic YAML emitter when PyYAML isn't present in test python
        lines = ["---"]
        for top_key, entries in payload.items():
            lines.append(f"{top_key}:")
            if isinstance(entries, list):
                for entry in entries:
                    first = True
                    for k, v in entry.items():
                        prefix = "  - " if first else "    "
                        first = False
                        if isinstance(v, list):
                            rendered = "[" + ", ".join(_yaml_scalar(x) for x in v) + "]"
                            lines.append(f"{prefix}{k}: {rendered}")
                        else:
                            lines.append(f"{prefix}{k}: {_yaml_scalar(v)}")
            elif isinstance(entries, dict):
                for k, v in entries.items():
                    lines.append(f"  {k}: {_yaml_scalar(v)}")
        return "\n".join(lines) + "\n"


def render_inventory_yaml(peers: list[dict[str, Any]]) -> str:
    linux_hosts = [p for p in peers if p.get("online") and "mac" not in (p.get("osInfo") or "").lower()]
    mac_hosts = [p for p in peers if p.get("online") and "mac" in (p.get("osInfo") or "").lower()]

    lines = ["all:", "  children:", "    office_zorin:", "      hosts:"]
    for h in linux_hosts:
        lines.append(f"        {h['hostname']}:")
        lines.append(f"          ansible_host: {h['tailscaleIp']}")
    lines += ["    office_macos:", "      hosts:"]
    for h in mac_hosts:
        lines.append(f"        {h['hostname']}:")
        lines.append(f"          ansible_host: {h['tailscaleIp']}")
    lines += ["    office_all:", "      children:", "        office_zorin: {}", "        office_macos: {}"]
    return "\n".join(lines) + "\n"


def api_request(
    base_url: str,
    token: str,
    method: str,
    path: str,
    body: dict[str, Any] | None = None,
    timeout: int = 15,
) -> dict[str, Any]:
    url = f"{base_url.rstrip('/')}{path}"
    data = json.dumps(body).encode("utf-8") if body is not None else None
    headers = {"Authorization": f"Bearer {token}", "Accept": "application/json"}
    if data is not None:
        headers["Content-Type"] = "application/json"
    req = urllib.request.Request(url, data=data, headers=headers, method=method)
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        raw = resp.read().decode("utf-8")
        return json.loads(raw) if raw else {}


def run_ansible_playbook(
    base_dir: Path,
    secrets: dict[str, str],
    inventory_text: str,
    playbook_rel: str,
    extra_vars_dict: dict[str, Any] | None = None,
    limit_host: str | None = None,
    dry_run: bool = False,
) -> tuple[int, str]:
    ansible_dir = base_dir / "ansible"
    playbook_path = ansible_dir / playbook_rel
    if not playbook_path.is_file():
        return 1, f"Playbook not found: {playbook_path}"

    ansible_bin = base_dir / "venv" / "bin" / "ansible-playbook"
    if dry_run:
        return 0, f"[DRY-RUN] Would run {playbook_rel} (limit={limit_host or 'office_all'})"

    tmp_files: list[Path] = []
    try:
        inv_dir = ansible_dir / "inventory"
        inv_dir.mkdir(parents=True, exist_ok=True)
        inv_fd, inv_name = tempfile.mkstemp(prefix=".bridge-inv-", suffix=".yml", dir=str(inv_dir))
        os.chmod(inv_name, 0o600)
        with os.fdopen(inv_fd, "w", encoding="utf-8") as f:
            f.write(inventory_text)
        inv_path = Path(inv_name)
        tmp_files.append(inv_path)

        cmd = [str(ansible_bin), "-i", str(inv_path), str(playbook_path)]
        if limit_host:
            cmd += ["--limit", limit_host]

        group_vars = inv_dir / "group_vars" / "all" / "main.yml"
        if group_vars.is_file():
            cmd += ["-e", f"@{group_vars}"]

        mac_pub = base_dir / "keys" / "mac-ag.pub"
        zorin_pub = Path.home() / ".ssh" / "id_ed25519_office_fleet.pub"
        if mac_pub.is_file():
            cmd += ["-e", f"itadmin_ssh_pubkey_path={mac_pub}"]
        if zorin_pub.is_file():
            cmd += ["-e", f"zorin_ag_pubkey_path={zorin_pub}"]

        if extra_vars_dict is not None:
            vars_fd, vars_name = tempfile.mkstemp(prefix="bridge-vars-", suffix=".json")
            os.chmod(vars_name, 0o600)
            with os.fdopen(vars_fd, "w", encoding="utf-8") as f:
                json.dump(extra_vars_dict, f, ensure_ascii=False)
            vars_path = Path(vars_name)
            tmp_files.append(vars_path)
            cmd += ["-e", f"@{vars_path}"]

        env = os.environ.copy()
        env.update(secrets)
        env["ANSIBLE_COLLECTIONS_PATH"] = str(base_dir / "collections")
        env["ANSIBLE_HOST_KEY_CHECKING"] = "False"

        proc = subprocess.run(
            cmd,
            cwd=str(ansible_dir),
            env=env,
            text=True,
            capture_output=True,
            timeout=900,
        )
        combined = f"{proc.stdout}\n{proc.stderr}".strip()
        secret_vals = [
            secrets.get("ITADMIN_PASSWORD", ""),
            secrets.get("RUSTDESK_PASSWORD", ""),
            secrets.get("STAFF_DEFAULT_PASSWORD", ""),
        ]
        if extra_vars_dict and isinstance(extra_vars_dict.get("new_password"), str):
            secret_vals.append(extra_vars_dict["new_password"])
        return proc.returncode, scrub_secrets(combined, secret_vals)
    finally:
        for p in tmp_files:
            try:
                p.unlink(missing_ok=True)
            except OSError:
                pass


def sync_desired_staff(
    base_dir: Path,
    api_url: str,
    token: str,
    secrets: dict[str, str],
    peers: list[dict[str, Any]],
    force: bool = False,
    limit_host: str | None = None,
    dry_run: bool = False,
) -> tuple[bool, str]:
    desired = api_request(api_url, token, "GET", "/api/company-assets/bridge/desired-staff")
    revision = str(desired.get("revision") or "")
    rev_file = base_dir / "state" / "last-staff-revision.txt"
    prev_rev = rev_file.read_text(encoding="utf-8").strip() if rev_file.is_file() else ""

    if not force and revision and revision == prev_rev:
        return True, f"Staff directory unchanged (revision={revision})"

    staff_users = build_staff_users_payload(desired.get("staff") or [], secrets)
    yaml_text = dump_yaml_safe({"staff_users": staff_users})

    # Update local fallback cache (chmod 600) even when hosts are asleep
    cache_path = base_dir / "staff.from-mos.yml"
    fd = os.open(cache_path, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    with os.fdopen(fd, "w", encoding="utf-8") as f:
        f.write(yaml_text)
    os.chmod(cache_path, 0o600)

    online_peers = [p for p in peers if p.get("online")]
    if limit_host and not any(p["hostname"] == limit_host and p.get("online") for p in peers):
        return False, f"Máy {limit_host} đang offline trên Tailscale"
    if not online_peers:
        return True, f"Cached revision {revision} (0 online peers to push right now)"

    inv_text = render_inventory_yaml(online_peers)
    rc, output = run_ansible_playbook(
        base_dir,
        secrets,
        inv_text,
        "playbooks/sync_staff.yml",
        extra_vars_dict={"staff_users": staff_users},
        limit_host=limit_host,
        dry_run=dry_run,
    )
    if rc == 0 and revision and not dry_run:
        rev_file.parent.mkdir(parents=True, exist_ok=True)
        rev_file.write_text(revision, encoding="utf-8")
    return rc == 0, output


def execute_tick(base_dir: Path, bridge_env: dict[str, str], dry_run: bool = False) -> None:
    api_url = bridge_env.get("MOS_API_URL", "").strip()
    token = bridge_env.get("FLEET_BRIDGE_TOKEN", "").strip()
    agent_name = bridge_env.get("AGENT_NAME", "zorin-ag").strip() or "zorin-ag"
    beszel_url = bridge_env.get("BESZEL_URL", "").strip()
    if not api_url or not token:
        raise RuntimeError("Missing MOS_API_URL or FLEET_BRIDGE_TOKEN in bridge.env")

    secrets = parse_env_file(base_dir / "secrets.env")

    # Phase A: Tailscale + optional Beszel telemetry heartbeat
    ts_raw = subprocess.run(["tailscale", "status", "--json"], text=True, capture_output=True, timeout=15)
    ts_json = json.loads(ts_raw.stdout) if ts_raw.returncode == 0 and ts_raw.stdout.strip() else {}
    peers = extract_office_peers(ts_json)
    beszel_map = fetch_beszel_metrics(beszel_url)

    self_ip = None
    self_ips = ((ts_json.get("Self") or {}).get("TailscaleIPs") or [])
    if self_ips:
        self_ip = next((ip for ip in self_ips if "." in ip), self_ips[0])

    for p in peers:
        metrics = beszel_map.get(p["hostname"])
        if metrics:
            p["metrics"] = metrics
    enrich_peers_with_hardware(base_dir, peers, dry_run=dry_run)

    api_request(
        api_url,
        token,
        "POST",
        "/api/company-assets/bridge/heartbeat",
        body={
            "agentName": agent_name,
            "agentTailscaleIp": self_ip,
            "version": "1.0.0",
            "peers": peers,
            "meta": {"onlineCount": sum(1 for p in peers if p.get("online"))},
        },
    )

    # Phase B: Desired staff sync when revision changed
    sync_desired_staff(base_dir, api_url, token, secrets, peers, force=False, dry_run=dry_run)

    # Phase C: Claim and run up to MAX_JOBS_PER_TICK jobs
    for _ in range(MAX_JOBS_PER_TICK):
        claimed = api_request(
            api_url,
            token,
            "POST",
            "/api/company-assets/bridge/jobs/claim",
            body={"agentName": agent_name},
        )
        job = claimed.get("job")
        if not job:
            break

        job_id = job["id"]
        job_type = job["jobType"]
        target_host = job.get("targetHostname")
        payload = job.get("payload") or {}

        try:
            if job_type == "SYNC_STAFF":
                ok, output = sync_desired_staff(
                    base_dir,
                    api_url,
                    token,
                    secrets,
                    peers,
                    force=True,
                    limit_host=target_host,
                    dry_run=dry_run,
                )
            elif job_type in JOB_PLAYBOOK_MAP:
                online_peers = [p for p in peers if p.get("online")]
                if target_host and not any(p["hostname"] == target_host for p in online_peers):
                    ok, output = False, f"Máy {target_host} đang offline trên Tailscale, không thể thực thi lệnh {job_type}."
                elif not online_peers:
                    ok, output = False, "Hiện không có máy văn phòng nào đang online trên Tailscale."
                else:
                    extra_vars: dict[str, Any] = {}
                    if job_type == "WEEKLY_UPDATE":
                        extra_vars["weekly_poweroff_idle"] = bool(payload.get("poweroffIdle", False))
                    elif job_type == "RESET_PASSWORD":
                        extra_vars["staff_user"] = payload.get("staffUser") or secrets.get("STAFF_USER", "nhanvien")
                        extra_vars["new_password"] = payload.get("newPassword") or secrets.get("STAFF_DEFAULT_PASSWORD", "")
                    rc, output = run_ansible_playbook(
                        base_dir,
                        secrets,
                        render_inventory_yaml(online_peers),
                        JOB_PLAYBOOK_MAP[job_type],
                        extra_vars_dict=extra_vars or None,
                        limit_host=target_host,
                        dry_run=dry_run,
                    )
                    ok = rc == 0
            else:
                ok, output = False, f"Unsupported job type: {job_type}"
        except Exception as exc:
            ok, output = False, f"Bridge exception: {exc}"

        api_request(
            api_url,
            token,
            "POST",
            f"/api/company-assets/bridge/jobs/{job_id}/complete",
            body={
                "status": "SUCCEEDED" if ok else "FAILED",
                "resultSummary": (
                    f"{job_type} hoàn tất trên {target_host or 'toàn đội máy'}"
                    if ok
                    else f"{job_type} thất bại trên {target_host or 'toàn đội máy'}"
                ),
                "outputLog": output,
            },
        )


def main() -> int:
    parser = argparse.ArgumentParser(description="mOS Office Fleet 2-Way Bridge")
    parser.add_argument("--base-dir", default=str(Path.home() / "office-fleet"))
    parser.add_argument("--env-file", default=None)
    parser.add_argument("--once", action="store_true", help="Run a single sync tick and exit")
    parser.add_argument("--dry-run", action="store_true", help="Do not invoke Ansible mutations")
    args = parser.parse_args()

    base_dir = Path(args.base_dir)
    env_file = Path(args.env_file) if args.env_file else (base_dir / "bridge.env")
    if not env_file.is_file():
        print(f"[mos-bridge] {env_file} not present; skipping.")
        return 0

    bridge_env = parse_env_file(env_file)
    dry_run = args.dry_run or bridge_env.get("DRY_RUN") == "1"
    lock_path = base_dir / "state" / "mos-bridge.lock"
    lock_path.parent.mkdir(parents=True, exist_ok=True)
    with open(lock_path, "w", encoding="utf-8") as lock_fh:
        try:
            fcntl.flock(lock_fh.fileno(), fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            return 0
        execute_tick(base_dir, bridge_env, dry_run=dry_run)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
