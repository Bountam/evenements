---
name: insertech-mobile-first-design
description: >-
  Guides mobile-first UI architecture, landscape (court:) 2-column layouts,
  zero-overlap headers, clickable KPI filter bars, and zero-scroll Playwright
  verification for all roles in insertech-tableau-evenements. Use whenever
  designing, refactoring, or auditing any screen or role component in src/components/.
---

# Rigueur Design Mobile-First — Insertech Événements

## 1. Principes d'écran avant d'écrire du JSX
1. **Ordre de conception strict** : `360–390px` portrait → `667–844×375–390px` paysage (`court:`) → tablette → PC.
2. **1 page focale = 1 objectif** : chaque vue active occupe `h-full min-h-0 flex flex-col` dans le cadre `h-dvh` de `DashboardShell`, avec `<ScrollZone>` unique pour le contenu défilable.
3. **En-tête minimaliste (≤ 3 emplacements)** : ne jamais ajouter de bouton secondaire directement dans le `<header>` ; placer les commandes rares (`Changer de rôle`, `Devenir bénévole`, Accessibilité, Thème) dans `MoreMenu` (`Plus`). Exceptions visibles uniquement : `Retour Admin` (session Administrateur) ou cadenas `ModeControls` (`kiosque_formulaire`).
4. **Gabarit paysage `court:` (hauteur ≤ 480 px)** :
   - Basculer la vue en grille 2 colonnes : `court:grid court:grid-cols-[minmax(0,0.40fr)_minmax(0,0.60fr)] court:gap-3`.
   - Colonne gauche : contexte compact, `<KpiFilterBar>` ou progression d'étape + **1 bouton primaire épinglé** (`Button variant="primary"`).
   - Colonne droite : `<ScrollZone>` contenant la liste, les cartes de choix ou le formulaire courant.
5. **KPIs cliquables filtrants** : utiliser `<KpiFilterBar>` (`src/components/shared/KpiFilterBar.tsx`) plutôt que des badges de compteurs statiques séparés d'une barre de filtres.
6. **Zéro piège DOM & tokens** :
   - Jamais 2 copies de champs montées simultanément (`hidden md:grid` + `md:hidden`) : utiliser un unique arbre DOM ou `matchMedia`.
   - Toujours `className="hidden"` sur `<input type="file">` (jamais `sr-only` hors `h-dvh`).
   - 1 seul `Button variant="primary"` visible par écran/étape ; zéro `rounded-3xl`, `tracking-widest`, `uppercase` systématique hors Écran Public, `transition-all`, `dark:`, couleur `[#...]` ou `confirm()`/`alert()` natifs.

## 2. Procédure de vérification obligatoire
1. `npm run lint` — doit afficher `Design system : aucun écart.` et `Version ... synchronisée sur toutes les cibles.`.
2. `npm run build` — doit afficher `Garde-fou des secrets : aucune clé dans le bundle.`.
3. Ajouter ou vérifier l'écran dans `tests/zero-defilement.spec.ts` et exécuter `npx playwright test tests/zero-defilement.spec.ts` (7 viewports, 0 débordement, 0 chevauchement d'en-tête).
4. Exécuter `npm run test:ui` pour valider tous les parcours métier.
