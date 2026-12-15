#!/usr/bin/env bash
# Runs ON Zorin AG (installed to ~/office-fleet/weekly-update.sh by `./fleet install-scheduler`).
# Discovers the office PCs that are online on Tailscale, runs the weekly update playbook,
# and writes a log plus a short summary to ~/office-fleet/logs/.
# Extra arguments are passed to ansible-playbook, e.g.  --check   or   --limit office-zorin-0889
set -uo pipefail

BASE="$HOME/office-fleet"
LOGDIR="$BASE/logs"
mkdir -p "$LOGDIR"
TS="$(date +%Y%m%d-%H%M)"
LOG="$LOGDIR/weekly-$TS.log"
SUMMARY="$LOGDIR/last-summary.txt"
OFFLINE="$LOGDIR/offline-$TS.txt"

# 1) Build the inventory from Tailscale: online office PCs are targeted, offline ones are listed.
tailscale status --json | python3 -c '
import json, sys
inv_path, off_path = sys.argv[1], sys.argv[2]
data = json.load(sys.stdin)
zorin, macos, offline = {}, {}, []
for p in (data.get("Peer") or {}).values():
    name = (p.get("HostName") or "").strip()
    tags = p.get("Tags") or []
    if "tag:office-staff" not in tags and not name.startswith("office-"):
        continue
    ip = next((i for i in (p.get("TailscaleIPs") or []) if "." in i), None)
    if not ip or not name:
        continue
    if not p.get("Online"):
        offline.append(name)
        continue
    (macos if (p.get("OS") or "").lower() == "macos" else zorin)[name] = ip
def group(d):
    if not d:
        return "      hosts: {}\n"
    return "      hosts:\n" + "".join(f"        {n}:\n          ansible_host: {d[n]}\n" for n in sorted(d))
text = "---\nall:\n  children:\n    office_zorin:\n" + group(zorin) + "    office_macos:\n" + group(macos)
text += "    office_all:\n      children:\n        office_zorin: {}\n        office_macos: {}\n"
open(inv_path, "w").write(text)
open(off_path, "w").write("\n".join(sorted(offline)))
print(f"{len(zorin)} Zorin + {len(macos)} macOS online, {len(offline)} offline")
' "$BASE/ansible/inventory/hosts.yml" "$OFFLINE" > "$LOGDIR/.discover.txt"

# 2) Run the playbook.
# shellcheck disable=SC1091
source "$BASE/venv/bin/activate"
cd "$BASE/ansible" || exit 1
ansible-playbook playbooks/weekly_update.yml "$@" > "$LOG" 2>&1
RC=$?

# 3) Summary.
{
  echo "Weekly update $TS (exit code $RC)  args: ${*:-none}"
  echo "Discovery: $(cat "$LOGDIR/.discover.txt")"
  echo
  echo "Per machine:"
  grep -o 'WEEKLY_RESULT[^"]*' "$LOG" | sed 's/^WEEKLY_RESULT /  /' | tr -s ' ' || true
  echo
  echo "Offline (skipped, they rely on the nightly security updates until next week):"
  if [ -s "$OFFLINE" ]; then sed 's/^/  /' "$OFFLINE"; else echo "  none"; fi
  echo
  echo "Ansible recap:"
  sed -n '/PLAY RECAP/,$p' "$LOG" | grep -E ' : ok=' | sed 's/^/  /' || true
  echo
  echo "Full log: $LOG"
} > "$SUMMARY"

cat "$SUMMARY"
exit $RC
