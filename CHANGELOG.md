# Journal des modifications (Changelog)

Toutes les évolutions notables d'**Insertech — Tableau de bords événementiel** depuis la version **1.4.0** sont documentées ici.

---

## [1.14.2] — 2026-12-22

### Amélioré
- **Page unique « Import / Export & Restarters » (`src/components/admin/DataExchangeHub.tsx`) :**
  - Regroupement complet des importations (fichiers Odoo/Excel/CSV/JSON + calendrier Restarters.net), exportations (Odoo 17 `event.event` & `event.registration`, Rapports d'impact, Bilan consolidé, Contacts Loi 25, Sauvegarde JSON multi-événements + SQLite) et fonctions Restarters.net / ORDS v0.3 sur une seule page partagée.
  - Remplacement des 5 entrées dispersées du menu administrateur de la Tour de contrôle (`AdminControlTower.tsx`) par une seule entrée `Import / Export & Restarters`, unification dans `AdminSettingsHub.tsx`, et suppression des doublons dans `ImpactReportModal.tsx`, `EventCreationWizard.tsx` et `MultiEventControlBar.tsx`.

---

## [1.14.1] — 2026-12-22

### Amélioré & Corrigé
- **Workflow Odoo 17 CE à 2 fichiers dédiés (`src/utils/odooEventExchange.ts`, `src/utils/universalImport.ts`, `src/types.ts`) :**
  - **`event.event` (12 colonnes + `id` externe, noms techniques Odoo)** : `id`, `name`, `stage_id`, `event_type_id`, `tag_ids`, `website_id`, `is_published`, `lang`, `date_begin`, `date_end`, `address_id`, `user_id`, `organizer_id` — export sur 1 seule ligne par événement avec étiquettes jointes par virgules (`SNR26,RÉPAROTHON,MONTRÉAL,TOUT PUBLIC`), rétrocompatible à l'import avec les étiquettes empilées, les en-têtes FR et l'ancien format 28 colonnes.
  - **`event.registration` (8 colonnes)** : `id`, `event_id/id`, `event_ticket_id/id`, `email`, `name`, `state`, `phone`, `registration_answer_ids` — détection automatique, colonne `id.1` ignorée, fusion prioritaire par `event_id/id` et `odooRegistrationId`, conservation des billets vides sur inscrits existants, héritage du billet par défaut pour les walk-ins, et réexport avec case optionnelle `Inclure les réponses (registration_answer_ids)` (décochée par défaut pour réimport direct des statuts dans Odoo 17 CE).
- **Interface Admin & Impact (`src/components/shared/ImportPreviewModal.tsx`, `src/components/shared/ImpactReportModal.tsx`, `src/components/admin/AdminControlTower.tsx`, `src/components/shared/MultiEventControlBar.tsx`, `src/components/admin/AdminSettingsHub.tsx`) :** badges distincts `Odoo Événements (event.event)` / `Odoo Participants (event.registration)` et boutons dédiés **Événements Odoo** et **Participants Odoo** (`.xlsx`/`.csv`).

---

## [1.14.0] — 2026-12-22

### Ajouté & Amélioré
- **Import / Export Odoo hors-ligne au format 28 colonnes `event.event` (`src/utils/odooEventExchange.ts`, `src/utils/csv.ts`, `src/utils/excel.ts`) :**
  - Importation `.xlsx` et `.csv` multi-événements et multi-lignes (billets `Participant` / `Bénévole`, réponses multi-lignes `Nom`, `Courriel`, `Téléphone`, `Code postal`, `J'accepte`), préservation de l'`ID externe` si présent, récupération automatique des téléphones en notation scientifique depuis les réponses brutes, correction OCR des codes postaux canadiens (`H1KOK6` → `H1K 0K6`), exclusion par défaut des `Annulé` et déduplication exacte préservant les familles partageant un même courriel.
  - Exportation Odoo 28 colonnes (`.xlsx` et `.csv`) pour 1 événement (Centre de Rapport d'Impact, Réglages) ou plusieurs événements (Tour de contrôle, barre multi-événements), avec statuts `Présent` / `Inscrit`, recalcul des places utilisées et restitution des réponses.
- **Parcours terrain Préinscrits Odoo (`src/components/shared/PreRegisteredPicker.tsx`, `src/components/matrices/ReparothonMatrix.tsx`, `src/components/matrices/InstallFestMatrix.tsx`) :**
  - Bandeau et recherche rapide à l'Accueil (hors mode Kiosque Loi 25) : 1 tap pré-remplit les coordonnées et consentements et marque la présence synchronisée en LAN sans polluer la file des réparateurs avec les absents.
- **Modale d'importation unifiée, fusion intelligente & sauvegarde JSON multi-événements (`src/utils/universalImport.ts`, `src/components/shared/ImportPreviewModal.tsx`, `src/utils/backupFile.ts`) :**
  - Détection automatique (Odoo, JSON v1/v2, Excel/CSV, Markdown, LaTeX), aperçu éditable sur les 8 types d'activités, fusion intelligente sans écrasement des données terrain, et sauvegarde/restauration JSON multi-événements (`v2.0`) pour le transfert entre postes X40.
- **Fiabilisation des exports (`src/utils/impactReport.ts`, `src/utils/contactExport.ts`) :** unification via `saveFile()` (PC + Android `Documents/Insertech`) et déduplication multi-appareils des préinscrits liés.

---

## [1.11.4] — 2026-12-17

### Ajouté & Amélioré
- **Optimisation vidéo `ffmpeg` à l'envoi & streaming disque HTTP `206` (`launcher/PublicMediaCompanion.cs`, `launcher/StorageCompanion.cs`) :**
  - Réception des vidéos jusqu'à 3 Go par morceaux de 8 Mo (`/public-media/upload-init`, `upload-chunk`, `upload-finish`), conversion asynchrone via `ffmpeg` en **MP4 1080p H.264 30 ips (`yuv420p`), audio AAC stéréo, `-movflags +faststart`** (suivi via `/public-media/status` et `/public-media/list`) et stockage versionné sous `%LOCALAPPDATA%\InsertechEvenements\public-media\` (repli sans conversion si l'exécutable est lancé sans installeur).
  - Diffusion directe depuis le disque en **HTTP `206 Partial Content`** (`Accept-Ranges: bytes`) via `/public-media/stream`, sans passer par IndexedDB.
- **Empaquetage `ffmpeg` dans les installeurs PC (`.github/workflows/build.yml`, `packaging/windows/installer.nsi`, `packaging/linux/build-deb.sh`) :** téléchargement et intégration automatique de `ffmpeg.exe` / `ffmpeg` dans l'installeur Windows NSIS et le paquet `.deb` Linux.
- **Interface Admin & lecteur Écran Public (`src/utils/publicMedia.ts`, `src/components/admin/AdminSettingsHub.tsx`, `src/components/shared/PublicEngagementShowcase.tsx`, `src/App.tsx`, `src/types.ts`, `tests/tablette-ecran-public.spec.ts`) :**
  - Barre de progression en direct pendant l'envoi et la conversion `ffmpeg`, nettoyage automatique d'un ancien `Blob` IndexedDB une fois la vidéo prête sur disque (tout en conservant le repli IndexedDB en navigateur/PWA) et propagation des paramètres `?stockage`/`?cle` vers la fenêtre Projecteur (`?vue=public`).

---

## [1.11.3] — 2026-12-16

### Amélioré & Corrigé
- **Fluidité et stabilité des vidéos sur l'Écran Public (`src/components/shared/PublicEngagementShowcase.tsx`, `src/index.css`, `src/components/shared/HolidayDecorations.tsx`, `tests/tablette-ecran-public.spec.ts`) :**
  - Remplacement de `holiday-frosted-card` (`backdrop-filter: blur(8px)`) par une surface GPU dédiée `.public-video-surface` sans `backdrop-filter` et ajout de `.public-video-element` (`transform: translateZ(0)`), transition par opacité seule sans `scale(...)` et isolation `contain: strict` sur la couche des flocons afin de préserver le décodage matériel vidéo.
  - Capture de vignette différée hors fil principal via `requestIdleCallback` (`maxW = 320`, JPEG `0.6`), cadence de synchro réduite à `2000 ms` (seuil miroir à `10 s`), libération explicite du décodeur matériel au changement de diapositive et suppression du retour à `currentTime = 0` lors de la bascule audio.
  - Moniteur continu de reprise automatique après gel (`visibilitychange`, micro-avance `currentTime`, rechargement à la position courante puis passage de diapositive si le fichier reste bloqué) et composant enveloppé dans `React.memo`.
- **Maintien du lecteur vidéo lors des courses (`src/components/matrices/TeardownMatrix.tsx`) :** unification de la grille 12 colonnes de l'Écran Public et mémoïsation de `prizes` pour conserver la même instance de `<PublicEngagementShowcase>` lors du départ ou de l'arrêt d'une course.
- **Lanceur PC Windows & Linux (`launcher/Program.cs`) :** ajout des drapeaux Chromium `--disable-background-timer-throttling --disable-renderer-backgrounding --disable-backgrounding-occluded-windows` pour éviter le bridage de la fenêtre Projecteur non focalisée.

---

## [1.11.2] — 2026-12-16

### Ajouté & Amélioré
- **Son activé par défaut sur les vidéos de l'Écran Public (`src/components/shared/PublicEngagementShowcase.tsx`, `src/types.ts`, `src/utils/publicMedia.ts`, `tests/tablette-ecran-public.spec.ts`) :**
  - Les vidéos locales diffusées sur l'Écran Public réel (`!isPreview`, fenêtre Projecteur `?vue=public` et mode plein écran) démarrent désormais avec le son activé (`muted === false`, `volume = 1`), tandis que l'aperçu réduit en console d'administration reste muet pour éviter tout double son.
  - Repli automatique en muet sans blocage si un navigateur refuse l'autoplay sonore (`NotAllowedError`), avec indicateur passif sans élément interactif dans `<main>` et déverrouillage automatique du son dès le premier clic ou touche.
- **Bascule rapide Son activé / Son coupé en régie Admin (`src/components/admin/AdminPublicControlView.tsx`) :** ajout du bouton `Son activé` / `Son coupé` (`videoMuted` persisté dans `event.extraData.publicMediaConfig`) pour les événements `kiosque_concours`.
- **Lanceur PC Windows & Linux (`launcher/Program.cs`) :** ajout du paramètre Chromium `--autoplay-policy=no-user-gesture-required` afin d'autoriser directement la lecture vidéo avec son dès le démarrage de l'application et dans la fenêtre Projecteur.

---

## [1.11.1] — 2026-12-16

### Ajouté & Corrigé
- **Démarrage sans données démo (`src/App.tsx`) :** suppression de l'appel automatique à `seedDemoData` lors de la création d'un événement ; chaque nouvel événement démarre avec 0 participant, 0 ticket et 0 technicien pré-enregistré.
- **Suppression de participant par l'Administrateur (`src/components/admin/AdminDirectView.tsx`, `src/components/shared/ParticipantTimeModal.tsx`, `tests/concours-temps-tirage.spec.ts`) :** ajout de la suppression confirmée d'un participant (en attente, classé ou depuis la modale d'édition) avec libération automatique de sa piste et réplication P2P (toujours interdite côté Animateur Juge).
- **Mise en page `640×360` du cockpit Réparateur (`src/components/matrices/reparothon/ReparateurCockpit.tsx`) :** ajustement de la grille `court:` (`court:grid-rows-[minmax(0,1fr)_auto_auto]`) pour prévenir toute collision sur petit écran paysage lorsque les compteurs de file sont à `0`.

---

## [1.11.0] — 2026-12-16

### Ajouté
- **Initialisation mobile fiable après numérisation d'un code QR (`src/utils/modeLock.ts`, `src/network.ts`, `src/App.tsx`, `src/components/tablette/MobileOnboardingWizard.tsx`, `tests/tablette-qr.spec.ts`) :**
  - Réinitialisation atomique de l'ancienne session/identité mobile (`mobileOnboarded`, `adminUnlocked`, rôle, nom, `TABLET_EVENT_KEY`, événement actif) avant le démarrage du serveur tablette à chaque nouveau scan QR ou saisie manuelle code+clé.
  - Liaison de l'identification au jeton de session `code|clé` (`insertech_mobile_onboarded_session`) : recharger la page durant la même session conserve l'utilisateur connecté, mais toute nouvelle session redéclenche obligatoirement **Événement → Rôle → Nom**.
  - Écran d'attente post-QR sans exposition des anciens événements locaux pendant la synchronisation `INITIAL_SYNC`, affichage du nom de l'événement en cours sur mobile sans troncature, numérotation dynamique (`Étape X sur 2` / `sur 3`) et renommage automatique de la fiche tablette (`Prénom · Rôle` ou `Kiosque`) vue par le PC hôte.
- **Administration Kiosque-concours en 4 onglets ciblés (`src/components/admin/AdminDirectView.tsx`, `tests/concours-temps-tirage.spec.ts`) :**
  - Réorganisation en `Joueurs en attente` (onglet par défaut avec inscription inline et file kiosque), `Joueurs en cours` (chronomètres actifs uniquement), `Joueurs classés` (classement complet) et `Grand Tirage` (prix de participation et tambour de tirage), sans troncature sur cellulaire.
- **Documentation complète alignée sur `1.11.0` :** mise à jour de `README.md`, `GEMINI.md`, `CHANGELOG.md`, `docs/android-verification-tablette.md`, `docs/ecran-public-chromecast.md`, `docs/push-pull-release.md` et `.agents/skills/insertech-mobile-first-design/SKILL.md`.

### Corrigé
- **Persistance des prix du concours (`src/components/admin/AdminSettingsHub.tsx`, `tests/tablette-ecran-public.spec.ts`) :** enregistrement sous `event.extraData.contestPrizes` (avec nettoyage des clés obsolètes `best`/`raffle` à la racine) afin que toute modification reste conservée après rechargement.

---

## [1.10.13] – [1.10.15] — 2026-12-15

### Amélioré
- **Cockpit Animateur Juge Kiosque-concours (`src/components/matrices/concours/JudgeConcoursCockpit.tsx`, `src/network.ts`) :**
  - Trois boutons alignés en haut (`Prêt à jouer`, `Inscrire un joueur`, `Rejouer`), 2 cases fixes devant le juge et affichage en lecture seule des joueurs assignés à un autre juge juste en dessous.
  - Attribution dynamique des pistes à la demande (`autoAllocate: true`), isolation multi-événements (`tracksByEvent`) et suppression des pré-réservations vides `JUDGE_CLAIM`.
- **Écran Public instance maître unique & miroir léger (`src/utils/publicShowcaseSync.ts`, `src/network.ts`, `src/App.tsx`, `src/components/matrices/TeardownMatrix.tsx`, `src/components/shared/PublicEngagementShowcase.tsx`) :**
  - Une seule instance maître diffuse la vitrine (notamment pour les vidéos locales et l'aperçu réduit Admin sur cellulaire/PC) avec illustrations de capsules agrandies et centrées.

---

## [1.10.10] – [1.10.12] — 2026-12-14

### Ajouté & Amélioré
- **Parcours Juge terrain refondu (`JudgeConcoursCockpit.tsx`, `ContactForm.tsx`) :**
  - Bassin de départ commun filtré aux joueurs en attente, reprise d'un chronomètre arrêté par erreur, bouton explicite **Enregistrer le temps**, réessai pour battre son record personnel, podium lecture seule en fin de manche, inscription inline animée sans modale, bouton vert contextuel et validation du courriel obligatoire pour l'infolettre.
  - Réservation résiliente des pistes et suppression de participants/temps réservée exclusivement à `admin`.
- **Vitrine Écran Public haute lisibilité :** cartes Grand prix / Prix de participation et capsules illustrées grand format lisibles à distance même lorsqu'un chronomètre est actif.

---

## [1.10.5] – [1.10.9] — 2026-12-10 à 2026-12-12

### Ajouté & Corrigé
- **Mode Administrateur complet sur cellulaire & APK (`src/App.tsx`, `src/components/admin/AdminPublicControlView.tsx`, `src/components/admin/AdminSettingsHub.tsx`) :** accès mobile complet aux réglages, rôles, Écran Public (télécommande + plein écran) et **aperçu en direct de l'Écran Public** dans la console d'administration sur tous les formats.
- **Médias Écran Public sans contrainte 4K :** correction de tout débordement vertical dans la vitrine, augmentation de la limite vidéo locale à **3 Go**, lecture complète des MP4 4K jusqu'à `onEnded` et retrait du fond violet autour des vidéos.
- **Ambiance Temps des Fêtes 60 FPS (`src/components/shared/HolidayDecorations.tsx`) :** transparence givrée renforcée, neige accumulée sur toutes les cartes (incluant la Tour de contrôle), flocons plus contrastés et poursuite animée **Grinch & Père Noël** au bas de l'Écran Public.

---

## [1.10.4] — 2026-12-08

### Ajouté
- **Mode « Temps des Fêtes » (`src/utils/holidayTheme.ts`, `src/components/shared/HolidayDecorations.tsx`, `src/assets/holiday-frost-corner-*.webp`) :**
  - Ambiance hivernale synchronisée entre le PC hôte, les tablettes et l'Écran Public : guirlande lumineuse, flocons animés GPU (`dvh`), givre cristallin photographique dans les 4 coins sans masquer le texte, transparence givrée clair et sombre (`.holiday-glass-surface`), accumulation de neige alignée sur les cartes (`HolidaySnowCap`) et pastilles festives.
  - Activé automatiquement en décembre avec bascule manuelle 1 clic dans *Réglages > Thème* (`AdminSettingsHub.tsx`).
- **Écran Public Kiosque enrichi & Configuration par glisser-déposer (`src/db.ts` v5 `publicMedia`, `src/utils/publicMedia.ts`, `src/data/insertechImpactFacts.ts`, `src/components/shared/PublicEngagementShowcase.tsx`, `src/components/shared/PublicCapsuleEditorModal.tsx`, `src/components/admin/AdminSettingsHub.tsx`) :**
  - Ajout de 2 emplacements vidéo 100 % hors-ligne (`Vidéo 1`, `Vidéo 2` en MP4/WebM conservés localement dans IndexedDB sans réplication P2P), joués plein cadre (`object-contain`) sans aucun texte jusqu'à leur événement de fin (`onEnded`).
  - Ajout de 4 capsules uniformes et personnalisables appuyées sur les chiffres vérifiés du Rapport Annuel Insertech 2025-2026 (*Capsule économie sociale*, *Capsule économie circulaire*, *Capsule insertion*, *Capsule techno engagé*).
  - Nouvelle section **Configuration de l'écran public** unifiant *Prix du concours*, les 2 vidéos et les 4 capsules dans une liste verticale épurée avec réordonnancement intuitif par **glisser-déposer** (et flèches accessibles), icône œil pour masquer/afficher et durée configurable (`8 s` / `12 s` / `16 s`).
  - Transitions fluides modernes sous `motion/react` (*Ease-Out Expo* + chevauchement sans saut de mise en page + chorégraphie en cascade GPU et respect de `prefers-reduced-motion`).
- **Personnalisation du logo principal et des logos partenaires (`src/utils/partnerLogos.ts`, `src/components/shared/BrandLogo.tsx`, `src/components/admin/AdminSettingsHub.tsx`).**
- **Tuile canonique de choix de rôle 1:1 (`src/components/shared/RoleTileButton.tsx`)** unifiée entre l'accueil tablette et la vue Rôles Admin.

### Amélioré
- **Revue visuelle Kiosque-concours & `DESIGN.md` :** logo principal permanent dans tous les en-têtes sur tous les formats, suppression complète de la troncature `...`, équilibrage `text-balance` des titres multi-lignes, casse phrase uniforme sans `uppercase`, en-tête Écran Public sur 1 ligne sans badge de type superflu, cartes Prix agrandies sur TV 1080p, et micro-copie clarifiée pour l'onboarding tablette, le formulaire kiosque et le cockpit Animateur Juge.

---

## [1.10.3] — 2026-12-06

### Amélioré
- **Rayons de bordure concentriques (`DESIGN.md` v2.2 §2.1, `GEMINI.md`, `SKILL.md`) :**
  - Documentation de la théorie géométrique (`Rayon_interne = max(0, Rayon_externe - Padding)`), des tables de correspondance Tailwind CSS v4 (imbrication serrée vs paliers optiques aérés) et de la convention CSS.
  - Ajout de `@utility rounded-concentric` (`src/index.css`), du helper anti-conflit de cascade `withDefaultRadius` dans les primitives partagées (`Button`, `Card`, `EmptyState`, `Badge`, `TextField`) et de la propagation concentrique sur `MoreMenu`.
  - Refactorisation des 33 composants à conteneurs arrondis imbriqués (`AdminControlTower`, `MultiEventControlBar`, `PrizeCard`, `ReparateurCockpit`, `ReparothonMatrix`, `TicketDiagnosticPanel`, `AccueilQueueView`, `AssistantCockpit`, `AdminMapAndGodMode`, `DiagnosticDecisionTree`, `IfixitGuidesPanel`, `IfixitGuideViewer`, `RepairToolboxPanel`, `JudgeConcoursCockpit`, `GenericMatrix`, `FormateurEvaluationPanel`, `TeardownMatrix`, `AdminDirectView`, `EventCreationWizard`, `EventIconSwitcher`, `MatrixSelector`, `PanneauMajTablettes`, `PanneauHote`, `Leaderboard`, `MobileInstallModal`, `OfflineGuidesLibraryModal`, `QrScanner`, `RaffleSpinner`, `RestartersPublishModal`, `SessionQrPanel`, `Stopwatch`, `TabletPinSettings`, `WorkRoleBar`).

---

## [1.10.2] — 2026-12-06

### Tests
- Calcul dynamique des versions futures simulées à partir de `package.json` dans `tests/update-check.spec.ts` afin d'éviter toute rupture lors des montées de version.

---

## [1.10.1] — 2026-12-06

### Sécurité
- **Remédiation complète des alertes Dependabot (`npm audit` : 0 vulnérabilité) :**
  - Remplacement de `xlsx@0.18.5` (vulnérabilités Prototype Pollution et ReDoS sans correctif amont) par `write-excel-file@4.1.1` et `read-excel-file@9.3.24` via le module unifié `src/utils/excel.ts` (`buildXlsxBlob`, `readXlsxFirstSheet`), appliqué à tous les imports/exports `.xlsx` (`App.tsx`, `MatrixSelector.tsx`, `EventCreationWizard.tsx`, `contactExport.ts`, `impactReport.ts`) et aux tests (`tests/contact-form.spec.ts`, `tests/impact-report-ux.spec.ts`).
  - Ajout de `"overrides": { "tar": "^8.1.3" }` dans `package.json` (éliminant les alertes `node-tar` sous `@capacitor/cli`) et mise à jour des dépendances transitives/dev (`cross-spawn@7.1.2`, `ws@8.23.1`, `postcss@8.5.34`, `source-map-js@1.3.0`, `browserslist@4.29.6`, `minimatch@11.0.10`, `vite@6.4.6`).

---

## [1.10.0] — 2026-12-06

### Ajouté
- **Intégration complète Restarters.net API v2 & ORDS v0.3 (`src/services/restartersService.ts`, `src/components/admin/RestartersSettingsCard.tsx`, `src/components/admin/EventCreationWizard.tsx`, `src/components/shared/RestartersPublishModal.tsx`, `launcher/StorageCompanion.cs`) :**
  - Import en 1 clic d'événements à venir ou récents du calendrier Restarters.net (groupe `#29` par défaut, modifiable dans *Réglages > Rapports*) directement depuis l'assistant de création d'événement.
  - Synchronisation hors-ligne de l'historique cumulé du groupe `#29` dans un cache local persistant (actualisable avant l'événement, diffusé via `BroadcastChannel`).
  - Modale de révision éditable et publication idempotente vers Restarters.net (`restartersEventId` / `restartersDeviceId`) pour `reparothon` et `install_fest_linux`, avec mode **Simulation / Aperçu à blanc (`dry_run`)** utilisable sans jeton, anonymisation automatique Loi 25 (`sanitizeTextForRestarters`), option « données structurées uniquement » et relais PC sécurisé `POST /restarters/proxy` dans `StorageCompanion.cs`.
  - Collecte terrain optionnelle et non-bloquante dans `ReparateurCockpit.tsx` : puces 1-tap pour l'obstacle principal à la réparation (`repairBarrier`, si `non_reparable`) et l'âge estimé de l'appareil (`deviceAgeYears`).
  - Exports au standard **Open Repair Data Standard (ORDS) v0.3** (`ords_csv` et `ords_json`) dans `ImpactReportModal.tsx` et colonnes âge/obstacle ajoutées à l'export Excel Réparothon.

### Amélioré
- **Méthodologie ACV & Écran Public haute-engagement (`src/utils/impactReport.ts`, `src/components/matrices/reparothon/PublicEngagementPanel.tsx`, `src/components/matrices/ReparothonMatrix.tsx`, `src/components/admin/AdminPublicControlView.tsx`, `src/components/admin/AdminSettingsHub.tsx`) :**
  - Alignement des facteurs $\text{CO}_2\text{e}$ évités sur la méthodologie **Restart Project / Fixometer LCA 2021** (taux de déplacement `0,5`, poids moyen par catégorie ORDS en repli) et calcul d'équivalences parlantes (km en voiture, allers-retours Montréal–Québec, charges de cellulaire).
  - Carrousel passif à rotation douce de 12 s (zéro élément interactif dans `<main>`) : *Statuts* → *Équivalences CO2e* → *Palmarès du jour* → *Insertech × Restarters depuis 2015*, bandeau *Défi du jour* avec progression et records, et écran de célébration *Victoire Écologique* enrichi.
  - Contrôles de régie (pause/auto 12 s, épinglage de diapositive, objectif du jour) dans `AdminPublicControlView.tsx` et *Réglages > Options de l'activité*.

### Sécurité & Tests
- Extension du garde-fou `scripts/check-bundle-secrets.js` aux variables `VITE_RESTARTERS_API_TOKEN` et `RESTARTERS_API_TOKEN`.
- Ajout de la suite E2E `tests/restarters-ords.spec.ts` couvrant l'import Restarters, la collecte ORDS, l'anonymisation Loi 25 dans les exports ORDS v0.3, la simulation de publication et l'Écran Public enrichi.

---

## [1.9.9] — 2026-12-02

### Ajouté
- **Édition complète des temps du Kiosque-concours (`src/components/shared/ParticipantTimeModal.tsx`, `src/utils/time.ts`, `src/components/admin/AdminDirectView.tsx`, `src/components/matrices/TeardownMatrix.tsx`) :**
  - Bouton direct **Modifier le temps** sur chaque participant (classé ou en attente) côté Administrateur et Animateur Juge, avec saisie manuelle (`MM:SS.cc` ou secondes), écrasement direct du temps précédent (même plus lent) et réinitialisation.
- **Onglet `Participants` & contrôles ±10 s pour les Animateurs Juges (`src/components/DashboardShell.tsx`, `src/components/matrices/concours/JudgeConcoursCockpit.tsx`, `src/types.ts`, `src/network.ts`) :**
  - Nouvel onglet **Participants** dans le cockpit Juge (barre basse en portrait, rail gauche en paysage `court:`) avec `<KpiFilterBar>` (`Tous`, `Classés`, `En attente`), recherche et édition du temps de n'importe quel participant.
  - Boutons standardisés `-10 s` et `+10 s` disponibles en direct sur les pistes actives (Juge et Admin, synchronisés P2P via `penaltyMs`), sur la carte **Résultat du défi** après arrêt et dans la modale d'édition, avec badge discret côté équipe uniquement (l'Écran Public affiche uniquement le temps final net).

### Amélioré
- **Tirage au sort Administrateur avec suspense (`src/components/shared/RaffleSpinner.tsx`, `src/utils/raffle.ts`, `src/components/admin/AdminDirectView.tsx`, `src/components/matrices/TeardownMatrix.tsx`) :**
  - Mode `compact` de `RaffleSpinner` intégré dans la carte Tirage de l'Administrateur (tambour 10 s + confettis synchronisés avec l'Écran Public) tout en conservant la liste des gagnants précédents à côté.
  - Masquage du nouveau gagnant dans les notifications et l'historique (`getVisibleRaffleDraws`) jusqu'à la fin des 10 s d'animation pour préserver le suspense complet.

### Tests
- Ajout de `tests/concours-temps-tirage.spec.ts` (édition Admin, pénalités ±10 s et onglet `Participants` Juge, Écran Public sans badge pénalité, et tirage Admin sans spoiler) et extension de `tests/helpers/ecrans.ts` (`juge-participants`) validée par `tests/zero-defilement.spec.ts`.

---

## [1.9.8] — 2026-12-02

### Corrigé
- **Clavier virtuel mobile (`src/utils/virtualKeyboard.ts`, `src/index.css`, `src/App.tsx`, `src/components/shared/TabSwitcher.tsx`, `src/components/shared/ContactForm.tsx`, `src/components/tablette/MobileOnboardingWizard.tsx`) :**
  - Détection globale du clavier virtuel (`clavier:` via `data-keyboard-open="true"`) sur focus d'un champ texte et `visualViewport.resize` : masque la barre d'onglets basse, compresse l'en-tête et réduit steppers, aides FALC et champs optionnels à 1 ligne pour garder le champ focalisé et le bouton `Suivant` / `Confirmer` 100 % visibles au-dessus du clavier.
  - Restriction stricte de la variante paysage `court:` à `@media (max-height: 480px) and (min-width: 560px)` afin qu'un téléphone portrait réduit par le clavier (`360×352`) ne bascule jamais par erreur en mise en page paysage 2 colonnes.
- **Débordements de texte, troncatures & contraste mobile (`src/components/DashboardShell.tsx`, `src/components/matrices/ReparothonMatrix.tsx`, `src/components/matrices/reparothon/TicketDiagnosticPanel.tsx`, `FormateurEvaluationPanel.tsx`, `ReparateurCockpit.tsx`, `InstallFestMatrix.tsx`, `GenericMatrix.tsx`, `AdminSettingsHub.tsx`, `AdminQuickActionsSheet.tsx`, `EventCreationWizard.tsx`) :**
  - Passage aux container queries `@container` (`@sm:`, `@md:`, `@lg:`) pour toutes les grilles internes multi-colonnes et casse phrase généralisée pour éliminer toute collision (`Ordinateur Tour`, `Cellulaire / Tablette`) en paysage étroit.
  - Refonte du stepper Réparothon sans troncature (`Appareil`, `Problème`, `Participant`, `Bénévolat`), `shortLabel` lisibles dans le rail gauche `TabSwitcher`, masquage du titre tronqué sous `640 px` dans l'en-tête et correction du contraste `bg-secondary text-primary` sur les pastilles.

### Tests & Documentation
- Ajout du détecteur `bg-secondary text-app-primary-ink` dans `scripts/check-design-tokens.js`, mise à jour de `DESIGN.md`, `GEMINI.md` et `.agents/skills/insertech-mobile-first-design/SKILL.md`.
- Extension de `tests/helpers/ecrans.ts` et `tests/zero-defilement.spec.ts` pour vérifier automatiquement les débordements de texte de boutons, les collisions de grille CSS et la visibilité réelle du champ actif et du bouton principal lorsque le clavier virtuel est ouvert (`Accueil : Inscription Réparothon (Participant)`).

---

## [1.9.7] — 2026-12-01

### Ajouté
- **Contrat de Design System & persistance `/learn` (`DESIGN.md` v2.1, `GEMINI.md`, `.agents/skills/insertech-mobile-first-design/SKILL.md`) :**
  - Formalisation des règles mobile-first (portrait `< 640 px`, paysage `court:` ≤ 480 px en 2 colonnes, tablette, PC), en-tête à ≤ 3 emplacements, séparation Opérations vs Réglages, anti-duplication DOM et validation multi-écrans.
- **Composant canonique `KpiFilterBar` (`src/components/shared/KpiFilterBar.tsx`) :**
  - Tuiles KPI cliquables filtrantes (`aria-pressed`, cibles ≥ 44 px, valeurs `tabular-nums`, tons sémantiques) déployées sur les rôles terrain.
- **Garde-fous automatisés (`scripts/check-design-tokens.js`) :**
  - Interdiction bloquante au lint de `rounded-3xl`, `tracking-widest` et `confirm()` natif (en plus des règles tokens, `dark:`, `transition-all`, emojis, `h-screen`/`vh` et défilements hors `ScrollZone`).

### Amélioré
- **Alignement mobile-first de tous les rôles terrain & écrans d'entrée :**
  - En-tête unifié à ≤ 3 emplacements dans `src/components/DashboardShell.tsx` (`Changer de rôle` et `Devenir bénévole` consolidés dans `MoreMenu`, en conservant `Retour Admin` et le verrou Kiosque visibles uniquement lorsque requis).
  - Mise en page `h-full min-h-0` + grille 2 colonnes paysage `court:` + `<ScrollZone>` unique + primitives `Card`/`Badge`/`Button`/`EmptyState` sur `AccueilQueueView`, `AssistantCockpit`, `ReparothonMatrix` (`accueil`), `JudgeConcoursCockpit`, `TeardownMatrix`, `FormateurEvaluationPanel`, `GenericMatrix`, `InstallFestMatrix`, `KioskFormFrame`, `ModePicker` et modales partagées (esthétique TV Écran Public préservée).

### Tests
- Extension de `tests/helpers/ecrans.ts` et `tests/zero-defilement.spec.ts` aux rôles `Accueil : Inscription Réparothon`, `Accueil : File d'attente & Tables`, `Assistant : Cockpit prioritaire`, `Formateur : Évaluation guidée` et `Install Fest : Inscription` sur les 7 formats d'écran ; mise à jour de `tests/roles-workflows.spec.ts`, `tests/workflows-v2-headers-concours.spec.ts` et `tests/tablette-modes.spec.ts`.

---

## [1.9.6] — 2026-12-01

### Ajouté
- **Tour de contrôle Administrateur mobile-first (`src/components/admin/AdminControlTower.tsx`, `src/utils/adminMetrics.ts`) :**
  - Accueil Administrateur repensé « 1 coup d'œil » avec priorité aux événements `En cours`, 3 KPIs temps réel, pastille d'alerte, 1 CTA principal contextuel (`Piloter` / `Préparer` / `Consulter`) et 4 filtres de statut (`En cours`, `À venir`, `Terminé`, `Archivé`).
- **Cycle de vie explicite des événements (`src/types.ts`, `src/utils/eventStatus.ts`) :**
  - Statuts `a_venir`, `en_cours`, `termine` et `archive` gérables depuis la création, le panneau `Infos, État & Partenaires`, la feuille d'actions rapides et les filtres de la Tour de contrôle (rétrocompatibilité automatique avec `archived` et les dates existantes).
- **Assistant de création en 3 étapes (`src/components/admin/EventCreationWizard.tsx`) :**
  - Parcours modale séquentiel (1. Type d'activité → 2. Nom, date, ville et état → 3. Options, logos partenaires compressés et importation de gabarit).
- **Navigation Admin unifiée à 4 onglets & pouvoirs complets sur cellulaire (`src/components/DashboardShell.tsx`, `src/components/admin/AdminDirectView.tsx`, `src/components/admin/AdminRoleSwitcherView.tsx`, `src/components/admin/AdminSettingsHub.tsx`, `src/components/admin/AdminPublicControlView.tsx`, `src/components/admin/AdminQuickActionsSheet.tsx`, `src/components/admin/EventIconSwitcher.tsx`) :**
  - 4 onglets identiques pour les 8 types d'événements (`Direct`, `Rôles`, `Réglages`, `Public`), bascule de rôle terrain en 1 tap avec pilule persistante `Retour Admin`, hub Réglages en 5 cartes sur mobile, télécommande Écran Public sur cellulaire/tablette, sélecteur multi-événements par icône avec badge d'alertes des autres événements actifs, et accès Admin protégé par NIP (4 chiffres) sur mobile Web/PWA et Android (`src/utils/modeLock.ts`, `src/network.ts`).

### Amélioré
- **Ergonomie paysage & zéro chevauchement (`src/components/DashboardShell.tsx`, `src/components/matrices/reparothon/AccueilQueueView.tsx`, `src/components/matrices/reparothon/ReparateurCockpit.tsx`, `src/App.tsx`) :**
  - En-tête Administrateur compact à 3 emplacements sans superposition, rail latéral étroit en mode paysage court (`court:`), affichage des pronoms et du badge `Futur bénévole` dans la vue file de l'Animateur d'Accueil, et synchronisation immédiate de la suggestion de diagnostic dans `ReparateurCockpit`.

### Tests
- Ajout de `tests/admin-mobile-first.spec.ts` et `tests/helpers/adminNav.ts` ; mise à jour des tests E2E multiplateformes et de non-défilement (`tests/zero-defilement.spec.ts`, `tests/ui-smoke.spec.ts`, `tests/contact-form.spec.ts`, `tests/encyclopedie-complete.spec.ts`, etc.).

---

## [1.9.5] — 2026-12-01

### Ajouté
- **Encyclopédie hors-ligne unifiée (`src/data/encyclopedie/`, `src/utils/encyclopedieSearch.ts`, `src/components/matrices/reparothon/RepairDiagrams.tsx`) :**
  - 53 fiches complètes matérielles et logicielles (portables, PC tour, Windows, Linux, macOS, données/réseau, mobiles), avec 5 schémas vectoriels SVG consultables en plein écran, recherche floue FR/EN tolérante aux fautes de frappe et expansion par synonymes/BSOD.
- **Boîte à outils 3 secondes (`src/data/boiteAOutils.ts`, `src/components/matrices/reparothon/RepairToolboxPanel.tsx`) :**
  - Catalogue BIOS/UEFI de 17 marques (détection automatique depuis l'appareil du ticket), 35 commandes prêtes à copier ou agrandir en plein écran (`Agrandir`) et 36 codes d'erreur (BSOD, SMART, GRUB, macOS) liés aux fiches.
- **Serveur local Kiwix `.zim` & relais LAN chiffré (`launcher/KiwixCompanion.cs`, `launcher/StorageCompanion.cs`, `src/services/zimService.ts`, `src/network.ts`) :**
  - Gestion de `kiwix-serve` sur le PC hôte, empaquetage dans les installeurs NSIS/`.deb` (`.github/workflows/build.yml`) et protocole réseau `ZIM_REQUEST` / `ZIM_RESULT` / `ZIM_IMAGE` pour relayer archives `.zim` et images compressées aux tablettes sans Internet.
- **Notes d'atelier partagées, retours qualité & éditeur Markdown (`src/db.ts`, `src/utils/sqliteBackup.ts`, `src/utils/guideMarkdown.ts`, `src/components/shared/OfflineGuidesLibraryModal.tsx`) :**
  - Passage à Dexie v4 (`workshopNotes`, `guideFeedback`) avec sauvegarde SQLite et synchro en direct, éditeur Markdown avec aperçu temps réel (`IfixitGuideViewer`) et promotion directe d'une note d'atelier en fiche officielle.

### Amélioré
- **Arbres de diagnostic multi-choix & cockpit réparateur 3 onglets (`src/data/arbresDiagnostic.ts`, `src/components/matrices/reparothon/DiagnosticDecisionTree.tsx`, `src/components/matrices/reparothon/ReparateurCockpit.tsx`, `src/components/matrices/reparothon/IfixitGuideViewer.tsx`) :**
  - Parcours à 3–5 choix concrets (`Je ne sais pas` inclus), fil d'Ariane cliquable persisté, ponts inter-arbres et pré-remplissage du rapport final.
  - Bandeau compact sur 2 lignes avec pilule BIOS cliquable et tiroir `Pré-triage` dépliable, ouverture adaptative sur 3 onglets (`Diagnostic`, `Encyclopédie`, `Boîte à outils`) et lecteur hybride (`Vue liste` / `Mode Focus`).

### Tests
- Ajout de `tests/encyclopedie-complete.spec.ts` et validation complète de la suite Playwright (incluant `tests/zero-defilement.spec.ts`).

---

## [1.9.3] — 2026-11-29

### Corrigé
- **Flicker dans la liste des guides (`src/components/matrices/reparothon/IfixitGuidesPanel.tsx`) :**
  - Stabilisation des dépendances (`ticketRef`, clés primitives `ticketContentKey` et `ticketBrandSource`, comparaison `sameOfflineGuides`, garde `lastAutoSearchKeyRef` et compteur `searchSeq`) afin qu'une synchronisation ou mise à jour de billet en arrière-plan ne réinitialise plus la recherche ni le guide ouvert.
  - Maintien de la liste des guides affichée (et conservation de la position de défilement) pendant une recherche lorsqu'il existe déjà des guides à l'écran, avec un simple indicateur `Recherche…` dans l'en-tête.
- **Espace de la barre d'état mobile dans les en-têtes (`src/index.css`, `src/components/DashboardShell.tsx`, `src/components/tablette/MobileOnboardingWizard.tsx`, `src/components/tablette/ModePicker.tsx`, `src/components/shared/Modal.tsx`, `src/components/shared/TabSwitcher.tsx`, `src/App.tsx`) :**
  - Définition des variables CSS unifiées `--app-safe-top`, `--app-safe-bottom`, `--app-safe-left` et `--app-safe-right` (combinant `env(safe-area-inset-*)` et `--safe-area-inset-*` injecté par Capacitor `SystemBars`) et de la classe utilitaire `.safe-pt`.
  - Ajout de `.safe-pt` / `var(--app-safe-top)` sur les en-têtes mobiles (dont mode paysage `court:`) et les écrans d'accueil afin que l'heure et les icônes système Android ne masquent plus le logo ni les boutons de l'application.

### Tests
- Ajout du test anti-flicker lors d'une synchro en direct dans `tests/reparateur-diagnostic-ifixit.spec.ts` et du test de non-chevauchement `--safe-area-inset-top` dans `tests/zero-defilement.spec.ts` (70/70 tests Playwright réussis).

---

## [1.9.2] — 2026-11-29

### Ajouté
- **Pré-triage adapté par catégorie d'appareil & écran « Précision rapide » (`src/utils/triageCatalog.ts`, `src/components/matrices/ReparothonMatrix.tsx`, `src/types.ts`) :**
  - Cartes de symptômes filtrées par type d'appareil (`Portable`, `Ordinateur Tour`, `Cellulaire`, `Tablette`, `Autre`), sans cartes fourre-tout.
  - Nouvel écran compact **`Précision rapide (facultatif)`** (`Question 3 sur 3`) combinant des précisions ciblées selon le symptôme choisi et 4 indicateurs rapides (`S'allume` / `Ne s'allume pas` / `Parfois`, `Chargeur présent`, `Sauvegarde faite`, `Chute ou liquide`), sauvegardés dans `extraData.triage`.
- **16 pistes de diagnostic filtrées & checklists guidées (`src/utils/repairLexicon.ts`) :**
  - Filtrage strict par `categories` sur les arbres et points de contrôle complémentaires (zéro question ventilateur/HDMI/RAM sur mobile, zéro batterie/charnière sur PC Tour, séparation nette `Écran / Affichage` vs `Clavier / Pavé / Charnière`).
  - Saut automatique via `resolveInitialNodeForTree` lorsque l'accueil a déjà tranché une question, et mode **checklist guidée** cochable pour `Installer Linux / Réinstaller OS`, `Nettoyage logiciel & lenteur` et `Compte / Courriel / Données`.
- **Compteur de file en direct pour le réparateur (`src/components/matrices/reparothon/ReparateurCockpit.tsx`) :**
  - Pastille permanente en lecture seule en haut de la fiche en cours (**`X personne(s) en file • attente max Y min`**) et en-tête de file par personnes distinctes.

### Amélioré
- **Interface du technicien réparateur simplifiée (`src/components/matrices/reparothon/ReparateurCockpit.tsx`, `src/components/matrices/reparothon/DiagnosticDecisionTree.tsx`) :**
  - Zone centrale unique sur toutes les tailles d'écran avec **`Guides`** affiché par défaut et **`Diagnostic pas à pas`** optionnel (1 seule piste active affichée + bouton discret **`Autre piste`**), barre compacte des 4 actions, et bouton de clôture unique **`Terminer la réparation`** (raccourci `Valider rapidement` à l'étape 1 du rapport).
- **Alignement sur le Guide logistique d'un Réparothon :**
  - Statuts lisibles Restarters.net (`Réparé`, `Réparable`, `Irréparable`) avec calcul d'impact restreint aux appareils `Réparé`, poids par défaut corrigés (`2.0 kg` Portable, `8.0 kg` Tour), file FIFO stricte avec remise en fin de file automatique du 2e appareil, seuils chrono 30–45 min, Écran Public anonymisé Loi 25 et libellés d'onboarding/consentement mis à jour.

### Tests
- Ajout de `tests/triage-arbres-diagnostic.spec.ts` et mise à jour de la suite Playwright (68/68 tests réussis, dont `tests/zero-defilement.spec.ts`).

---

## [1.9.1] — 2026-11-29

### Ajouté
- **Installation de l'APK par code QR depuis le PC (`launcher/ApkDistributionServer.cs`, `launcher/StorageCompanion.cs`, `launcher/TabletDiscovery.cs`, `src/utils/apkCache.ts`, `src/components/shared/MobileInstallModal.tsx`) :**
  - Serveur HTTP local à la demande sur le Wi-Fi / point d'accès du PC (ports `47640`–`47649`, arrêt automatique après 15 min d'inactivité) avec page d'installation HTML autonome et binaire `.apk` direct sans saisir d'URL sur la tablette.
  - Cache APK local sans CORS sur le compagnon PC (`/apk/status`, `/apk/sync-github`, `/apk/upload`, `/apk/bytes`, `/apk/lan/start`, `/apk/lan/stop`) et sélecteur de mode **Wi-Fi local hors-ligne** / **GitHub direct (Internet)** dans la modale QR, également accessible depuis le menu *Plus* et la fenêtre réseau.
- **Mise à jour automatique des tablettes à l'accueil avec écran animé (`src/net/miseAJour.ts`, `src/network.ts`, `src/components/tablette/TabletUpdateOverlay.tsx`, `src/components/reseau/PanneauMajTablettes.tsx`, `src/App.tsx`) :**
  - Pré-synchronisation non bloquante du cache APK sur le PC hôte et envoi automatique (`automatique: true`) aux tablettes plus anciennes qui se connectent sur les écrans d'accueil / onboarding (`estSurEcranArrivee`), sans jamais interrompre une session active.
  - Écran animé plein écran sur tablette affichant la progression `0 % -> 100 %`, les 4 étapes FALC et le guidage pour la confirmation / autorisation Android.
- **Bouton `Remettre en file` pour les réparateurs (`src/components/matrices/reparothon/ReparateurCockpit.tsx`) :**
  - Permet à un technicien qui a pris le mauvais billet de le replacer dans la file d'attente (avec dialogue de confirmation, conservation du `createdAt` initial, réinitialisation des champs d'assignation/chrono/aide et libération du poste).
- **Préservation et export complet des participants multi-appareils (`src/components/matrices/ReparothonMatrix.tsx`, `src/network.ts`, `src/utils/impactReport.ts`) :**
  - Sauvegarde automatique d'un 2e/3e appareil en cours de saisie lors du passage au panier par le badge `Fiche : N appareil(s)` sans perdre d'appareil ni créer d'appareil fantôme, et bascule directe sur l'accueil depuis `+ Ajouter un appareil à ce visiteur`.
  - Synchronisation réseau `DB_BATCH_WRITE` alignée sur `writeAllowed` (avec conservation des lots en attente de purge et envoi des guides pertinents) afin qu'aucun appareil d'un lot ne soit écarté avant `SELECT_EVENT`.
  - Colonne `Lot / Appareil` (`1/2`, `2/2`, `1/1`), tri chronologique regroupant les appareils d'un même participant, et déduplication des compteurs bénévolat/infolettre par personne unique dans le Sommaire d'Impact.

### Corrigé
- **Défilement continu en mode paysage sur tablette (`src/components/shared/ScrollZone.tsx`, `src/index.css`, `src/components/DashboardShell.tsx`, `src/components/matrices/reparothon/AccueilQueueView.tsx`, `src/components/matrices/ReparothonMatrix.tsx`) :**
  - Simplification GPU native de `ScrollZone` (suppression des écouteurs `onScroll`/`setState`, `MutationObserver`, `ResizeObserver` par enfant et des masques `mask-image` dynamiques responsables de scintillements et de défilements en boucle sur Android WebView).
  - Mode hybride `hasInternalScroll` dans `DashboardShell` éliminant les `ScrollZone` imbriquées, suppression des animations de liste pendant les rafraîchissements en direct et remplacement des hauteurs fixes `max-h-[600px]` / `max-h-[640px]` par `flex-1 min-h-0` / `max-h-[55dvh]`.

### Tests
- Ajout de `tests/reparateur-release.spec.ts`, tests de mise à jour automatique et de différé en session active dans `tests/net-maj.spec.ts`, détection des `ScrollZone` imbriquées dans `tests/helpers/ecrans.ts` et vérification de stabilité du `scrollTop` en tablette paysage (`1024x600` et `1280x800`) dans `tests/zero-defilement.spec.ts`.

---

## [1.9.0] — 2026-11-28

### Sécurité
- **Code PIN jamais affiché sur les tablettes, vérifié par le PC hôte :** plus aucune mention du code par défaut sur les tablettes (seul le PC l'affiche tant qu'aucun code personnalisé n'est choisi). La tablette reliée demande au PC de vérifier le code (`PIN_CHECK` / `PIN_RESULT`, 3 essais puis attente croissante), avec repli sur la copie locale.
- **Plus aucune clé iFixit dans le bundle publié :** `VITE_IFIXIT_API_KEY` n'est plus lue ni fournie à la CI ; `scripts/check-bundle-secrets.js` (lancé par `npm run build`) échoue si une clé se retrouve dans `dist/`. La clé n'existe que sur le PC hôte.

### Synchro
- **Chaque tablette ne reçoit que son événement :** `INITIAL_SYNC`, `DB_DELTA` et l'état des pistes sont filtrés par l'événement de la tablette ; le PC refuse toute écriture dans un autre événement. Un événement quitté est effacé de la tablette à la fin de sa journée.
- **Pistes réservées par juge :** `JUDGE_CLAIM` / `TRACK_RELEASE` ; le PC refuse tout `TRACK_ASSIGN` sur la piste d'un autre juge ou déjà occupée (`CHRONO_REJECTED`, message « Piste déjà prise. Recommencez. »). Bouton « Libérer » sur le laptop.

### Guides de réparation
- **33 fiches Insertech complètes en local** (`src/data/guidesLocaux.ts`), badge « Brouillon » tant qu'une fiche n'est pas relue.
- **Articles iFixit liés aux fiches** depuis la Bibliothèque du PC hôte (Aperçu, Lier, Tester la clé). La base iFixit n'est plus copiée.
- **Tablettes : tout passe par le PC hôte** (`IFIXIT_REQUEST` / `IFIXIT_RESULT` / `IFIXIT_IMAGE`) : texte sans adresse d'image, photos compressées ensuite ; aucune requête vers ifixit.com depuis une tablette. Attribution iFixit (auteur, licence CC BY-NC-SA, lien) dans le lecteur.

### Interface : zéro défilement
- La page ne défile plus : coquille `h-dvh`, seules les listes défilent dans `ScrollZone` (fondu haut/bas). Barre d'onglets en bas sur cellulaire, colonne à gauche en paysage ; modales plein écran ; texte tactile 16 px minimum.
- Écrans compacts en paysage : rejoindre, onboarding (bouton visible clavier ouvert), formulaire du kiosque, cockpit juge.
- **Cockpit réparateur** : file d'attente en liste défilante ; appareil en cours avec onglets `Diagnostic` / `Guides` (côte à côte sur écran large) et boutons de clôture toujours visibles.
- Garde-fou `npm run lint` : `overflow-auto`, `h-screen` et `vh` interdits hors `ScrollZone`.

### Tests et CI
- `tests/zero-defilement.spec.ts` : 10 écrans prioritaires sur 6 tailles (+ clavier ouvert), galerie de captures `npm run galerie`, publiée par la CI (artefact `galerie-zero-defilement`).
- Nouveaux tests de synchro avec tablettes simulées : PIN, événement de la tablette, pistes des juges, relais iFixit.
- Le test Android sur émulateur tourne aussi à chaque poussée sur `main` et à la demande.

---

## [1.8.1] — 2026-11-27

### Amélioré
- **Accessibilité WCAG AA/AAA & aides FALC (`src/utils/accessibility.ts`, `src/index.css`, `src/main.tsx`) :**
  - Modes persistés **`Texte agrandi`** (`.a11y-large-text`, échelle `112.5%`) et **`Contraste élevé`** (`.a11y-high-contrast` clair/sombre + anneau `:focus-visible` `3px`), activables en 1 clic dans le menu `Plus`.
  - Cibles tactiles agrandies (`min-h-12` / `min-h-14`), aides textuelles simples (FALC) sous chaque question et annonces `aria-live="polite"`.
- **En-tête permanent compact sur une ligne & barre mobile (`DashboardShell.tsx`, `TabSwitcher.tsx`, `MoreMenu.tsx`, `VolunteerSurveyButton.tsx`, `MultiEventControlBar.tsx`, `App.tsx`) :**
  - En-tête unique permanent (`h-14 min-h-14 sticky top-0 z-40`) sans chevauchement (y compris en mode Kiosque d'inscription ; seul l'Écran Public projecteur conserve son auto-masquage).
  - Boutons en icônes prioritaires avec `aria-label` conservés, fusion du sélecteur multi-événements (`MultiEventHeaderSelector`) directement dans le titre cliquable sur Laptop, et barre d'onglets fixe en bas sur écrans `< 640px` (`variant="bottom"`).
- **Formulaires « 1 question à la fois » & récapitulatif (`ContactForm.tsx`, `src/utils/contact.ts`, `InstallFestMatrix.tsx`, `GenericMatrix.tsx`, `ReparothonMatrix.tsx`) :**
  - Découpage séquentiel de `ContactForm` (`identity` → `contact` → `loi25` → étapes bénévolat conditionnelles `vol_roles` / `vol_skills` / `vol_logistics` / `vol_extra` / `vol_consent` → `Récapitulatif avant validation` avec boutons `Modifier` et avancement via `Entrée`).
  - Parcours `InstallFestMatrix` découpé en **6 étapes** avec auto-avance sur choix unique (catégorie, système actuel, distribution) ; intégration des notes et présence de `GenericMatrix` au récapitulatif final.
- **Cockpit Réparateur unifié & arbre Oui/Non (`ReparateurCockpit.tsx`, `DiagnosticDecisionTree.tsx`, `src/utils/repairLexicon.ts`, `IfixitGuidesPanel.tsx`) :**
  - Suppression des 3 sous-onglets au profit d'une vue unifiée progressive : fiche technique permanente + minuteur en direct, arbre de diagnostic interactif **Oui / Non** (`DIAGNOSTIC_DECISION_TREES`) avec vérifications complémentaires repliables et ciblage des guides, liste de guides pertinents (`embedded`) avec recherche manuelle repliable, et raccourci **`Valider rapidement`** sur le rapport final.
- **Vues simplifiées Formateur & Assistant (`FormateurEvaluationPanel.tsx`, `AssistantCockpit.tsx`) :**
  - Mode guidé par défaut : 1 apprenant et 1 étape à la fois avec auto-avance de `1. Avant` vers `2. Pendant` (bascule `Vue liste` disponible), et 1 action prioritaire à la fois (`Action 1 sur N`) pour l'Assistant (bascule `Voir toute la file` disponible).

---

## [1.8.0] — 2026-11-27

### Ajouté
- **Assistant de diagnostic local 100 % hors-ligne (`src/utils/repairLexicon.ts`, `TicketDiagnosticPanel.tsx`) :**
  - Moteur de règles typé (`DIAGNOSTIC_CHECKLIST_RULES`, `getDiagnosticSuggestions`) filtré par catégorie, OS et mots-clés normalisés dans `initialDiagnosis` / `objectName` (alimentation, batterie, écran, lenteur/OS/disque, surchauffe/ventilateur, clavier/ports, Wi-Fi, mobile/tablette et PC tour).
  - Onglet **`Diagnostic`** dans `ReparateurCockpit.tsx` avec résumé du triage, questions à poser avec conseils techniques et vérifications prioritaires cochables en 1 tap (persistées dans `ticket.extraData.diagnosticChecks`) + compteur de progression.
- **Bibliothèque locale hors-ligne de guides & distribution LAN (`src/utils/offlineGuideLibrary.ts`, `src/db.ts`, `src/network.ts`, `OfflineGuidesLibraryModal.tsx`) :**
  - Nouvelle table IndexedDB **`repairGuides`** (Dexie `version(3)`) incluant dès le démarrage **9 fiches pas à pas maison Insertech** (`BUILTIN_REPAIR_GUIDES`).
  - Gestionnaire **Plus → Bibliothèque de guides hors-ligne** sur Laptop Administrateur pour gérer les fiches, pré-télécharger des guides depuis iFixit (avec compression automatique d'1 miniature par étape via le relais local sécurisé `/image` de `launcher/StorageCompanion.cs`), créer des fiches maison et importer/exporter des packs `.json`.
  - **Filtrage strict selon l'inscription du participant (`matchOfflineGuidesForTicket`) :** exclusion automatique des guides d'une autre marque, catégorie, OS ou sans recouvrement de symptôme (ex. un guide batterie Dell n'apparaît jamais pour un PC Lenovo sous Linux lent).
  - **Distribution LAN automatique avec le participant :** le Laptop serveur pousse uniquement les guides pertinents vers les tablettes via `GUIDES_SYNC` (à l'ajout/mise à jour du ticket et à `INITIAL_SYNC`) et répond aux recherches manuelles à la demande (`REQUEST_GUIDE_SEARCH` → `GUIDE_SEARCH_RESULTS`).
- **Client API iFixit v2.0 + cache IndexedDB + lecteur intégré avec zoom HD (`src/services/ifixitService.ts`, `IfixitGuidesPanel.tsx`, `IfixitGuideViewer.tsx`) :**
  - Table Dexie `ifixitCache` (Dexie `version(2)`, TTL 7 jours, repli hors-ligne sur le cache existant).
  - Priorité `fr.ifixit.com` avec repli automatique sur `www.ifixit.com` si moins de 3 résultats FR, déduplication par `guideid`, filtres `Tous / FR / EN` et timeout strict de 6 s.
  - Prise en charge sécurisée de la clé API iFixit (`Authorization: Bearer`) via `.env.local` (non suivi par Git), secret CI `VITE_IFIXIT_API_KEY`, ou saisie locale optionnelle dans l'interface (`localStorage`).
  - Lecteur pas à pas 100 % intégré (`IfixitGuideViewer.tsx`) : difficulté, durée, outils, pièces, navigation `Précédent` / `Suivant`, puces `Attention` / `Rappel` / `Note`, et **clic sur la miniature d'étape pour ouvrir l'image pleine résolution si disponible** (sinon la miniature reste inchangée).
- **Navigation par onglets dans `ReparateurCockpit.tsx` :** `[Fiche]`, `[Diagnostic]`, `[Guides iFixit]` sur la fiche du ticket actif.

### Corrigé
- **Retour aux sessions actives sur tablette / cellulaire (`src/App.tsx`, `tests/tablette-modes.spec.ts`) :** lorsque l'utilisateur revient à l'écran d'accueil tablette (*Rejoindre un événement*) alors que l'appareil est déjà connecté au PC hôte (ou possède des activités synchronisées), les sessions actives s'affichent directement en gros boutons cliquables pour y revenir en 1 tap sans rester bloqué sur « En attente de l'activité du PC hôte… ». La restauration conserve également l'onglet `formulaire` pour le rôle `Kiosque d'inscription`.

---

## [1.7.2] — 2026-11-24

### Corrigé
- **Installeur Windows NSIS (`packaging/windows/installer.nsi`) :** fermeture automatique et silencieuse de toute instance en cours de `InsertechEvenements.exe` (`taskkill /F /IM InsertechEvenements.exe` + attente de libération du verrou) avant d'écrire ou de supprimer l'exécutable lors d'une mise à jour ou d'une désinstallation. Résout l'erreur *« Erreur lors de l'ouverture du fichier en écriture »* causée par le compagnon SQLite qui reste actif 2 minutes en arrière-plan après la fermeture de la fenêtre.

---

## [1.7.1] — 2026-11-24

### Amélioré
- **Onboarding mobile bénévole simplifié (`src/components/tablette/MobileOnboardingWizard.tsx`) :**
  - Pour tous les rôles hors réparateur (Accueil, Assistant, Formateur, Juge), l'étape 3 ne demande plus qu'un seul champ **« Nom, prénom ou surnom \* »** (`#mob-vol-displayName`), accepté même si le bénévole est introuvable dans la base de données locale.
  - Pour le rôle **Réparateur**, sélection ou création rapide de sa fiche technique (Nom, Table, Spécialités matérielles et logicielles).
- **Champ d'identité unique & pronoms neutres (`src/utils/contact.ts`, `src/components/shared/ContactForm.tsx`) :**
  - Remplacement des deux champs séparés *Prénom* / *Nom* par un champ unique **« Nom, prénom ou surnom \* »** (accepte un surnom seul comme `Alex` ou un nom complet comme `Sophie Côté`, découpé automatiquement par `splitDisplayName` pour les exports Excel/CSV et l'anonymisation Loi 25).
  - Bulles de pronoms compactes (`Il / lui`, `Elle / elle`, `Iel / ellui`, `Autre`), sans aucune icône genrée.
- **Saisie rapide Téléphone & Courriel — marché canadien uniquement (`src/utils/contact.ts`, `src/components/shared/ContactForm.tsx`) :**
  - Suppression complète de l'option *« Hors Canada »* dans l'interface et la validation.
  - Affichage simultané des champs **Téléphone** et **Courriel**, avec **1 seul moyen de contact requis** sur les deux.
  - Formatage en direct `XXX XXX-XXXX` + puces 1-tap des indicatifs régionaux du Québec (`514`, `438`, `263`, `450`, `579`, `418`, `581`, `819`, `873`).
  - Puces 1-tap d'auto-complétion courriel (`@gmail.com`, `@hotmail.com`, `@hotmail.fr`, `@outlook.com`, `@yahoo.ca`, `@icloud.com`, `@proton.me`, `@videotron.ca`, `@bell.net`), filtrées dynamiquement dès la saisie de `@`.
- **Formulaires uniformisés en étapes `1 - 2 - (3)` :**
  - Parcours `1. Identité` → `2. Contact` → `3. Bénévolat` (conditionnelle) déployé sur `TeardownMatrix`, `JudgeConcoursCockpit`, `GenericMatrix`, `InstallFestMatrix` et `VolunteerSurveyButton`. `ReparothonMatrix` conserve son assistant appareil/problème suivi de l'étape 3 (`Coordonnées`) et de l'étape 4 (`Bénévolat` conditionnelle).

---

## [1.7.0] — 2026-11-24

### Ajouté
- **Poste Laptop = Serveur Hôte Administrateur & anti-veille (`src/utils/wakeLock.ts`, `launcher/Program.cs`, `src/utils/modeLock.ts`) :**
  - Le Laptop est toujours en rôle `admin` avec maintien éveillé automatique (`navigator.wakeLock` côté web + `SetThreadExecutionState` dans le lanceur Windows).
  - Code PIN par défaut **`0000`** initialisé à la création d'événement (modifiable par l'administrateur) et verrouillage manuel rapide disponible sur le Laptop.
- **Onboarding mobile / tablette guidé en 4 étapes (`src/components/tablette/MobileOnboardingWizard.tsx`, `src/network.ts`) :**
  1. Choix de l'événement actif envoyé par le PC hôte *(sauté automatiquement s'il n'y en a qu'un seul)*.
  2. Choix du rôle adapté à l'événement *(sans Écran Public sur mobile)*.
  3. Identification du bénévole / profil réparateur *(le Kiosque d'inscription saute directement au formulaire visiteur ; Administrateur demande le PIN)*.
  4. Ouverture directe de l'espace dédié au rôle.
- **Cockpit « Animateur Juge » pour Kiosque-Concours (`src/components/matrices/concours/JudgeConcoursCockpit.tsx`, `src/components/matrices/TeardownMatrix.tsx`, `src/network.ts`) :**
  - Inscription directe de **1 ou 2 joueurs maximum** devant le juge sans file d'attente préalable.
  - Bassin multi-animateurs sur **10 pistes réseau** : visibilité des joueurs prêts chez les autres juges et **départ commun synchronisé** (`TIMER_START_BATCH`).
  - **2 arrêts séparés** contrôlés exclusivement par le juge, suivis de l'écran de fin (temps réalisé, rang cumulé, rappel des prix et bouton `Nouvelle compétition`).
- **En-têtes épurés par appareil et par rôle (`src/components/DashboardShell.tsx`, `src/components/tablette/ModeControls.tsx`) :**
  - Logo Insertech cliquable = **Menu principal** (suppression du bouton séparé).
  - Indicateur de synchronisation réduit à une **icône seule** (Bleu = synchronisé, Jaune = en cours, Rouge = hors ligne).
  - **1 seul bouton de rôle** sur mobile/tablette (suppression de *Changer de mode*).
  - **Écran Public / projecteur** réservé au **Laptop** uniquement.
  - **Verrouillage PIN** réservé au mode **Kiosque d'inscription** (maintenir le cadenas discret 2 secondes + PIN `0000` par défaut).
  - Onglet **Tirage** et **Rapport d'Impact** réservés à **Administrateur**.
  - Bouton **Devenir bénévole** masqué pour le **Réparateur** (rappel d'orientation vers l'Accueil, un Assistant ou un Administrateur).

---

## [1.6.0] — 2026-11-23

### Ajouté
- **Workflows par persona / rôle terrain (`WorkRole`) :**
  - **Administrateur (`admin`) :** barre multi-événements (`MultiEventControlBar.tsx`) avec Tour de contrôle unifiée, et **Vue « Map » des Tables** (`AdminMapAndGodMode.tsx`) avec chronos de service (`< 25 min`, `25–45 min`, `> 45 min`), assignation d'un 2e appareil, transfert de table en 2 taps, priorisation et messages flash vers l'Écran Public.
  - **Animateur d'Accueil (`accueil`) :** assistant Réparothon **1 question par écran** (`Catégorie` → `Marque` → `Modèle` → `Matériel / Logiciel` → `4 cartes à icônes` → `Panier multi-appareils` → `Participant` → `Bénévolat conditionnel`).
  - **Animateur Réparateur (`reparateur`) :** `ReparateurCockpit.tsx` avec file d'attente intelligente (*Recommandé pour toi*), **Piste Temps Réel en 4 étapes** (`1. Accueil` → `2. Diagnostic` → `3. Réparation` → `4. Rapport final en 3 écrans`), appel de table sur Écran Public, demande d'Assistant et tiroir **Lexique hors-ligne** (`src/utils/repairLexicon.ts`).
  - **Animateur Assistant (`assistant`) :** `AssistantCockpit.tsx` pour traiter les demandes d'aide des réparateurs, accompagner les visiteurs appelés aux tables et orienter la sortie (pièces / boutique Insertech).
  - **Formateur (`formateur`) :** `FormateurEvaluationPanel.tsx` dans `GenericMatrix.tsx` avec suivi **1. Avant** (niveau 1–4), **2. Pendant** (4 jalons + statut) et **3. Après** (gain `+X niveaux` et pastille `Prêt Réparothon`).
- **Centre de Rapport d'Impact & conformité Loi 25 (`src/utils/impactReport.ts`, `src/components/shared/ImpactReportModal.tsx`, `src/utils/contactExport.ts`) :**
  - Modale de synthèse en 4 piliers (Écologie kg + $\text{CO}_2\text{e}$ ACV, Opérations & Boutique, Mobilisation & Loi 25, Pédagogie Formation) avec copie rapide du résumé exécutif.
  - Export Excel `.xlsx` à **3 onglets** (`Sommaire d'Impact`, `Données Détaillées`, `Équipe & Tables`) + **Bilan Consolidé Multi-Événements**.
  - Anonymisation systématique sur l'Écran Public (`formatPublicShortName` : `"Sophie Côté"` → `"Sophie C."`).
- **Audit UX & garde-fous Design System (`scripts/check-design-tokens.js`) :**
  - Vérification automatisée dans `npm run lint` interdisant les tailles fixes `text-[...px]`, hexadécimaux `[#...]`, variantes `dark:` et classes Tailwind dynamiques au profit des tokens sémantiques.

---

## [1.5.0] — 2026-11-20

### Ajouté — Application Android native (Capacitor 8) & Synchro 100 % réseau local (Lots 1 à 9)
- **Lot 1 — Migration Capacitor 8 (`capacitor.config.ts`, `android/`) :** application Android 10+ native sans dépendance aux services Google, avec icônes adaptatives, splash screens et sauvegarde SQLite persistante (`StorageBridge.java` / `window.InsertechStockage`).
- **Lot 2 — Fichiers & exports Android (`src/utils/saveFile.ts`, `src/native/android.ts`) :** enregistrement des exports Excel, CSV, contacts et sauvegardes JSON dans `Documents/Insertech`, ouverture de la feuille de partage native Android et sélecteur de fichiers fiable pour les imports/logos.
- **Lot 3 — Modes d'usage tablette & code PIN à 4 chiffres (`src/utils/modeLock.ts`, `PinDialog.tsx`, `TabletPinSettings.tsx`) :** verrouillage protégé par empreinte SHA-256 salée du code PIN (jamais stocké en clair) avec délai anti-brute-force de 30 secondes après 3 essais erronés.
- **Lot 4 — Verrouillage matériel Android (`InsertechNatifPlugin.java`) :** plein écran immersif, épinglage d'application (`epingler` / `desepingler`), maintien de l'écran allumé (`@capacitor-community/keep-awake`) et gestion du bouton Retour.
- **Lot 5 — Synchronisation 100 % réseau local chiffrée (`src/net/`, `ServeurLocalPlugin.java`, `launcher/TabletDiscovery.cs`) :** la tablette écoute sur le port `47630` (WebSocket local avec `WifiLock`) et le PC hôte l'appelle en sortie (aucune fenêtre pare-feu Windows, aucun droit administrateur), poignée de main `DEFI` / `PREUVE` (HMAC-SHA256 + HKDF + AES-GCM 256 bits), file d'envoi hors-ligne (`insertech_net_outbox`) avec accusés `ACK` et reconnexion automatique.
- **Lot 6 — Appairage par QR Code (`src/utils/joinLink.ts`, `RejoindreEvenement.tsx`) :** lien profond `insertech://rejoindre?code=…&cle=…&nom=…` scannable depuis l'application ou l'appareil photo natif.
- **Lot 7 — Écran public sur téléviseur (`docs/ecran-public-chromecast.md`) :** masquage automatique des contrôles et du curseur après 3 secondes d'inactivité et guide d'affichage sans internet.
- **Lot 8 — Mise à jour des tablettes par le PC en LAN (`src/net/miseAJour.ts`, `VerificationMaj.java`) :** transfert d'APK par morceaux de 64 Ko avec reprise, vérification SHA-256 / paquet / `versionCode` / certificat de signature avant installation Android.
- **Lot 9 — Qualité, tests & compatibilité WebView (`tests/`, `android-emulateur.yml`, `docs/android-verification-tablette.md`) :** tests JUnit Java, tests instrumentés sur émulateur Android sans services Google (API 29 et 35), détection d'un WebView trop ancien (absence d'`oklch`) et liste de vérification terrain des tablettes.
