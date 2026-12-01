import type { OfflineRepairGuide } from '../types';

/** Normalise un texte sans accents, en minuscules, en conservant chiffres, points et tirets utiles (m.2, usb-c, 0x7b). */
export function normalizeSearchText(value: string): string {
  return (value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function tokenize(text: string): string[] {
  return normalizeSearchText(text)
    .split(/[^a-z0-9._-]+/)
    .map((t) => t.replace(/^[._-]+|[._-]+$/g, ''))
    .filter((t) => t.length >= 2);
}

// Groupes de synonymes bidirectionnels FR/EN et termes d'atelier
const SYNONYM_GROUPS: string[][] = [
  ['bsod', 'ecran bleu', 'stop', 'bugcheck', 'crash', 'blue screen'],
  ['ventilateur', 'ventilo', 'fan', 'noise', 'overheating', 'thermal', 'bruit', 'surchauffe', 'chauffe', 'thermique', 'pate', 'throttling'],
  ['alimentation', 'alim', 'psu', 'chargeur', 'dc', 'jack', 'usb-c', 'courant', 'secteur', 'power'],
  ['batterie', 'battery', 'gonflee', 'swollen', 'autonomie', 'decharge', 'charge'],
  ['disque', 'ssd', 'hdd', 'nvme', 'm.2', 'sata', 'stockage', 'smart', 'hard drive', 'disk'],
  ['ram', 'memoire', 'so-dimm', 'dimm', 'ddr3', 'ddr4', 'ddr5', 'memory'],
  ['ecran', 'screen', 'display', 'dalle', 'lcd', 'oled', 'retroeclairage', 'backlight', 'edp', 'noir'],
  ['clavier', 'keyboard', 'touche', 'pave', 'trackpad', 'touchpad', 'souris'],
  ['charniere', 'hinge', 'coque', 'boitier', 'bezel'],
  ['demarrage', 'boot', 'demarre', 'allume', 'uefi', 'bios', 'winre', 'bcdboot', 'grub'],
  ['wifi', 'wi-fi', 'reseau', 'internet', 'pilote', 'driver', 'wireless', 'antenne', 'dns'],
  ['mdp', 'mot de passe', 'password', 'session', 'login', 'pin', 'compte'],
  ['bitlocker', 'chiffrement', 'filevault', 'recovery', '48 chiffres'],
  ['virus', 'malware', 'adware', 'pub', 'publicite', 'pirate', 'defender'],
  ['linux', 'mint', 'ubuntu', 'grub', 'ventoy', 'live'],
  ['mac', 'macos', 'macbook', 'imac', 'apple', 'smc', 'nvram', 'apfs'],
  ['cellulaire', 'telephone', 'phone', 'iphone', 'android', 'samsung', 'pixel', 'tablette', 'ipad'],
  ['eau', 'liquide', 'cafe', 'oxydation', 'corrosion', 'water'],
  ['donnees', 'sauvegarde', 'backup', 'photos', 'recuperation', 'testdisk', 'ddrescue', 'raw'],
  ['imprimante', 'printer', 'cups', 'spooler', 'bourrage', 'scanner'],
  ['lent', 'lenteur', 'slow', 'rame', 'fige', 'bloque', 'freeze']
];

const SYNONYM_MAP = new Map<string, string[]>();
for (const group of SYNONYM_GROUPS) {
  const normalizedGroup = group.map(normalizeSearchText);
  for (const term of normalizedGroup) {
    for (const word of tokenize(term)) {
      const existing = SYNONYM_MAP.get(word) || [];
      for (const alt of normalizedGroup) {
        if (!existing.includes(alt)) existing.push(alt);
      }
      SYNONYM_MAP.set(word, existing);
    }
  }
}

export function expandQueryWithSynonyms(query: string): string[] {
  const norm = normalizeSearchText(query);
  if (!norm) return [];
  const baseTokens = tokenize(norm);
  const expanded = new Set<string>(baseTokens);
  for (const tok of baseTokens) {
    const alts = SYNONYM_MAP.get(tok);
    if (alts) {
      for (const alt of alts) {
        expanded.add(alt);
      }
    }
  }
  return Array.from(expanded);
}

function damerauLevenshteinMax(a: string, b: string, maxDist: number): boolean {
  if (Math.abs(a.length - b.length) > maxDist) return false;
  if (a === b) return true;
  const al = a.length;
  const bl = b.length;
  const dp: number[] = Array.from({ length: bl + 1 }, (_, j) => j);

  for (let i = 1; i <= al; i++) {
    let prevDiag = dp[0];
    dp[0] = i;
    let rowMin = dp[0];
    for (let j = 1; j <= bl; j++) {
      const temp = dp[j];
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prevDiag + cost);
      prevDiag = temp;
      if (dp[j] < rowMin) rowMin = dp[j];
    }
    if (rowMin > maxDist) return false;
  }
  return dp[bl] <= maxDist;
}

function matchTokenAgainstText(token: string, haystack: string, hayTokens: string[]): 'exact' | 'prefix' | 'fuzzy' | null {
  if (haystack.includes(token)) return 'exact';
  if (token.length >= 3 && hayTokens.some((w) => w.startsWith(token))) return 'prefix';
  const maxDist = token.length >= 7 ? 2 : token.length >= 4 ? 1 : 0;
  if (maxDist === 0) return null;
  for (const w of hayTokens) {
    if (w.length < 3) continue;
    if (damerauLevenshteinMax(token, w, maxDist)) return 'fuzzy';
  }
  return null;
}

export interface SearchableTextItem<T> {
  item: T;
  title: string;
  keywords?: string;
  body?: string;
  code?: string;
}

/**
 * Score un texte selon la requête (exact > préfixe > tolérance fautes > synonymes FR/EN).
 */
export function scoreFuzzyMatch(
  query: string,
  fields: { title: string; keywords?: string; code?: string; body?: string }
): number {
  const normQuery = normalizeSearchText(query);
  if (!normQuery) return 1;

  const baseTokens = tokenize(normQuery);
  if (baseTokens.length === 0) return 1;

  const titleNorm = normalizeSearchText(fields.title);
  const keywordsNorm = normalizeSearchText(fields.keywords || '');
  const codeNorm = normalizeSearchText(fields.code || '');
  const bodyNorm = normalizeSearchText(fields.body || '');

  const titleTokens = tokenize(titleNorm);
  const keywordsTokens = tokenize(keywordsNorm);
  const codeTokens = tokenize(codeNorm);
  const bodyTokens = tokenize(bodyNorm);

  let score = 0;
  let directHits = 0;

  if (titleNorm.includes(normQuery)) score += 45;
  if (codeNorm.includes(normQuery)) score += 40;
  if (keywordsNorm.includes(normQuery)) score += 30;

  for (const tok of baseTokens) {
    let tokenMatched = false;

    const mTitle = matchTokenAgainstText(tok, titleNorm, titleTokens);
    if (mTitle) {
      score += mTitle === 'exact' ? 24 : mTitle === 'prefix' ? 16 : 11;
      tokenMatched = true;
    }

    const mCode = matchTokenAgainstText(tok, codeNorm, codeTokens);
    if (mCode) {
      score += mCode === 'exact' ? 22 : mCode === 'prefix' ? 14 : 9;
      tokenMatched = true;
    }

    const mKw = matchTokenAgainstText(tok, keywordsNorm, keywordsTokens);
    if (mKw) {
      score += mKw === 'exact' ? 18 : mKw === 'prefix' ? 12 : 8;
      tokenMatched = true;
    }

    const mBody = matchTokenAgainstText(tok, bodyNorm, bodyTokens);
    if (mBody) {
      score += mBody === 'exact' ? 8 : mBody === 'prefix' ? 5 : 3;
      tokenMatched = true;
    }

    if (tokenMatched) {
      directHits++;
      continue;
    }

    // Synonymes FR/EN si le terme direct n'a rien donné
    const synList = SYNONYM_MAP.get(tok);
    if (synList) {
      let synMatched = false;
      for (const alt of synList) {
        if (titleNorm.includes(alt) || keywordsNorm.includes(alt) || codeNorm.includes(alt)) {
          score += 12;
          synMatched = true;
          break;
        }
        if (bodyNorm.includes(alt)) {
          score += 5;
          synMatched = true;
          break;
        }
      }
      if (synMatched) directHits++;
    }
  }

  // Exiger qu'au moins la majorité des mots de la requête correspondent
  const minRequired = baseTokens.length === 1 ? 1 : Math.ceil(baseTokens.length * 0.5);
  if (directHits < minRequired) return 0;
  if (directHits === baseTokens.length) score += 15;

  return score;
}

/**
 * Recherche plein texte floue + synonymes FR/EN sur les fiches de l'encyclopédie hors-ligne.
 */
export function fuzzySearchOfflineGuides(query: string, guides: OfflineRepairGuide[]): OfflineRepairGuide[] {
  const normQuery = normalizeSearchText(query);
  if (!normQuery) return guides;

  const scored: { guide: OfflineRepairGuide; score: number }[] = [];
  for (const guide of guides) {
    const codeText = guide.steps
      .flatMap((s) => (s.commands || []).map((c) => `${c.label} ${c.command}`))
      .join(' ');
    const stepsBody = guide.steps
      .map((s) => `${s.title} ${s.lines.map((l) => l.text).join(' ')} ${s.detail || ''}`)
      .join(' ');
    const score = scoreFuzzyMatch(normQuery, {
      title: guide.title,
      keywords: `${guide.device} ${guide.brands.join(' ')} ${guide.models.join(' ')} ${guide.symptomDomains.join(' ')} ${(guide.keywords || []).join(' ')}`,
      code: codeText,
      body: `${guide.introduction} ${guide.tools.join(' ')} ${guide.parts.join(' ')} ${stepsBody}`
    });
    if (score > 0) {
      scored.push({ guide, score });
    }
  }

  return scored.sort((a, b) => b.score - a.score).map((s) => s.guide);
}
