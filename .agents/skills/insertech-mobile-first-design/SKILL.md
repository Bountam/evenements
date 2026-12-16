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
3. **En-tête minimaliste (≤ 3 emplacements) & logo permanent** : toujours conserver le logo principal `BrandLogo` visible dans tous les formats ; ne jamais ajouter de bouton secondaire directement dans le `<header>` ; placer les commandes rares (`Changer de rôle`, `Devenir bénévole`, Accessibilité, Thème) dans `MoreMenu` (`Plus`). Fournir un `shortLabel` sur les onglets `TabItem` longs pour éviter toute troncature (`...` / `truncate` interdit sur tout texte pertinent).
4. **Gabarit paysage `court:` (paysage uniquement, `max-height: 480px` et `min-width: 560px`) & mode `clavier:`** :
   - `court:` exige `min-width: 560px` pour ne jamais se déclencher quand le clavier virtuel réduit un téléphone portrait (`360×352` où `width > height`).
   - En `court:`, grille 2 colonnes : `court:grid court:grid-cols-[minmax(0,0.40fr)_minmax(0,0.60fr)] court:gap-3` ; colonne gauche = contexte, `<KpiFilterBar>` ou stepper en 1 colonne + **1 bouton primaire épinglé** ; colonne droite = `<ScrollZone className="flex-1 min-h-0 @container ...">`.
   - En `clavier:` (`data-keyboard-open="true"` géré par `initVirtualKeyboardObserver`), masquer la barre d'onglets basse (`clavier:hidden`) et compacter steppers/KPIs/FALC à 1 ligne pour garder le champ focalisé et `Suivant` 100 % visibles.
   - Toute grille interne multi-colonnes utilise des container queries (`@sm:`, `@md:`, `@lg:`) au lieu de `sm:`/`md:` et des boutons `min-w-0 break-words`.
5. **KPIs cliquables filtrants & Tuiles de rôle 1:1** : utiliser `<KpiFilterBar>` (`src/components/shared/KpiFilterBar.tsx`) plutôt que des compteurs statiques séparés d'une barre de filtres, et `<RoleTileButton>` (`src/components/shared/RoleTileButton.tsx`) au format carré `1:1` pour tout sélecteur de rôle.
6. **Zéro piège DOM & tokens (`DESIGN.md` v2.2)** :
   - Jamais 2 copies de champs montées simultanément (`hidden md:grid` + `md:hidden`) : utiliser un unique arbre DOM ou `matchMedia`.
   - Toujours `className="hidden"` sur `<input type="file">` (jamais `sr-only` hors `h-dvh`).
   - 1 seul `Button variant="primary"` visible par écran/étape ; zéro `rounded-3xl`, `tracking-widest`, `bg-secondary text-app-primary-ink`, `uppercase` systématique (y compris sur l'Écran Public), `transition-all`, `dark:`, couleur `[#...]` ou `confirm()`/`alert()` natifs ; utiliser `text-balance` sur les titres et boutons multi-lignes.
   - **Rayons concentriques (`DESIGN.md §2.1`)** : tout composant arrondi adjacent aux coins d'un parent (`R_externe`, `Padding`) applique `R_interne = max(0, R_externe - Padding)` (via `rounded-concentric` + `--radius-outer` / `--radius-pad` en imbrication serrée, ou un palier strictement inférieur en imbrication aérée `P >= R_ext` — ne jamais réutiliser le même `rounded-*` que le parent).

## 2. Procédure de vérification obligatoire
1. `npm run lint` — doit afficher `Design system : aucun écart.` et `Version ... synchronisée sur toutes les cibles.`.
2. `npm run build` — doit afficher `Garde-fou des secrets : aucune clé dans le bundle.`.
3. Ajouter ou vérifier l'écran dans `tests/zero-defilement.spec.ts` et exécuter `npx playwright test tests/zero-defilement.spec.ts` (7 viewports, 0 débordement, 0 chevauchement d'en-tête).
4. Exécuter `npm run test:ui` pour valider tous les parcours métier.
