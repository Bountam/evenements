# Déploiement des serveurs hôtes Debian Kiosque (Dynabook X40)

Ce guide explique comment faire évoluer l'image **Debian 13 (trixie)** (`2-Kiosque-pret`) afin que chaque **Dynabook X40** fonctionne comme **serveur hôte complet** :

- **Régie Admin** sur l'écran du portable + **Écran Public plein écran** automatique sur la TV branchée en HDMI (`labwc` + `wlr-randr`).
- **Compagnon Linux headless** (`insertech-compagnon.service` sur `127.0.0.1:47615`) : sauvegarde persistante SQLite, découverte des tablettes LAN, relais iFixit/Kiwix/Restarters, optimisation vidéo `ffmpeg` HD H.264 + streaming HTTP `206`, distribution d'APK.
- **Panneau *Réglages → Poste Kiosque*** directement dans l'application (Wi-Fi sans `tty2`, sortie/volume audio PipeWire, modes d'écran HDMI, redémarrage et extinction propres avec sauvegarde SQLite).

---

## 1. Fichiers fournis (`packaging/kiosk-x40/`)

| Fichier | Rôle |
| --- | --- |
| `Caddyfile` | Sert `/opt/evenements/dist` sur `http://127.0.0.1:8080` avec `Cache-Control: no-cache` sur `/index.html` et `/sw.js`. |
| `insertech-compagnon.service` | Lance `/opt/evenements/InsertechEvenements-linux-x64 --headless --port=47615 --data-dir=/home/kiosk/.local/share/InsertechEvenements`. |
| `50-insertech-kiosk.rules` | Règle Polkit minimale autorisant `kiosk` à piloter NetworkManager et `poweroff`/`reboot`. |
| `labwc-rc.xml` | Place automatiquement la fenêtre **`Écran Public — Insertech`** en plein écran sans bordure sur la TV HDMI. |
| `labwc-autostart` | Active le double écran étendu, attend Caddy et `stockage.txt`, puis lance Chromium Wayland avec VA-API (`intel-media-va-driver`), audio autoplay et anti-bridage. |
| `install-kiosk-x40.sh` | Script idempotent qui migre `2-Kiosque-pret` (`cage` → `labwc` + compagnon + `ffmpeg` + PipeWire + Polkit). |
| `update-x40-app.sh` | Script 1 commande pour déployer un nouveau `dist/` et/ou binaire `InsertechEvenements-linux-x64`. |

---

## 2. Migrer la VM `2-Kiosque-pret`

1. Restaurer l'instantané VirtualBox **`2-Kiosque-pret`**, démarrer la VM et se connecter en SSH (`tech`).
2. Depuis Windows PowerShell, transférer le kit, le dossier `dist/` et le binaire Linux de la release :

```powershell
scp -r packaging/kiosk-x40 tech@<IP_VM>:/tmp/kiosk-x40
scp -r dist tech@<IP_VM>:/tmp/dist
scp InsertechEvenements-linux-x64 tech@<IP_VM>:/tmp/InsertechEvenements-linux-x64
```

3. Sur la VM (`tech`), lancer l'installation puis le déploiement applicatif :

```bash
sudo bash /tmp/kiosk-x40/install-kiosk-x40.sh /tmp/kiosk-x40
sudo bash /tmp/kiosk-x40/update-x40-app.sh /tmp/dist /tmp/InsertechEvenements-linux-x64
```

*(Optionnel : passez aussi le chemin vers `kiwix-serve` en 3e argument de `update-x40-app.sh` pour activer les archives `.zim` hors-ligne.)*

4. Vérifier que les deux services tournent :

```bash
systemctl status caddy insertech-compagnon.service --no-pager
cat /home/kiosk/.local/share/InsertechEvenements/stockage.txt
```

---

## 3. Utilisation sur le terrain (double écran HDMI)

1. Brancher le câble HDMI sur la TV/projecteur et allumer le X40.
2. `labwc-autostart` étend automatiquement l'affichage (`eDP-1` à gauche, `HDMI-A-*` à droite) et ouvre la console Admin sur le portable avec `?stockage=47615&cle=...`.
3. Dans l'application, cliquer sur **Projecteur** (onglet **Public** ou **Réglages → Poste Kiosque**) : la fenêtre **`Écran Public — Insertech`** s'ouvre plein écran sans bordure sur la TV HDMI.
4. Dans **Réglages → Poste Kiosque**, vous pouvez sans quitter l'interface :
   - **Wi-Fi :** rechercher les réseaux et vous connecter au routeur dédié ou au Wi-Fi du lieu.
   - **Écrans & HDMI :** basculer entre *Étendu (Régie + TV HDMI)*, *Portable seul* ou *TV / Projecteur seul*.
   - **Audio :** choisir la sortie HDMI ou haut-parleurs, ajuster le volume et couper/rétablir le son.
   - **Alimentation :** redémarrer ou éteindre proprement le X40 (sauvegarde SQLite automatique avant fermeture).

---

## 4. Mettre à jour et re-sceller pour Clonezilla

```bash
sudo apt-get clean
sudo truncate -s 0 /etc/machine-id
sudo ln -sf /etc/machine-id /var/lib/dbus/machine-id
sudo rm -rf /tmp/kiosk-x40 /tmp/dist /tmp/InsertechEvenements-linux-x64
sudo poweroff
```

Capturer ensuite avec Clonezilla vers un nouveau dossier daté sans espace (ex. `debian-kiosque-x40-v1.12`).

> **Note importante vidéo :** si une vidéo avait été importée sur une version antérieure (`1080p High`), réimportez-la une seule fois depuis **Réglages → Configuration de l'écran public** afin que `ffmpeg` la convertisse avec le profil fluide **`HD 720p Main fastdecode` + images-clés toutes les 2 s**.
