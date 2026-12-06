import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  Check,
  CheckCircle,
  Download,
  Edit3,
  Eye,
  FileCode2,
  FolderOpen,
  HardDrive,
  KeyRound,
  Library,
  Link2,
  Loader2,
  MessageSquareWarning,
  Plus,
  RefreshCw,
  Search,
  Send,
  StickyNote,
  ThumbsDown,
  ThumbsUp,
  Trash2,
  Upload,
  X
} from 'lucide-react';
import Modal from '../shared/Modal';
import Button from '../shared/Button';
import Badge from '../shared/Badge';
import Card from '../shared/Card';
import EmptyState from '../shared/EmptyState';
import ScrollZone from './ScrollZone';
import { showToast } from '../shared/Toast';
import type {
  DeviceCategory,
  GuideFeedback,
  OfflineRepairGuide,
  OperatingSystem,
  RepairSymptomDomain,
  WorkshopNote,
  ZimStatus
} from '../../types';
import { db, registerSyncListener } from '../../db';
import { networkManager } from '../../network';
import {
  BUILTIN_REPAIR_GUIDES,
  deleteOfflineGuide,
  exportOfflineGuidesPack,
  extractBrandTags,
  getAllOfflineGuides,
  importOfflineGuidesPack,
  linkIfixitArticle,
  offlineGuideToViewerDetail,
  saveOfflineGuide,
  searchOfflineGuidesLibrary,
  unlinkIfixitArticle
} from '../../utils/offlineGuideLibrary';
import {
  getIfixitGuideDetail,
  getStoredIfixitApiKey,
  hasIfixitApiKey,
  isIfixitRelayed,
  searchIfixitGuides,
  setIfixitApiKey,
  testIfixitApiKey,
  type IfixitGuideDetail,
  type IfixitGuideSummary
} from '../../services/ifixitService';
import {
  getZimStatus,
  openZimFolder,
  rescanZimLibrary
} from '../../services/zimService';
import { guideToMarkdown, markdownToGuide } from '../../utils/guideMarkdown';
import { saveFile } from '../../utils/saveFile';
import IfixitGuideViewer from '../matrices/reparothon/IfixitGuideViewer';

interface OfflineGuidesLibraryModalProps {
  isOpen: boolean;
  onClose: () => void;
}

type ModalTab = 'library' | 'ifixit' | 'custom' | 'kiwix' | 'notes';

const DOMAIN_OPTIONS: { id: RepairSymptomDomain; label: string }[] = [
  { id: 'alimentation', label: 'Alimentation' },
  { id: 'batterie', label: 'Batterie' },
  { id: 'ecran', label: 'Écran' },
  { id: 'lenteur_os', label: 'Lenteur / OS' },
  { id: 'linux', label: 'Linux' },
  { id: 'surchauffe', label: 'Surchauffe / Ventilo' },
  { id: 'clavier_ports', label: 'Clavier / Ports' },
  { id: 'wifi', label: 'Wi-Fi / Réseau' }
];

const CATEGORY_OPTIONS: { id: DeviceCategory; label: string }[] = [
  { id: 'laptop', label: 'Portable' },
  { id: 'pc_tour', label: 'PC Tour' },
  { id: 'cellulaire', label: 'Cellulaire' },
  { id: 'tablette', label: 'Tablette' },
  { id: 'autre', label: 'Autre' }
];

const RECOMMENDED_ZIM_PACKAGES = [
  { name: 'ifixit_fr_all_maxi.zim', desc: 'Démontages illustrés iFixit en français (portables, cellulaires, tablettes).' },
  { name: 'ifixit_en_all_maxi.zim', desc: 'Complément iFixit en anglais pour modèles rares et cartes mères.' },
  { name: 'doc.ubuntu-fr.org_fr_all.zim', desc: 'Documentation francophone Ubuntu / Linux Mint, GRUB et pilotes.' },
  { name: 'wiki.archlinux.org_en_all.zim', desc: 'Référence technique avancée noyau Linux, systemd, Wi-Fi et NVMe.' },
  { name: 'superuser.com_en_all.zim', desc: 'Questions / réponses matérielles & Windows (BSOD, BCD, BitLocker).' },
  { name: 'askubuntu.com_en_all.zim', desc: 'Dépannage Ubuntu, paquets apt/dpkg et partitions dual-boot.' }
];

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 Mo';
  if (bytes >= 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} Go`;
  return `${Math.max(1, Math.round(bytes / (1024 * 1024)))} Mo`;
}

export default function OfflineGuidesLibraryModal({ isOpen, onClose }: OfflineGuidesLibraryModalProps) {
  const [tab, setTab] = useState<ModalTab>('library');
  const [guides, setGuides] = useState<OfflineRepairGuide[]>([]);
  const [libraryFilter, setLibraryFilter] = useState('');
  const [apiKeyInput, setApiKeyInput] = useState(() => getStoredIfixitApiKey());
  const [hasKey, setHasKey] = useState(() => hasIfixitApiKey());

  // Kiwix (.zim), Notes & Feedback
  const [zimStatus, setZimStatus] = useState<ZimStatus>({
    engineAvailable: false,
    running: false,
    dir: '',
    archives: []
  });
  const [zimBusy, setZimBusy] = useState(false);
  const [workshopNotes, setWorkshopNotes] = useState<WorkshopNote[]>([]);
  const [feedbackList, setFeedbackList] = useState<GuideFeedback[]>([]);

  // Articles iFixit (PC hôte uniquement)
  const relayed = isIfixitRelayed();
  const [ifixitQuery, setIfixitQuery] = useState('');
  const [ifixitResults, setIfixitResults] = useState<IfixitGuideSummary[]>([]);
  const [searchMessage, setSearchMessage] = useState<string | null>(null);
  const [searching, setSearching] = useState(false);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [targetGuideId, setTargetGuideId] = useState('');
  const [preview, setPreview] = useState<IfixitGuideDetail | null>(null);
  const [keyTest, setKeyTest] = useState<{ ok: boolean; message: string } | null>(null);
  const [testingKey, setTestingKey] = useState(false);

  // Nouvelle fiche & Éditeur Markdown + aperçu temps réel
  const [editorMode, setEditorMode] = useState<'form' | 'markdown'>('form');
  const [showMarkdownPreview, setShowMarkdownPreview] = useState(false);
  const [editingGuideId, setEditingGuideId] = useState<string | null>(null);
  const [markdownDraft, setMarkdownDraft] = useState(() => guideToMarkdown({}));
  const [customTitle, setCustomTitle] = useState('');
  const [customDevice, setCustomDevice] = useState('');
  const [customCategory, setCustomCategory] = useState<DeviceCategory>('laptop');
  const [customOs, setCustomOs] = useState<OperatingSystem | ''>('');
  const [customDomains, setCustomDomains] = useState<RepairSymptomDomain[]>(['lenteur_os']);
  const [customTools, setCustomTools] = useState('');
  const [customStepsText, setCustomStepsText] = useState('');

  const fileInputRef = useRef<HTMLInputElement>(null);
  const mdTextareaRef = useRef<HTMLTextAreaElement>(null);

  const loadAllData = async () => {
    const [all, notes, fbs, zStat] = await Promise.all([
      getAllOfflineGuides(),
      db.workshopNotes.toArray().catch(() => [] as WorkshopNote[]),
      db.guideFeedback.toArray().catch(() => [] as GuideFeedback[]),
      getZimStatus().catch(() => ({
        engineAvailable: false,
        running: false,
        dir: '',
        archives: []
      }))
    ]);
    setGuides(all);
    setWorkshopNotes(notes.sort((a, b) => b.updatedAt - a.updatedAt));
    setFeedbackList(fbs.sort((a, b) => b.updatedAt - a.updatedAt));
    setZimStatus(zStat);
  };

  useEffect(() => {
    if (!isOpen) return;
    void loadAllData();
    setHasKey(hasIfixitApiKey());
    return registerSyncListener(() => {
      void loadAllData();
    });
  }, [isOpen]);

  const customOrDownloaded = guides.filter((g) => g.source !== 'builtin');
  const displayedGuides = useMemo(() => {
    const q = libraryFilter.trim();
    if (!q) return guides;
    return searchOfflineGuidesLibrary(q, guides);
  }, [libraryFilter, guides]);

  const targetGuide = guides.find((g) => g.id === targetGuideId) || null;
  const linkedIds = new Set((targetGuide?.ifixitLinks ?? []).map((l) => `${l.lang}-${l.guideId}`));

  const pendingFeedbackCount = feedbackList.filter(
    (f) => f.vote === 'a_ameliorer' && !f.resolved
  ).length;

  const chooseTarget = (id: string) => {
    setTargetGuideId(id);
    const g = guides.find((x) => x.id === id);
    setIfixitQuery(g?.ifixitRecherche || g?.title || '');
    setIfixitResults([]);
    setSearchMessage(null);
  };

  const openGuideInMarkdownEditor = (guide: OfflineRepairGuide) => {
    setEditingGuideId(guide.source === 'custom' ? guide.id : `custom-${guide.id}`);
    setMarkdownDraft(guideToMarkdown(guide));
    setEditorMode('markdown');
    setShowMarkdownPreview(false);
    setTab('custom');
  };

  const promoteNoteToGuide = (note: WorkshopNote) => {
    const draft = guideToMarkdown({
      title: `Astuce atelier : ${note.deviceLabel}`,
      device: note.deviceLabel,
      brands: extractBrandTags(`${note.brand} ${note.deviceLabel}`),
      introduction: `Note terrain partagée par ${note.author} le ${new Date(note.createdAt).toLocaleDateString('fr-CA')}.`,
      steps: [
        {
          stepid: 1,
          orderby: 1,
          title: 'Point clé relevé en atelier',
          images: [],
          lines: [
            {
              text: note.text,
              bullet: 'icon_caution',
              level: 0
            }
          ]
        }
      ]
    });
    setEditingGuideId(null);
    setMarkdownDraft(draft);
    setEditorMode('markdown');
    setShowMarkdownPreview(false);
    setTab('custom');
  };

  const insertMarkdownSnippet = (snippet: string) => {
    const ta = mdTextareaRef.current;
    if (!ta) {
      setMarkdownDraft((prev) => `${prev.trimEnd()}\n\n${snippet}\n`);
      return;
    }
    const start = ta.selectionStart ?? markdownDraft.length;
    const end = ta.selectionEnd ?? markdownDraft.length;
    const next = markdownDraft.slice(0, start) + snippet + markdownDraft.slice(end);
    setMarkdownDraft(next);
    window.requestAnimationFrame(() => {
      ta.focus();
      const pos = start + snippet.length;
      ta.setSelectionRange(pos, pos);
    });
  };

  const switchEditorMode = (nextMode: 'form' | 'markdown') => {
    if (nextMode === 'markdown' && editorMode === 'form' && customTitle.trim()) {
      const steps = customStepsText
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean)
        .map((line, idx) => ({
          stepid: idx + 1,
          orderby: idx + 1,
          title: `Étape ${idx + 1}`,
          images: [],
          lines: [{ text: line, bullet: 'black', level: 0 }]
        }));
      setMarkdownDraft(
        guideToMarkdown({
          title: customTitle.trim(),
          device: customDevice.trim(),
          brands: extractBrandTags(`${customTitle} ${customDevice}`),
          categories: [customCategory],
          operatingSystems: customOs ? [customOs] : undefined,
          symptomDomains: customDomains,
          tools: customTools
            .split(',')
            .map((t) => t.trim())
            .filter(Boolean),
          steps
        })
      );
    }
    setEditorMode(nextMode);
  };

  const parsedMarkdownPreview = useMemo(() => {
    if (editorMode !== 'markdown' || !showMarkdownPreview) return null;
    const g = markdownToGuide(markdownDraft, { id: editingGuideId || undefined, source: 'custom' });
    return offlineGuideToViewerDetail(g);
  }, [editorMode, showMarkdownPreview, markdownDraft, editingGuideId]);

  const handleIfixitSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ifixitQuery.trim()) return;
    setSearching(true);
    setSearchMessage(null);
    try {
      const res = await searchIfixitGuides(ifixitQuery.trim(), { forceRefresh: true });
      setIfixitResults(res.results);
      if (res.error) setSearchMessage(res.error);
      else if (res.results.length === 0) {
        setSearchMessage('Aucun article trouvé. Essayez des mots en anglais (ex. battery, screen).');
      }
    } finally {
      setSearching(false);
    }
  };

  const handlePreview = async (summary: IfixitGuideSummary) => {
    setBusyId(summary.guideid);
    try {
      setPreview(await getIfixitGuideDetail(summary.guideid, summary.lang));
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Impossible d'ouvrir l'article.", 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleLink = async (summary: IfixitGuideSummary) => {
    if (!targetGuide) return;
    setBusyId(summary.guideid);
    try {
      let url: string | undefined;
      try {
        url = (await getIfixitGuideDetail(summary.guideid, summary.lang)).url;
      } catch {
        url = undefined;
      }
      await linkIfixitArticle(targetGuide.id, {
        guideId: summary.guideid,
        lang: summary.lang,
        title: summary.title,
        url
      });
      await loadAllData();
      showToast(`Article lié à « ${targetGuide.title} ».`, 'success');
    } finally {
      setBusyId(null);
    }
  };

  const handleExportPack = async () => {
    const json = exportOfflineGuidesPack(guides);
    await saveFile('insertech-guides-hors-ligne.json', new Blob([json], { type: 'application/json' }));
    showToast('Pack de guides hors-ligne exporté.', 'success');
  };

  const handleImportPack = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const count = await importOfflineGuidesPack(text);
      await loadAllData();
      showToast(`${count} guide(s) importé(s) dans la bibliothèque.`, 'success');
    } catch {
      showToast('Fichier JSON de guides invalide.', 'error');
    } finally {
      e.target.value = '';
    }
  };

  const handlePushGuidesToTablets = () => {
    const allToSend = guides.slice(0, 60);
    networkManager.broadcast({ type: 'GUIDES_SYNC', guides: allToSend });
    showToast(`${allToSend.length} fiche(s) diffusée(s) vers les tablettes connectées.`, 'success');
  };

  const handleCreateCustom = async (e: React.FormEvent) => {
    e.preventDefault();
    let guide: OfflineRepairGuide;

    if (editorMode === 'markdown') {
      guide = markdownToGuide(markdownDraft, {
        id: editingGuideId || undefined,
        source: 'custom'
      });
      guide.brands =
        guide.brands.length > 0 ? guide.brands : extractBrandTags(`${guide.title} ${guide.device}`);
    } else {
      if (!customTitle.trim()) return;
      const rawSteps = customStepsText
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean);
      guide = {
        id: `custom-${Date.now().toString(36)}`,
        source: 'custom',
        lang: 'fr',
        title: customTitle.trim(),
        device: customDevice.trim(),
        brands: extractBrandTags(`${customTitle} ${customDevice}`),
        models: [],
        categories: [customCategory],
        operatingSystems: customOs ? [customOs] : undefined,
        symptomDomains: customDomains.length > 0 ? customDomains : ['lenteur_os'],
        difficulty: 'Facile',
        timeRequired: '15 min',
        introduction: '',
        tools: customTools
          .split(',')
          .map((t) => t.trim())
          .filter(Boolean),
        parts: [],
        steps:
          rawSteps.length > 0
            ? rawSteps.map((line, idx) => ({
                stepid: idx + 1,
                orderby: idx + 1,
                title: `Étape ${idx + 1}`,
                images: [],
                lines: [{ text: line, bullet: 'black', level: 0 }]
              }))
            : [
                {
                  stepid: 1,
                  orderby: 1,
                  title: 'Procédure',
                  images: [],
                  lines: [{ text: customTitle.trim(), bullet: 'black', level: 0 }]
                }
              ],
        updatedAt: Date.now()
      };
    }

    await saveOfflineGuide(guide);
    networkManager.broadcast({ type: 'GUIDES_SYNC', guides: [guide] });
    await loadAllData();
    setEditingGuideId(null);
    setCustomTitle('');
    setCustomDevice('');
    setCustomTools('');
    setCustomStepsText('');
    setMarkdownDraft(guideToMarkdown({}));
    setShowMarkdownPreview(false);
    setTab('library');
    showToast('Fiche ajoutée et synchronisée dans la bibliothèque hors-ligne.', 'success');
  };

  const tabs: { id: ModalTab; label: string }[] = [
    { id: 'library', label: `Bibliothèque (${guides.length})` },
    { id: 'custom', label: 'Nouvelle fiche' },
    ...(!relayed ? ([{ id: 'kiwix', label: `Archives .zim (${zimStatus.archives.length})` }] as const) : []),
    {
      id: 'notes',
      label:
        pendingFeedbackCount > 0
          ? `Notes & Retours (${pendingFeedbackCount})`
          : `Notes & Retours (${workshopNotes.length})`
    },
    ...(!relayed ? ([{ id: 'ifixit', label: 'Articles iFixit' }] as const) : [])
  ];

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Bibliothèque de guides hors-ligne"
      icon={Library}
      maxWidth="max-w-4xl"
    >
      <div className="space-y-4">
        <div
          className="flex flex-wrap gap-1.5"
          role="tablist"
          aria-label="Gestion bibliothèque hors-ligne"
        >
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={tab === t.id}
              onClick={() => setTab(t.id)}
              className={`min-h-10 px-3.5 py-2 rounded-xl border text-xs font-bold cursor-pointer transition-colors ${
                tab === t.id
                  ? 'bg-primary text-secondary border-primary'
                  : 'bg-app-surface-subtle text-app-text border-app-card-border hover:bg-app-card'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* ONGLET 1 : BIBLIOTHÈQUE DE FICHES */}
        {tab === 'library' && (
          <div className="space-y-3">
            <Card variant="subtle" padding="sm" className="rounded-xl space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs text-app-text-muted">
                  <strong className="text-app-text">
                    {BUILTIN_REPAIR_GUIDES.length} fiches Insertech
                  </strong>{' '}
                  pré-incluses +{' '}
                  <strong className="text-app-primary-ink">
                    {customOrDownloaded.length} fiche(s) ajoutée(s)
                  </strong>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <Button variant="subtle" size="sm" className="rounded-lg" onClick={handlePushGuidesToTablets}>
                    <Send className="w-3.5 h-3.5" />
                    Pousser sur les tablettes
                  </Button>
                  <Button variant="subtle" size="sm" className="rounded-lg" onClick={() => void handleExportPack()}>
                    <Download className="w-3.5 h-3.5" />
                    Exporter JSON
                  </Button>
                  <Button
                    variant="primary"
                    size="sm"
                    className="rounded-lg"
                    onClick={() => fileInputRef.current?.click()}
                  >
                    <Upload className="w-3.5 h-3.5" />
                    Importer JSON
                  </Button>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="application/json,.json"
                    onChange={handleImportPack}
                    className="hidden"
                  />
                </div>
              </div>

              <div className="relative">
                <Search className="w-4 h-4 text-app-text-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="search"
                  value={libraryFilter}
                  onChange={(e) => setLibraryFilter(e.target.value)}
                  placeholder="Filtrer les fiches (ex. BSOD, SSD, BitLocker, ThinkPad)…"
                  aria-label="Filtrer la bibliothèque"
                  className="w-full h-10 pl-9 pr-3 rounded-lg bg-app-card border border-app-card-border text-sm text-app-text"
                />
              </div>
            </Card>

            <ScrollZone className="space-y-2 max-h-96 pr-1">
              {displayedGuides.map((g) => (
                <div
                  key={g.id}
                  className="p-3 rounded-xl bg-app-surface-subtle border border-app-card-border flex items-center justify-between gap-3"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge tone={g.source === 'builtin' ? 'primary' : 'accent'}>
                        {g.source === 'builtin'
                          ? 'Insertech'
                          : g.source === 'ifixit'
                            ? `iFixit ${g.lang.toUpperCase()}`
                            : 'Maison'}
                      </Badge>
                      {g.reluPar === '' && <Badge tone="warning">Brouillon</Badge>}
                      {(g.ifixitLinks?.length ?? 0) > 0 && (
                        <Badge tone="success">{g.ifixitLinks?.length} article(s) iFixit</Badge>
                      )}
                      {g.brands.map((b) => (
                        <Badge key={b} tone="neutral">
                          {b}
                        </Badge>
                      ))}
                      {g.operatingSystems?.map((os) => (
                        <Badge key={os} tone="info">
                          {os}
                        </Badge>
                      ))}
                    </div>
                    <div className="text-sm font-bold text-app-text truncate">{g.title}</div>
                    <div className="text-xs text-app-text-muted truncate">
                      {g.device || g.categories.join(', ')} · {g.steps.length} étape(s)
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <Button
                      variant="subtle"
                      size="icon-sm"
                      className="rounded-lg"
                      aria-label={`Éditer en Markdown : ${g.title}`}
                      title="Éditer / adapter en Markdown"
                      onClick={() => openGuideInMarkdownEditor(g)}
                    >
                      <Edit3 size={14} aria-hidden="true" />
                    </Button>
                    {!relayed && (
                      <Button
                        variant="subtle"
                        size="icon-sm"
                        className="rounded-lg"
                        aria-label={`Lier un article iFixit à ${g.title}`}
                        title="Lier un article iFixit"
                        onClick={() => {
                          chooseTarget(g.id);
                          setTab('ifixit');
                        }}
                      >
                        <Link2 size={14} aria-hidden="true" />
                      </Button>
                    )}
                    {g.source !== 'builtin' ? (
                      <Button
                        variant="danger"
                        size="icon-sm"
                        className="rounded-lg"
                        aria-label={`Supprimer ${g.title}`}
                        onClick={async () => {
                          await deleteOfflineGuide(g.id);
                          await loadAllData();
                        }}
                      >
                        <Trash2 size={14} aria-hidden="true" />
                      </Button>
                    ) : (
                      <BookOpen size={15} className="text-app-text-muted mx-1.5" aria-hidden="true" />
                    )}
                  </div>
                </div>
              ))}
            </ScrollZone>
          </div>
        )}

        {/* ONGLET 2 : NOUVELLE FICHE + ÉDITEUR MARKDOWN AVEC APERÇU EN DIRECT */}
        {tab === 'custom' && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex gap-1.5">
                <Button
                  variant={editorMode === 'form' ? 'primary' : 'subtle'}
                  size="sm"
                  onClick={() => switchEditorMode('form')}
                >
                  Formulaire rapide
                </Button>
                <Button
                  variant={editorMode === 'markdown' ? 'primary' : 'subtle'}
                  size="sm"
                  onClick={() => switchEditorMode('markdown')}
                >
                  <FileCode2 className="w-3.5 h-3.5" />
                  Éditeur Markdown
                </Button>
              </div>
              {editorMode === 'markdown' && (
                <Button
                  variant="subtle"
                  size="sm"
                  onClick={() => setShowMarkdownPreview((v) => !v)}
                >
                  <Eye className="w-3.5 h-3.5" />
                  {showMarkdownPreview ? 'Éditeur' : 'Aperçu en direct'}
                </Button>
              )}
            </div>

            <form onSubmit={handleCreateCustom} className="space-y-3">
              {editorMode === 'form' ? (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <input
                      type="text"
                      required
                      aria-label="Titre de la fiche"
                      value={customTitle}
                      onChange={(e) => setCustomTitle(e.target.value)}
                      placeholder="Titre (ex. Dell Latitude : remplacement batterie)"
                      className="bg-app-input border border-app-input-border rounded-xl px-3.5 py-2.5 min-h-11 text-sm text-app-text"
                    />
                    <input
                      type="text"
                      aria-label="Appareil / Marque ciblée"
                      value={customDevice}
                      onChange={(e) => setCustomDevice(e.target.value)}
                      placeholder="Marque / Modèle (ex. Dell Latitude)"
                      className="bg-app-input border border-app-input-border rounded-xl px-3.5 py-2.5 min-h-11 text-sm text-app-text"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <select
                      aria-label="Catégorie ciblée"
                      value={customCategory}
                      onChange={(e) => setCustomCategory(e.target.value as DeviceCategory)}
                      className="bg-app-input border border-app-input-border rounded-xl px-3 py-2.5 min-h-11 text-sm text-app-text"
                    >
                      {CATEGORY_OPTIONS.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.label}
                        </option>
                      ))}
                    </select>
                    <select
                      aria-label="Système d'exploitation ciblé"
                      value={customOs}
                      onChange={(e) => setCustomOs(e.target.value as OperatingSystem | '')}
                      className="bg-app-input border border-app-input-border rounded-xl px-3 py-2.5 min-h-11 text-sm text-app-text"
                    >
                      <option value="">Tous les OS</option>
                      <option value="linux">Linux</option>
                      <option value="windows">Windows</option>
                      <option value="mac">macOS</option>
                    </select>
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    {DOMAIN_OPTIONS.map((dom) => {
                      const active = customDomains.includes(dom.id);
                      return (
                        <button
                          key={dom.id}
                          type="button"
                          aria-pressed={active}
                          onClick={() =>
                            setCustomDomains((prev) =>
                              prev.includes(dom.id)
                                ? prev.filter((d) => d !== dom.id)
                                : [...prev, dom.id]
                            )
                          }
                          className={`min-h-9 px-3 py-1 rounded-full border text-xs font-bold cursor-pointer ${
                            active
                              ? 'bg-primary text-secondary border-primary'
                              : 'bg-app-input text-app-text-muted border-app-card-border'
                          }`}
                        >
                          {dom.label}
                        </button>
                      );
                    })}
                  </div>

                  <input
                    type="text"
                    aria-label="Outils requis"
                    value={customTools}
                    onChange={(e) => setCustomTools(e.target.value)}
                    placeholder="Outils (séparés par des virgules)"
                    className="w-full bg-app-input border border-app-input-border rounded-xl px-3.5 py-2.5 min-h-11 text-sm text-app-text"
                  />

                  <textarea
                    rows={4}
                    aria-label="Étapes pas à pas"
                    value={customStepsText}
                    onChange={(e) => setCustomStepsText(e.target.value)}
                    placeholder="Une étape par ligne..."
                    className="w-full bg-app-input border border-app-input-border rounded-xl px-3.5 py-2.5 text-sm text-app-text"
                  />
                </>
              ) : showMarkdownPreview && parsedMarkdownPreview ? (
                <ScrollZone className="max-h-96 pr-1">
                  <IfixitGuideViewer
                    guide={parsedMarkdownPreview}
                    hideBackButton
                    hideFeedback
                    onBack={() => setShowMarkdownPreview(false)}
                  />
                </ScrollZone>
              ) : (
                <div className="space-y-2">
                  <div className="flex flex-wrap gap-1.5">
                    <Button
                      variant="subtle"
                      size="sm"
                      onClick={() =>
                        insertMarkdownSnippet(
                          '\n## Étape : Nouvelle vérification\n- Décrire l’action concise.\n'
                        )
                      }
                    >
                      + Étape
                    </Button>
                    <Button
                      variant="subtle"
                      size="sm"
                      onClick={() =>
                        insertMarkdownSnippet(
                          '\n> Attention : Débrancher le secteur et couper la batterie.\n'
                        )
                      }
                    >
                      + Attention
                    </Button>
                    <Button
                      variant="subtle"
                      size="sm"
                      onClick={() =>
                        insertMarkdownSnippet(
                          '\n> Explication : Préciser le piège mécanique ou la mesure attendue.\n'
                        )
                      }
                    >
                      + Explication
                    </Button>
                    <Button
                      variant="subtle"
                      size="sm"
                      onClick={() =>
                        insertMarkdownSnippet('\n```powershell\nipconfig /all\n```\n')
                      }
                    >
                      + Commande
                    </Button>
                    <Button
                      variant="subtle"
                      size="sm"
                      onClick={() => insertMarkdownSnippet('\n[schéma: m2-keys]\n')}
                    >
                      + Schéma
                    </Button>
                  </div>

                  <textarea
                    ref={mdTextareaRef}
                    rows={12}
                    aria-label="Contenu Markdown de la fiche"
                    value={markdownDraft}
                    onChange={(e) => setMarkdownDraft(e.target.value)}
                    className="w-full font-mono text-xs bg-app-input border border-app-input-border rounded-xl p-3 text-app-text leading-relaxed"
                  />
                </div>
              )}

              <div className="flex justify-end gap-2">
                <Button type="submit" variant="primary" size="md">
                  <Plus size={15} aria-hidden="true" />
                  <span>Enregistrer la fiche</span>
                </Button>
              </div>
            </form>
          </div>
        )}

        {/* ONGLET 3 : ARCHIVES KIWIX (.ZIM) SUR LE PC HÔTE */}
        {tab === 'kiwix' && !relayed && (
          <div className="space-y-3">
            <Card variant="subtle" padding="sm" className="rounded-xl space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <HardDrive className="w-4 h-4 text-app-primary-ink" />
                  <span className="text-sm font-bold text-app-text">
                    Moteur Kiwix hors-ligne
                  </span>
                  <Badge tone={zimStatus.running ? 'success' : zimStatus.engineAvailable ? 'info' : 'warning'}>
                    {zimStatus.running
                      ? `Actif (${zimStatus.archives.length} archive${zimStatus.archives.length > 1 ? 's' : ''})`
                      : zimStatus.engineAvailable
                        ? 'Prêt (aucun fichier .zim)'
                        : 'kiwix-serve absent'}
                  </Badge>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  <Button
                    variant="subtle"
                    size="sm"
                    className="rounded-lg"
                    onClick={async () => {
                      const r = await openZimFolder();
                      if (!r.ok && r.error) showToast(r.error, 'warning');
                    }}
                  >
                    <FolderOpen className="w-3.5 h-3.5" />
                    Ouvrir le dossier
                  </Button>
                  <Button
                    variant="primary"
                    size="sm"
                    className="rounded-lg"
                    disabled={zimBusy}
                    onClick={async () => {
                      setZimBusy(true);
                      try {
                        const s = await rescanZimLibrary();
                        setZimStatus(s);
                        showToast(
                          s.archives.length > 0
                            ? `${s.archives.length} archive(s) .zim chargée(s).`
                            : 'Dossier analysé : aucun fichier .zim détecté.',
                          s.archives.length > 0 ? 'success' : 'info'
                        );
                      } finally {
                        setZimBusy(false);
                      }
                    }}
                  >
                    {zimBusy ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <RefreshCw className="w-3.5 h-3.5" />
                    )}
                    Recharger les archives
                  </Button>
                </div>
              </div>

              {zimStatus.dir && (
                <p className="text-xs text-app-text-muted font-mono break-all">
                  Dossier surveillé : {zimStatus.dir}
                </p>
              )}
              {zimStatus.error && (
                <p className="text-xs text-warning font-semibold">{zimStatus.error}</p>
              )}
            </Card>

            {zimStatus.archives.length > 0 ? (
              <div className="space-y-1.5">
                {zimStatus.archives.map((arch) => (
                  <Card key={arch.id} padding="sm" className="rounded-xl flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <Badge tone="success">{arch.category}</Badge>
                        <Badge tone="neutral">{arch.lang.toUpperCase()}</Badge>
                        <span className="text-sm font-bold text-app-text truncate">
                          {arch.fileName}
                        </span>
                      </div>
                      <p className="text-xs text-app-text-muted">{formatBytes(arch.sizeBytes)}</p>
                    </div>
                  </Card>
                ))}
              </div>
            ) : (
              <Card variant="subtle" padding="sm" className="rounded-xl space-y-2">
                <p className="text-xs font-bold text-app-text">
                  Archives .zim recommandées (à copier dans le dossier encyclopédie puis Recharger) :
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {RECOMMENDED_ZIM_PACKAGES.map((pkg) => (
                    <div
                      key={pkg.name}
                      className="rounded-lg bg-app-card border border-app-card-border p-2.5 text-xs space-y-0.5"
                    >
                      <p className="font-mono font-bold text-app-primary-ink break-all">
                        {pkg.name}
                      </p>
                      <p className="text-app-text-muted">{pkg.desc}</p>
                    </div>
                  ))}
                </div>
              </Card>
            )}
          </div>
        )}

        {/* ONGLET 4 : NOTES D'ATELIER & RETOURS QUALITÉ */}
        {tab === 'notes' && (
          <ScrollZone className="space-y-4 max-h-96 pr-1">
            <div className="space-y-2">
              <h4 className="text-xs font-bold text-app-text-muted flex items-center gap-1.5">
                <StickyNote className="w-3.5 h-3.5" />
                Notes d’atelier partagées ({workshopNotes.length})
              </h4>
              {workshopNotes.length === 0 ? (
                <EmptyState
                  icon={StickyNote}
                  title="Aucune note d’atelier"
                  description="Les astuces publiées par les réparateurs durant l’événement apparaîtront ici."
                  className="rounded-xl"
                />
              ) : (
                workshopNotes.map((note) => (
                  <Card key={note.id} padding="sm" className="rounded-xl space-y-2">
                    <div className="flex items-start justify-between gap-2 flex-wrap">
                      <div className="space-y-0.5 min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <Badge tone="accent">{note.deviceLabel}</Badge>
                          <span className="text-xs text-app-text-muted">
                            Par {note.author} · {new Date(note.createdAt).toLocaleDateString('fr-CA')}
                          </span>
                        </div>
                        <p className="text-sm text-app-text font-medium">{note.text}</p>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <Button
                          variant="secondary"
                          size="sm"
                          className="rounded-lg"
                          onClick={() => promoteNoteToGuide(note)}
                        >
                          Promouvoir en fiche
                        </Button>
                        <Button
                          variant="danger"
                          size="icon-sm"
                          className="rounded-lg"
                          aria-label="Supprimer cette note"
                          onClick={async () => {
                            await networkManager.writeToDatabase('workshopNotes', 'delete', note.id);
                            await loadAllData();
                          }}
                        >
                          <Trash2 size={14} aria-hidden="true" />
                        </Button>
                      </div>
                    </div>
                  </Card>
                ))
              )}
            </div>

            <div className="space-y-2 pt-2 border-t border-app-card-border">
              <h4 className="text-xs font-bold text-app-text-muted flex items-center gap-1.5">
                <MessageSquareWarning className="w-3.5 h-3.5" />
                Retours sur les fiches ({feedbackList.length})
              </h4>
              {feedbackList.length === 0 ? (
                <p className="text-xs text-app-text-muted">
                  Aucun vote ou signalement enregistré pour l’instant.
                </p>
              ) : (
                feedbackList.map((fb) => (
                  <Card key={fb.id} padding="sm" className="rounded-xl flex items-center justify-between gap-2">
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <Badge tone={fb.vote === 'utile' ? 'success' : 'warning'}>
                          {fb.vote === 'utile' ? (
                            <>
                              <ThumbsUp className="w-3 h-3" />
                              Utile
                            </>
                          ) : (
                            <>
                              <ThumbsDown className="w-3 h-3" />
                              À améliorer
                            </>
                          )}
                        </Badge>
                        {fb.reason && <Badge tone="neutral">{fb.reason.replace('_', ' ')}</Badge>}
                        {fb.resolved && <Badge tone="success">Résolu</Badge>}
                      </div>
                      <p className="text-sm font-bold text-app-text truncate">{fb.guideTitle}</p>
                      {fb.comment && (
                        <p className="text-xs text-app-text-muted">{fb.comment}</p>
                      )}
                    </div>
                    {!fb.resolved && fb.vote === 'a_ameliorer' && (
                      <Button
                        variant="subtle"
                        size="sm"
                        className="rounded-lg"
                        onClick={async () => {
                          await networkManager.writeToDatabase('guideFeedback', 'put', {
                            ...fb,
                            resolved: true,
                            updatedAt: Date.now()
                          });
                          await loadAllData();
                        }}
                      >
                        <Check className="w-3.5 h-3.5" />
                        Traité
                      </Button>
                    )}
                  </Card>
                ))
              )}
            </div>
          </ScrollZone>
        )}

        {/* ONGLET 5 : ARTICLES IFIXIT (PRÉSERVÉ POUR PC HÔTE) */}
        {tab === 'ifixit' && !relayed && preview && (
          <IfixitGuideViewer
            guide={preview}
            backLabel="Retour aux résultats"
            onBack={() => setPreview(null)}
          />
        )}

        {tab === 'ifixit' && !relayed && !preview && (
          <div className="space-y-4">
            <Card variant="subtle" padding="sm" className="rounded-xl space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-app-text inline-flex items-center gap-1.5">
                  <KeyRound size={14} className="text-app-primary-ink" aria-hidden="true" />
                  <span>Clé API iFixit (stockée uniquement sur ce PC)</span>
                </span>
                {hasKey && <Badge tone="success">Active</Badge>}
              </div>
              <div className="flex flex-wrap gap-2">
                <input
                  type="password"
                  aria-label="Clé API iFixit serveur"
                  value={apiKeyInput}
                  onChange={(e) => setApiKeyInput(e.target.value)}
                  placeholder="ifx_..."
                  className="flex-1 min-w-40 bg-app-card border border-app-input-border rounded-lg px-3 py-2 min-h-10 text-xs text-app-text font-mono"
                />
                <Button
                  variant="subtle"
                  size="sm"
                  className="rounded-lg"
                  onClick={() => {
                    setIfixitApiKey(apiKeyInput);
                    setHasKey(hasIfixitApiKey());
                    setKeyTest(null);
                    showToast('Clé API enregistrée localement sur le PC.', 'success');
                  }}
                >
                  Enregistrer
                </Button>
                <Button
                  variant="subtle"
                  size="sm"
                  className="rounded-lg"
                  disabled={testingKey || !hasKey}
                  onClick={async () => {
                    setTestingKey(true);
                    setKeyTest(await testIfixitApiKey());
                    setTestingKey(false);
                  }}
                >
                  {testingKey ? 'Test…' : 'Tester la clé'}
                </Button>
              </div>
              {keyTest && (
                <p role="status" className={`text-xs font-bold ${keyTest.ok ? 'text-success' : 'text-warning'}`}>
                  {keyTest.message}
                </p>
              )}
              <p className="text-xs text-app-text-muted">
                Les articles ne sont pas copiés : chaque fiche garde un lien, et l’article complet s’ouvre
                dans l’application, sur ce PC comme sur les tablettes, via cette clé.
              </p>
            </Card>

            <label className="block space-y-1">
              <span className="text-xs font-bold text-app-text">Fiche locale à compléter</span>
              <select
                aria-label="Fiche locale à compléter"
                value={targetGuideId}
                onChange={(e) => chooseTarget(e.target.value)}
                className="w-full bg-app-input border border-app-input-border rounded-xl px-3 py-2.5 min-h-11 text-sm text-app-text"
              >
                <option value="">Choisir une fiche…</option>
                {guides.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.title}
                  </option>
                ))}
              </select>
            </label>

            {targetGuide && (targetGuide.ifixitLinks?.length ?? 0) > 0 && (
              <div className="space-y-1.5">
                <span className="text-xs font-bold text-app-primary-ink">Articles liés</span>
                {targetGuide.ifixitLinks?.map((l) => (
                  <div
                    key={`${l.lang}-${l.guideId}`}
                    className="p-2.5 rounded-xl bg-app-surface-subtle border border-app-card-border flex items-center justify-between gap-2"
                  >
                    <span className="text-sm text-app-text truncate">
                      {l.title}{' '}
                      <Badge tone="primary">{l.lang.toUpperCase()}</Badge>
                    </span>
                    <Button
                      variant="danger"
                      size="icon-sm"
                      className="rounded-lg"
                      aria-label={`Retirer le lien ${l.title}`}
                      onClick={async () => {
                        await unlinkIfixitArticle(targetGuide.id, l);
                        await loadAllData();
                      }}
                    >
                      <X size={14} aria-hidden="true" />
                    </Button>
                  </div>
                ))}
              </div>
            )}

            <form onSubmit={handleIfixitSearch} className="flex gap-2">
              <input
                type="text"
                aria-label="Rechercher un article iFixit à lier"
                value={ifixitQuery}
                onChange={(e) => setIfixitQuery(e.target.value)}
                placeholder="Ex. ThinkPad T480 battery, Dell Latitude..."
                className="flex-1 bg-app-input border border-app-input-border rounded-xl px-3.5 py-2.5 min-h-11 text-sm text-app-text"
              />
              <Button type="submit" variant="primary" size="md" disabled={searching}>
                {searching ? (
                  <Loader2 size={15} className="animate-spin" aria-hidden="true" />
                ) : (
                  <Search size={15} aria-hidden="true" />
                )}
                <span>Chercher</span>
              </Button>
            </form>
            {searchMessage && <p className="text-xs text-warning font-semibold">{searchMessage}</p>}

            <ScrollZone className="space-y-2 max-h-80 pr-1">
              {ifixitResults.map((res) => {
                const isLinked = linkedIds.has(`${res.lang}-${res.guideid}`);
                const isBusy = busyId === res.guideid;
                return (
                  <div
                    key={`${res.lang}-${res.guideid}`}
                    className="p-3.5 rounded-xl bg-app-surface-subtle border border-app-card-border flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <span className="text-xs font-bold text-app-primary-ink block">
                        {res.lang.toUpperCase()} · {res.device || 'Guide'}
                      </span>
                      <span className="text-sm font-bold text-app-text block truncate">
                        {res.title}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <Button
                        variant="subtle"
                        size="sm"
                        className="rounded-lg"
                        disabled={isBusy}
                        aria-label={`Aperçu de ${res.title}`}
                        onClick={() => void handlePreview(res)}
                      >
                        <Eye size={14} aria-hidden="true" />
                        <span>Aperçu</span>
                      </Button>
                      <Button
                        variant={isLinked ? 'secondary' : 'primary'}
                        size="sm"
                        className="rounded-lg"
                        disabled={isBusy || !targetGuide || isLinked}
                        aria-label={`Lier ${res.title} à la fiche`}
                        onClick={() => void handleLink(res)}
                      >
                        {isBusy ? (
                          <Loader2 size={14} className="animate-spin" aria-hidden="true" />
                        ) : isLinked ? (
                          <CheckCircle size={14} aria-hidden="true" />
                        ) : (
                          <Link2 size={14} aria-hidden="true" />
                        )}
                        <span>{isLinked ? 'Lié' : 'Lier'}</span>
                      </Button>
                    </div>
                  </div>
                );
              })}
            </ScrollZone>
          </div>
        )}
      </div>
    </Modal>
  );
}
