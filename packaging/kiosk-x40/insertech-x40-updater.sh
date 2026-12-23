#!/usr/bin/env bash
# Mise à jour automatique silencieuse (et manuelle) pour les serveurs hôtes Debian 13 (Dynabook X40).
# - --boot   : aucune requête réseau ; applique uniquement une mise à jour déjà téléchargée et vérifiée.
# - --auto   : vérifie GitHub Releases, télécharge + contrôle SHA-256, applique si aucune session n'est active (sinon diffère).
# - --manual : vérifie/télécharge (réutilise le stage si déjà prêt) et applique immédiatement avec rollback automatique.
set -euo pipefail

MODE="${1:---auto}"
case "$MODE" in
  --boot|--auto|--manual) ;;
  *)
    echo "Usage : $0 [--boot|--auto|--manual]" >&2
    exit 2
    ;;
esac

if [ "$(id -u)" -ne 0 ]; then
  echo "Ce script doit être exécuté en root." >&2
  exit 1
fi

REPO="Bountam/evenements"
API_URL="https://api.github.com/repos/${REPO}/releases/latest"
DOWNLOAD_PREFIX="https://github.com/${REPO}/releases/download/"
OPT_DIR="/opt/evenements"
VERSION_FILE="${OPT_DIR}/version.txt"
BIN_PATH="${OPT_DIR}/InsertechEvenements-linux-x64"
STATE_DIR="/var/lib/insertech-updater"
STATUS_FILE="${STATE_DIR}/status.json"
STAGED_DIR="${STATE_DIR}/staged"
READY_FILE="${STAGED_DIR}/ready.json"
WORK_DIR="${STATE_DIR}/work"
KIOSK_USER="kiosk"
KIOSK_DATA="/home/${KIOSK_USER}/.local/share/InsertechEvenements"
SESSION_FILE="${KIOSK_DATA}/session-active.json"
STOCKAGE_FILE="${KIOSK_DATA}/stockage.txt"
LOCK_FILE="/run/insertech-x40-updater.lock"
BUSY_MAX_AGE_SECONDS=180

mkdir -p "$OPT_DIR" "$STATE_DIR"
chmod 0755 "$STATE_DIR"

exec 9>"$LOCK_FILE"
if ! flock -n 9; then
  echo "Une vérification/mise à jour Insertech est déjà en cours."
  exit 0
fi

now_iso() {
  date -u +"%Y-%m-%dT%H:%M:%SZ"
}

get_installed_version() {
  local v=""
  if [ -f "$VERSION_FILE" ]; then
    v="$(tr -d '[:space:]' < "$VERSION_FILE" | sed 's/^[vV]//')"
  fi
  if [[ "$v" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]]; then
    printf '%s' "$v"
    return 0
  fi
  if [ -x "$BIN_PATH" ]; then
    v="$(DOTNET_SYSTEM_GLOBALIZATION_INVARIANT=1 timeout 5 "$BIN_PATH" --version 2>/dev/null | tr -d '[:space:]' | sed 's/^[vV]//' || true)"
    if [[ "$v" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]]; then
      printf '%s' "$v"
      return 0
    fi
  fi
  printf '0.0.0'
}

write_status() {
  python3 - "$STATUS_FILE" "$@" <<'PY'
import json
import os
import sys

status_path = sys.argv[1]
updates = {}
for arg in sys.argv[2:]:
    if "=" not in arg:
        continue
    key, raw = arg.split("=", 1)
    if raw == "__NULL__":
        updates[key] = None
    elif raw == "__TRUE__":
        updates[key] = True
    elif raw == "__FALSE__":
        updates[key] = False
    else:
        updates[key] = raw

data = {}
if os.path.exists(status_path):
    try:
        with open(status_path, "r", encoding="utf-8") as f:
            loaded = json.load(f)
            if isinstance(loaded, dict):
                data = loaded
    except Exception:
        data = {}

data.update(updates)
tmp = status_path + ".tmp"
with open(tmp, "w", encoding="utf-8") as f:
    json.dump(data, f, ensure_ascii=False, indent=2)
    f.write("\n")
os.chmod(tmp, 0o644)
os.replace(tmp, status_path)
PY
}

compare_semver() {
  python3 - "$1" "$2" <<'PY'
import sys

def parse(v):
    parts = v.strip().lstrip("vV").split(".")
    if len(parts) != 3 or not all(p.isdigit() for p in parts):
        return None
    return tuple(int(p) for p in parts)

a, b = parse(sys.argv[1]), parse(sys.argv[2])
if a is None or b is None:
    print("err")
elif a > b:
    print("gt")
elif a < b:
    print("lt")
else:
    print("eq")
PY
}

is_session_busy() {
  python3 - "$SESSION_FILE" "$BUSY_MAX_AGE_SECONDS" <<'PY'
import json
import os
import sys
import time

path = sys.argv[1]
max_age = int(sys.argv[2])
if not os.path.exists(path):
    sys.exit(1)
try:
    with open(path, "r", encoding="utf-8") as f:
        data = json.load(f)
    busy = data.get("busy") is True
    updated_at = int(data.get("updatedAt", 0))
    if busy and updated_at > 0 and (int(time.time()) - updated_at) < max_age:
        sys.exit(0)
except Exception:
    pass
sys.exit(1)
PY
}

staged_version_if_valid() {
  if [ ! -f "$READY_FILE" ] || [ ! -f "${STAGED_DIR}/dist/index.html" ] || [ ! -f "${STAGED_DIR}/InsertechEvenements-linux-x64" ]; then
    return 1
  fi
  python3 - "$READY_FILE" <<'PY'
import json
import re
import sys

try:
    with open(sys.argv[1], "r", encoding="utf-8") as f:
        data = json.load(f)
    ver = str(data.get("version", "")).strip().lstrip("vV")
    if re.fullmatch(r"\d+\.\d+\.\d+", ver):
        print(ver)
        sys.exit(0)
except Exception:
    pass
sys.exit(1)
PY
}

health_check_runtime() {
  local i port token
  for i in $(seq 1 50); do
    if curl -fsS --max-time 2 http://127.0.0.1:8080 >/dev/null 2>&1 &&
       systemctl is-active --quiet insertech-compagnon.service &&
       [ -s "$STOCKAGE_FILE" ]; then
      port="$(sed -n '1p' "$STOCKAGE_FILE" | tr -d '[:space:]')"
      token="$(sed -n '2p' "$STOCKAGE_FILE" | tr -d '[:space:]')"
      if [[ "$port" =~ ^[0-9]+$ ]] && [ -n "$token" ] &&
         curl -fsS --max-time 2 "http://127.0.0.1:${port}/ping?cle=${token}" >/dev/null 2>&1; then
        return 0
      fi
    fi
    sleep 0.2
  done
  return 1
}

install_cached_apk() {
  local apk_file="$1"
  local version="$2"
  local apk_dir="${KIOSK_DATA}/apk"
  [ -f "$apk_file" ] || return 0
  mkdir -p "$apk_dir"
  install -m 0644 "$apk_file" "${apk_dir}/latest.apk.tmp"
  mv -f "${apk_dir}/latest.apk.tmp" "${apk_dir}/latest.apk"
  python3 - "${apk_dir}/latest.apk" "${apk_dir}/meta.json" "$version" <<'PY'
import hashlib
import json
import os
import sys
import time

apk_path, meta_path, version = sys.argv[1], sys.argv[2], sys.argv[3].strip().lstrip("vV")
parts = version.split(".")
version_code = int(parts[0]) * 10000 + int(parts[1]) * 100 + int(parts[2])
h = hashlib.sha256()
with open(apk_path, "rb") as f:
    for chunk in iter(lambda: f.read(1024 * 1024), b""):
        h.update(chunk)
meta = {
    "version": version,
    "versionCode": version_code,
    "sha256": h.hexdigest(),
    "size": os.path.getsize(apk_path),
    "updatedAt": int(time.time() * 1000),
}
tmp = meta_path + ".tmp"
with open(tmp, "w", encoding="utf-8") as f:
    json.dump(meta, f)
os.replace(tmp, meta_path)
PY
  chown -R "${KIOSK_USER}:${KIOSK_USER}" "$apk_dir"
}

restore_previous() {
  if [ -d "${OPT_DIR}/dist.prev" ]; then
    rm -rf "${OPT_DIR}/dist.rollback"
    if [ -d "${OPT_DIR}/dist" ]; then
      mv "${OPT_DIR}/dist" "${OPT_DIR}/dist.rollback"
    fi
    mv "${OPT_DIR}/dist.prev" "${OPT_DIR}/dist"
    rm -rf "${OPT_DIR}/dist.rollback"
  fi
  if [ -f "${OPT_DIR}/InsertechEvenements-linux-x64.prev" ]; then
    install -Dm755 "${OPT_DIR}/InsertechEvenements-linux-x64.prev" "$BIN_PATH"
    rm -f "${OPT_DIR}/InsertechEvenements-linux-x64.prev"
  fi
  if [ -f "${OPT_DIR}/version.prev" ]; then
    cp -f "${OPT_DIR}/version.prev" "$VERSION_FILE"
    rm -f "${OPT_DIR}/version.prev"
  else
    rm -f "$VERSION_FILE"
  fi
  systemctl restart caddy || true
  systemctl restart insertech-compagnon.service || true
}

apply_staged() {
  local apply_mode="$1"
  local target_ver
  target_ver="$(staged_version_if_valid)" || {
    write_status \
      "state=error" \
      "error=Paquet de mise à jour incomplet ou corrompu." \
      "message=Paquet de mise à jour invalide." \
      "needsReload=__FALSE__"
    return 1
  }

  write_status \
    "state=applying" \
    "stagedVersion=${target_ver}" \
    "message=Installation de la version ${target_ver} en cours…" \
    "error=__NULL__"

  rm -rf "${OPT_DIR}/dist.prev" "${OPT_DIR}/dist.new" "${OPT_DIR}/InsertechEvenements-linux-x64.prev" "${OPT_DIR}/version.prev"

  if [ -d "${OPT_DIR}/dist" ]; then
    cp -a "${OPT_DIR}/dist" "${OPT_DIR}/dist.prev"
  fi
  if [ -f "$BIN_PATH" ]; then
    cp -a "$BIN_PATH" "${OPT_DIR}/InsertechEvenements-linux-x64.prev"
  fi
  if [ -f "$VERSION_FILE" ]; then
    cp -a "$VERSION_FILE" "${OPT_DIR}/version.prev"
  fi

  cp -a "${STAGED_DIR}/dist" "${OPT_DIR}/dist.new"
  chown -R root:root "${OPT_DIR}/dist.new"
  chmod -R a+rX "${OPT_DIR}/dist.new"
  if [ -d "${OPT_DIR}/dist" ]; then
    mv "${OPT_DIR}/dist" "${OPT_DIR}/dist.old"
  fi
  mv "${OPT_DIR}/dist.new" "${OPT_DIR}/dist"
  rm -rf "${OPT_DIR}/dist.old"

  if [ "$apply_mode" = "runtime" ]; then
    systemctl stop insertech-compagnon.service || true
  fi
  install -Dm755 "${STAGED_DIR}/InsertechEvenements-linux-x64" "$BIN_PATH"
  printf '%s\n' "$target_ver" > "${VERSION_FILE}.tmp"
  chmod 0644 "${VERSION_FILE}.tmp"
  mv -f "${VERSION_FILE}.tmp" "$VERSION_FILE"

  if [ -f "${STAGED_DIR}/InsertechEvenements-Android.apk" ]; then
    install_cached_apk "${STAGED_DIR}/InsertechEvenements-Android.apk" "$target_ver" || true
  fi

  if [ "$apply_mode" = "runtime" ]; then
    systemctl restart caddy || true
    systemctl restart insertech-compagnon.service || true

    if ! health_check_runtime; then
      restore_previous
      local restored_ver
      restored_ver="$(get_installed_version)"
      write_status \
        "state=rollback" \
        "installedVersion=${restored_ver}" \
        "stagedVersion=__NULL__" \
        "needsReload=__FALSE__" \
        "error=Le contrôle de santé après mise à jour vers v${target_ver} a échoué ; la version précédente (v${restored_ver}) a été restaurée." \
        "message=Rollback effectué vers la version v${restored_ver}."
      rm -rf "$STAGED_DIR"
      return 1
    fi
  fi

  rm -rf "$STAGED_DIR" "${OPT_DIR}/dist.prev" "${OPT_DIR}/InsertechEvenements-linux-x64.prev" "${OPT_DIR}/version.prev"

  local applied_at needs_reload msg
  applied_at="$(now_iso)"
  if [ "$apply_mode" = "runtime" ]; then
    needs_reload="__TRUE__"
    msg="Version ${target_ver} installée. Rechargez l'interface pour l'activer."
  else
    needs_reload="__FALSE__"
    msg="Version ${target_ver} installée au démarrage."
  fi

  write_status \
    "state=up_to_date" \
    "installedVersion=${target_ver}" \
    "stagedVersion=__NULL__" \
    "lastAppliedVersion=${target_ver}" \
    "lastAppliedAt=${applied_at}" \
    "needsReload=${needs_reload}" \
    "error=__NULL__" \
    "message=${msg}"
}

download_and_stage_release() {
  local release_json="$1"
  local remote_ver="$2"

  rm -rf "$WORK_DIR"
  mkdir -p "$WORK_DIR"

  local urls_out
  urls_out="$(python3 - "$release_json" "$DOWNLOAD_PREFIX" <<'PY'
import json
import sys

with open(sys.argv[1], "r", encoding="utf-8") as f:
    data = json.load(f)
prefix = sys.argv[2]
assets = {a.get("name"): a.get("browser_download_url", "") for a in data.get("assets", []) if isinstance(a, dict)}

def check(name, required):
    url = assets.get(name, "")
    if not url or not url.startswith(prefix):
        if required:
            raise SystemExit(f"Asset manquant ou URL refusée : {name}")
        return ""
    return url

print(check("SHA256SUMS.txt", True))
print(check("InsertechEvenements-PWA-Android.zip", True))
print(check("InsertechEvenements-linux-x64", True))
print(check("InsertechEvenements-Android.apk", False))
PY
)" || {
    write_status \
      "state=error" \
      "error=Fichiers requis absents ou URL invalide dans la release GitHub." \
      "message=Impossible de préparer la mise à jour v${remote_ver}."
    rm -rf "$WORK_DIR"
    return 1
  }

  local sums_url zip_url bin_url apk_url
  sums_url="$(sed -n '1p' <<< "$urls_out")"
  zip_url="$(sed -n '2p' <<< "$urls_out")"
  bin_url="$(sed -n '3p' <<< "$urls_out")"
  apk_url="$(sed -n '4p' <<< "$urls_out")"

  write_status \
    "state=downloading" \
    "remoteVersion=${remote_ver}" \
    "message=Téléchargement de la version ${remote_ver} en cours…" \
    "error=__NULL__"

  curl -fsSL --connect-timeout 10 --max-time 60 "$sums_url" -o "${WORK_DIR}/SHA256SUMS.txt"
  curl -fsSL --connect-timeout 10 --max-time 180 "$zip_url" -o "${WORK_DIR}/InsertechEvenements-PWA-Android.zip"
  curl -fsSL --connect-timeout 10 --max-time 300 "$bin_url" -o "${WORK_DIR}/InsertechEvenements-linux-x64"
  if [ -n "$apk_url" ]; then
    curl -fsSL --connect-timeout 10 --max-time 300 "$apk_url" -o "${WORK_DIR}/InsertechEvenements-Android.apk" || rm -f "${WORK_DIR}/InsertechEvenements-Android.apk"
  fi

  # Vérification stricte SHA-256 + extraction anti zip-slip + contrôle ELF & version
  python3 - "$WORK_DIR" "$remote_ver" <<'PY'
import hashlib
import json
import os
import re
import subprocess
import sys
import zipfile

work_dir, remote_ver = sys.argv[1], sys.argv[2]
sums_path = os.path.join(work_dir, "SHA256SUMS.txt")
expected = {}
with open(sums_path, "r", encoding="utf-8") as f:
    for line in f:
        line = line.strip()
        if not line:
            continue
        parts = line.split()
        if len(parts) < 2:
            continue
        digest = parts[0].lower()
        name = parts[-1].lstrip("*").split("/")[-1]
        if re.fullmatch(r"[0-9a-f]{64}", digest):
            expected[name] = digest

def verify_file(fname, required=True):
    fpath = os.path.join(work_dir, fname)
    if not os.path.exists(fpath):
        if required:
            raise SystemExit(f"Fichier manquant : {fname}")
        return False
    if fname not in expected:
        raise SystemExit(f"Empreinte SHA-256 absente de SHA256SUMS.txt : {fname}")
    h = hashlib.sha256()
    with open(fpath, "rb") as f:
        for chunk in iter(lambda: f.read(1024 * 1024), b""):
            h.update(chunk)
    actual = h.hexdigest().lower()
    if actual != expected[fname]:
        raise SystemExit(f"Empreinte SHA-256 invalide pour {fname}")
    return True

verify_file("InsertechEvenements-PWA-Android.zip", True)
verify_file("InsertechEvenements-linux-x64", True)
has_apk = verify_file("InsertechEvenements-Android.apk", False)

# Vérification binaire ELF
bin_path = os.path.join(work_dir, "InsertechEvenements-linux-x64")
if os.path.getsize(bin_path) < 1024 * 1024:
    raise SystemExit("Binaire Linux anormalement petit.")
with open(bin_path, "rb") as f:
    if f.read(4) != b"\x7fELF":
        raise SystemExit("Le fichier téléchargé n'est pas un binaire ELF valide.")
os.chmod(bin_path, 0o755)
try:
    env = dict(os.environ, DOTNET_SYSTEM_GLOBALIZATION_INVARIANT="1")
    out = subprocess.check_output(["timeout", "5", bin_path, "--version"], env=env, stderr=subprocess.DEVNULL, text=True).strip().lstrip("vV")
    if re.fullmatch(r"\d+\.\d+\.\d+", out) and out != remote_ver:
        raise SystemExit(f"Incohérence de version du binaire : {out} != {remote_ver}")
except subprocess.CalledProcessError:
    pass

# Extraction sécurisée anti zip-slip
dist_dir = os.path.join(work_dir, "dist")
os.makedirs(dist_dir, exist_ok=True)
zip_path = os.path.join(work_dir, "InsertechEvenements-PWA-Android.zip")
root_real = os.path.realpath(dist_dir)
with zipfile.ZipFile(zip_path, "r") as zf:
    for info in zf.infolist():
        name = info.filename.replace("\\", "/")
        if name.startswith("/") or ".." in name.split("/"):
            raise SystemExit(f"Chemin interdit dans l'archive : {name}")
        target = os.path.realpath(os.path.join(dist_dir, name))
        if target != root_real and not target.startswith(root_real + os.sep):
            raise SystemExit(f"Tentative de zip-slip bloquée : {name}")
        if info.is_dir():
            os.makedirs(target, exist_ok=True)
        else:
            os.makedirs(os.path.dirname(target), exist_ok=True)
            with zf.open(info) as src, open(target, "wb") as dst:
                dst.write(src.read())

index_html = os.path.join(dist_dir, "index.html")
if not os.path.isfile(index_html) or os.path.getsize(index_html) < 10 * 1024:
    raise SystemExit("dist/index.html absent ou trop petit.")

with open(os.path.join(work_dir, "ready.json"), "w", encoding="utf-8") as f:
    json.dump({"version": remote_ver, "hasApk": has_apk}, f)
PY

  rm -rf "$STAGED_DIR"
  mkdir -p "$STAGED_DIR"
  mv "${WORK_DIR}/dist" "${STAGED_DIR}/dist"
  mv "${WORK_DIR}/InsertechEvenements-linux-x64" "${STAGED_DIR}/InsertechEvenements-linux-x64"
  if [ -f "${WORK_DIR}/InsertechEvenements-Android.apk" ]; then
    mv "${WORK_DIR}/InsertechEvenements-Android.apk" "${STAGED_DIR}/InsertechEvenements-Android.apk"
  fi
  mv "${WORK_DIR}/ready.json" "${READY_FILE}"
  rm -rf "$WORK_DIR"
}

# --- Exécution selon le mode ---
INSTALLED_VER="$(get_installed_version)"

if [ "$MODE" = "--boot" ]; then
  if STAGED_VER="$(staged_version_if_valid)"; then
    if [ "$(compare_semver "$STAGED_VER" "$INSTALLED_VER")" = "gt" ]; then
      apply_staged boot
    else
      rm -rf "$STAGED_DIR"
      write_status \
        "installedVersion=${INSTALLED_VER}" \
        "stagedVersion=__NULL__" \
        "needsReload=__FALSE__" \
        "state=up_to_date" \
        "message=Poste à jour (v${INSTALLED_VER})."
    fi
  else
    write_status \
      "installedVersion=${INSTALLED_VER}" \
      "needsReload=__FALSE__"
  fi
  exit 0
fi

CHECKED_AT="$(now_iso)"
RELEASE_JSON="$(mktemp)"
trap 'rm -f "$RELEASE_JSON"' EXIT

HTTP_CODE="$(curl -sS --connect-timeout 5 --max-time 12 -H "Accept: application/vnd.github+json" -H "User-Agent: InsertechEvenements-X40-Updater" -o "$RELEASE_JSON" -w "%{http_code}" "$API_URL" 2>/dev/null || echo "000")"
if [ "$HTTP_CODE" != "200" ]; then
  # Hors ligne ou limite GitHub : ne pas écraser une mise à jour déjà stagée
  if [ "$MODE" = "--manual" ]; then
    if STAGED_VER="$(staged_version_if_valid)"; then
      apply_staged runtime
      exit $?
    fi
    write_status \
      "lastCheckedAt=${CHECKED_AT}" \
      "installedVersion=${INSTALLED_VER}" \
      "state=error" \
      "error=GitHub est inaccessible (hors ligne ou limite atteinte)." \
      "message=Vérification impossible pour le moment."
    exit 1
  fi
  if STAGED_VER="$(staged_version_if_valid)"; then
    write_status "lastCheckedAt=${CHECKED_AT}" "installedVersion=${INSTALLED_VER}" "stagedVersion=${STAGED_VER}"
  else
    write_status "lastCheckedAt=${CHECKED_AT}" "installedVersion=${INSTALLED_VER}"
  fi
  exit 0
fi

REMOTE_VER="$(python3 - "$RELEASE_JSON" <<'PY'
import json
import re
import sys

try:
    with open(sys.argv[1], "r", encoding="utf-8") as f:
        data = json.load(f)
    if data.get("draft") is True or data.get("prerelease") is True:
        print("__SKIP__")
        sys.exit(0)
    tag = str(data.get("tag_name", "")).strip()
    m = re.fullmatch(r"[vV]?(\d+\.\d+\.\d+)", tag)
    print(m.group(1) if m else "__INVALID__")
except Exception:
    print("__INVALID__")
PY
)"

if [ "$REMOTE_VER" = "__SKIP__" ] || [ "$REMOTE_VER" = "__INVALID__" ]; then
  write_status "lastCheckedAt=${CHECKED_AT}" "installedVersion=${INSTALLED_VER}"
  exit 0
fi

CMP="$(compare_semver "$REMOTE_VER" "$INSTALLED_VER")"
if [ "$CMP" != "gt" ]; then
  rm -rf "$STAGED_DIR"
  write_status \
    "lastCheckedAt=${CHECKED_AT}" \
    "installedVersion=${INSTALLED_VER}" \
    "remoteVersion=${REMOTE_VER}" \
    "stagedVersion=__NULL__" \
    "state=up_to_date" \
    "error=__NULL__" \
    "message=Poste à jour (v${INSTALLED_VER})."
  exit 0
fi

write_status "lastCheckedAt=${CHECKED_AT}" "installedVersion=${INSTALLED_VER}" "remoteVersion=${REMOTE_VER}"

CURRENT_STAGED="$(staged_version_if_valid || true)"
if [ "$CURRENT_STAGED" != "$REMOTE_VER" ]; then
  download_and_stage_release "$RELEASE_JSON" "$REMOTE_VER" || {
    write_status \
      "state=error" \
      "error=Échec du téléchargement ou de la vérification SHA-256 pour v${REMOTE_VER}." \
      "message=Téléchargement interrompu ou invalide."
    rm -rf "$WORK_DIR"
    exit 1
  }
fi

if [ "$MODE" = "--auto" ] && is_session_busy; then
  write_status \
    "state=staged" \
    "installedVersion=${INSTALLED_VER}" \
    "remoteVersion=${REMOTE_VER}" \
    "stagedVersion=${REMOTE_VER}" \
    "needsReload=__FALSE__" \
    "error=__NULL__" \
    "message=Version ${REMOTE_VER} téléchargée et prête — sera installée au prochain démarrage ou dès la fin de la session."
  exit 0
fi

apply_staged runtime
