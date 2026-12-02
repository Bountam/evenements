// Garde-fou du design system « Atelier lumineux » (DESIGN.md) :
// refuse les tailles en pixels codées en dur, les couleurs hexadécimales, les pas hors grille,
// dark:, transition-all, alert(), emojis Unicode natifs et défilements hors ScrollZone sur tout src/.
import { readdirSync, readFileSync } from 'node:fs';

const sourceFiles = readdirSync('src', { recursive: true })
  .filter((name) => /\.(tsx?|jsx?)$/.test(name))
  .map((name) => `src/${name.replace(/\\/g, '/')}`);

const componentFiles = sourceFiles.filter((file) => file.startsWith('src/components/') && file.endsWith('.tsx'));

const TOKEN_RULES = [
  { pattern: /\btext-\[(\d+(?:\.\d+)?)px\]/g, message: 'taille de texte en pixels : utiliser text-micro, text-xs ou text-kiosk-*' },
  { pattern: /\b(?:bg|text|border|from|via|to)-\[#[0-9a-fA-F]{3,8}\]/g, message: 'couleur codée en dur : utiliser un token (app-*, success, warning, danger…)' },
  { pattern: /\b[pm][xytrbl]?-0\.2\b/g, message: "pas d'espacement hors grille (0.2) : utiliser 0.5" },
  { pattern: /\bdark:[a-zA-Z\[!]/g, message: 'variante dark: : utiliser les tokens CSS sémantiques, qui suivent le thème' },
  { pattern: /\btransition-all\b/g, message: 'transition-all interdite (performance) : cibler transition-colors, transition-opacity ou transition-transform' }
];

const ALERT_RULE = /\b(?:window\.)?alert\(/g;
const CONFIRM_RULE = /\b(?:window\.)?confirm\(/g;
const EMOJI_RULE = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu;
const COMPONENT_GEOMETRY_RULES = [
  { pattern: /\brounded-3xl\b/g, message: 'rounded-3xl interdit : utiliser rounded-2xl maximum (DESIGN.md §5)' },
  { pattern: /\btracking-widest\b/g, message: 'tracking-widest interdit : utiliser tracking-wide ou normal (DESIGN.md §5)' },
  {
    pattern: /(?<![/:])\bbg-secondary(?![/\w-])[^:'"]*\btext-app-primary-ink\b|\btext-app-primary-ink\b[^:'"]*(?<![/:])\bbg-secondary(?![/\w-])/g,
    message: 'contraste insuffisant (vert foncé sur violet) : utiliser bg-secondary text-primary ou text-white'
  }
];

let errors = 0;

for (const file of sourceFiles) {
  const lines = readFileSync(file, 'utf8').split('\n');
  lines.forEach((line, idx) => {
    for (const rule of TOKEN_RULES) {
      for (const match of line.matchAll(rule.pattern)) {
        errors++;
        console.error(`${file}:${idx + 1}  ${match[0]}  →  ${rule.message}`);
      }
    }
    const trimmed = line.trim();
    if (!trimmed.startsWith('//') && !trimmed.startsWith('*')) {
      for (const match of line.matchAll(ALERT_RULE)) {
        errors++;
        console.error(`${file}:${idx + 1}  ${match[0]}  →  alert() natif interdit : utiliser showToast() ou Modal`);
      }
      if (!file.endsWith('ConfirmDialog.tsx')) {
        for (const match of line.matchAll(CONFIRM_RULE)) {
          errors++;
          console.error(`${file}:${idx + 1}  ${match[0]}  →  confirm() natif interdit : utiliser confirmDialog()`);
        }
      }
    }
  });
}

for (const file of componentFiles) {
  const lines = readFileSync(file, 'utf8').split('\n');
  lines.forEach((line, idx) => {
    const trimmed = line.trim();
    if (trimmed.startsWith('//') || trimmed.startsWith('*')) return;
    for (const rule of COMPONENT_GEOMETRY_RULES) {
      for (const match of line.matchAll(rule.pattern)) {
        errors++;
        console.error(`${file}:${idx + 1}  ${match[0]}  →  ${rule.message}`);
      }
    }
    for (const match of line.matchAll(EMOJI_RULE)) {
      errors++;
      console.error(`${file}:${idx + 1}  ${match[0]}  →  emoji Unicode interdit dans l'UI : utiliser une icône lucide-react`);
    }
  });
}

// Dans tout src/ : une classe Tailwind construite morceau par morceau (`bg-${couleur}-500`) n'est pas
// vue par Tailwind au build et disparaît de l'interface compilée. Écrire les classes en entier.
const DYNAMIC_CLASS = /\b(?:bg|text|border|from|via|to|ring|fill|stroke|shadow)-\$\{/g;
for (const file of sourceFiles) {
  readFileSync(file, 'utf8').split('\n').forEach((line, idx) => {
    for (const match of line.matchAll(DYNAMIC_CLASS)) {
      errors++;
      console.error(`${file}:${idx + 1}  ${match[0]}…  →  classe Tailwind dynamique, absente du CSS compilé : écrire la classe complète`);
    }
  });
}

// Plan v1.9, étape 6 : la page ne défile jamais. Seule ScrollZone peut faire défiler une liste, et la
// hauteur d'écran se prend en dvh (barre d'adresse et clavier des cellulaires), jamais en vh.
const NO_SCROLL_RULES = [
  { pattern: /\boverflow(?:-[xy])?-(?:auto|scroll)\b/g, message: 'défilement hors ScrollZone : utiliser <ScrollZone> (src/components/shared/ScrollZone.tsx)' },
  { pattern: /\b(?:min-|max-)?h-screen\b/g, message: 'h-screen : utiliser h-dvh (la page ne défile pas)' },
  // index.html est exclu de cette règle : son message « navigateur trop ancien » vise des moteurs sans dvh
  { pattern: /\b\d+(?:\.\d+)?vh\b/g, message: 'unité vh : utiliser dvh', saufIndex: true }
];
for (const file of [...sourceFiles, 'index.html', 'src/index.css']) {
  if (file.endsWith('ScrollZone.tsx')) continue;
  readFileSync(file, 'utf8').split('\n').forEach((line, idx) => {
    for (const rule of NO_SCROLL_RULES) {
      if (rule.saufIndex && file === 'index.html') continue;
      for (const match of line.matchAll(rule.pattern)) {
        errors++;
        console.error(`${file}:${idx + 1}  ${match[0]}  →  ${rule.message}`);
      }
    }
  });
}

if (errors > 0) {
  console.error(`\n${errors} écart(s) au design system.`);
  process.exit(1);
}
console.log('Design system : aucun écart.');
