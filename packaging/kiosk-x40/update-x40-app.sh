#!/usr/bin/env bash
# Mise à jour en 1 commande du bundle web dist/ et du compagnon Linux sur un X40 (ou la VM 2-Kiosque-pret)
# Usage : sudo bash update-x40-app.sh <dossier_dist> [binaire_InsertechEvenements-linux-x64] [binaire_kiwix-serve] [version]
set -euo pipefail

if [ "$(id -u)" -ne 0 ]; then
  echo "Ce script doit être lancé avec sudo." >&2
  exit 1
fi

DIST_SRC="${1:-}"
BIN_SRC="${2:-}"
KIWIX_SRC="${3:-}"
VERSION_ARG="${4:-}"
OPT_DIR="/opt/evenements"

if [ -z "$DIST_SRC" ] || [ ! -d "$DIST_SRC" ] || [ ! -f "$DIST_SRC/index.html" ]; then
  echo "Usage : sudo bash update-x40-app.sh <dossier_dist> [binaire_InsertechEvenements-linux-x64] [binaire_kiwix-serve] [version]" >&2
  exit 1
fi

mkdir -p "$OPT_DIR"

echo "1/4 — Remplacement de ${OPT_DIR}/dist..."
rm -rf "${OPT_DIR}/dist.new" "${OPT_DIR}/dist.old"
cp -a "$DIST_SRC" "${OPT_DIR}/dist.new"
chown -R root:root "${OPT_DIR}/dist.new"
chmod -R a+rX "${OPT_DIR}/dist.new"
if [ -d "${OPT_DIR}/dist" ]; then
  mv "${OPT_DIR}/dist" "${OPT_DIR}/dist.old"
fi
mv "${OPT_DIR}/dist.new" "${OPT_DIR}/dist"
rm -rf "${OPT_DIR}/dist.old"

if [ -n "$BIN_SRC" ] && [ -f "$BIN_SRC" ]; then
  echo "2/4 — Installation de InsertechEvenements-linux-x64..."
  systemctl stop insertech-compagnon.service || true
  install -Dm755 "$BIN_SRC" "${OPT_DIR}/InsertechEvenements-linux-x64"
fi

APP_VER="$(printf '%s' "$VERSION_ARG" | tr -d '[:space:]' | sed 's/^[vV]//')"
if [[ ! "$APP_VER" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] && [ -x "${OPT_DIR}/InsertechEvenements-linux-x64" ]; then
  APP_VER="$(DOTNET_SYSTEM_GLOBALIZATION_INVARIANT=1 timeout 5 "${OPT_DIR}/InsertechEvenements-linux-x64" --version 2>/dev/null | tr -d '[:space:]' | sed 's/^[vV]//' || true)"
fi
if [[ "$APP_VER" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]]; then
  printf '%s\n' "$APP_VER" > "${OPT_DIR}/version.txt"
  chmod 0644 "${OPT_DIR}/version.txt"
fi

if [ -n "$KIWIX_SRC" ] && [ -f "$KIWIX_SRC" ]; then
  echo "3/4 — Installation de kiwix-serve..."
  install -Dm755 "$KIWIX_SRC" "${OPT_DIR}/kiwix-serve"
fi

echo "4/4 — Redémarrage des services et contrôle HTTP..."
systemctl restart caddy
if [ -x "${OPT_DIR}/InsertechEvenements-linux-x64" ]; then
  systemctl restart insertech-compagnon.service
fi

for _ in $(seq 1 25); do
  if curl -fsS http://127.0.0.1:8080 >/dev/null 2>&1; then
    echo "OK — Caddy répond HTTP 200 sur http://127.0.0.1:8080"
    exit 0
  fi
  sleep 0.2
done

echo "Attention : Caddy ne répond pas encore sur http://127.0.0.1:8080." >&2
exit 1
