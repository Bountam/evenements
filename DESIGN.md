---
name: Atelier lumineux — Insertech Événements
version: "2.2"
defaultTheme: light
fonts:
  sans: Roboto
  display: Oswald
colors:
  brand:
    primary: "#9ecd33"
    secondary: "#480A94"
  light:
    bg: "#f6f7f4"
    surface-subtle: "#ecefe8"
    card: "#ffffff"
    card-border: "#d8dfd2"
    input: "#ffffff"
    input-border: "#b8c4b0"
    text: "#171a14"
    text-muted: "#4c5547"
    primary-ink: "#2f6b00"
    success: "#166534"
    warning: "#92400e"
    danger: "#b91c1c"
    info: "#1d4ed8"
    accent: "#6b21a8"
  dark:
    bg: "#160b26"
    surface-subtle: "#1e1133"
    card: "#23143b"
    card-border: "rgba(196, 181, 253, 0.18)"
    input: "#160b26"
    input-border: "rgba(196, 181, 253, 0.28)"
    text: "#f4f3f8"
    text-muted: "#b8aec9"
    primary-ink: "#a8d93c"
    success: "#4ade80"
    warning: "#fbbf24"
    danger: "#f87171"
    info: "#60a5fa"
    accent: "#c084fc"
radii:
  modal: "16px"
  card: "16px"
  control: "12px"
  badge: "8px"
---

# Contrat de Design System (`DESIGN.md`)

## 1. Identité & direction artistique : *Atelier lumineux*

- **Ancrage terrain** : application événementielle hors-ligne d'Insertech utilisée en salle communautaire éclairée, sur PC Windows/Linux, tablettes Android et projecteurs TV.
- **Thème clair mat par défaut (`.light`)**, avec bascule sombre propre (`.dark`) sans surcharges CSS ni dérive néon.
- **Palette brand & contraste WCAG 2.2 AA / APCA** :
  - Le vert Insertech (`#9ecd33`, `--color-primary`) a un contraste insuffisant en texte fin sur fond clair ; **ne jamais l'utiliser en texte ou icône fine sur fond clair**. Utiliser `text-app-primary-ink` (`#2f6b00` en clair, `#a8d93c` en sombre) pour le texte d'accent, et réserver `bg-primary text-secondary` (`#9ecd33` + `#480A94`, ratio > 6:1) aux boutons primaires pleins et liserés décoratifs.
  - Aucun noir pur (`#000000`), aucun halo *aurora*, aucune lueur néon pulsée en boucle infinie.

## 2. Typographie, géométrie & mouvement

- **Polices embarquées hors-ligne** : `Roboto` (corps, formulaires, boutons, tableaux) et `Oswald` (titres majeurs `h1`/`h2`, chiffres d'impact, Écran Public).
- **Casse phrase par défaut** : proscrire le `uppercase` et le `tracking-widest` systématiques sur les boutons, labels de champs, cartes, badges et titres (y compris sur l'Écran Public). Réserver la majuscule uniquement aux repères acronymes ou sigles justifiés.
- **Zéro troncature avec « ... »** : ne jamais couper un texte d'interface (titre, en-tête, bouton, onglet, libellé) avec des points de suspension (`...` / `truncate`). Tout texte pertinent doit s'afficher en entier ; s'il n'a pas sa place ou n'apporte pas de valeur sur un format donné, le raccourcir proprement ou le supprimer plutôt que le tronquer.
- **Équilibrage des lignes (`text-balance`)** : lorsqu'un titre ou un bouton s'étend sur 2 lignes ou plus, équilibrer systématiquement la longueur des lignes avec `text-balance` (`text-wrap: balance`) afin d'éviter une deuxième ligne nettement plus courte que la première ou un mot/signe orphelin.
- **Rayons concentriques** : voir la règle mathématique détaillée en section 2.1 (`Rayon_interne = max(0, Rayon_externe - Padding)`).
- **Mouvement GPU sobre** : zéro `transition-all` et zéro `scale()` au survol global. Utiliser uniquement `transition-colors`, `transition-opacity` ou `transition-transform` (150–220 ms) avec prise en charge de `prefers-reduced-motion: reduce`.

### 2.1 Rayons de bordure concentriques (Concentric Border Radius)

Tout élément enfant arrondi adjacent aux coins d'un conteneur parent arrondi séparé par un espacement (`padding`) doit calculer son rayon selon la formule :

$$
\text{Rayon}_{\text{interne}} = \max(0, \text{Rayon}_{\text{externe}} - \text{Padding})
$$

1. **Respecter la concentricité des rayons de bordure** : un élément enfant imbriqué dans un conteneur arrondi (par exemple un bouton pleine largeur en bas de carte, un item de menu ou un tiroir) ne doit jamais hériter du même `border-radius` que son parent lorsqu'un `padding` les sépare (`Rayon externe (12px) - Padding (4px) = Rayon interne (8px)`).
2. **Éviter la distorsion géométrique des coins** : appliquer le même rayon à l'enfant et au parent malgré un `padding` brise la concentricité et crée un espacement irrégulier dans la diagonale du coin.
3. **Assurer la cohérence optique des composants imbriqués** : ajuster mathématiquement les courbures élimine l'aspect générique et unifie la finition de l'interface. *(Exception : ne pas altérer les petites icônes ou boutons isolés centrés, éloignés des coins du conteneur.)*

#### Correspondance Tailwind CSS v4 & paliers optiques

- **Imbrication serrée (`Padding < Rayon_externe`, formule exacte) :**
  - `rounded-2xl` (16px) + `p-1` (4px) → `12px` (`rounded-xl`)
  - `rounded-2xl` (16px) + `p-1.5` (6px) → `10px` (`rounded-concentric` avec `[--radius-outer:1rem] [--radius-pad:0.375rem]`)
  - `rounded-2xl` (16px) + `p-2` (8px) → `8px` (`rounded-lg`)
  - `rounded-2xl` (16px) + `p-2.5` (10px) → `6px` (`rounded-md`)
  - `rounded-2xl` (16px) + `p-3` (12px) → `4px` (`rounded-sm`)
  - `rounded-xl` (12px) + `p-1` (4px) → `8px` (`rounded-lg`)
  - `rounded-xl` (12px) + `p-1.5` (6px) → `6px` (`rounded-md`)
  - `rounded-xl` (12px) + `p-2` (8px) → `4px` (`rounded-sm`)
  - `rounded-xl` (12px) + `p-2.5` (10px) → `2px` (`rounded-xs`)
  - `rounded-lg` (8px) + `p-1` (4px) → `4px` (`rounded-sm`)
- **Imbrication aérée (`Padding >= Rayon_externe`, ex. `Card p-4`/`p-5`/`p-6`, `Modal p-5`, `details rounded-xl p-3`/`p-3.5`) :** le coin interne dépasse le centre de courbure externe (`max(0, R_ext - P) = 0px`). On applique un palier optique strictement inférieur au parent (`R_interne < R_externe`) afin de préserver la continuité courbe sans jamais partager le même rayon :
  - Parent `rounded-2xl` (16px, `P >= 16px`) → enfant en `rounded-xl` (12px) ou `rounded-lg` (8px), jamais `rounded-2xl`.
  - Parent `rounded-xl` (12px, `P >= 12px`) → enfant en `rounded-lg` (8px), jamais `rounded-xl`.
  - Parent `rounded-lg` (8px, `P >= 8px`) → enfant en `rounded-sm` (4px), jamais `rounded-lg` ni `rounded-xl`.

#### Convention CSS / Tailwind v4

- Définir `@utility rounded-concentric { border-radius: max(0px, calc(var(--radius-outer, 0px) - var(--radius-pad, 0px))); }` dans `src/index.css`.
- Lorsque le résultat correspond à une valeur personnalisée (ex. `10px`) ou varie par breakpoint (`sm:`, `court:`), poser `[--radius-outer:...]` et `[--radius-pad:...]` sur le parent et `rounded-concentric` sur l'enfant. Sinon, utiliser directement le token Tailwind équivalent (`rounded-xl`, `rounded-lg`, `rounded-md`, `rounded-sm`, `rounded-xs`).
- Les primitives partagées (`Card`, `Button`, `EmptyState`, `Badge`, `TextField`) filtrent toute classe `rounded-*` de base présente dans `className` (ou `inputClassName`) pour éviter tout conflit de cascade Tailwind v4.

## 3. Composants canoniques & micro-copie

Toujours importer et réutiliser les composants socles depuis `src/components/shared/` avant de créer un nouveau motif :
- **Actions** : `Button` (`primary` unique par écran/étape, `secondary`, `subtle`, `ghost`, `danger`), cibles tactiles ≥ 44 px (`md`, `lg`, `icon`).
- **Tuiles de choix de rôle (`RoleTileButton`, format 1:1)** : partout où l'utilisateur choisit un poste terrain (accueil tablette et bascule de rôles Admin), utiliser exclusivement `<RoleTileButton>` (`src/components/shared/RoleTileButton.tsx`) : format carré `1:1` (`aspect-square`), contenu centré, pastille d'icône agrandie (`w-14 h-14 sm:w-16 sm:h-16 court:w-11 court:h-11`, icône `32–36 px`, `rounded-xl` concentrique dans `rounded-2xl`) et libellé centré en casse phrase avec `font-display font-bold text-balance` (description réservée à `title`, jamais de paragraphe dans la tuile).
- **Conteneurs & états** : `Card`, `Badge`, `EmptyState` (invitation directe à l'action), `SectionHeader`, `StatTile`, `ScrollZone` (seule zone défilable dans `h-dvh`).
- **Modales & alertes** : `Modal`, `ConfirmDialog`, `Toast` (`showToast`). **Interdiction absolue** d'`alert()` / `confirm()` natifs et d'emojis Unicode natifs (utiliser `lucide-react`).
- **Écriture UX (voix active)** : libellés orientés action utilisateur (« Créer l'activité », « Ouvrir », « Enregistrer »), pas de noms techniques (`evt.type` toujours formaté via `getEventTypeLabel`), et moments **Peak-End** valorisants en fin d'inscription, de réparation ou de manche.

## 4. Architecture Mobile-First & Orientation (`Portrait → Paysage court: → Tablette → PC`)

- **Une seule page focale à la fois** : tout écran vit dans `h-dvh overflow-hidden`. La page globale ne défile jamais ; seule une zone `<ScrollZone>` dédiée défile.
- **En-tête minimaliste (≤ 3 emplacements) & Logo principal permanent** :
  - **Logo principal permanent (`BrandLogo`)** : toujours conserver le logo principal dans l'en-tête sur tous les formats (cellulaire, tablette, PC, TV) et sur tous les écrans, sans jamais le masquer sur petit écran ni le remplacer par une icône générique.
  - Gauche : logo principal / menu principal + sélecteur d'événement si applicable.
  - Droite : icône Synchro Wi-Fi + 1 commande contextuelle ou menu `Plus` (`MoreMenu`, qui regroupe `Changer de rôle`, `Devenir bénévole`, Accessibilité, Thème).
  - Exceptions critiques visibles autorisées uniquement : pilule `Retour Admin` (session Administrateur dans un rôle terrain) ou cadenas `ModeControls` (mode `kiosque_formulaire`).
- **Navigation adaptative par orientation** :
  - Cellulaire portrait (`< 640px`) : barre d'onglets fixe en bas (`TabSwitcher variant="bottom"`, avec `shortLabel` lisible sur petit écran).
  - Cellulaire paysage (`court:`, `@media (max-height: 480px) and (min-width: 560px)`) : en-tête compacte `h-11`, rail d'onglets étroit à gauche (`court:w-24`, `court:flex-row` + `court:order-first`) et **grille 2 colonnes** (`court:grid court:grid-cols-[minmax(0,0.40fr)_minmax(0,0.60fr)]` ou `[minmax(0,0.42fr)_minmax(0,0.58fr)]`) : colonne gauche = contexte, KPIs ou progression (empilés 1 colonne) + 1 CTA primaire épinglé ; colonne droite = `<ScrollZone>` `@container` de contenu ou choix interactifs.
  - Clavier virtuel ouvert (`clavier:`, `data-keyboard-open="true"`) : ne déclenche **jamais** `court:` en portrait ; masque automatiquement la barre d'onglets basse, compresse l'en-tête (`h-11`) et réduit les steppers/KPIs/aides secondaires à 1 ligne pour garder le champ saisi et son bouton d'action 100 % visibles.
  - Grilles internes adaptatives : toute grille multi-colonnes dans un panneau divisé utilise `@container` (`@sm:`, `@md:`, `@lg:`) plutôt que des breakpoints viewport (`sm:`, `md:`) et porte `min-w-0 break-words` sur chaque tuile.
- **Zéro piège DOM** : ne jamais monter deux copies simultanées (`hidden md:block` + `md:hidden`) contenant des champs de formulaire ou des `id` identiques (utiliser un unique arbre DOM ou un montage conditionnel via `matchMedia`). Tout `<input type="file">` masqué utilise `className="hidden"` (jamais `sr-only` hors du conteneur `h-dvh`). Ne jamais combiner `bg-secondary` et `text-app-primary-ink`.

## 5. Ergonomie opérationnelle : 1 coup d'œil, zéro surcharge

- **Séparation stricte Opérations vs Réglages** : aucun bouton de réglage, d'export ou de configuration dans les vues opérationnelles actives ; tout paramètre secondaire vit dans `Réglages` ou `MoreMenu`.
- **KPIs cliquables filtrants** : remplacer les rangées doubles « compteurs statiques + boutons de filtres » par une seule barre `<KpiFilterBar>` de 2 à 4 tuiles cliquables (`aria-pressed`).
- **Hiérarchie d'action unique** : 1 seul `Button variant="primary"` visible par écran ou étape ; actions secondaires regroupées dans un menu contextuel, un tiroir ou une feuille d'actions rapides (`Modal`).
- **Contraintes géométriques & typographiques strictes** : `rounded-2xl` maximum pour cartes/modales (**`rounded-3xl` interdit**), **`tracking-widest` interdit** (utiliser `tracking-wide` ou normal), et **`confirm()` / `alert()` natifs interdits**.

## 6. Validation multi-écrans obligatoire

Toute modification d'écran ou de rôle doit passer :
1. `npm run lint` (`tsc --noEmit` + `scripts/check-design-tokens.js` + `sync-version.js --check`).
2. `npm run build` (bundle autonome + `check-bundle-secrets.js`).
3. `tests/zero-defilement.spec.ts` couvrant tous les rôles sur les 7 formats (cellulaire portrait `360×740` / `390×844`, paysage `667×375` / `844×390`, tablette `768×1024` / `1024×768`, PC `1366×768`).
