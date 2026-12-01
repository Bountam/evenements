import { db } from '../db';
import type {
  DeviceCategory,
  IfixitArticleLink,
  OfflineRepairGuide,
  OperatingSystem,
  RepairSymptomDomain,
  RepairTicket
} from '../types';
import type { IfixitGuideDetail } from '../services/ifixitService';
import { GUIDES_LOCAUX } from '../data/guidesLocaux';
import { fuzzySearchOfflineGuides } from './encyclopedieSearch';
import { getDiagnosticSuggestions, normalizeDiagnosticText } from './repairLexicon';
import { getCompanionEndpoint } from './sqliteBackup';

export const KNOWN_BRANDS: string[] = [
  'dell',
  'lenovo',
  'thinkpad',
  'hp',
  'apple',
  'macbook',
  'iphone',
  'ipad',
  'asus',
  'acer',
  'msi',
  'samsung',
  'galaxy',
  'google',
  'pixel',
  'surface',
  'toshiba',
  'sony',
  'lg',
  'huawei',
  'xiaomi',
  'motorola',
  'chromebook',
  'framework'
];

const BRAND_GROUPS: Record<string, string> = {
  thinkpad: 'lenovo',
  macbook: 'apple',
  iphone: 'apple',
  ipad: 'apple',
  galaxy: 'samsung',
  pixel: 'google',
  surface: 'microsoft'
};

const ALL_SYMPTOM_DOMAINS: RepairSymptomDomain[] = [
  'alimentation',
  'batterie',
  'ecran',
  'lenteur_os',
  'surchauffe',
  'clavier_ports',
  'wifi',
  'linux'
];

/**
 * Encyclopédie unifiée Insertech embarquée dès le démarrage (100 % hors-ligne, zéro doublon).
 */
export const BUILTIN_REPAIR_GUIDES: OfflineRepairGuide[] = GUIDES_LOCAUX;

function dedupeStrings(items: string[]): string[] {
  return Array.from(new Set(items.map((s) => s.trim()).filter(Boolean)));
}

export function extractBrandTags(text: string): string[] {
  const norm = normalizeDiagnosticText(text);
  const found = new Set<string>();
  for (const brand of KNOWN_BRANDS) {
    if (new RegExp(`(^|[^a-z0-9])${brand}([^a-z0-9]|$)`).test(norm)) {
      found.add(BRAND_GROUPS[brand] || brand);
    }
  }
  return Array.from(found);
}

export function extractModelTokens(text: string): string[] {
  const norm = normalizeDiagnosticText(text);
  const tokens = norm.split(/[^a-z0-9]+/).filter((t) => {
    if (t.length < 3) return false;
    if (KNOWN_BRANDS.includes(t)) return false;
    return /\d/.test(t) || ['inspiron', 'latitude', 'xps', 'precision', 'vostro', 'thinkpad', 'ideapad', 'yoga', 'probook', 'elitebook', 'pavilion', 'envy', 'zenbook', 'vivobook', 'swift', 'aspire', 'macbook'].includes(t);
  });
  return dedupeStrings(tokens);
}

const RULE_TO_DOMAIN: Record<string, RepairSymptomDomain[]> = {
  power_no_boot: ['alimentation'],
  battery_charge: ['batterie'],
  screen_display: ['ecran'],
  slow_os_disk: ['lenteur_os'],
  overheat_fan: ['surchauffe'],
  keyboard_ports: ['clavier_ports'],
  wifi_network: ['wifi'],
  mobile_tablet_care: ['batterie', 'ecran'],
  desktop_tower_care: ['alimentation']
};

/**
 * Extrait les domaines de panne réels à partir de l'inscription du participant.
 */
export function extractTicketSymptomDomains(ticket: RepairTicket): RepairSymptomDomain[] {
  const domains = new Set<RepairSymptomDomain>();
  const suggestions = getDiagnosticSuggestions(ticket);

  for (const ruleId of suggestions.matchedRuleIds) {
    for (const dom of RULE_TO_DOMAIN[ruleId] || []) {
      domains.add(dom);
    }
  }

  const rawText = normalizeDiagnosticText(
    `${ticket.initialDiagnosis || ''} ${Array.isArray(ticket.extraData?.symptoms) ? ticket.extraData.symptoms.join(' ') : ''}`
  );

  if (rawText.includes('linux') || ticket.operatingSystem === 'linux') domains.add('linux');
  if (rawText.includes('lent') || rawText.includes('slow') || rawText.includes('disque') || rawText.includes('ssd') || rawText.includes('virus')) {
    domains.add('lenteur_os');
  }
  if (rawText.includes('batterie') || rawText.includes('battery') || rawText.includes('charge')) domains.add('batterie');
  if (rawText.includes('alimentation') || rawText.includes('demarre') || rawText.includes('boot') || rawText.includes('power')) {
    domains.add('alimentation');
  }
  if (rawText.includes('ecran') || rawText.includes('screen') || rawText.includes('display') || rawText.includes('tactile')) {
    domains.add('ecran');
  }
  if (rawText.includes('chauffe') || rawText.includes('ventilateur') || rawText.includes('fan') || rawText.includes('therm')) {
    domains.add('surchauffe');
  }
  if (rawText.includes('clavier') || rawText.includes('keyboard') || rawText.includes('usb') || rawText.includes('port') || rawText.includes('trackpad')) {
    domains.add('clavier_ports');
  }
  if (rawText.includes('wifi') || rawText.includes('wi-fi') || rawText.includes('reseau') || rawText.includes('internet')) {
    domains.add('wifi');
  }

  return Array.from(domains);
}

/**
 * Infère marques, modèles, catégories, OS et symptômes d'un guide téléchargé.
 */
export function inferGuideMetadata(
  title: string,
  device: string,
  categoryHint?: DeviceCategory
): {
  brands: string[];
  models: string[];
  categories: DeviceCategory[];
  operatingSystems?: OperatingSystem[];
  symptomDomains: RepairSymptomDomain[];
} {
  const combined = `${title} ${device}`;
  const norm = normalizeDiagnosticText(combined);
  const brands = extractBrandTags(combined);
  const models = extractModelTokens(combined);

  const categories = new Set<DeviceCategory>();
  if (categoryHint) categories.add(categoryHint);
  if (/\b(iphone|samsung galaxy|galaxy s|galaxy a|pixel|smartphone|cellulaire|phone|android)\b/.test(norm)) {
    categories.add('cellulaire');
  }
  if (/\b(ipad|tablet|tablette|galaxy tab|surface)\b/.test(norm)) {
    categories.add('tablette');
  }
  if (/\b(desktop|tower|tour|imac|optiplex|pc de bureau)\b/.test(norm)) {
    categories.add('pc_tour');
  }
  if (/\b(laptop|portable|macbook|thinkpad|latitude|inspiron|xps|elitebook|probook|zenbook|vivobook|chromebook|notebook)\b/.test(norm)) {
    categories.add('laptop');
  }
  if (categories.size === 0) {
    categories.add('laptop');
  }

  const osSet = new Set<OperatingSystem>();
  if (/\b(windows|win10|win11)\b/.test(norm)) osSet.add('windows');
  if (/\b(linux|ubuntu|mint|fedora|debian)\b/.test(norm)) osSet.add('linux');
  if (/\b(mac|macos|macbook|imac)\b/.test(norm)) osSet.add('mac');

  const domains = new Set<RepairSymptomDomain>();
  if (/\b(batterie|battery)\b/.test(norm)) domains.add('batterie');
  if (/\b(alimentation|power|demarre|boot|psu|dc jack|chargeur|charger)\b/.test(norm)) domains.add('alimentation');
  if (/\b(ecran|screen|display|lcd|oled|retroeclairage|charniere|hinge|tactile)\b/.test(norm)) domains.add('ecran');
  if (/\b(ventilateur|fan|thermal|pate thermique|surchauffe|heatsink|cooling)\b/.test(norm)) domains.add('surchauffe');
  if (/\b(clavier|keyboard|trackpad|touchpad|port|usb|hdmi)\b/.test(norm)) domains.add('clavier_ports');
  if (/\b(wifi|wi-fi|antenna|antenne|wireless|bluetooth|network|reseau)\b/.test(norm)) domains.add('wifi');
  if (/\b(ssd|hdd|hard drive|disque|ram|memory|memoire|lent|slow|os|reinstall|linux)\b/.test(norm)) domains.add('lenteur_os');
  if (/\b(linux|ubuntu|mint)\b/.test(norm)) domains.add('linux');

  return {
    brands,
    models,
    categories: Array.from(categories),
    operatingSystems: osSet.size > 0 ? Array.from(osSet) : undefined,
    symptomDomains: domains.size > 0 ? Array.from(domains) : ALL_SYMPTOM_DOMAINS
  };
}

/**
 * Filtrage STRICT basé sur les informations d'inscription du participant :
 * - marque incompatible -> exclu
 * - catégorie incompatible -> exclu
 * - OS incompatible -> exclu
 * - symptôme sans recoupement -> exclu
 */
export function matchOfflineGuidesForTicket(
  ticket: RepairTicket,
  guides: OfflineRepairGuide[],
  maxResults = 6
): OfflineRepairGuide[] {
  const ticketBrandText = `${ticket.extraData?.brand || ''} ${ticket.objectName || ''}`;
  const ticketBrands = extractBrandTags(ticketBrandText);
  const ticketModels = extractModelTokens(ticketBrandText);
  const ticketDomains = extractTicketSymptomDomains(ticket);

  const scored: { guide: OfflineRepairGuide; score: number }[] = [];

  for (const guide of guides) {
    // 1. Marque stricte : si le guide vise une marque précise (ex. Dell), le ticket DOIT correspondre à cette marque
    if (guide.brands.length > 0) {
      if (ticketBrands.length === 0) continue;
      const brandMatch = guide.brands.some((b) => ticketBrands.includes(b));
      if (!brandMatch) continue;
    }

    // 2. Catégorie stricte
    if (guide.categories.length > 0 && !guide.categories.includes(ticket.objectCategory)) {
      continue;
    }

    // 3. Système d'exploitation strict (si le guide vise un OS précis et que le ticket précise un OS)
    if (
      guide.operatingSystems &&
      guide.operatingSystems.length > 0 &&
      ticket.operatingSystem &&
      ticket.operatingSystem !== 'autre' &&
      ticket.operatingSystem !== 'aucun' &&
      !guide.operatingSystems.includes(ticket.operatingSystem)
    ) {
      continue;
    }

    // 4. Symptôme strict : aucun guide hors sujet (ex. Batterie exclu si le ticket concerne une lenteur Linux)
    const domainOverlap = guide.symptomDomains.filter((d) => ticketDomains.includes(d));
    if (ticketDomains.length > 0 && guide.symptomDomains.length > 0 && domainOverlap.length === 0) {
      continue;
    }

    // Calcul du score de pertinence
    let score = 10;
    const exactModelMatches = guide.models.filter((m) => ticketModels.includes(m));
    score += exactModelMatches.length * 30;
    if (guide.brands.some((b) => ticketBrands.includes(b))) score += 18;
    score += domainOverlap.length * 12;
    if (guide.operatingSystems?.includes(ticket.operatingSystem)) score += 8;
    if (guide.source !== 'builtin') score += 6;
    if (guide.lang === 'fr') score += 2;

    scored.push({ guide, score });
  }

  return scored
    .sort((a, b) => b.score - a.score)
    .slice(0, maxResults)
    .map((item) => item.guide);
}

/**
 * Recherche plein texte floue avec synonymes FR/EN et tolérance aux fautes de frappe.
 */
export function searchOfflineGuidesLibrary(query: string, guides: OfflineRepairGuide[]): OfflineRepairGuide[] {
  return fuzzySearchOfflineGuides(query, guides);
}

/**
 * Convertit un OfflineRepairGuide en format lisible par IfixitGuideViewer.
 */
export function offlineGuideToViewerDetail(guide: OfflineRepairGuide): IfixitGuideDetail {
  return {
    guideid: guide.ifixitGuideId || Math.abs(hashStringToInt(guide.id)),
    title: guide.title,
    device: guide.device,
    difficulty: guide.difficulty,
    timeRequired: guide.timeRequired,
    introduction: guide.introduction,
    tools: guide.tools,
    parts: guide.parts,
    lang: guide.lang,
    fromCache: true,
    staleCache: false,
    localGuideId: guide.id,
    ifixitLinks: guide.ifixitLinks ?? [],
    ifixitRecherche: guide.ifixitRecherche,
    brouillon: guide.reluPar === '',
    stopCriteria: guide.stopCriteria,
    suggestedActions: guide.suggestedActions,
    suggestedPart: guide.suggestedPart,
    steps: guide.steps.map((st) => ({
      stepid: st.stepid,
      orderby: st.orderby,
      title: st.title,
      detail: st.detail,
      commands: st.commands,
      diagramId: st.diagramId,
      images: st.images.map((img) => ({
        id: img.id,
        thumbnail: img.thumbnailDataUrl || img.mediumUrl || img.fullResUrl || '',
        medium: img.thumbnailDataUrl || img.mediumUrl || img.fullResUrl || '',
        standard: img.fullResUrl || img.mediumUrl || img.thumbnailDataUrl || '',
        original: img.fullResUrl || img.mediumUrl || '',
        embeddedDataUrl: img.thumbnailDataUrl
      })),
      lines: st.lines
    }))
  };
}

function hashStringToInt(str: string): number {
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    hash = (hash * 31 + str.charCodeAt(i)) | 0;
  }
  return hash || 1;
}

async function fetchImageBlob(url: string): Promise<Blob | null> {
  if (!url) return null;
  if (url.startsWith('data:image/')) {
    try {
      const resp = await fetch(url);
      return await resp.blob();
    } catch {
      return null;
    }
  }

  try {
    const resp = await fetch(url, { mode: 'cors' });
    if (resp.ok) return await resp.blob();
  } catch {
    // Bloqué par CORS : tentative via le compagnon local PC
  }

  const companion = getCompanionEndpoint();
  if (companion) {
    try {
      const proxyUrl = `${companion.base}/image?cle=${encodeURIComponent(companion.key)}&url=${encodeURIComponent(url)}`;
      const resp = await fetch(proxyUrl);
      if (resp.ok) return await resp.blob();
    } catch {
      return null;
    }
  }

  return null;
}

/**
 * Compresse une image d'étape en miniature JPEG (maxWidth 480px) pour embarquement hors-ligne léger (~15-30 Ko/étape).
 */
export async function compressImageToThumbnailDataUrl(url: string, maxWidth = 480): Promise<string | undefined> {
  const blob = await fetchImageBlob(url);
  if (!blob || typeof document === 'undefined' || typeof createImageBitmap !== 'function') {
    return undefined;
  }

  try {
    const bitmap = await createImageBitmap(blob);
    const scale = bitmap.width > maxWidth ? maxWidth / bitmap.width : 1;
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      bitmap.close();
      return undefined;
    }
    ctx.drawImage(bitmap, 0, 0, width, height);
    bitmap.close();
    return canvas.toDataURL('image/jpeg', 0.72);
  } catch {
    return undefined;
  }
}

export async function getAllOfflineGuides(): Promise<OfflineRepairGuide[]> {
  let stored: OfflineRepairGuide[] = [];
  try {
    stored = await db.repairGuides.toArray();
  } catch {
    stored = [];
  }
  const byId = new Map<string, OfflineRepairGuide>();
  for (const g of BUILTIN_REPAIR_GUIDES) byId.set(g.id, g);
  for (const g of stored) {
    const builtin = byId.get(g.id);
    // Fiche Insertech : seuls les liens iFixit sont enregistrés, le contenu suit toujours la version de l'appli
    byId.set(g.id, builtin && builtin.source === 'builtin' ? { ...builtin, ifixitLinks: g.ifixitLinks ?? [] } : g);
  }
  return Array.from(byId.values());
}

// PC hôte : lier un article iFixit complet à une fiche locale (seul le lien est enregistré)
export async function linkIfixitArticle(guideId: string, link: IfixitArticleLink): Promise<OfflineRepairGuide | null> {
  const guide = (await getAllOfflineGuides()).find((g) => g.id === guideId);
  if (!guide) return null;
  const others = (guide.ifixitLinks ?? []).filter((l) => !(l.guideId === link.guideId && l.lang === link.lang));
  const next = { ...guide, ifixitLinks: [...others, link] };
  await saveOfflineGuide(next);
  return next;
}

export async function unlinkIfixitArticle(guideId: string, article: { guideId: number; lang: string }): Promise<void> {
  const guide = (await getAllOfflineGuides()).find((g) => g.id === guideId);
  if (!guide) return;
  const ifixitLinks = (guide.ifixitLinks ?? []).filter((l) => !(l.guideId === article.guideId && l.lang === article.lang));
  await saveOfflineGuide({ ...guide, ifixitLinks });
}

export async function saveOfflineGuide(guide: OfflineRepairGuide): Promise<void> {
  await db.repairGuides.put({ ...guide, updatedAt: Date.now() });
}

export async function deleteOfflineGuide(id: string): Promise<void> {
  await db.repairGuides.delete(id);
}

export function exportOfflineGuidesPack(guides: OfflineRepairGuide[]): string {
  return JSON.stringify(
    {
      format: 'insertech-offline-guides-v1',
      exportedAt: new Date().toISOString(),
      guides: guides.filter((g) => g.source !== 'builtin')
    },
    null,
    2
  );
}

export async function importOfflineGuidesPack(jsonText: string): Promise<number> {
  const parsed = JSON.parse(jsonText);
  const items: any[] = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.guides) ? parsed.guides : [];
  const valid: OfflineRepairGuide[] = [];

  for (const item of items) {
    if (!item || typeof item.id !== 'string' || typeof item.title !== 'string' || !Array.isArray(item.steps)) {
      continue;
    }
    valid.push({
      id: item.id,
      source: item.source === 'ifixit' ? 'ifixit' : 'custom',
      ifixitGuideId: typeof item.ifixitGuideId === 'number' ? item.ifixitGuideId : undefined,
      lang: item.lang === 'en' ? 'en' : 'fr',
      title: item.title,
      device: typeof item.device === 'string' ? item.device : '',
      brands: Array.isArray(item.brands) ? item.brands : [],
      models: Array.isArray(item.models) ? item.models : [],
      categories: Array.isArray(item.categories) && item.categories.length > 0 ? item.categories : ['laptop'],
      operatingSystems: Array.isArray(item.operatingSystems) ? item.operatingSystems : undefined,
      symptomDomains:
        Array.isArray(item.symptomDomains) && item.symptomDomains.length > 0
          ? item.symptomDomains
          : ALL_SYMPTOM_DOMAINS,
      difficulty: typeof item.difficulty === 'string' ? item.difficulty : '',
      timeRequired: typeof item.timeRequired === 'string' ? item.timeRequired : '',
      introduction: typeof item.introduction === 'string' ? item.introduction : '',
      tools: Array.isArray(item.tools) ? item.tools : [],
      parts: Array.isArray(item.parts) ? item.parts : [],
      steps: item.steps,
      updatedAt: Date.now()
    });
  }

  if (valid.length > 0) {
    await db.repairGuides.bulkPut(valid);
  }
  return valid.length;
}
