---
name: Atelier lumineux — Insertech Événements
version: "2.0"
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
- **Casse phrase par défaut** : proscrire le `uppercase` et le `tracking-widest` systématiques sur les boutons, labels de champs et cartes. Réserver la majuscule aux titres compacts d'Écran Public et aux repères ponctuels justifiés.
- **Rayons concentriques** : modales et grandes cartes `rounded-2xl` (`16px`) → boutons, champs et sous-cartes `rounded-xl` (`12px`) → badges et onglets `rounded-lg` (`8px`).
- **Mouvement GPU sobre** : zéro `transition-all` et zéro `scale()` au survol global. Utiliser uniquement `transition-colors`, `transition-opacity` ou `transition-transform` (150–220 ms) avec prise en charge de `prefers-reduced-motion: reduce`.

## 3. Composants canoniques & micro-copie

Toujours importer et réutiliser les composants socles depuis `src/components/shared/` avant de créer un nouveau motif :
- **Actions** : `Button` (`primary` unique par écran/étape, `secondary`, `subtle`, `ghost`, `danger`), cibles tactiles ≥ 44 px (`md`, `lg`, `icon`).
- **Conteneurs & états** : `Card`, `Badge`, `EmptyState` (invitation directe à l'action), `SectionHeader`, `StatTile`, `ScrollZone` (seule zone défilable dans `h-dvh`).
- **Modales & alertes** : `Modal`, `ConfirmDialog`, `Toast` (`showToast`). **Interdiction absolue** d'`alert()` / `confirm()` natifs et d'emojis Unicode natifs (utiliser `lucide-react`).
- **Écriture UX (voix active)** : libellés orientés action utilisateur (« Créer l'activité », « Ouvrir », « Enregistrer »), pas de noms techniques (`evt.type` toujours formaté via `getEventTypeLabel`), et moments **Peak-End** valorisants en fin d'inscription, de réparation ou de manche.
