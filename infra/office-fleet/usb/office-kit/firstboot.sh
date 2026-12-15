#!/usr/bin/env bash
set -euo pipefail

LOG_PREFIX="[office-firstboot]"
echo "$LOG_PREFIX Starting at $(date -Is)"

KIT_DIR="/opt/office-fleet"
SECRETS_FILE="$KIT_DIR/secrets.env"
PUBKEY_FILE="$KIT_DIR/itadmin.pub"

if [ ! -f "$SECRETS_FILE" ]; then
  echo "$LOG_PREFIX Missing $SECRETS_FILE; aborting."
  exit 1
fi

# shellcheck disable=SC1090
source "$SECRETS_FILE"

wait_for_internet() {
  for _ in $(seq 1 30); do
    if curl -fsI --max-time 4 https://tailscale.com >/dev/null 2>&1; then
      return 0
    fi
    sleep 2
  done
  return 1
}

if ! wait_for_internet; then
  if [ -n "${OFFICE_WIFI_SSID:-}" ]; then
    echo "$LOG_PREFIX Ethernet not online; attempting Wi-Fi connection to $OFFICE_WIFI_SSID..."
    nmcli radio wifi on || true
    sleep 3
    if [ -n "${OFFICE_WIFI_PASSWORD:-}" ]; then
      nmcli device wifi connect "$OFFICE_WIFI_SSID" password "$OFFICE_WIFI_PASSWORD" || true
    else
      nmcli device wifi connect "$OFFICE_WIFI_SSID" || true
    fi
    wait_for_internet || true
  fi
fi

if ! wait_for_internet; then
  echo "$LOG_PREFIX Network unavailable; will retry on next boot."
  exit 1
fi

# Deterministic unique hostname from primary non-loopback MAC
PRIMARY_MAC=$(ip -o link show | awk '!/loopback/ && /link\/ether/ {print $17; exit}' | tr -d ':')
SHORT_ID="${PRIMARY_MAC: -4}"
[ -n "$SHORT_ID" ] || SHORT_ID=$(tr -dc 'a-z0-9' </dev/urandom | head -c 4)
NEW_HOSTNAME="office-zorin-${SHORT_ID}"
echo "$LOG_PREFIX Setting hostname to $NEW_HOSTNAME"
hostnamectl set-hostname "$NEW_HOSTNAME"

# Install OpenSSH Server + base utilities
export DEBIAN_FRONTEND=noninteractive
apt-get update -y
apt-get install -y openssh-server curl ca-certificates

# Configure itadmin SSH key, passwordless sudo, and hide from GDM
install -d -m 700 -o itadmin -g itadmin /home/itadmin/.ssh
install -m 600 -o itadmin -g itadmin "$PUBKEY_FILE" /home/itadmin/.ssh/authorized_keys
echo "itadmin ALL=(ALL) NOPASSWD: ALL" > /etc/sudoers.d/90-itadmin
chmod 0440 /etc/sudoers.d/90-itadmin

mkdir -p /var/lib/AccountsService/users
cat << 'EOF' > /var/lib/AccountsService/users/itadmin
[User]
SystemAccount=true
EOF

cat << 'EOF' > /etc/ssh/sshd_config.d/99-office-fleet.conf
PasswordAuthentication no
KbdInteractiveAuthentication no
PermitRootLogin no
PubkeyAuthentication yes
AllowUsers itadmin
EOF
systemctl enable --now ssh
systemctl reload ssh || systemctl restart ssh

# Create standard non-admin staff account
STAFF_NAME="${STAFF_USER:-nhanvien}"
if ! id "$STAFF_NAME" >/dev/null 2>&1; then
  useradd -m -s /bin/bash "$STAFF_NAME"
  if [ -n "${STAFF_DEFAULT_PASSWORD:-}" ]; then
    echo "${STAFF_NAME}:${STAFF_DEFAULT_PASSWORD}" | chpasswd
  fi
fi
gpasswd -d "$STAFF_NAME" sudo >/dev/null 2>&1 || true

# Install Tailscale and join office-staff tag
if ! command -v tailscale >/dev/null 2>&1; then
  curl -fsSL https://tailscale.com/install.sh | sh
fi
systemctl enable --now tailscaled
tailscale up \
  --authkey="$TS_AUTHKEY" \
  --advertise-tags=tag:office-staff \
  --hostname="$NEW_HOSTNAME" \
  --accept-routes=false

# Clean up auth key and disable first-boot service
systemctl disable office-firstboot.service || true
rm -f /etc/systemd/system/multi-user.target.wants/office-firstboot.service
if command -v shred >/dev/null 2>&1; then
  shred -u "$SECRETS_FILE" || rm -f "$SECRETS_FILE"
else
  rm -f "$SECRETS_FILE"
fi

echo "$LOG_PREFIX Completed successfully at $(date -Is). Host=$NEW_HOSTNAME TS_IP=$(tailscale ip -4 || true)"
