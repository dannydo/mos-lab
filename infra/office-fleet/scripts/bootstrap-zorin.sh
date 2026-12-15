#!/usr/bin/env bash
set -euo pipefail

# Bootstrap an ALREADY-INSTALLED Zorin OS / Ubuntu machine into the Mac AG Office Fleet.
# Usage: sudo TS_AUTHKEY="tskey-auth-..." ITADMIN_PUBKEY="ssh-ed25519 ..." bash bootstrap-zorin.sh [hostname]

if [ "$(id -u)" -ne 0 ]; then
  echo "Please run as root (sudo)."
  exit 1
fi

TS_AUTHKEY="${TS_AUTHKEY:-}"
ITADMIN_PUBKEY="${ITADMIN_PUBKEY:-}"
STAFF_USER="${STAFF_USER:-nhanvien}"
STAFF_DEFAULT_PASSWORD="${STAFF_DEFAULT_PASSWORD:-}"
CUSTOM_HOST="${1:-}"

if [ -z "$TS_AUTHKEY" ] || [ -z "$ITADMIN_PUBKEY" ]; then
  echo "ERROR: TS_AUTHKEY and ITADMIN_PUBKEY environment variables are required."
  exit 1
fi

if [ -n "$CUSTOM_HOST" ]; then
  NEW_HOSTNAME="$CUSTOM_HOST"
else
  PRIMARY_MAC=$(ip -o link show | awk '!/loopback/ && /link\/ether/ {print $17; exit}' | tr -d ':')
  SHORT_ID="${PRIMARY_MAC: -4}"
  [ -n "$SHORT_ID" ] || SHORT_ID=$(tr -dc 'a-z0-9' </dev/urandom | head -c 4)
  NEW_HOSTNAME="office-zorin-${SHORT_ID}"
fi

echo "[1/5] Setting hostname: $NEW_HOSTNAME"
hostnamectl set-hostname "$NEW_HOSTNAME"

echo "[2/5] Installing OpenSSH Server & curl..."
export DEBIAN_FRONTEND=noninteractive
apt-get update -y
apt-get install -y openssh-server curl ca-certificates

echo "[3/5] Creating hidden itadmin account & SSH key..."
if ! id itadmin >/dev/null 2>&1; then
  useradd -m -s /bin/bash -G sudo itadmin
else
  usermod -aG sudo itadmin
fi
install -d -m 700 -o itadmin -g itadmin /home/itadmin/.ssh
printf "%s\n" "$ITADMIN_PUBKEY" > /home/itadmin/.ssh/authorized_keys
chown itadmin:itadmin /home/itadmin/.ssh/authorized_keys
chmod 600 /home/itadmin/.ssh/authorized_keys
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

echo "[4/5] Ensuring standard non-admin staff user ($STAFF_USER)..."
if ! id "$STAFF_USER" >/dev/null 2>&1; then
  useradd -m -s /bin/bash "$STAFF_USER"
  if [ -n "$STAFF_DEFAULT_PASSWORD" ]; then
    echo "${STAFF_USER}:${STAFF_DEFAULT_PASSWORD}" | chpasswd
  fi
fi
gpasswd -d "$STAFF_USER" sudo >/dev/null 2>&1 || true

echo "[5/5] Installing Tailscale and joining office fleet..."
if ! command -v tailscale >/dev/null 2>&1; then
  curl -fsSL https://tailscale.com/install.sh | sh
fi
systemctl enable --now tailscaled
tailscale up \
  --authkey="$TS_AUTHKEY" \
  --advertise-tags=tag:office-staff \
  --hostname="$NEW_HOSTNAME" \
  --accept-routes=false

echo "DONE! Hostname: $NEW_HOSTNAME | Tailscale IP: $(tailscale ip -4)"
echo "On Mac AG, run: ./fleet discover && ./fleet provision"
