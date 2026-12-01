import type {
  ZimArticleDetail,
  ZimArticleSection,
  ZimCategory,
  ZimSearchHit,
  ZimStatus
} from '../types';
import { getCompanionEndpoint } from '../utils/sqliteBackup';
import type { IfixitGuideDetail, IfixitGuideStep, IfixitStepImage } from './ifixitService';

export type ZimImageCallback = (stepIndex: number, imageIndex: number, dataUrl: string) => void;

export interface ZimRelay {
  status(): Promise<ZimStatus>;
  search(query: string, category?: ZimCategory | 'all'): Promise<ZimSearchHit[]>;
  article(zimId: string, path: string, onImage?: ZimImageCallback): Promise<ZimArticleDetail>;
}

let zimRelay: ZimRelay | null = null;

export function setZimRelay(next: ZimRelay | null) {
  zimRelay = next;
}

export function isZimRelayed(): boolean {
  return zimRelay !== null;
}

const EMPTY_STATUS: ZimStatus = {
  engineAvailable: false,
  running: false,
  dir: '',
  archives: []
};

export function buildZimMediaUrl(zimId: string, rawPath: string): string {
  const endpoint = getCompanionEndpoint();
  if (!endpoint || !rawPath) return '';
  if (rawPath.startsWith('data:')) return rawPath;
  const normalized = rawPath.replace(/^\/+/, '');
  return `${endpoint.base}/encyclopedie/media?zim=${encodeURIComponent(zimId)}&path=${encodeURIComponent(normalized)}&cle=${encodeURIComponent(endpoint.key)}`;
}

function resolveZimAssetPath(src: string, articlePath: string, zimId: string): string {
  const clean = (src || '').trim();
  if (!clean || clean.startsWith('data:')) return clean;
  // Ignorer les URL distantes éventuelles : sur système hors-ligne on ne sert que les ressources locales du ZIM
  if (/^https?:\/\//i.test(clean)) return '';
  let path = clean;
  if (path.startsWith(`/content/${zimId}/`)) {
    path = path.slice(`/content/${zimId}/`.length);
  } else if (path.startsWith(`/${zimId}/`)) {
    path = path.slice(`/${zimId}/`.length);
  } else if (path.startsWith('/')) {
    path = path.slice(1);
  } else {
    const baseParts = articlePath.replace(/^\/+/, '').split('/');
    baseParts.pop();
    for (const seg of path.split('/')) {
      if (seg === '.' || seg === '') continue;
      if (seg === '..') baseParts.pop();
      else baseParts.push(seg);
    }
    path = baseParts.join('/');
  }
  return path.split('#')[0].split('?')[0];
}

function cleanText(raw: string | null | undefined): string {
  return (raw || '').replace(/\s+/g, ' ').trim();
}

export function parseZimHtmlToArticle(input: {
  zimId: string;
  path: string;
  title?: string;
  category?: ZimCategory;
  lang?: 'fr' | 'en' | 'multi';
  archiveName?: string;
  html: string;
}): ZimArticleDetail {
  const category = input.category || 'autre';
  const lang = input.lang || 'fr';
  const archiveName = input.archiveName || input.zimId;
  const attribution =
    category === 'ifixit'
      ? `Contenu issu de l’archive locale iFixit (${archiveName}) — Licence CC BY-NC-SA 4.0`
      : `Contenu issu de l’archive locale ${archiveName}`;

  if (typeof DOMParser === 'undefined' || !input.html) {
    return {
      zimId: input.zimId,
      path: input.path,
      title: input.title || input.path,
      category,
      lang,
      archiveName,
      attribution,
      tools: [],
      parts: [],
      introduction: '',
      steps: [],
      sections: []
    };
  }

  const doc = new DOMParser().parseFromString(input.html, 'text/html');
  // Supprimer scripts, styles et barres de navigation boilerplate
  doc.querySelectorAll('script, style, nav, footer, .mw-editsection, .toc').forEach((el) => el.remove());

  const pageTitle =
    cleanText(doc.querySelector('h1')?.textContent) ||
    cleanText(doc.querySelector('title')?.textContent) ||
    input.title ||
    input.path;

  const introParagraph =
    cleanText(doc.querySelector('.guide-introduction p, #intro p, main p, article p, p')?.textContent) || '';

  const tools = Array.from(doc.querySelectorAll('.tool-name, #tools li, .tools-list li'))
    .map((el) => cleanText(el.textContent))
    .filter(Boolean)
    .slice(0, 20);

  const parts = Array.from(doc.querySelectorAll('.part-name, #parts li, .parts-list li'))
    .map((el) => cleanText(el.textContent))
    .filter(Boolean)
    .slice(0, 20);

  // Cas 1 : Article iFixit structuré (.step / [itemprop="step"])
  const stepEls = Array.from(doc.querySelectorAll('.step, .guide-step, [itemprop="step"]'));
  const steps: ZimArticleDetail['steps'] = [];

  stepEls.forEach((stepEl, idx) => {
    const title =
      cleanText(stepEl.querySelector('.step-title, h2, h3, .stepNumber')?.textContent) ||
      `Étape ${idx + 1}`;

    const lineEls = Array.from(stepEl.querySelectorAll('.step-lines li, ul > li, p'));
    const lines = lineEls
      .map((li) => ({
        text: cleanText(li.textContent),
        bullet: li.className.includes('caution') || li.className.includes('warning') ? 'icon_caution' : 'black',
        level: 0
      }))
      .filter((l) => l.text.length > 0)
      .slice(0, 8);

    const images = Array.from(stepEl.querySelectorAll('img'))
      .map((img) => {
        const rawSrc = img.getAttribute('src') || img.getAttribute('data-src') || '';
        const resolved = resolveZimAssetPath(rawSrc, input.path, input.zimId);
        return resolved ? { path: resolved } : null;
      })
      .filter((img): img is { path: string } => Boolean(img))
      .slice(0, 4);

    if (lines.length > 0 || images.length > 0) {
      steps.push({
        stepid: idx + 1,
        orderby: idx + 1,
        title,
        lines,
        images
      });
    }
  });

  // Cas 2 : Documentation structurée en sections (Ubuntu-fr, ArchWiki, SuperUser, Wikipedia)
  const sections: ZimArticleSection[] = [];
  const root = doc.querySelector('main, article, #mw-content-text, .mw-parser-output, body') || doc.body;
  let current: ZimArticleSection = {
    heading: 'Présentation',
    paragraphs: [],
    codeBlocks: [],
    warnings: []
  };

  const pushCurrent = () => {
    if (
      current.paragraphs.length > 0 ||
      current.codeBlocks.length > 0 ||
      current.warnings.length > 0
    ) {
      sections.push(current);
    }
  };

  if (root) {
    const nodes = Array.from(
      root.querySelectorAll('h2, h3, p, pre, blockquote, ul, ol')
    ).slice(0, 120);

    for (const node of nodes) {
      const tag = node.tagName.toLowerCase();
      if (tag === 'h2' || tag === 'h3') {
        const headingText = cleanText(node.textContent);
        if (headingText && headingText !== pageTitle) {
          pushCurrent();
          current = {
            heading: headingText,
            paragraphs: [],
            codeBlocks: [],
            warnings: []
          };
        }
      } else if (tag === 'pre') {
        const codeText = (node.textContent || '').trim();
        if (codeText && current.codeBlocks.length < 6) {
          current.codeBlocks.push(codeText);
        }
      } else if (tag === 'blockquote' || node.className.match(/warn|note|tip|caution/i)) {
        const warnText = cleanText(node.textContent);
        if (warnText && warnText.length > 8 && current.warnings.length < 4) {
          current.warnings.push(warnText);
        }
      } else if (tag === 'p') {
        const pText = cleanText(node.textContent);
        if (pText && pText.length > 10 && !current.paragraphs.includes(pText) && current.paragraphs.length < 8) {
          current.paragraphs.push(pText);
        }
      } else if (tag === 'ul' || tag === 'ol') {
        if (node.closest('.step, .guide-step')) continue;
        const items = Array.from(node.querySelectorAll(':scope > li'))
          .map((li) => cleanText(li.textContent))
          .filter((t) => t.length > 6)
          .slice(0, 6);
        for (const item of items) {
          if (current.paragraphs.length < 10) {
            current.paragraphs.push(`• ${item}`);
          }
        }
      }
    }
  }
  pushCurrent();

  // Si aucune étape iFixit dédiée mais des sections existent, on ne force pas de fausses étapes photo
  return {
    zimId: input.zimId,
    path: input.path,
    title: pageTitle,
    category,
    lang,
    archiveName,
    attribution,
    tools,
    parts,
    introduction: introParagraph,
    steps,
    sections
  };
}

export async function getZimStatus(): Promise<ZimStatus> {
  if (zimRelay) {
    try {
      return await zimRelay.status();
    } catch {
      return EMPTY_STATUS;
    }
  }
  const endpoint = getCompanionEndpoint();
  if (!endpoint) return EMPTY_STATUS;
  try {
    const res = await fetch(`${endpoint.base}/encyclopedie/statut?cle=${encodeURIComponent(endpoint.key)}`, {
      cache: 'no-store'
    });
    if (!res.ok) return EMPTY_STATUS;
    return await res.json();
  } catch {
    return EMPTY_STATUS;
  }
}

export async function rescanZimLibrary(): Promise<ZimStatus> {
  const endpoint = getCompanionEndpoint();
  if (!endpoint) return EMPTY_STATUS;
  try {
    const res = await fetch(`${endpoint.base}/encyclopedie/rescan?cle=${encodeURIComponent(endpoint.key)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain' },
      body: '{}'
    });
    if (!res.ok) return EMPTY_STATUS;
    return await res.json();
  } catch {
    return EMPTY_STATUS;
  }
}

export async function openZimFolder(): Promise<{ ok: boolean; dir?: string; error?: string }> {
  const endpoint = getCompanionEndpoint();
  if (!endpoint) return { ok: false, error: 'Disponible uniquement sur le PC hôte.' };
  try {
    const res = await fetch(`${endpoint.base}/encyclopedie/ouvrir-dossier?cle=${encodeURIComponent(endpoint.key)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain' },
      body: '{}'
    });
    return await res.json();
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : 'Erreur d’ouverture du dossier.' };
  }
}

export async function searchZimLibrary(
  query: string,
  category: ZimCategory | 'all' = 'all'
): Promise<ZimSearchHit[]> {
  const clean = query.trim();
  if (clean.length < 2) return [];
  if (zimRelay) {
    try {
      return await zimRelay.search(clean, category);
    } catch {
      return [];
    }
  }
  const endpoint = getCompanionEndpoint();
  if (!endpoint) return [];
  try {
    const url =
      `${endpoint.base}/encyclopedie/recherche?q=${encodeURIComponent(clean)}` +
      `&category=${encodeURIComponent(category)}` +
      `&cle=${encodeURIComponent(endpoint.key)}`;
    const res = await fetch(url, { cache: 'no-store' });
    if (!res.ok) return [];
    const data = await res.json();
    return Array.isArray(data?.hits) ? data.hits : [];
  } catch {
    return [];
  }
}

export async function getZimArticle(
  zimId: string,
  path: string,
  onImage?: ZimImageCallback
): Promise<ZimArticleDetail> {
  if (zimRelay) {
    return await zimRelay.article(zimId, path, onImage);
  }
  const endpoint = getCompanionEndpoint();
  if (!endpoint) {
    throw new Error('Serveur d’encyclopédie Kiwix indisponible sur cet appareil.');
  }
  const url =
    `${endpoint.base}/encyclopedie/article?zim=${encodeURIComponent(zimId)}` +
    `&path=${encodeURIComponent(path)}` +
    `&cle=${encodeURIComponent(endpoint.key)}`;
  const res = await fetch(url, { cache: 'no-store' });
  if (!res.ok) {
    throw new Error(`Article introuvable dans l’archive locale (HTTP ${res.status}).`);
  }
  const payload = await res.json();
  if (payload?.sections || (Array.isArray(payload?.steps) && payload.steps.length > 0 && !payload.html)) {
    return payload as ZimArticleDetail;
  }
  return parseZimHtmlToArticle({
    zimId: payload.zimId || zimId,
    path: payload.path || path,
    title: payload.title,
    category: payload.category,
    lang: payload.lang,
    archiveName: payload.archiveName,
    html: payload.html || ''
  });
}

export function zimArticleToViewerDetail(article: ZimArticleDetail): IfixitGuideDetail {
  const steps: IfixitGuideStep[] = (article.steps || []).map((step, sIdx) => ({
    stepid: step.stepid || sIdx + 1,
    orderby: step.orderby || sIdx + 1,
    title: step.title,
    lines: step.lines || [],
    images: (step.images || [])
      .map((img): IfixitStepImage | null => {
        const src = img.embeddedDataUrl || buildZimMediaUrl(article.zimId, img.path);
        if (!src) return null;
        return {
          thumbnail: src,
          medium: src,
          standard: src,
          original: src,
          embeddedDataUrl: img.embeddedDataUrl
        };
      })
      .filter((img): img is IfixitStepImage => Boolean(img))
  }));

  return {
    guideid: -Math.abs(
      Array.from(`${article.zimId}:${article.path}`).reduce((acc, ch) => (acc * 31 + ch.charCodeAt(0)) | 0, 1)
    ),
    title: article.title,
    device: article.archiveName,
    difficulty: article.category === 'ifixit' ? 'Archive iFixit locale' : 'Documentation locale',
    timeRequired: '',
    introduction: article.introduction || '',
    tools: article.tools || [],
    parts: article.parts || [],
    steps,
    lang: article.lang === 'en' ? 'en' : 'fr',
    fromCache: true,
    staleCache: false,
    author: article.archiveName,
    attribution: article.attribution,
    zimId: article.zimId,
    zimPath: article.path,
    zimCategory: article.category,
    archiveName: article.archiveName,
    sections: article.sections || []
  };
}
