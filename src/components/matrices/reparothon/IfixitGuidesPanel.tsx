import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  Database,
  FileCode2,
  HardDrive,
  ImageOff,
  KeyRound,
  Library,
  Loader2,
  MessageSquarePlus,
  RefreshCw,
  Search,
  StickyNote,
  Stethoscope,
  WifiOff,
  Wrench
} from 'lucide-react';
import Card from '../../shared/Card';
import Button from '../../shared/Button';
import Badge from '../../shared/Badge';
import EmptyState from '../../shared/EmptyState';
import type {
  IfixitArticleLink,
  OfflineRepairGuide,
  RepairTicket,
  WorkshopNote,
  ZimSearchHit,
  ZimStatus
} from '../../../types';
import { db, registerSyncListener } from '../../../db';
import { networkManager } from '../../../network';
import { buildIfixitQueries, getDiagnosticSuggestions } from '../../../utils/repairLexicon';
import { normalizeSearchText, scoreFuzzyMatch } from '../../../utils/encyclopedieSearch';
import {
  BUILTIN_REPAIR_GUIDES,
  extractBrandTags,
  getAllOfflineGuides,
  matchOfflineGuidesForTicket,
  offlineGuideToViewerDetail,
  searchOfflineGuidesLibrary
} from '../../../utils/offlineGuideLibrary';
import {
  getIfixitGuideDetail,
  getStoredIfixitApiKey,
  hasIfixitApiKey,
  isIfixitRelayed,
  searchIfixitGuides,
  setIfixitApiKey,
  testIfixitApiKey,
  type IfixitGuideDetail,
  type IfixitGuideSummary,
  type IfixitLang
} from '../../../services/ifixitService';
import {
  getZimArticle,
  getZimStatus,
  searchZimLibrary,
  zimArticleToViewerDetail
} from '../../../services/zimService';
import IfixitGuideViewer from './IfixitGuideViewer';

export type EncyclopedieSourceFilter = 'all' | 'insertech' | 'ifixit' | 'docs';

interface IfixitGuidesPanelProps {
  ticket: RepairTicket;
  embedded?: boolean;
  focusKeyword?: string | null;
  openGuideId?: string | null;
  onClearOpenGuideId?: () => void;
  onConsultGuide?: (guideId: string) => void;
  techName?: string;
  onOpenDiagnostic?: () => void;
  onOpenLibrary?: () => void;
}

function withRelayImages(guide: IfixitGuideDetail, images: Record<string, string>): IfixitGuideDetail {
  if (guide.localGuideId || Object.keys(images).length === 0) return guide;
  const prefix = guide.zimPath
    ? `zim-${guide.zimId || ''}-${guide.zimPath}-`
    : `${guide.lang}-${guide.guideid}-`;
  return {
    ...guide,
    steps: guide.steps.map((step, si) => ({
      ...step,
      images: step.images.map((img, ii) => {
        const dataUrl = images[`${prefix}${si}-${ii}`];
        return dataUrl && !img.embeddedDataUrl ? { ...img, embeddedDataUrl: dataUrl } : img;
      })
    }))
  };
}

function sameOfflineGuides(a: OfflineRepairGuide[], b: OfflineRepairGuide[]): boolean {
  if (a === b) return true;
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    const ga = a[i];
    const gb = b[i];
    if (
      ga.id !== gb.id ||
      ga.updatedAt !== gb.updatedAt ||
      (ga.ifixitLinks?.length ?? 0) !== (gb.ifixitLinks?.length ?? 0)
    ) {
      return false;
    }
  }
  return true;
}

export default function IfixitGuidesPanel({
  ticket,
  embedded = false,
  focusKeyword = null,
  openGuideId = null,
  onClearOpenGuideId,
  onConsultGuide,
  techName = 'Technicien',
  onOpenDiagnostic,
  onOpenLibrary
}: IfixitGuidesPanelProps) {
  const ticketRef = useRef(ticket);
  ticketRef.current = ticket;

  const isTabletRelayed = isIfixitRelayed();
  const brand = String(ticket.extraData?.brand || '');
  const model = String(ticket.extraData?.model || '');

  const [sourceFilter, setSourceFilter] = useState<EncyclopedieSourceFilter>('all');
  const [searchInput, setSearchInput] = useState<string>('');
  const [allGuides, setAllGuides] = useState<OfflineRepairGuide[]>([]);
  const [matchedLocalGuides, setMatchedLocalGuides] = useState<OfflineRepairGuide[]>([]);
  const [localReady, setLocalReady] = useState(false);

  // Archives Kiwix (.zim) & iFixit
  const [zimStatus, setZimStatus] = useState<ZimStatus>({
    engineAvailable: false,
    running: false,
    dir: '',
    archives: []
  });
  const [zimHits, setZimHits] = useState<ZimSearchHit[]>([]);
  const [zimLoading, setZimLoading] = useState(false);

  const [ifixitResults, setIfixitResults] = useState<IfixitGuideSummary[]>([]);
  const [ifixitLoading, setIfixitLoading] = useState(false);
  const [ifixitError, setIfixitError] = useState<string | null>(null);
  const [hasSearchedRemote, setHasSearchedRemote] = useState(false);

  // Lecteur actif (fiche locale, ZIM ou iFixit) : ouverture synchrone dès le 1er rendu si openGuideId correspond
  const [activeGuide, setActiveGuide] = useState<IfixitGuideDetail | null>(() => {
    if (!openGuideId) return null;
    const initialFound = BUILTIN_REPAIR_GUIDES.find((g) => g.id === openGuideId);
    return initialFound ? offlineGuideToViewerDetail(initialFound) : null;
  });
  const [activeOfflineId, setActiveOfflineId] = useState<string | undefined>(() =>
    openGuideId && BUILTIN_REPAIR_GUIDES.some((g) => g.id === openGuideId) ? openGuideId : undefined
  );
  const prevTicketIdRef = useRef<string>(ticket.id);
  const [openingId, setOpeningId] = useState<string | null>(null);
  const [openingArticleId, setOpeningArticleId] = useState<number | null>(null);
  const [relayImages, setRelayImages] = useState<Record<string, string>>({});
  const [relayThumbs, setRelayThumbs] = useState<Record<string, string>>({});

  // Clé API iFixit inline (PC hôte uniquement)
  const [showKeyForm, setShowKeyForm] = useState(false);
  const [apiKeyDraft, setApiKeyDraft] = useState(() => getStoredIfixitApiKey());
  const [keyStatusMsg, setKeyStatusMsg] = useState<string | null>(null);

  // Ajout rapide de note d'atelier
  const [showQuickNote, setShowQuickNote] = useState(false);
  const [quickNoteText, setQuickNoteText] = useState('');

  const [allNotes, setAllNotes] = useState<WorkshopNote[]>([]);

  const suggestedQueries = useMemo(() => {
    const built = buildIfixitQueries(ticket);
    const sug = getDiagnosticSuggestions(ticket);
    const pills = [built.frQuery, ...sug.suggestedKeywords.fr.slice(0, 3)].filter(Boolean);
    return Array.from(new Set(pills)).slice(0, 4);
  }, [ticket]);

  const loadLocalLibrary = useCallback(async () => {
    try {
      const [all, notes] = await Promise.all([
        getAllOfflineGuides(),
        db.workshopNotes.toArray().catch(() => [] as WorkshopNote[])
      ]);
      const matched = matchOfflineGuidesForTicket(ticketRef.current, all);
      setAllGuides((prev) => (sameOfflineGuides(prev, all) ? prev : all));
      setMatchedLocalGuides((prev) => (sameOfflineGuides(prev, matched) ? prev : matched));
      setAllNotes(notes);
      setLocalReady(true);
    } catch {
      setLocalReady(true);
    }
  }, []);

  useEffect(() => {
    void loadLocalLibrary();
    return registerSyncListener(() => {
      void loadLocalLibrary();
    });
  }, [loadLocalLibrary, ticket.id]);

  // Statut initial Kiwix .zim
  useEffect(() => {
    let active = true;
    getZimStatus()
      .then((s) => {
        if (active) setZimStatus(s);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [ticket.id]);

  // Réinitialiser uniquement lors d'un vrai changement d'appareil (jamais au montage initial)
  useEffect(() => {
    if (prevTicketIdRef.current === ticket.id) return;
    prevTicketIdRef.current = ticket.id;
    setActiveGuide(null);
    setActiveOfflineId(undefined);
    setSearchInput('');
    setIfixitResults([]);
    setZimHits([]);
    setHasSearchedRemote(false);
    setIfixitError(null);
  }, [ticket.id]);

  // Réagir à un focusKeyword venant du diagnostic
  useEffect(() => {
    if (focusKeyword && focusKeyword.trim()) {
      setSearchInput(focusKeyword.trim());
      setActiveGuide(null);
    }
  }, [focusKeyword]);

  // Ouvrir directement une fiche ciblée (ex. depuis Diagnostic ou Boîte à outils)
  useEffect(() => {
    if (!openGuideId) return;
    const pool = allGuides.length > 0 ? allGuides : BUILTIN_REPAIR_GUIDES;
    const found = pool.find((g) => g.id === openGuideId);
    if (found) {
      setActiveGuide(offlineGuideToViewerDetail(found));
      setActiveOfflineId(found.id);
      onConsultGuide?.(found.id);
      onClearOpenGuideId?.();
    }
  }, [openGuideId, allGuides, onConsultGuide, onClearOpenGuideId]);

  // Filtrage + recherche floue sur les notes d'atelier
  const matchingNotes = useMemo(() => {
    const q = searchInput.trim();
    const normBrand = normalizeSearchText(brand);
    const normModel = normalizeSearchText(model);
    const normObj = normalizeSearchText(ticket.objectName || '');

    return allNotes
      .filter((note) => {
        if (q) {
          return (
            scoreFuzzyMatch(q, {
              title: note.deviceLabel,
              keywords: `${note.brand} ${note.modelKey} ${note.author}`,
              body: note.text
            }) > 0
          );
        }
        const nb = normalizeSearchText(note.brand);
        const nm = normalizeSearchText(note.modelKey);
        if (normBrand && nb && (nb.includes(normBrand) || normBrand.includes(nb))) return true;
        if (normModel && nm && (nm.includes(normModel) || normModel.includes(nm))) return true;
        if (normObj && nm && normObj.includes(nm)) return true;
        return false;
      })
      .sort((a, b) => b.updatedAt - a.updatedAt);
  }, [allNotes, searchInput, brand, model, ticket.objectName]);

  // Fiches Insertech affichées (recommandées si recherche vide, fuzzy sinon)
  const displayedLocalGuides = useMemo(() => {
    const q = searchInput.trim();
    if (!q) return matchedLocalGuides;
    return searchOfflineGuidesLibrary(q, allGuides);
  }, [searchInput, matchedLocalGuides, allGuides]);

  // Lancer la recherche Kiwix .zim dès que la requête change et qu'une archive est active
  useEffect(() => {
    const q = searchInput.trim();
    if (q.length < 2 || (!zimStatus.running && zimStatus.archives.length === 0)) {
      if (q.length < 2) setZimHits([]);
      return;
    }
    let cancelled = false;
    const cat =
      sourceFilter === 'ifixit'
        ? 'ifixit'
        : sourceFilter === 'docs'
          ? 'docs_os'
          : 'all';
    const timer = window.setTimeout(async () => {
      setZimLoading(true);
      try {
        const hits = await searchZimLibrary(q, cat);
        if (!cancelled) setZimHits(hits);
      } finally {
        if (!cancelled) setZimLoading(false);
      }
    }, 220);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [searchInput, sourceFilter, zimStatus.running, zimStatus.archives.length]);

  const handleOpenLocalGuide = (guide: OfflineRepairGuide) => {
    setActiveGuide(offlineGuideToViewerDetail(guide));
    setActiveOfflineId(guide.id);
    onConsultGuide?.(guide.id);
  };

  const handleOpenZimHit = async (hit: ZimSearchHit) => {
    const hitKey = `${hit.zimId}:${hit.path}`;
    setOpeningId(hitKey);
    try {
      const article = await getZimArticle(hit.zimId, hit.path, (si, ii, dataUrl) => {
        setRelayImages((prev) => ({
          ...prev,
          [`zim-${hit.zimId}-${hit.path}-${si}-${ii}`]: dataUrl
        }));
      });
      setActiveGuide(zimArticleToViewerDetail(article));
      setActiveOfflineId(undefined);
      onConsultGuide?.(hitKey);
    } catch (e) {
      setIfixitError(e instanceof Error ? e.message : 'Impossible d’ouvrir cet article hors-ligne.');
    } finally {
      setOpeningId(null);
    }
  };

  const handleSearchArchives = async (overrideQuery?: string) => {
    const q = (overrideQuery ?? searchInput).trim() || buildIfixitQueries(ticket).frQuery;
    if (!q) return;
    setIfixitError(null);
    setHasSearchedRemote(true);

    if (zimStatus.running || zimStatus.archives.length > 0) {
      setZimLoading(true);
      try {
        const hits = await searchZimLibrary(
          q,
          sourceFilter === 'ifixit' ? 'ifixit' : sourceFilter === 'docs' ? 'docs_os' : 'all'
        );
        setZimHits(hits);
      } finally {
        setZimLoading(false);
      }
    }

    if (sourceFilter !== 'docs') {
      setIfixitLoading(true);
      try {
        const built = buildIfixitQueries(ticket);
        const resp = await searchIfixitGuides(q, {
          enQuery: built.enQuery,
          onThumb: (guideid, lang, dataUrl) => {
            setRelayThumbs((prev) => ({ ...prev, [`${lang}-${guideid}`]: dataUrl }));
          }
        });
        setIfixitResults(resp.results || []);
        if (resp.error) setIfixitError(resp.error);
      } catch (e) {
        setIfixitError(
          e instanceof Error ? e.message : 'Recherche dans les archives iFixit indisponible.'
        );
      } finally {
        setIfixitLoading(false);
      }
    }
  };

  const handleOpenIfixitGuide = async (guideid: number, lang: IfixitLang) => {
    setOpeningArticleId(guideid);
    setIfixitError(null);
    try {
      const detail = await getIfixitGuideDetail(guideid, lang, {
        onImage: (si, ii, dataUrl) => {
          setRelayImages((prev) => ({ ...prev, [`${lang}-${guideid}-${si}-${ii}`]: dataUrl }));
        }
      });
      setActiveGuide(detail);
      setActiveOfflineId(undefined);
      onConsultGuide?.(`ifixit-${guideid}`);
    } catch (e) {
      setIfixitError(
        e instanceof Error ? e.message : 'Impossible de charger cet article iFixit.'
      );
    } finally {
      setOpeningArticleId(null);
    }
  };

  const handleOpenLinkedArticle = async (link: IfixitArticleLink) => {
    await handleOpenIfixitGuide(link.guideId, link.lang);
  };

  const handleSaveQuickNote = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = quickNoteText.trim();
    if (!cleaned) return;
    const now = Date.now();
    const note: WorkshopNote = {
      id: `note-${now}-${Math.random().toString(36).slice(2, 6)}`,
      brand: brand || extractBrandTags(ticket.objectName)[0] || 'Générique',
      modelKey: model || ticket.objectName,
      deviceLabel: ticket.objectName,
      text: cleaned,
      author: techName || 'Technicien',
      createdAt: now,
      updatedAt: now
    };
    await networkManager.writeToDatabase('workshopNotes', 'put', note);
    setQuickNoteText('');
    setShowQuickNote(false);
  };

  const handleSaveHostKey = async (e: React.FormEvent) => {
    e.preventDefault();
    setIfixitApiKey(apiKeyDraft);
    const res = await testIfixitApiKey();
    setKeyStatusMsg(res.message);
    if (res.ok) {
      setShowKeyForm(false);
      void handleSearchArchives();
    }
  };

  // Si un guide est ouvert, afficher directement le lecteur hybride
  if (activeGuide) {
    const renderedGuide = withRelayImages(activeGuide, relayImages);
    return (
      <IfixitGuideViewer
        guide={renderedGuide}
        offlineGuideId={activeOfflineId}
        techName={techName}
        brand={brand || ticket.objectName}
        model={model}
        onBack={() => {
          setActiveGuide(null);
          setActiveOfflineId(undefined);
        }}
        onOpenArticle={(link) => void handleOpenLinkedArticle(link)}
        onSearchIfixit={(terms) => {
          setActiveGuide(null);
          setActiveOfflineId(undefined);
          setSearchInput(terms);
          setSourceFilter('ifixit');
          void handleSearchArchives(terms);
        }}
        openingArticleId={openingArticleId}
      />
    );
  }

  // Séparer les résultats Kiwix selon le filtre source
  const filteredZimHits = zimHits.filter((h) => {
    if (sourceFilter === 'ifixit') return h.category === 'ifixit';
    if (sourceFilter === 'docs') return h.category !== 'ifixit';
    return true;
  });

  const showInsertechBlock = sourceFilter === 'all' || sourceFilter === 'insertech';
  const showArchiveBlock = sourceFilter !== 'insertech';

  return (
    <div className="space-y-3">
      {/* Barre de recherche floue permanente + 4 filtres de sources */}
      <Card variant="subtle" padding="sm" className="space-y-2.5">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-2">
            <BookOpen className="w-4 h-4 text-app-primary-ink" />
            <h3 className="text-sm font-bold text-app-text">Encyclopédie de réparation</h3>
            <Badge tone="neutral">{allGuides.length} fiches Insertech</Badge>
            {zimStatus.archives.length > 0 && (
              <Badge tone="success">{zimStatus.archives.length} archives .zim</Badge>
            )}
          </div>
          {onOpenLibrary && !embedded && (
            <Button variant="subtle" size="sm" onClick={onOpenLibrary}>
              <Library className="w-3.5 h-3.5" />
              Gérer l’encyclopédie
            </Button>
          )}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void handleSearchArchives();
          }}
          className="flex gap-2"
        >
          <div className="relative flex-1 min-w-0">
            <Search className="w-4 h-4 text-app-text-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Rechercher symptôme, modèle, BSOD, commande ou mot-clé…"
              aria-label="Rechercher dans l'encyclopédie"
              className="w-full h-10 pl-9 pr-3 rounded-xl bg-app-card border border-app-card-border text-sm text-app-text placeholder:text-app-text-muted focus:outline-none focus:ring-2 focus:ring-primary/40"
            />
          </div>
          <Button type="submit" variant="primary" size="md">
            Chercher
          </Button>
        </form>

        {/* Pistes rapides liées au ticket */}
        {suggestedQueries.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-xs text-app-text-muted font-medium">Pistes suggérées :</span>
            {suggestedQueries.map((q) => (
              <button
                key={q}
                type="button"
                onClick={() => setSearchInput(q)}
                className="px-2.5 py-1 rounded-lg bg-app-card border border-app-card-border hover:border-app-primary-soft-border text-xs font-semibold text-app-text transition-colors"
              >
                {q}
              </button>
            ))}
          </div>
        )}

        {/* 4 filtres de source */}
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filtrer les sources">
          {(
            [
              { id: 'all', label: 'Tout' },
              { id: 'insertech', label: 'Fiches Insertech' },
              { id: 'ifixit', label: 'Démontages iFixit' },
              { id: 'docs', label: 'Docs OS & Q&R' }
            ] as Array<{ id: EncyclopedieSourceFilter; label: string }>
          ).map((pill) => (
            <button
              key={pill.id}
              type="button"
              onClick={() => setSourceFilter(pill.id)}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold border min-h-[36px] transition-colors ${
                sourceFilter === pill.id
                  ? 'bg-primary text-secondary border-primary'
                  : 'bg-app-card border-app-card-border text-app-text-muted hover:text-app-text'
              }`}
            >
              {pill.label}
            </button>
          ))}
        </div>
      </Card>

      {/* BLOC 1 : Notes d'atelier & Fiches ciblées */}
      {showInsertechBlock && (
        <div className="space-y-2.5">
          <div className="flex items-center justify-between gap-2 flex-wrap px-0.5">
            <h4 className="text-xs font-bold text-app-text-muted">
              Notes d’atelier & fiches ciblées ({displayedLocalGuides.length})
            </h4>
            <div className="flex items-center gap-2">
              {onOpenDiagnostic && (
                <Button variant="ghost" size="sm" onClick={onOpenDiagnostic}>
                  <Stethoscope className="w-3.5 h-3.5" />
                  Arbre diagnostic
                </Button>
              )}
              <Button
                variant="subtle"
                size="sm"
                onClick={() => setShowQuickNote((v) => !v)}
              >
                <MessageSquarePlus className="w-3.5 h-3.5" />
                Ajouter une note
              </Button>
            </div>
          </div>

          {showQuickNote && (
            <Card variant="subtle" padding="sm">
              <form onSubmit={(e) => void handleSaveQuickNote(e)} className="space-y-2">
                <p className="text-xs font-bold text-app-text">
                  Nouvelle note partagée pour {ticket.objectName}
                </p>
                <textarea
                  rows={2}
                  value={quickNoteText}
                  onChange={(e) => setQuickNoteText(e.target.value)}
                  placeholder="Astuce de démontage, pièce exacte ou piège rencontré sur cet appareil…"
                  className="w-full rounded-xl bg-app-card border border-app-card-border p-2.5 text-sm text-app-text placeholder:text-app-text-muted"
                />
                <div className="flex justify-end gap-2">
                  <Button variant="ghost" size="sm" onClick={() => setShowQuickNote(false)}>
                    Annuler
                  </Button>
                  <Button type="submit" variant="primary" size="sm" disabled={!quickNoteText.trim()}>
                    Publier en direct
                  </Button>
                </div>
              </form>
            </Card>
          )}

          {/* Notes d'atelier correspondantes */}
          {matchingNotes.length > 0 && (
            <div className="space-y-1.5">
              {matchingNotes.slice(0, 3).map((note) => (
                <Card key={note.id} variant="highlight" padding="sm" className="space-y-1">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <Badge tone="accent">
                      <StickyNote className="w-3 h-3" />
                      Note d’atelier · {note.deviceLabel}
                    </Badge>
                    <span className="text-xs text-app-text-muted">
                      {note.author} · {new Date(note.createdAt).toLocaleDateString('fr-CA')}
                    </span>
                  </div>
                  <p className="text-sm text-app-text font-medium leading-snug">{note.text}</p>
                </Card>
              ))}
            </div>
          )}

          {/* Liste des fiches Insertech */}
          {!localReady ? (
            <Card padding="md" className="flex items-center gap-2 text-sm text-app-text-muted">
              <Loader2 className="w-4 h-4 animate-spin" />
              Chargement des fiches hors-ligne…
            </Card>
          ) : displayedLocalGuides.length === 0 ? (
            <EmptyState
              icon={Wrench}
              title="Aucune fiche Insertech pour ce filtre"
              description="Essaie un autre mot-clé ou consulte les archives hors-ligne ci-dessous."
              actionLabel={searchInput ? 'Réinitialiser la recherche' : undefined}
              onAction={searchInput ? () => setSearchInput('') : undefined}
            />
          ) : (
            <div className="grid grid-cols-1 gap-2">
              {displayedLocalGuides.slice(0, 12).map((g) => (
                <Card
                  key={g.id}
                  padding="sm"
                  className="hover:border-app-primary-soft-border transition-colors"
                >
                  <button
                    type="button"
                    onClick={() => handleOpenLocalGuide(g)}
                    className="w-full text-left flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <Badge tone={g.source === 'custom' ? 'accent' : 'primary'}>
                          {g.source === 'custom' ? 'Fiche atelier' : 'Fiche Insertech'}
                        </Badge>
                        {g.steps.some((s) => Boolean(s.diagramId)) && (
                          <Badge tone="info">Schéma inclus</Badge>
                        )}
                        {g.steps.some((s) => (s.commands?.length ?? 0) > 0) && (
                          <Badge tone="neutral">Commandes</Badge>
                        )}
                        <span className="text-xs text-app-text-muted">{g.timeRequired}</span>
                      </div>
                      <h5 className="text-sm font-extrabold text-app-text leading-snug">
                        {g.title}
                      </h5>
                      <p className="text-xs text-app-text-muted line-clamp-2">{g.introduction}</p>
                    </div>
                    <ArrowRight className="w-4 h-4 text-app-primary-ink shrink-0" />
                  </button>
                </Card>
              ))}
            </div>
          )}
        </div>
      )}

      {/* BLOC 2 : Archives hors-ligne (Kiwix .zim & iFixit) */}
      {showArchiveBlock && (
        <Card variant="subtle" padding="sm" className="space-y-2.5">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-2">
              <HardDrive className="w-4 h-4 text-app-primary-ink" />
              <h4 className="text-xs font-bold text-app-text">
                Archives hors-ligne (iFixit & docs OS)
              </h4>
            </div>
            <div className="flex items-center gap-1.5">
              {!isTabletRelayed && !hasIfixitApiKey() && sourceFilter !== 'docs' && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setShowKeyForm((v) => !v)}
                >
                  <KeyRound className="w-3.5 h-3.5" />
                  Clé API iFixit
                </Button>
              )}
              <Button
                variant="subtle"
                size="sm"
                onClick={() => void handleSearchArchives()}
                disabled={ifixitLoading || zimLoading}
              >
                {ifixitLoading || zimLoading ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <RefreshCw className="w-3.5 h-3.5" />
                )}
                Chercher dans les archives
              </Button>
            </div>
          </div>

          {showKeyForm && !isTabletRelayed && (
            <form
              onSubmit={(e) => void handleSaveHostKey(e)}
              className="rounded-xl bg-app-card border border-app-card-border p-3 space-y-2"
            >
              <label className="block text-xs font-bold text-app-text">
                Clé API iFixit du PC hôte (jamais partagée sur tablettes)
              </label>
              <div className="flex gap-2">
                <input
                  type="password"
                  value={apiKeyDraft}
                  onChange={(e) => setApiKeyDraft(e.target.value)}
                  placeholder="Coller la clé iFixit…"
                  className="flex-1 h-9 px-3 rounded-lg bg-app-surface-subtle border border-app-card-border text-xs text-app-text"
                />
                <Button type="submit" variant="primary" size="sm" className="rounded-lg">
                  Tester & enregistrer
                </Button>
              </div>
              {keyStatusMsg && <p className="text-xs text-app-text-muted">{keyStatusMsg}</p>}
            </form>
          )}

          {ifixitError && (
            <div className="rounded-xl bg-warning-soft border border-warning-border px-3 py-2 text-xs text-warning flex items-center gap-2">
              <WifiOff className="w-4 h-4 shrink-0" />
              <span>{ifixitError}</span>
            </div>
          )}

          {/* Résultats Kiwix .zim */}
          {filteredZimHits.length > 0 && (
            <div className="space-y-1.5">
              {filteredZimHits.map((hit) => {
                const key = `${hit.zimId}:${hit.path}`;
                const loading = openingId === key;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => void handleOpenZimHit(hit)}
                    disabled={openingId !== null}
                    className="w-full text-left rounded-xl bg-app-card border border-app-card-border hover:border-app-primary-soft-border p-3 flex items-center justify-between gap-3 transition-colors"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <Badge tone="success">
                          <FileCode2 className="w-3 h-3" />
                          {hit.archiveName}
                        </Badge>
                        <Badge tone="neutral">{hit.lang.toUpperCase()}</Badge>
                      </div>
                      <p className="text-sm font-bold text-app-text">{hit.title}</p>
                      {hit.snippet && (
                        <p className="text-xs text-app-text-muted line-clamp-2">{hit.snippet}</p>
                      )}
                    </div>
                    {loading ? (
                      <Loader2 className="w-4 h-4 animate-spin text-app-primary-ink shrink-0" />
                    ) : (
                      <ArrowRight className="w-4 h-4 text-app-text-muted shrink-0" />
                    )}
                  </button>
                );
              })}
            </div>
          )}

          {/* Résultats iFixit (API / cache local) */}
          {sourceFilter !== 'docs' && ifixitResults.length > 0 && (
            <div className="space-y-1.5">
              {ifixitResults.map((item) => {
                const thumb =
                  relayThumbs[`${item.lang}-${item.guideid}`] ||
                  (!isTabletRelayed ? item.thumbnail : '');
                const isOpening = openingArticleId === item.guideid;
                return (
                  <button
                    key={`${item.lang}-${item.guideid}`}
                    type="button"
                    onClick={() => void handleOpenIfixitGuide(item.guideid, item.lang)}
                    disabled={openingArticleId !== null}
                    className="w-full text-left rounded-xl bg-app-card border border-app-card-border hover:border-app-primary-soft-border p-2.5 flex items-center gap-3 transition-colors"
                  >
                    <div className="w-16 h-12 rounded-xs bg-app-surface-subtle border border-app-card-border overflow-hidden shrink-0 flex items-center justify-center">
                      {thumb ? (
                        <img src={thumb} alt="" className="w-full h-full object-cover" />
                      ) : (
                        <ImageOff className="w-4 h-4 text-app-text-muted" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <Badge tone="info">iFixit ({item.lang.toUpperCase()})</Badge>
                        {item.isCachedDetail && (
                          <Badge tone="success">
                            <Database className="w-3 h-3" />
                            En cache
                          </Badge>
                        )}
                      </div>
                      <p className="text-sm font-bold text-app-text truncate">{item.title}</p>
                      {item.device && (
                        <p className="text-xs text-app-text-muted truncate">{item.device}</p>
                      )}
                    </div>
                    {isOpening ? (
                      <Loader2 className="w-4 h-4 animate-spin text-app-primary-ink shrink-0" />
                    ) : (
                      <ArrowRight className="w-4 h-4 text-app-text-muted shrink-0" />
                    )}
                  </button>
                );
              })}
            </div>
          )}

          {filteredZimHits.length === 0 &&
            ifixitResults.length === 0 &&
            !ifixitLoading &&
            !zimLoading && (
              <p className="text-xs text-app-text-muted">
                {zimStatus.archives.length > 0
                  ? hasSearchedRemote
                    ? 'Aucun résultat dans les archives locales pour cette recherche.'
                    : 'Tape au moins 2 caractères ou clique sur « Chercher dans les archives » pour explorer les fichiers .zim et iFixit.'
                  : 'Aucune archive .zim installée sur ce poste : clique sur « Chercher dans les archives » pour interroger le cache ou l’API iFixit du PC hôte.'}
              </p>
            )}
        </Card>
      )}
    </div>
  );
}
