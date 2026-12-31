#!/usr/bin/env bash
# Migration / installation idempotente d'un serveur hôte Debian 13 (trixie) Dynabook X40
# Usage : sudo bash install-kiosk-x40.sh [dossier_kit]
set -euo pipefail

if [ "$(id -u)" -ne 0 ]; then
  echo "Ce script doit être lancé avec sudo." >&2
  exit 1
fi

KIT_DIR="${1:-$(cd "$(dirname "$0")" && pwd)}"
KIOSK_USER="kiosk"
KIOSK_HOME="/home/${KIOSK_USER}"
OPT_DIR="/opt/evenements"

echo "1/7 — Installation des paquets (labwc, wlr-randr, Wi-Fi wpasupplicant, pipewire, ffmpeg, python3, polkit, unattended-upgrades)..."
apt-get update -q
apt-get install -y --no-install-recommends \
  labwc wlr-randr \
  network-manager wpasupplicant wireless-regdb rfkill firmware-iwlwifi firmware-intel-graphics intel-media-va-driver \
  pipewire pipewire-pulse wireplumber pulseaudio-utils \
  ffmpeg python3 polkitd curl ca-certificates unattended-upgrades

echo "2/7 — Permissions groupes pour ${KIOSK_USER}..."
usermod -aG audio,video,input,render "$KIOSK_USER" || true
mkdir -p "${KIOSK_HOME}/.local/share/InsertechEvenements" "${KIOSK_HOME}/.config/labwc"
chown -R "${KIOSK_USER}:${KIOSK_USER}" "${KIOSK_HOME}/.local" "${KIOSK_HOME}/.config"

echo "3/7 — Déploiement Caddyfile et règle Polkit..."
install -Dm644 "${KIT_DIR}/Caddyfile" /etc/caddy/Caddyfile
install -Dm644 "${KIT_DIR}/50-insertech-kiosk.rules" /etc/polkit-1/rules.d/50-insertech-kiosk.rules

echo "4/7 — Déploiement de la configuration labwc (double écran HDMI)..."
install -Dm644 -o "$KIOSK_USER" -g "$KIOSK_USER" "${KIT_DIR}/labwc-rc.xml" "${KIOSK_HOME}/.config/labwc/rc.xml"
install -Dm755 -o "$KIOSK_USER" -g "$KIOSK_USER" "${KIT_DIR}/labwc-autostart" "${KIOSK_HOME}/.config/labwc/autostart"

cat > "${KIOSK_HOME}/.bash_profile" <<'PROFILE'
if [ -z "${WAYLAND_DISPLAY:-}" ] && [ "$(tty)" = "/dev/tty1" ]; then
  export XKB_DEFAULT_LAYOUT=ca
  exec labwc
fi
PROFILE
chown "${KIOSK_USER}:${KIOSK_USER}" "${KIOSK_HOME}/.bash_profile"
chmod 644 "${KIOSK_HOME}/.bash_profile"

echo "5/7 — Installation du service systemd insertech-compagnon..."
mkdir -p "$OPT_DIR"
install -Dm644 "${KIT_DIR}/insertech-compagnon.service" /etc/systemd/system/insertech-compagnon.service
systemctl daemon-reload
systemctl enable caddy insertech-compagnon.service

echo "6/7 — Installation des mises à jour automatiques X40 et correctifs de sécurité Debian..."
mkdir -p /var/lib/insertech-updater
chmod 0755 /var/lib/insertech-updater
install -Dm755 "${KIT_DIR}/insertech-x40-updater.sh" /usr/local/sbin/insertech-x40-updater
install -Dm644 "${KIT_DIR}/insertech-x40-updater-boot.service" /etc/systemd/system/insertech-x40-updater-boot.service
install -Dm644 "${KIT_DIR}/insertech-x40-updater.service" /etc/systemd/system/insertech-x40-updater.service
install -Dm644 "${KIT_DIR}/insertech-x40-updater.timer" /etc/systemd/system/insertech-x40-updater.timer
install -Dm644 "${KIT_DIR}/insertech-x40-updater-manual.service" /etc/systemd/system/insertech-x40-updater-manual.service
install -Dm755 "${KIT_DIR}/90-insertech-updater" /etc/NetworkManager/dispatcher.d/90-insertech-updater
install -Dm644 "${KIT_DIR}/51insertech-unattended-upgrades" /etc/apt/apt.conf.d/51insertech-unattended-upgrades
install -Dm644 "${KIT_DIR}/20auto-upgrades-insertech" /etc/apt/apt.conf.d/20auto-upgrades
systemctl daemon-reload
systemctl enable insertech-x40-updater-boot.service insertech-x40-updater.timer apt-daily.timer apt-daily-upgrade.timer
systemctl start insertech-x40-updater.timer || true

echo "7/7 — Redémarrage des services..."
systemctl restart caddy
if [ -x "${OPT_DIR}/InsertechEvenements-linux-x64" ]; then
  systemctl restart insertech-compagnon.service
else
  echo "Note : copiez InsertechEvenements-linux-x64 dans ${OPT_DIR}/ puis lancez update-x40-app.sh."
fi

echo "Installation X40 terminée. Vérifiez ensuite http://127.0.0.1:8080 et l'onglet Réglages > Poste Kiosque."
