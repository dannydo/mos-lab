#!/usr/bin/env bash
# Runs ON Zorin AG every 5 minutes (systemd user timer office-fleet-onboard.timer).
# Finds office PCs that just joined Tailscale and are NOT yet provisioned, then provisions them
# and creates their staff accounts. Nothing to do on the Mac: boot the USB and wait.
#
# Safety rails
#   - only machines named office-(zorin|mac)-<4 hex> that carry tag:office-staff and are online
#   - "already provisioned" = /etc/office-fleet-provisioned exists (written by the LAST step of provision.yml)
#   - at most 3 automatic onboardings per day, at most 3 attempts per machine
#   - kill switch: touch ~/office-fleet/state/auto-onboard.disabled   (or ./fleet auto-onboard off)
#   - staff entries marked hosts: ["__NEW__"] go to the FIRST machine onboarded after that list last changed
# Test knobs: AUTO_ONBOARD_TEST_HOST=<name> forces that host to be treated as new,
#             AUTO_ONBOARD_CHECK=1 runs ansible --check and writes no state.
set -uo pipefail

BASE="$HOME/office-fleet"
STATE="$BASE/state"
LOGDIR="$BASE/logs"
LOG="$LOGDIR/auto-onboard.log"
KEY="$HOME/.ssh/id_ed25519_office_fleet"
mkdir -p "$STATE/attempts" "$LOGDIR"

exec 9>"$STATE/auto-onboard.lock"
flock -n 9 || exit 0
[ -f "$STATE/auto-onboard.disabled" ] && exit 0

log() { echo "$(date '+%F %T') $*" | tee -a "$LOG"; }

TEST_HOST="${AUTO_ONBOARD_TEST_HOST:-}"
CHECK="${AUTO_ONBOARD_CHECK:-0}"
MAX_PER_DAY=3
MAX_ATTEMPTS=3
TODAY="$(date +%F)"
PY="$BASE/venv/bin/python"

# 1) Candidates: online, tagged, correctly named office PCs (dedupe reinstall suffixes like -1) -> "name ip os"
CANDIDATES="$(tailscale status --json | "$PY" -c '
import json, re, sys
test = sys.argv[1]
data = json.load(sys.stdin)
best = {}
for p in (data.get("Peer") or {}).values():
    raw_name = (p.get("HostName") or "").strip()
    ip = next((i for i in (p.get("TailscaleIPs") or []) if "." in i), "")
    m = re.fullmatch(r"(office-(zorin|mac)-[0-9a-f]{4})(?:-\d+)?", raw_name)
    tagged = "tag:office-staff" in (p.get("Tags") or [])
    if not (raw_name and ip and p.get("Online") and ((m and tagged) or raw_name == test)):
        continue
    base = m.group(1) if m else raw_name
    last_seen = (p.get("LastSeen") or "").strip()
    seen_key = "9999-99-99T99:99:99Z" if (not last_seen or last_seen.startswith("0001-01-01")) else last_seen
    rank = (seen_key, 1 if raw_name == base else 0)
    if base not in best or rank > best[base][0]:
        best[base] = (rank, (base, ip, (p.get("OS") or "").lower()))
for base in sorted(best):
    print(*best[base][1])
' "$TEST_HOST")"

[ -z "$CANDIDATES" ] && exit 0

# shellcheck disable=SC1091
source "$BASE/venv/bin/activate"
export ANSIBLE_COLLECTIONS_PATH="$BASE/collections"
set -a
# shellcheck disable=SC1091
source "$BASE/secrets.env"
set +a
cd "$BASE/ansible" || exit 1

while read -r NAME IP OS; do
  [ -z "$NAME" ] && continue

  # Optional explicit opt-out list (never auto-touch hosts listed here)
  if [ "$NAME" != "$TEST_HOST" ] && grep -qx "$NAME" "$STATE/skip-hosts.txt" 2>/dev/null; then
    continue
  fi

  # 2) Already provisioned? (ssh rc 0 = marker present, 1 = missing, 255 = cannot connect yet)
  ssh -i "$KEY" -o IdentitiesOnly=yes -o BatchMode=yes -o ConnectTimeout=10 \
      -o StrictHostKeyChecking=no -o UserKnownHostsFile=/dev/null \
      "itadmin@$IP" 'test -f /etc/office-fleet-provisioned' >/dev/null 2>&1
  RC=$?
  if [ "$RC" -eq 0 ] && [ "$NAME" != "$TEST_HOST" ]; then
    continue
  elif [ "$RC" -eq 255 ]; then
    log "[$NAME] online but SSH not ready yet (install still finishing?), will retry"
    continue
  fi

  # 3) Rails
  if [ "$CHECK" != "1" ]; then
    DONE_TODAY="$(grep -c "^$TODAY " "$STATE/successes.log" 2>/dev/null || true)"
    if [ "${DONE_TODAY:-0}" -ge "$MAX_PER_DAY" ]; then
      log "[$NAME] NEW machine but today's limit ($MAX_PER_DAY) is reached -> run ./fleet onboard $NAME manually"
      continue
    fi
    PREV_IP="$(cat "$STATE/attempts/$NAME.ip" 2>/dev/null || true)"
    if [ "$PREV_IP" != "$IP" ]; then
      rm -f "$STATE/attempts/$NAME"
      printf '%s\n' "$IP" > "$STATE/attempts/$NAME.ip"
    fi
    TRIES="$(cat "$STATE/attempts/$NAME" 2>/dev/null || echo 0)"
    if [ "$TRIES" -ge "$MAX_ATTEMPTS" ]; then
      continue
    fi
  fi

  TS="$(date +%Y%m%d-%H%M%S)"
  HLOG="$LOGDIR/onboard-$NAME-$TS.log"
  log "[$NAME] NEW machine at $IP ($OS): starting automatic onboarding${CHECK:+ (check=$CHECK)}"

  # 4) One-host inventory
  GROUP="office_zorin"; [ "$OS" = "macos" ] && GROUP="office_macos"
  INV="$STATE/inv-$NAME.yml"
  {
    echo "all:"
    echo "  children:"
    echo "    $GROUP:"
    echo "      hosts:"
    echo "        $NAME:"
    echo "          ansible_host: $IP"
    echo "    office_all:"
    echo "      children:"
    echo "        $GROUP: {}"
  } > "$INV"

  # 5) Staff file for THIS machine: bind the __NEW__ entries once per change of that list
  STAFF_SRC="$BASE/staff.yml"
  [ -s "$BASE/staff.from-mos.yml" ] && STAFF_SRC="$BASE/staff.from-mos.yml"
  EFFECTIVE="$STATE/staff-$NAME.yml"
  BOUND="$("$PY" - "$STAFF_SRC" "$EFFECTIVE" "$NAME" "$STATE/new_consumed.txt" << 'PYEOF'
import sys, yaml
src, dst, host, consumed_path = sys.argv[1:5]
data = yaml.safe_load(open(src, encoding="utf-8").read()) or {}
try:
    consumed = {line.strip() for line in open(consumed_path) if line.strip()}
except OSError:
    consumed = set()
newly = []
for u in data.get("staff_users") or []:
    hosts = list(u.get("hosts") or [])
    if "__NEW__" not in hosts:
        continue
    key = str(u.get("email") or u.get("username") or "")
    if key in consumed:
        u["hosts"] = ["__CONSUMED__" if h == "__NEW__" else h for h in hosts]
    else:
        u["hosts"] = [host if h == "__NEW__" else h for h in hosts]
        newly.append(key)
with open(dst, "w", encoding="utf-8") as f:
    yaml.safe_dump(data, f, allow_unicode=True, sort_keys=False)
print("bound:" + ",".join(newly) if newly else "none")
PYEOF
)"

  CHECK_ARGS=()
  [ "$CHECK" = "1" ] && CHECK_ARGS=(--check)
  COMMON=(-i "$INV" --limit "$NAME"
          -e "@inventory/group_vars/all/main.yml"
          -e "itadmin_ssh_pubkey_path=$BASE/keys/mac-ag.pub"
          -e "zorin_ag_pubkey_path=$HOME/.ssh/id_ed25519_office_fleet.pub")

  OK=1
  ansible-playbook playbooks/provision.yml "${COMMON[@]}" ${CHECK_ARGS[@]+"${CHECK_ARGS[@]}"} > "$HLOG" 2>&1 || OK=0
  if [ "$OK" = "1" ]; then
    ansible-playbook playbooks/sync_staff.yml "${COMMON[@]}" -e "@$EFFECTIVE" ${CHECK_ARGS[@]+"${CHECK_ARGS[@]}"} >> "$HLOG" 2>&1 || OK=0
  fi
  rm -f "$INV" "$EFFECTIVE"

  # 6) Result
  if [ "$OK" = "1" ]; then
    if [ "$CHECK" = "1" ]; then
      log "[$NAME] DRY RUN OK (nothing installed, no state written). new-staff binding: ${BOUND:-none}. Log: $HLOG"
    else
      echo "$TODAY $NAME" >> "$STATE/successes.log"
      grep -qx "$NAME" "$STATE/known-hosts.txt" 2>/dev/null || echo "$NAME" >> "$STATE/known-hosts.txt"
      rm -f "$STATE/attempts/$NAME"
      case "$BOUND" in bound:*) echo "${BOUND#bound:}" | tr ',' '\n' >> "$STATE/new_consumed.txt" ;; esac
      log "[$NAME] ONBOARDED OK (new-staff binding: ${BOUND:-none}). Log: $HLOG"
    fi
  else
    if [ "$CHECK" != "1" ]; then
      echo $(( ${TRIES:-0} + 1 )) > "$STATE/attempts/$NAME"
    fi
    log "[$NAME] ONBOARDING FAILED (attempt $(( ${TRIES:-0} + 1 ))/$MAX_ATTEMPTS). Last lines of $HLOG:"
    tail -n 6 "$HLOG" | sed 's/^/    /' | tee -a "$LOG"
  fi
done <<< "$CANDIDATES"
