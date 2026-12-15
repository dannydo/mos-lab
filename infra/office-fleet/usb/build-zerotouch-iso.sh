#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
SECRETS_FILE="$ROOT_DIR/config/secrets.env"
PUBKEY_FILE="${HOME}/.ssh/id_ed25519_office_fleet.pub"

if [ ! -f "$SECRETS_FILE" ]; then
  echo "ERROR: Missing $SECRETS_FILE. Copy config/secrets.env.example to config/secrets.env first."
  exit 1
fi

# shellcheck disable=SC1090
source "$SECRETS_FILE"

if [ -z "${TS_AUTHKEY:-}" ] || [[ "$TS_AUTHKEY" == *"REPLACE_ME"* ]]; then
  echo "ERROR: TS_AUTHKEY in config/secrets.env is still empty or placeholder."
  echo "Create a Reusable + Pre-approved Auth Key (tag:office-staff) at:"
  echo "  https://login.tailscale.com/admin/settings/keys"
  exit 1
fi

if [ ! -f "$PUBKEY_FILE" ]; then
  echo "ERROR: Missing SSH public key $PUBKEY_FILE."
  exit 1
fi

SRC_ISO="${ZORIN_ISO_PATH:-/Users/dannydo/Downloads/Zorin-OS-18.2-Core-64-bit.iso}"
if [ ! -f "$SRC_ISO" ]; then
  echo "ERROR: Source Zorin ISO not found at: $SRC_ISO"
  exit 1
fi

for cmd in xorriso openssl python3; do
  if ! command -v "$cmd" >/dev/null 2>&1; then
    echo "ERROR: Required tool '$cmd' not found."
    exit 1
  fi
done

OUT_DIR="$ROOT_DIR/dist"
OUT_ISO="$OUT_DIR/Zorin-OS-18.2-Office-ZeroTouch.iso"
mkdir -p "$OUT_DIR"

WORK_DIR="$(mktemp -d)"
trap 'rm -rf "$WORK_DIR"' EXIT

echo "[1/5] Generating salted SHA-512 password hash for itadmin..."
ITADMIN_PW_HASH="$(openssl passwd -6 "${ITADMIN_PASSWORD:-ChangeMeNow!123}")"

mkdir -p "$WORK_DIR/preseed" "$WORK_DIR/office-kit"

echo "[2/5] Preparing Ubiquity preseed & office-kit payload..."
python3 - "$SCRIPT_DIR/preseed/office-zorin.seed" "$WORK_DIR/preseed/office-zorin.seed" "$ITADMIN_PW_HASH" << 'PY'
import sys
src, dst, pw_hash = sys.argv[1], sys.argv[2], sys.argv[3]
with open(src, "r", encoding="utf-8") as f:
    data = f.read()
data = data.replace("__ITADMIN_PW_HASH__", pw_hash)
with open(dst, "w", encoding="utf-8") as f:
    f.write(data)
PY

cp "$SCRIPT_DIR/office-kit/firstboot.sh" "$WORK_DIR/office-kit/firstboot.sh"
cp "$SCRIPT_DIR/office-kit/office-firstboot.service" "$WORK_DIR/office-kit/office-firstboot.service"
cp "$PUBKEY_FILE" "$WORK_DIR/office-kit/itadmin.pub"
chmod +x "$WORK_DIR/office-kit/firstboot.sh"

# Write minimal firstboot secrets.env (only what firstboot needs)
cat << EOF > "$WORK_DIR/office-kit/secrets.env"
TS_AUTHKEY="$TS_AUTHKEY"
STAFF_USER="${STAFF_USER:-nhanvien}"
STAFF_DEFAULT_PASSWORD="${STAFF_DEFAULT_PASSWORD:-}"
OFFICE_WIFI_SSID="${OFFICE_WIFI_SSID:-}"
OFFICE_WIFI_PASSWORD="${OFFICE_WIFI_PASSWORD:-}"
EOF
chmod 600 "$WORK_DIR/office-kit/secrets.env"

echo "[3/5] Extracting & patching UEFI GRUB + Legacy ISOLINUX boot menus..."
xorriso -osirrox on -indev "$SRC_ISO" \
  -extract /boot/grub/grub.cfg "$WORK_DIR/grub.cfg.orig" \
  -extract /isolinux/menuentries.cfg "$WORK_DIR/menuentries.cfg.orig" >/dev/null 2>&1

python3 - "$WORK_DIR/grub.cfg.orig" "$WORK_DIR/grub.cfg" << 'PY'
import sys
with open(sys.argv[1], "r", encoding="utf-8") as f:
    txt = f.read()

txt = txt.replace("set timeout=10", "set timeout=5\nset default=0", 1)
zerotouch_entry = '''menuentry "ZERO-TOUCH OFFICE INSTALL (AUTO WIPE & SETUP)" --class zorin {
\tset gfxpayload=keep
\tlinux\t/casper/vmlinuz boot=casper automatic-ubiquity file=/cdrom/preseed/office-zorin.seed noprompt quiet splash ---
\tinitrd\t/casper/initrd.zstd
}
'''
idx = txt.find('menuentry "Try or Install Zorin OS"')
if idx == -1:
    raise SystemExit("Could not find default menuentry in grub.cfg")
txt = txt[:idx] + zerotouch_entry + txt[idx:]
with open(sys.argv[2], "w", encoding="utf-8") as f:
    f.write(txt)
PY

python3 - "$WORK_DIR/menuentries.cfg.orig" "$WORK_DIR/menuentries.cfg" << 'PY'
import sys
with open(sys.argv[1], "r", encoding="utf-8") as f:
    txt = f.read()

txt = txt.replace("DEFAULT live", "DEFAULT zerotouch", 1)
zerotouch_label = '''LABEL zerotouch
  MENU LABEL ^ZERO-TOUCH OFFICE INSTALL (AUTO WIPE & SETUP)
  KERNEL /casper/vmlinuz
  APPEND boot=casper automatic-ubiquity file=/cdrom/preseed/office-zorin.seed initrd=/casper/initrd.zstd noprompt quiet splash ---

MENU SEPARATOR

'''
idx = txt.find("LABEL live")
if idx == -1:
    raise SystemExit("Could not find LABEL live in menuentries.cfg")
txt = txt[:idx] + zerotouch_label + txt[idx:]
with open(sys.argv[2], "w", encoding="utf-8") as f:
    f.write(txt)
PY

echo "[4/5] Building hybrid UEFI+BIOS Zero-Touch ISO (this takes ~20-40s)..."
rm -f "$OUT_ISO"
xorriso -indev "$SRC_ISO" \
  -outdev "$OUT_ISO" \
  -boot_image any replay \
  -map "$WORK_DIR/preseed" /preseed \
  -map "$WORK_DIR/office-kit" /office-kit \
  -update "$WORK_DIR/grub.cfg" /boot/grub/grub.cfg \
  -update "$WORK_DIR/menuentries.cfg" /isolinux/menuentries.cfg \
  -commit

echo "[5/5] Build complete!"
ls -lh "$OUT_ISO"
echo ""
echo "Next steps:"
echo "  1. Flash $OUT_ISO to your USB drive using BalenaEtcher (recommended)"
echo "     OR on macOS CLI (double-check diskN via 'diskutil list' first!):"
echo "       diskutil unmountDisk /dev/diskN"
echo "       sudo dd if=\"$OUT_ISO\" of=/dev/rdiskN bs=4m status=progress"
echo "       diskutil eject /dev/diskN"
echo "  2. Boot the target office PC from USB (5s countdown -> auto-wipe & auto-install)."
echo "  3. After it reboots and joins Tailscale, run on Mac AG:"
echo "       ./fleet discover && ./fleet provision"
