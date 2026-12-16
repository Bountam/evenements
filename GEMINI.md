# GEMINI.md — Guide Architecture & Conventions (`insertech-tableau-evenements`)

Application événementielle autonome et 100 % hors-ligne pour **Insertech** (PC Windows/Linux, PWA et application native Android Capacitor), **v1.11.0**.

---

## 1. Architecture & Stockage

- **Frontend :** React 19 + TypeScript + Tailwind CSS v4 + Vite (`vite-plugin-singlefile` générant `dist/index.html`) + `motion/react` (Framer Motion v12) + `read-excel-file` / `write-excel-file` via `src/utils/excel.ts` (aucune dépendance `xlsx`).
- **Base locale & Synchro :**
  - `Dexie.js` (**IndexedDB v5**, 11 tables) dans `src/db.ts` (`events`, `tickets`, `technicians`, `participants`, `attendees`, `snapshots`, `ifixitCache`, `repairGuides`, `workshopNotes`, `guideFeedback`, `publicMedia`). `publicMedia` stocke les vidéos locales de l'Écran Public (jusqu'à 3 Go) sans jamais être répliquée sur le LAN.
  - Sauvegarde persistante SQLite hors navigateur (`src/utils/sqliteBackup.ts`) via le lanceur PC (`StorageCompanion.cs` inclut aussi le relais local `/image` allowlisté pour compresser les miniatures iFixit/Kiwix et `POST /restarters/proxy`) ou `InsertechStockage` sur Android ; `KiwixCompanion.cs` gère `kiwix-serve` pour les archives hors-ligne `.zim`.
  - Synchronisation LAN chiffrée PC ↔ Tablettes Android via `P2PNetworkManager` (`src/network.ts`, `src/net/`) et `ServeurLocalPlugin.java` (WebSocket sur port `47630` avec `WifiLock` basse latence) : distribution ciblée des guides hors-ligne (`GUIDES_SYNC`, `REQUEST_GUIDE_SEARCH`), relais Kiwix (`ZIM_REQUEST`/`ZIM_RESULT`/`ZIM_IMAGE`) et état miroir Écran Public (`PUBLIC_SHOWCASE_STATE`/`PUBLIC_SHOWCASE_REQUEST`).
  - Synchronisation inter-onglets locale via `BroadcastChannel` (`insertech_db_sync_channel`, `insertech_chrono_sync_channel`, et `src/utils/publicShowcaseSync.ts` à instance maître unique).
  - Encyclopédie hors-ligne unifiée dans `src/data/encyclopedie/` (53 fiches, 5 schémas SVG, boîte à outils 3 s `src/data/boiteAOutils.ts` ; `tests/guides-locaux.spec.ts` vérifie l'intégrité). Ne jamais copier le contenu d'iFixit dans l'application : lier l'article (`ifixitLinks`).
  - Clé API iFixit et jeton Restarters.net optionnels saisis sur le PC hôte seulement (`localStorage`). Jamais de variable `VITE_*` pour un secret : Vite la copierait en clair dans le bundle public. `scripts/check-bundle-secrets.js` (lancé par `npm run build`) fait échouer le build si une clé ou un jeton s'y retrouve.

---

## 2. Rôles Terrain (`WorkRole`), Appareils & Workflows

Définis dans `src/types.ts` et gérés par `src/utils/modeLock.ts` + `src/components/tablette/MobileOnboardingWizard.tsx` + `src/components/DashboardShell.tsx` :

- **Poste Laptop (Serveur Hôte) :** toujours `admin`, anti-veille automatique (`src/utils/wakeLock.ts` + `SetThreadExecutionState` dans `launcher/Program.cs`), seul à pouvoir ouvrir le projecteur / Écran Public, verrouillable manuellement via le code PIN par défaut **`0000`** (modifiable dans les réglages réseau).
- **Appareils Mobiles / Tablettes (après scan QR ou saisie code+clé) :**
  - **Réinitialisation atomique par session (`src/utils/modeLock.ts`, `src/network.ts`, `src/App.tsx`) :** dès la numérisation d'un QR ou l'entrée d'une nouvelle clé (`joinSession(..., { cle })`), l'ancienne identité mobile (`insertech_mobile_onboarded`, `insertech_admin_unlocked`, rôle, nom, `TABLET_EVENT_KEY`, événement actif) est effacée **avant** le démarrage du serveur tablette pour éviter toute course avec `INITIAL_SYNC`. L'identification est liée au jeton `code|clé` (`insertech_mobile_onboarded_session`) : recharger pendant la **même** session conserve l'utilisateur connecté, mais toute nouvelle session redéclenche obligatoirement le parcours complet.
  - Pendant l'attente d'`INITIAL_SYNC`, l'écran *Rejoindre un événement* n'expose jamais d'anciens événements locaux et affiche le nom lu dans le QR.
  - Parcours guidé en 3 ou 4 étapes :
    1. Choix de l'événement actif *(sauté automatiquement s'il n'y en a qu'un seul, avec numérotation dynamique `Étape X sur 2` ou `sur 3` et badge de l'événement visible sur mobile)*
    2. Choix du rôle adapté à l'événement *(tuiles carrées 1:1 `RoleTileButton`, sans Écran Public hors Admin)*
    3. Identification rapide : **1 seul champ** `Nom, Surnom *` (`#mob-vol-displayName`, accepté avec espaces) pour tous les rôles sauf `reparateur` (qui choisit/crée sa fiche technique Nom + Table + Spécialités) ; `kiosque_formulaire` saute directement au formulaire visiteur ; `admin` passe par le code PIN avant d'entrer son nom. La fiche tablette vue par le PC hôte se renomme automatiquement (`Prénom · Rôle` ou `Kiosque`).
    4. Vue dédiée au rôle avec en-tête permanent compact sur 1 ligne (`h-14`) : logo principal `BrandLogo` toujours présent = Menu principal, icône synchro seule (Bleu/Jaune/Rouge), 1 seul bouton de rôle, toggles accessibilité (`Texte agrandi` / `Contraste élevé` via `src/utils/accessibility.ts`) dans `MoreMenu` (`Plus`), barre d'onglets fixe en bas sur `< 640px`, et verrouillage réservé au mode `kiosque_formulaire` (maintenir le cadenas 2 s + PIN `0000` par défaut).
- **Retour aux sessions actives sur tablette (`src/App.tsx`) :** si l'utilisateur revient à l'écran d'accueil tablette (*Rejoindre un événement*) alors que l'appareil est connecté ou synchronisé, les activités actives s'affichent directement en boutons cliquables pour y revenir en 1 tap.
- **`juge` (Animateur Juge Kiosque-Concours) :** `src/components/matrices/concours/JudgeConcoursCockpit.tsx` — 3 onglets alignés en haut (`Prêt à jouer`, `Inscrire un joueur` inline animé, `Rejouer`), 2 cases fixes devant le juge, bassin d'attente commun + liste des joueurs déjà inscrits souhaitant battre leur record, attribution dynamique des pistes à la demande isolées par événement (`tracksByEvent`, `autoAllocate: true`, 10 pistes réseau), affichage en lecture seule des joueurs assignés à un autre juge juste en dessous, pause/reprise de chrono, pénalités `±10 s`, bouton explicite **Enregistrer le temps**, écran **Résultat du défi** avec podium lecture seule + `Nouvelle compétition`, et onglet **Participants** (édition de temps uniquement ; aucune suppression côté Juge).

1. **`admin` (Administrateur / God Mode — complet sur PC et cellulaire/APK) :**
   - Protégé par le code PIN à 4 chiffres de l'événement sur tablette/cellulaire (`saveAdminUnlocked`). Offre les mêmes 4 onglets unifiés (`Direct`, `Rôles`, `Réglages`, `Public`) et l'aperçu réduit en temps réel de l'Écran Public (`AdminPublicControlView.tsx` + modale aperçu rapide depuis `Direct`) sur tous les formats.
   - **Kiosque-concours (`AdminDirectView.tsx`) :** 4 onglets ciblés et isolés sans troncature : `Joueurs en attente` (par défaut, carte d'inscription inline + liste des inscrits kiosque), `Joueurs en cours` (chronomètres actifs uniquement), `Joueurs classés` (classement complet) et `Grand Tirage` (prix de participation + tambour `RaffleSpinner`). Prix configurables persistés dans `event.extraData.contestPrizes`.
   - **Configuration de l'écran public & Mode Temps des Fêtes (`AdminSettingsHub.tsx`, `PublicEngagementShowcase.tsx`, `HolidayDecorations.tsx`) :** réordonnancement par glisser-déposer des prix, des **2 vidéos MP4/WebM 4K jusqu'à 3 Go** (jouées jusqu'à `onEnded` sans texte ni fond violet) et des **4 capsules** Insertech personnalisables ; instance maître unique + miroir léger P2P (`src/utils/publicShowcaseSync.ts`) ; thème hivernal 60 FPS (givre, neige accumulée sur les cartes, guirlande, flocons et poursuite *Grinch & Père Noël* au bas de l'Écran Public).
   - **Multi-événements :** **Tour de contrôle** unifiée (`AdminControlTower.tsx`, statuts `a_venir` / `en_cours` / `termine` / `archive`) et sélecteur `EventIconSwitcher` avec badge d'alertes des autres événements actifs.
   - **Vue « Map » des Tables (`AdminMapAndGodMode.tsx`) :** chaque table avec chrono de service en direct (`< 25 min`, `25–45 min`, `> 45 min`), assignation d'un **2e appareil**, transfert de table en 2 taps, priorisation et messages flash vers l'Écran Public.
2. **`accueil` (Animateur d'Accueil) :**
   - Assistant **1 question par écran** dans `src/components/matrices/ReparothonMatrix.tsx` : `Catégorie` → `Marque` → `Modèle` → `Matériel / Logiciel` → `4 cartes à icônes` → `Panier (Un autre appareil ?)` → `3. Inscription d'un participant` (`ContactForm` en micro-étapes Identité / Contact / Code postal & Loi 25) → `4. Questions de bénévolat Insertech` (conditionnel, 1 question à la fois).
   - Bouton permanent `Devenir bénévole` dans l'en-tête (`VolunteerSurveyButton.tsx`, icône seule avec libellé accessible).
3. **`reparateur` (Animateur Réparateur) :**
   - `src/components/matrices/reparothon/ReparateurCockpit.tsx` : file d'attente intelligente (`Recommandé pour toi`), puis **vue unifiée sans sous-onglets** : fiche technique permanente en haut (participant, symptôme, minuteur, boutons `Appeler Table`, `Assistant` et `Lexique`), arbre de diagnostic interactif **Oui / Non** (`DiagnosticDecisionTree.tsx` via `DIAGNOSTIC_DECISION_TREES` dans `src/utils/repairLexicon.ts` + vérifications complémentaires repliables persistées dans `ticket.extraData.diagnosticChecks`), guides pertinents juste en dessous (`IfixitGuidesPanel.tsx` en mode `embedded` + `IfixitGuideViewer.tsx` combinant `src/utils/offlineGuideLibrary.ts`, le relais LAN Laptop et l'API iFixit `src/services/ifixitService.ts` ; sur tablette, `setIfixitRelay` fait passer toute demande iFixit par le PC hôte via `IFIXIT_REQUEST` / `IFIXIT_RESULT` / `IFIXIT_IMAGE` dans `src/network.ts` : une tablette ne doit JAMAIS appeler ifixit.com ni charger une image distante), et clôture 3 questions avec raccourci **`Valider rapidement`**. Gestionnaire Laptop `OfflineGuidesLibraryModal.tsx` accessible depuis `MoreMenu` (**Bibliothèque de guides hors-ligne**).
4. **`assistant` (Animateur Assistant) :**
   - `src/components/matrices/reparothon/AssistantCockpit.tsx` : vue guidée par défaut sur **1 action prioritaire à la fois** (`Action 1 sur N` : alertes `Demander Assistant`, accompagnement aux tables, orientation de sortie/boutique Insertech), avec bascule `Voir toute la file`.
5. **`formateur` (Formateur) :**
   - `src/components/matrices/generic/FormateurEvaluationPanel.tsx` dans `GenericMatrix.tsx` : mode guidé par défaut (**1 apprenant et 1 phase à la fois** avec auto-avance `1. Avant` → `2. Pendant` → `3. Après` → `Récapitulatif`, bascule `Vue liste` incluse), calcul du gain `+X niveaux` et pastille `Prêt Réparothon`.
6. **`kiosque_formulaire`** : seul mode verrouillable sur tablette (`ModeControls.tsx`, cadenas discret à maintenir 2 s + PIN `0000` par défaut). L'**Écran Public** est réservé au Laptop.

---

## 3. Formulaires uniformisés, Loi 25, Anonymisation & Exports

- **Formulaires uniformisés « 1 question à la fois » (`src/utils/contact.ts`, `src/components/shared/ContactForm.tsx`, `InstallFestMatrix.tsx`) :**
  - Micro-étapes séquentielles avec aides FALC et écran **`Récapitulatif avant validation`** (avec boutons `Modifier`) : `Identité` (`Nom, prénom ou surnom *` + pronoms neutres) → `Contact` (Téléphone QC ou Courriel @domaines, **1 seul requis**, marché canadien uniquement ; **courriel obligatoire** si l'infolettre est cochée) → `Code postal & Loi 25` → micro-étapes `Bénévolat` conditionnelles (`Rôles`, `Compétences`, `Véhicule & t-shirt`, `Alimentation & anniversaire`, `Consentement`). `InstallFestMatrix` suit également 6 étapes séquentielles avec auto-avance sur choix unique.
- **Restarters.net API v2 & ORDS v0.3 (`src/services/restartersService.ts`, `RestartersPublishModal.tsx`) :** import en 1 clic des événements du groupe, cache hors-ligne, collecte terrain non-bloquante (`repairBarrier`, `deviceAgeYears`), mode simulation sans jeton (`dry_run`), anonymisation Loi 25 et exports `ords_csv` / `ords_json`.
- **Installeur Windows NSIS (`packaging/windows/installer.nsi`) :** ferme automatiquement `InsertechEvenements.exe` (y compris le compagnon SQLite actif 2 min en arrière-plan) avant d'écrire ou supprimer l'exécutable.
- **Écran Public :** ne jamais afficher de nom complet, courriel ou téléphone ; toujours utiliser `formatPublicShortName(name)` (`"Sophie Côté"` → `"Sophie C."`).
- **Exports Excel / CSV & Centre de Rapport d'Impact (`src/utils/impactReport.ts`, `src/components/shared/ImpactReportModal.tsx`, `src/utils/contactExport.ts`) :**
  - Modale **Centre de Rapport d'Impact** en gros boutons avec aperçu des 4 piliers (Écologie kg + $\text{CO}_2\text{e}$ ACV Fixometer 2021, Opérations & Boutique, Mobilisation & Loi 25, Pédagogie Formation) et copie rapide du résumé exécutif.
  - Classeur Excel `.xlsx` à **3 onglets** (`Sommaire d'Impact`, `Données Détaillées`, `Équipe & Tables`) + **Bilan Consolidé Multi-Événements**.
  - Réparothon : inclut `Temps d'attente (min)`, `Durée de réparation (min)`, `Actions réalisées`, `Suite proposée` et `Pièce / Détail boutique`.
  - Formations : inclut `Niveau Avant (1-4)`, `Jalons Pendant`, `Statut Formateur`, `Niveau Après (1-4)`, `Progression (+)` et `Prêt Réparothon`.

---

## 4. Fonctionnement des Mises à Jour & Releases

- **Marche à suivre complète (push, Pull Request, release) : [`docs/push-pull-release.md`](docs/push-pull-release.md).** Passer par une branche et une Pull Request vers `main` (la « Vérification de PR » lance lint, build et tous les tests, dont le test zéro défilement) plutôt que pousser directement sur `main`.

- **Source unique de version (`package.json` + `scripts/sync-version.js`) :**
  - `package.json` (`version` `X.Y.Z`) est la seule source de vérité.
  - `node scripts/sync-version.js` propage automatiquement la version vers `launcher/InsertechLauncher.csproj` (`Version`, `FileVersion`, `AssemblyVersion`), `app.manifest` (`X.Y.Z.0`) et `android/app/build.gradle` (`versionName` + `versionCode = major * 10000 + minor * 100 + patch`, strictement croissant pour permettre à Android la mise à jour par-dessus).
  - `npm run lint` échoue si une cible est désynchronisée (`scripts/sync-version.js --check`).
- **Pipeline de publication GitHub Actions (`.github/workflows/ci-cd.yml` + `build.yml`) :**
  - Pousser un tag `vX.Y.Z` correspondant exactement à `package.json` déclenche un build multiplateforme depuis un unique `dist/` : PWA/Web, `InsertechEvenements.exe`, `InsertechEvenements-linux-x64`, `InsertechEvenements-Android.apk`, installeur Windows NSIS (`InsertechEvenements-Setup-X.Y.Z.exe`) et `.deb`, puis publie la GitHub Release avec `SHA256SUMS.txt`.
  - Les binaires ne sont pas committés dans Git (ignorés par `.gitignore`) ; ils sont publiés sur **GitHub Releases**.
- **Détection & installation sur le poste PC (`src/utils/updateCheck.ts`, `src/components/shared/UpdateModal.tsx`) :**
  - Requête légère JSON vers `https://api.github.com/repos/Bountam/evenements/releases/latest` (aucun téléchargement automatique d'exécutable).
  - Affiche une pastille `Nouvelle version (X.Y.Z)` avec notes de version et liens vérifiés vers GitHub Releases ; options *Plus tard* (24 h, `insertech_update_postponed`) ou *Ignorer cette version* (`insertech_update_ignored`).
  - Vérification bloquée pendant un chronomètre en cours ou une session hôte active ; `sauvegarderMaintenant()` (`src/utils/sqliteBackup.ts`) force la sauvegarde SQLite avant mise à jour.
  - Sur Windows, l'installeur NSIS (`packaging/windows/installer.nsi`) ferme automatiquement `InsertechEvenements.exe` (y compris le compagnon SQLite actif 2 min en arrière-plan) avant d'écraser l'exécutable ; les données utilisateur dans `%LOCALAPPDATA%\InsertechEvenements` sont préservées.
- **Mise à jour des tablettes Android par le PC en réseau local (`src/net/miseAJour.ts`, `VerificationMaj.java`, `InsertechNatifPlugin.java`) :**
  - Depuis la fenêtre *Réseau local* du PC (**Mettre à jour les tablettes**), le PC sélectionne un `.apk` local (ou le télécharge depuis GitHub avec contrôle `SHA256SUMS.txt`) et le pousse vers les tablettes connectées sur la liaison chiffrée LAN, sans internet ni Play Store sur les tablettes.
  - Transfert par morceaux de `64 Ko` avec reprise après coupure (`MAJ_PROPOSEE` → `MAJ_ACCEPTEE` `{ depuis }` → `MAJ_MORCEAU` / `MAJ_MORCEAU_OK` → `MAJ_FIN` → `MAJ_VERIFIEE`).
  - Avant l'installation Android (`PackageInstaller`, avec confirmation utilisateur), la tablette vérifie SHA-256, nom du paquet, `versionCode` supérieur et **même certificat de signature** (`android/app/debug.keystore` en debug, ou keystore release via secrets CI). Une tablette verrouillée refuse tant qu'elle n'est pas déverrouillée.
  - En cas d'écart de version entre le PC et une tablette connectée, un bandeau d'avertissement s'affiche dans l'en-tête (`mismatchedClientVersions`) tout en maintenant la synchronisation.

---

## 5. Garde-fous du Design System (`DESIGN.md` & `scripts/check-design-tokens.js`)

Toujours respecter le contrat [`DESIGN.md`](DESIGN.md) et activer le skill projet `.agents/skills/insertech-mobile-first-design/SKILL.md` avant toute création ou refonte d'écran dans `src/` (thème clair mat par défaut, sombre via `.dark`) :
- **Interdit (bloqué par `npm run lint`) :** `text-[...px]`, couleurs hexadécimales `[#...]`, espacements `p-0.2` / `m-0.2`, variantes `dark:`, classes Tailwind dynamiques (`bg-${color}`), `transition-all`, `rounded-3xl`, `tracking-widest`, `bg-secondary text-app-primary-ink`, `overflow-auto`/`scroll` hors `<ScrollZone>`, `h-screen`/`vh`, `alert()`/`confirm()` natifs et emojis Unicode dans `src/components/`.
- **Obligatoire :** tokens sémantiques (`bg-primary text-secondary`, `bg-secondary text-primary`, `text-app-primary-ink` sur fond clair, `bg-app-card`, `bg-app-surface-subtle`, `text-app-text`, `text-app-text-muted`, `border-app-card-border`, `bg-*-soft` / `text-*`), **rayons de bordure concentriques** (`Rayon_interne = max(0, Rayon_externe - Padding)` via `rounded-concentric` ou palier inférieur ; voir `DESIGN.md §2.1`), primitives partagées (`Button`, `Card`, `Badge`, `EmptyState`, `SectionHeader`, `Modal`, `ScrollZone`, `KpiFilterBar`, `RoleTileButton` 1:1, `BrandLogo` permanent), en-tête ≤ 3 emplacements, `court:` en paysage uniquement + `clavier:` à la saisie + grilles `@container`, 0 duplication DOM d'`id`, `<input type="file" className="hidden">`, zéro troncature `...`, `text-balance`, casse phrase par défaut partout y compris sur l'Écran Public et validation `tests/zero-defilement.spec.ts` sur tous les rôles.

---

## 6. Commandes de Validation & Build

```powershell
# 1. Types, design system et synchronisation de version
npm run lint

# 2. Bundle web autonome (dist/index.html)
npm run build

# 3. Tests E2E Playwright (ex. rôles et formulaires)
npx playwright test tests/roles-workflows.spec.ts tests/contact-form.spec.ts tests/ui-smoke.spec.ts

# 4. Synchronisation Capacitor et compilation APK Android Debug
npx cap sync android
cd android
.\gradlew.bat assembleDebug testDebugUnitTest --no-daemon
```

<!-- START_ORCHESTRATION_3_PILIERS -->
## Orchestration Multi-Agents (Cittadel + Antigravity + Claude Code)
- **Niveau 1 — Cittadel (`cittadel` MCP, Local & Gratuit)** : Prioritaire pour résumer les gros fichiers/logs (> 200 lignes), interroger la mémoire locale, générer du boilerplate/mocks/docstrings ou traiter des données sensibles.
- **Niveau 2 — Antigravity Orchestrator (Gemini 4, Pilote)** : Planification (Carbon/Neon), édition multi-fichiers (Hydrogen), exécution des commandes et tests.
- **Niveau 3 — Claude Code (`claude-code` MCP, Expert)** : Déléguer uniquement pour (1) critiquer un plan touchant > 5 fichiers, (2) débloquer une erreur après 2 échecs de l'Executor, (3) auditer le `git diff` final avant commit. Max 2 itérations de revue.
<!-- END_ORCHESTRATION_3_PILIERS -->
