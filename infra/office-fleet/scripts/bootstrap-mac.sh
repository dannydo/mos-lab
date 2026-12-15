#!/usr/bin/env bash
set -euo pipefail

# Bootstrap an ALREADY-INSTALLED macOS workstation into the Mac AG Office Fleet.
# Usage: sudo TS_AUTHKEY="tskey-auth-..." ITADMIN_PUBKEY="ssh-ed25519 ..." ITADMIN_PASSWORD="..." bash bootstrap-mac.sh [hostname]

if [ "$(id -u)" -ne 0 ]; then
  echo "Please run as root (sudo)."
  exit 1
fi

TS_AUTHKEY="${TS_AUTHKEY:-}"
ITADMIN_PUBKEY="${ITADMIN_PUBKEY:-}"
ITADMIN_PASSWORD="${ITADMIN_PASSWORD:-ChangeMeNow!123}"
CUSTOM_HOST="${1:-}"

if [ -z "$TS_AUTHKEY" ] || [ -z "$ITADMIN_PUBKEY" ]; then
  echo "ERROR: TS_AUTHKEY and ITADMIN_PUBKEY environment variables are required."
  exit 1
fi

if [ -n "$CUSTOM_HOST" ]; then
  NEW_HOSTNAME="$CUSTOM_HOST"
else
  MAC_HEX=$(ifconfig en0 2>/dev/null | awk '/ether/{print $2}' | tr -d ':' | tail -c 5)
  [ -n "$MAC_HEX" ] || MAC_HEX=$(openssl rand -hex 2)
  NEW_HOSTNAME="office-mac-${MAC_HEX}"
fi

echo "[1/4] Setting macOS hostnames to $NEW_HOSTNAME..."
scutil --set ComputerName "$NEW_HOSTNAME"
scutil --set LocalHostName "$NEW_HOSTNAME"
scutil --set HostName "$NEW_HOSTNAME"

echo "[2/4] Creating hidden itadmin account & SSH key..."
if ! id itadmin >/dev/null 2>&1; then
  sysadminctl -addUser itadmin -fullName "IT Admin" -admin -password "$ITADMIN_PASSWORD"
fi
dscl . create /Users/itadmin IsHidden 1
mkdir -p /Users/itadmin/.ssh
printf "%s\n" "$ITADMIN_PUBKEY" > /Users/itadmin/.ssh/authorized_keys
chown -R itadmin:staff /Users/itadmin/.ssh
chmod 700 /Users/itadmin/.ssh
chmod 600 /Users/itadmin/.ssh/authorized_keys
echo "itadmin ALL=(ALL) NOPASSWD: ALL" > /etc/sudoers.d/90-itadmin
chmod 0440 /etc/sudoers.d/90-itadmin

echo "[3/4] Enabling Remote Login (SSH)..."
systemsetup -setremotelogin on || true

echo "[4/4] Checking Tailscale CLI..."
TS_BIN=""
if [ -x /Applications/Tailscale.app/Contents/MacOS/Tailscale ]; then
  TS_BIN="/Applications/Tailscale.app/Contents/MacOS/Tailscale"
elif command -v tailscale >/dev/null 2>&1; then
  TS_BIN="$(command -v tailscale)"
else
  echo "Installing Tailscale via Homebrew if present..."
  if [ -x /opt/homebrew/bin/brew ]; then
    BREW_OWNER=$(stat -f '%Su' /opt/homebrew/bin/brew)
    sudo -u "$BREW_OWNER" /opt/homebrew/bin/brew install --cask tailscale
    open -a Tailscale
    sleep 5
    TS_BIN="/Applications/Tailscale.app/Contents/MacOS/Tailscale"
  else
    echo "Please install Tailscale.app from https://tailscale.com/download/mac and re-run."
    exit 1
  fi
fi

"$TS_BIN" up \
  --authkey="$TS_AUTHKEY" \
  --advertise-tags=tag:office-staff \
  --hostname="$NEW_HOSTNAME" \
  --accept-routes=false

echo "DONE! Hostname: $NEW_HOSTNAME | Tailscale IP: $("$TS_BIN" ip -4)"
echo "On Mac AG, run: ./fleet discover && ./fleet provision"
