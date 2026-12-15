#!/usr/bin/env bash
# Run from the Mac via `./fleet install-scheduler`.
# Installs on Zorin AG (always on), inside ~/office-fleet only (nothing system-wide):
#   - Python venv + ansible-core + the two Ansible collections the roles need
#   - a dedicated SSH key (separate from the Mac key, revocable on its own)
#   - the weekly update job            (systemd user timer, Sunday 22:00)
#   - the automatic new-PC onboarding  (systemd user timer, every 5 minutes)
#   - a copy of the settings those jobs need: roles, playbooks, staff.yml and a SUBSET of secrets.env
# Re-run it any time you change staff.yml, secrets.env or the playbooks.
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
REMOTE="zorin"
SECRETS="$ROOT_DIR/config/secrets.env"

echo "[1/6] Copying playbooks, roles and runners to Zorin AG (~/office-fleet)..."
ssh "$REMOTE" 'umask 077; mkdir -p ~/office-fleet/ansible/inventory ~/office-fleet/logs ~/office-fleet/state ~/office-fleet/keys ~/office-fleet/collections ~/.config/systemd/user'
tar -C "$ROOT_DIR/ansible" -cf - ansible.cfg playbooks roles inventory/group_vars \
  | ssh "$REMOTE" 'tar -C ~/office-fleet/ansible -xf -'
scp -q "$ROOT_DIR/scheduler/weekly-update.sh" "$ROOT_DIR/scheduler/auto-onboard.sh" "$ROOT_DIR/scheduler/mos-bridge.py" "$REMOTE:office-fleet/"
scp -q "$ROOT_DIR/scheduler/office-fleet-weekly.service" "$ROOT_DIR/scheduler/office-fleet-weekly.timer" \
       "$ROOT_DIR/scheduler/office-fleet-onboard.service" "$ROOT_DIR/scheduler/office-fleet-onboard.timer" \
       "$ROOT_DIR/scheduler/office-fleet-bridge.service" "$ROOT_DIR/scheduler/office-fleet-bridge.timer" \
  "$REMOTE:.config/systemd/user/"

echo "[2/6] Python venv, ansible-core and collections (first run downloads packages)..."
ssh "$REMOTE" 'chmod 755 ~/office-fleet/weekly-update.sh ~/office-fleet/auto-onboard.sh ~/office-fleet/mos-bridge.py
  if [ ! -x ~/office-fleet/venv/bin/ansible-playbook ]; then
    python3 -m venv ~/office-fleet/venv
    ~/office-fleet/venv/bin/pip install --quiet --upgrade pip ansible-core
  fi
  ~/office-fleet/venv/bin/ansible-galaxy collection install --upgrade community.general ansible.posix -p ~/office-fleet/collections >/dev/null 2>&1 || true
  ~/office-fleet/venv/bin/ansible --version 2>/dev/null | head -n 1
  ls ~/office-fleet/collections/ansible_collections/ 2>/dev/null | tr "\n" " "; echo'

echo "[3/6] Dedicated SSH key on Zorin AG (private key never leaves that machine)..."
ssh "$REMOTE" '[ -f ~/.ssh/id_ed25519_office_fleet ] || ssh-keygen -q -t ed25519 -a 64 -N "" -C "zorin-ag-office-fleet" -f ~/.ssh/id_ed25519_office_fleet'
scp -q "$REMOTE:.ssh/id_ed25519_office_fleet.pub" "$ROOT_DIR/config/zorin-ag-fleet.pub"
scp -q "$HOME/.ssh/id_ed25519_office_fleet.pub" "$REMOTE:office-fleet/keys/mac-ag.pub"

echo "[4/6] Copying the settings the jobs need (chmod 600). NOT copied: Tailscale key, Wi-Fi password."
TMP="$(mktemp)"
trap 'rm -f "$TMP"' EXIT
grep -E '^(RUSTDESK_PASSWORD|ITADMIN_PASSWORD|STAFF_USER|STAFF_DEFAULT_PASSWORD|BESZEL_HUB_PUBLIC_KEY|MAC_AG_TS_IP|ZORIN_AG_TS_IP)=' "$SECRETS" > "$TMP"
scp -q "$TMP" "$REMOTE:office-fleet/secrets.env"
scp -q "$ROOT_DIR/config/staff.yml" "$REMOTE:office-fleet/staff.yml"
ssh "$REMOTE" 'chmod 700 ~/office-fleet ~/office-fleet/state ~/office-fleet/keys; chmod 600 ~/office-fleet/secrets.env ~/office-fleet/staff.yml'

# Machines the Mac already manages are never treated as "new" by the automatic onboarding.
KNOWN="$(grep -oE 'office-(zorin|mac)-[0-9a-f]{4}' "$ROOT_DIR/ansible/inventory/hosts.yml" 2>/dev/null | sort -u | tr '\n' ' ')"
ssh "$REMOTE" "cd ~/office-fleet/state && touch known-hosts.txt && for h in $KNOWN; do grep -qx \"\$h\" known-hosts.txt || echo \"\$h\" >> known-hosts.txt; done; echo '      machines already managed (never auto-touched):' \$(cat known-hosts.txt | tr '\n' ' ')"

echo "[5/6] Enabling timers (systemd user timers, linger is on)..."
ssh "$REMOTE" 'systemctl --user daemon-reload
  systemctl --user enable --now office-fleet-weekly.timer
  if [ ! -f ~/office-fleet/state/auto-onboard.disabled ]; then systemctl --user enable --now office-fleet-onboard.timer; fi
  if [ -f ~/office-fleet/bridge.env ]; then systemctl --user enable --now office-fleet-bridge.timer; fi
  systemctl --user list-timers "office-fleet-*" --no-pager | head -n 6'

echo "[6/6] Done. Authorize the Zorin AG key on already-provisioned PCs with ./fleet provision (new PCs get it automatically)."
