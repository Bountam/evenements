import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  BellRing,
  Check,
  ChevronDown,
  Clock,
  Copy,
  Database,
  ExternalLink,
  FileText,
  Gauge,
  ImageOff,
  Info,
  Layers,
  ListChecks,
  Loader2,
  Maximize2,
  MessageSquarePlus,
  Package,
  Search,
  StickyNote,
  Terminal,
  ThumbsDown,
  ThumbsUp,
  Wrench,
  ZoomIn
} from 'lucide-react';
import Card from '../../shared/Card';
import Button from '../../shared/Button';
import Badge, { type BadgeTone } from '../../shared/Badge';
import Modal from '../../shared/Modal';
import type {
  GuideCommand,
  GuideFeedback,
  GuideFeedbackReason,
  IfixitArticleLink,
  WorkshopNote
} from '../../../types';
import {
  IFIXIT_LICENSE_LABEL,
  isIfixitRelayed,
  type IfixitGuideDetail,
  type IfixitGuideStep
} from '../../../services/ifixitService';
import RepairDiagrams from './RepairDiagrams';
import { db, registerSyncListener } from '../../../db';
import { networkManager } from '../../../network';
import { normalizeSearchText } from '../../../utils/encyclopedieSearch';

interface IfixitGuideViewerProps {
  guide: IfixitGuideDetail;
  onBack: () => void;
  backLabel?: string;
  offlineGuideId?: string;
  techName?: string;
  brand?: string;
  model?: string;
  onOpenArticle?: (link: IfixitArticleLink) => void;
  onSearchIfixit?: (terms: string) => void;
  openingArticleId?: number | null;
  hideBackButton?: boolean;
  hideFeedback?: boolean;
}

function pickImage(allowRemote: boolean, ...urls: (string | undefined)[]): string {
  for (const url of urls) {
    if (!url) continue;
    if (allowRemote || url.startsWith('data:image/')) return url;
  }
  return '';
}

const RISK_META: Record<GuideCommand['risk'], { label: string; tone: BadgeTone }> = {
  lecture: { label: 'Lecture seule', tone: 'info' },
  modification: { label: 'Modifie le système', tone: 'warning' },
  destructif: { label: 'Action risquée', tone: 'danger' }
};

const FEEDBACK_REASONS: { id: GuideFeedbackReason; label: string }[] = [
  { id: 'trop_vague', label: 'Trop vague' },
  { id: 'manque_etape', label: 'Manque une étape' },
  { id: 'obsolete', label: 'Obsolète' },
  { id: 'erreur', label: 'Erreur technique' },
  { id: 'autre', label: 'Autre' }
];

function getBulletMeta(bullet: string): {
  label: string;
  containerCls: string;
  badgeTone: BadgeTone;
  kind: 'caution' | 'reminder' | 'note' | 'default';
} {
  if (bullet === 'icon_caution' || bullet === 'red') {
    return {
      label: 'Attention',
      containerCls: 'bg-danger-soft border-danger-border text-app-text',
      badgeTone: 'danger',
      kind: 'caution'
    };
  }
  if (bullet === 'icon_reminder' || bullet === 'orange' || bullet === 'yellow') {
    return {
      label: 'Rappel',
      containerCls: 'bg-warning-soft border-warning-border text-app-text',
      badgeTone: 'warning',
      kind: 'reminder'
    };
  }
  if (bullet === 'icon_note' || bullet === 'blue') {
    return {
      label: 'Note',
      containerCls: 'bg-info-soft border-info-border text-app-text',
      badgeTone: 'info',
      kind: 'note'
    };
  }
  return {
    label: '',
    containerCls: '',
    badgeTone: 'neutral',
    kind: 'default'
  };
}

interface StepBodyProps {
  step: IfixitGuideStep;
  copiedCmdId: string | null;
  onCopyCommand: (id: string, cmd: string) => void;
  onZoomCommand: (cmd: GuideCommand) => void;
}

function GuideStepBody({
  step,
  copiedCmdId,
  onCopyCommand,
  onZoomCommand
}: StepBodyProps) {
  const [showDetail, setShowDetail] = useState(false);

  return (
    <div className="space-y-2.5">
      <ul className="space-y-2">
        {step.lines.map((line, lIdx) => {
          const meta = getBulletMeta(line.bullet);
          const indentClass = line.level >= 2 ? 'ml-6' : line.level === 1 ? 'ml-3' : '';

          if (meta.kind !== 'default') {
            return (
              <li
                key={`${step.stepid}-${lIdx}`}
                className={`${indentClass} rounded-xl border p-3 text-sm leading-relaxed ${meta.containerCls}`}
              >
                <div className="flex items-start gap-2">
                  {meta.kind === 'caution' ? (
                    <AlertTriangle className="w-4 h-4 text-danger shrink-0 mt-0.5" />
                  ) : meta.kind === 'reminder' ? (
                    <BellRing className="w-4 h-4 text-warning shrink-0 mt-0.5" />
                  ) : (
                    <Info className="w-4 h-4 text-info shrink-0 mt-0.5" />
                  )}
                  <div className="min-w-0 space-y-0.5">
                    <span className="text-xs font-extrabold">{meta.label} : </span>
                    <span className="text-sm font-medium">{line.text}</span>
                  </div>
                </div>
              </li>
            );
          }

          return (
            <li
              key={`${step.stepid}-${lIdx}`}
              className={`${indentClass} flex items-start gap-2 text-sm text-app-text leading-relaxed`}
            >
              <span className="w-2 h-2 rounded-full bg-primary shrink-0 mt-2" />
              <span className="min-w-0">{line.text}</span>
            </li>
          );
        })}
      </ul>

      {/* Tiroir repliable d'explication / piège à éviter */}
      {step.detail && (
        <div className="rounded-xl bg-app-surface-subtle border border-app-card-border overflow-hidden">
          <button
            type="button"
            onClick={() => setShowDetail((v) => !v)}
            aria-expanded={showDetail}
            className="w-full px-3 py-2 flex items-center justify-between gap-2 text-xs font-semibold text-app-primary-ink hover:bg-app-card transition-colors"
          >
            <span className="inline-flex items-center gap-1.5">
              <Info className="w-3.5 h-3.5" />
              Voir l’explication / le piège
            </span>
            <ChevronDown
              className={`w-3.5 h-3.5 transition-transform duration-150 ${
                showDetail ? 'rotate-180' : ''
              }`}
            />
          </button>
          {showDetail && (
            <div className="px-3 pb-3 pt-1 text-xs sm:text-sm text-app-text-muted leading-relaxed border-t border-app-card-border">
              {step.detail}
            </div>
          )}
        </div>
      )}

      {/* Commandes prêtes à copier / agrandir */}
      {step.commands && step.commands.length > 0 && (
        <div className="space-y-2">
          {step.commands.map((cmd) => {
            const riskMeta = RISK_META[cmd.risk];
            const isCopied = copiedCmdId === cmd.id;
            return (
              <div
                key={cmd.id}
                className="rounded-xl bg-app-surface-subtle border border-app-card-border p-3 space-y-2"
              >
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <Badge tone="neutral">{cmd.os.toUpperCase()}</Badge>
                    <Badge tone={riskMeta.tone}>{riskMeta.label}</Badge>
                    <span className="text-xs font-bold text-app-text">{cmd.label}</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Button
                      variant="subtle"
                      size="sm"
                      className="rounded-lg"
                      onClick={() => onCopyCommand(cmd.id, cmd.command)}
                    >
                      {isCopied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                      {isCopied ? 'Copié' : 'Copier'}
                    </Button>
                    <Button
                      variant="subtle"
                      size="sm"
                      className="rounded-lg"
                      onClick={() => onZoomCommand(cmd)}
                    >
                      <Maximize2 className="w-3.5 h-3.5" />
                      Agrandir
                    </Button>
                  </div>
                </div>
                <code className="block font-mono text-xs sm:text-sm bg-app-card border border-app-card-border rounded-lg px-2.5 py-2 text-app-text whitespace-pre-wrap break-all select-all">
                  {cmd.command}
                </code>
                {cmd.explanation && (
                  <p className="text-xs text-app-text-muted">{cmd.explanation}</p>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Schéma vectoriel technique */}
      {step.diagramId && <RepairDiagrams id={step.diagramId} />}
    </div>
  );
}

/**
 * Lecteur hybride de guides de réparation :
 * - Fiches Insertech et docs OS : vue verticale scannable avec cases à cocher (+ bascule Mode Focus).
 * - Démontages illustrés iFixit : mode Focus 1 étape + grande photo (+ bascule Vue liste).
 */
export default function IfixitGuideViewer({
  guide,
  onBack,
  backLabel = 'Retour aux fiches',
  offlineGuideId,
  techName = 'Technicien',
  brand = '',
  model = '',
  onOpenArticle,
  onSearchIfixit,
  openingArticleId,
  hideBackButton = false,
  hideFeedback = false
}: IfixitGuideViewerProps) {
  const allowRemoteImages = !isIfixitRelayed();
  const isLocal = Boolean(guide.localGuideId);
  const hasSteps = guide.steps && guide.steps.length > 0;
  const hasIllustratedPhotos =
    !isLocal && Boolean(guide.steps?.some((s) => (s.images || []).length > 0));

  const [viewMode, setViewMode] = useState<'list' | 'focus'>(() =>
    hasIllustratedPhotos ? 'focus' : 'list'
  );
  const [stepIndex, setStepIndex] = useState(0);
  const [imgIndex, setImgIndex] = useState(0);
  const [checkedSteps, setCheckedSteps] = useState<Set<number>>(() => new Set());
  const [zoomImgUrl, setZoomImgUrl] = useState<string | null>(null);
  const [zoomCommand, setZoomCommand] = useState<GuideCommand | null>(null);
  const [copiedCmdId, setCopiedCmdId] = useState<string | null>(null);

  // Notes d'atelier et retour qualité
  const [showNoteForm, setShowNoteForm] = useState(false);
  const [noteText, setNoteText] = useState('');
  const [noteSavedMsg, setNoteSavedMsg] = useState(false);
  const [feedbackVote, setFeedbackVote] = useState<'utile' | 'a_ameliorer' | null>(null);
  const [feedbackReason, setFeedbackReason] = useState<GuideFeedbackReason>('trop_vague');
  const [feedbackComment, setFeedbackComment] = useState('');
  const [feedbackSent, setFeedbackSent] = useState(false);

  const effectiveGuideId = offlineGuideId || guide.localGuideId || guide.zimPath || `ifixit-${guide.guideid}`;

  const [matchingNotes, setMatchingNotes] = useState<WorkshopNote[]>([]);

  useEffect(() => {
    if (hideFeedback) {
      setMatchingNotes([]);
      return;
    }
    let active = true;
    const loadNotes = async () => {
      const all = await db.workshopNotes.toArray().catch(() => [] as WorkshopNote[]);
      if (!active) return;
      const normBrand = normalizeSearchText(brand);
      const normModel = normalizeSearchText(model);
      const filtered = all
        .filter((n) => {
          if (n.guideId && n.guideId === effectiveGuideId) return true;
          const nb = normalizeSearchText(n.brand);
          const nm = normalizeSearchText(n.modelKey);
          if (normBrand && nb && (nb.includes(normBrand) || normBrand.includes(nb))) return true;
          if (normModel && nm && (nm.includes(normModel) || normModel.includes(nm))) return true;
          return false;
        })
        .sort((a, b) => b.updatedAt - a.updatedAt);
      setMatchingNotes(filtered);
    };
    void loadNotes();
    const unsub = registerSyncListener(() => {
      void loadNotes();
    });
    return () => {
      active = false;
      unsub();
    };
  }, [effectiveGuideId, brand, model, hideFeedback]);

  useEffect(() => {
    setViewMode(hasIllustratedPhotos ? 'focus' : 'list');
    setStepIndex(0);
    setImgIndex(0);
    setCheckedSteps(new Set());
    setZoomImgUrl(null);
    setFeedbackVote(null);
    setFeedbackSent(false);
  }, [guide.guideid, guide.localGuideId, guide.zimPath, hasIllustratedPhotos]);

  useEffect(() => {
    setImgIndex(0);
  }, [stepIndex]);

  const safeStepIndex = Math.min(Math.max(stepIndex, 0), Math.max((guide.steps?.length || 1) - 1, 0));
  const currentStep = guide.steps[safeStepIndex];
  const currentImages = currentStep?.images || [];
  const activeImg = currentImages[Math.min(imgIndex, Math.max(currentImages.length - 1, 0))];
  const mainImgUrl = pickImage(
    allowRemoteImages,
    activeImg?.embeddedDataUrl,
    activeImg?.standard,
    activeImg?.medium,
    activeImg?.thumbnail
  );
  const fullImgUrl = pickImage(
    allowRemoteImages,
    activeImg?.embeddedDataUrl,
    activeImg?.original,
    activeImg?.standard,
    activeImg?.medium
  );

  const handleCopyCommand = async (id: string, command: string) => {
    try {
      await navigator.clipboard?.writeText(command);
    } catch {
      // Clipboard bloqué
    }
    setCopiedCmdId(id);
    window.setTimeout(() => {
      setCopiedCmdId((prev) => (prev === id ? null : prev));
    }, 1800);
  };

  const toggleStepChecked = (stepId: number) => {
    setCheckedSteps((prev) => {
      const next = new Set(prev);
      if (next.has(stepId)) next.delete(stepId);
      else next.add(stepId);
      return next;
    });
  };

  const handleSaveWorkshopNote = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = noteText.trim();
    if (!cleaned) return;
    const now = Date.now();
    const note: WorkshopNote = {
      id: `note-${now}-${Math.random().toString(36).slice(2, 6)}`,
      brand: brand || guide.device || 'Générique',
      modelKey: model || guide.title,
      deviceLabel: [brand, model].filter(Boolean).join(' ') || guide.device,
      text: cleaned,
      author: techName || 'Technicien',
      guideId: effectiveGuideId,
      createdAt: now,
      updatedAt: now
    };
    await networkManager.writeToDatabase('workshopNotes', 'put', note);
    setNoteText('');
    setShowNoteForm(false);
    setNoteSavedMsg(true);
    window.setTimeout(() => setNoteSavedMsg(false), 2200);
  };

  const handleSubmitVote = async (
    vote: 'utile' | 'a_ameliorer',
    reason?: GuideFeedbackReason,
    comment?: string
  ) => {
    const now = Date.now();
    const entry: GuideFeedback = {
      id: `fb-${effectiveGuideId}-${now}`,
      guideId: effectiveGuideId,
      guideTitle: guide.title,
      vote,
      reason: vote === 'a_ameliorer' ? reason : undefined,
      comment: comment?.trim() || undefined,
      author: techName || 'Technicien',
      resolved: false,
      createdAt: now,
      updatedAt: now
    };
    await networkManager.writeToDatabase('guideFeedback', 'put', entry);
    setFeedbackVote(vote);
    setFeedbackSent(true);
  };

  const attributionText = useMemo(() => {
    if (guide.attribution) return guide.attribution;
    if (!isLocal && guide.guideid > 0) {
      return `Article iFixit (${IFIXIT_LICENSE_LABEL})${guide.author ? ` — Auteur : ${guide.author}` : ''}`;
    }
    return '';
  }, [guide.attribution, guide.author, guide.guideid, isLocal]);

  return (
    <div className="space-y-3">
      {/* Barre de navigation supérieure + bascule Vue liste / Mode Focus */}
      {(!hideBackButton || hasSteps) && (
        <div className="flex items-center justify-between gap-2 flex-wrap">
          {!hideBackButton ? (
            <Button variant="subtle" size="sm" onClick={onBack}>
              <ArrowLeft className="w-4 h-4" />
              {backLabel}
            </Button>
          ) : (
            <span />
          )}

          <div className="flex items-center gap-2 flex-wrap">
            {guide.fromCache && !isLocal && (
              <Badge tone={guide.staleCache ? 'warning' : 'success'}>
                <Database className="w-3 h-3" />
                {guide.staleCache ? 'Cache local (> 7 j)' : 'Disponible hors-ligne'}
              </Badge>
            )}
            {hasSteps && (
              <Button
                variant="subtle"
                size="sm"
                onClick={() => setViewMode((m) => (m === 'list' ? 'focus' : 'list'))}
              >
                {viewMode === 'list' ? (
                  <>
                    <Layers className="w-3.5 h-3.5" />
                    Mode Focus
                  </>
                ) : (
                  <>
                    <ListChecks className="w-3.5 h-3.5" />
                    Vue liste
                  </>
                )}
              </Button>
            )}
          </div>
        </div>
      )}

      {/* En-tête synthétique de la fiche */}
      <Card padding="md" className="space-y-3">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-1.5">
            {isLocal ? (
              <Badge tone="primary">Fiche Insertech</Badge>
            ) : guide.zimId ? (
              <Badge tone="info">{guide.archiveName || 'Archive locale'}</Badge>
            ) : (
              <Badge tone="info">Guide iFixit ({guide.lang.toUpperCase()})</Badge>
            )}
            {guide.device && <Badge tone="neutral">{guide.device}</Badge>}
            {guide.difficulty && (
              <Badge tone="neutral">
                <Gauge className="w-3 h-3" />
                {guide.difficulty}
              </Badge>
            )}
            {guide.timeRequired && (
              <Badge tone="neutral">
                <Clock className="w-3 h-3" />
                {guide.timeRequired}
              </Badge>
            )}
          </div>

          <h2 className="text-lg sm:text-xl font-extrabold text-app-text leading-snug">
            {guide.title}
          </h2>

          {guide.introduction && (
            <p className="text-sm text-app-text-muted leading-relaxed">{guide.introduction}</p>
          )}
        </div>

        {(guide.tools.length > 0 || guide.parts.length > 0) && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2 border-t border-app-card-border">
            {guide.tools.length > 0 && (
              <div className="rounded-xl bg-app-surface-subtle border border-app-card-border p-3 space-y-1">
                <p className="text-xs font-bold text-app-text inline-flex items-center gap-1.5">
                  <Wrench className="w-3.5 h-3.5 text-app-primary-ink" />
                  Outils requis
                </p>
                <p className="text-xs text-app-text-muted leading-relaxed">
                  {guide.tools.join(' · ')}
                </p>
              </div>
            )}
            {guide.parts.length > 0 && (
              <div className="rounded-xl bg-app-surface-subtle border border-app-card-border p-3 space-y-1">
                <p className="text-xs font-bold text-app-text inline-flex items-center gap-1.5">
                  <Package className="w-3.5 h-3.5 text-app-primary-ink" />
                  Pièces ou composants
                </p>
                <p className="text-xs text-app-text-muted leading-relaxed">
                  {guide.parts.join(' · ')}
                </p>
              </div>
            )}
          </div>
        )}
      </Card>

      {/* Sections documentaires Kiwix (Ubuntu-fr, SuperUser, ArchWiki) */}
      {guide.sections && guide.sections.length > 0 && (
        <div className="space-y-2.5">
          {guide.sections.map((sec, idx) => (
            <Card key={`${sec.heading}-${idx}`} padding="md" className="space-y-2.5">
              <h3 className="text-sm sm:text-base font-extrabold text-app-text">{sec.heading}</h3>
              {sec.warnings.map((w, wIdx) => (
                <div
                  key={wIdx}
                  className="rounded-xl bg-warning-soft border border-warning-border px-3 py-2 text-xs text-warning font-semibold flex items-start gap-2"
                >
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{w}</span>
                </div>
              ))}
              {sec.paragraphs.map((p, pIdx) => (
                <p key={pIdx} className="text-sm text-app-text leading-relaxed">
                  {p}
                </p>
              ))}
              {sec.codeBlocks.map((code, cIdx) => {
                const cmdObj: GuideCommand = {
                  id: `sec-cmd-${idx}-${cIdx}`,
                  os: 'linux',
                  label: sec.heading,
                  command: code,
                  explanation: '',
                  risk: 'lecture'
                };
                return (
                  <div
                    key={cIdx}
                    className="rounded-xl bg-app-surface-subtle border border-app-card-border p-2.5 space-y-1.5"
                  >
                    <div className="flex justify-end gap-1.5">
                      <Button
                        variant="subtle"
                        size="sm"
                        className="rounded-lg"
                        onClick={() => void handleCopyCommand(cmdObj.id, code)}
                      >
                        {copiedCmdId === cmdObj.id ? (
                          <Check className="w-3.5 h-3.5" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                        {copiedCmdId === cmdObj.id ? 'Copié' : 'Copier'}
                      </Button>
                      <Button variant="subtle" size="sm" className="rounded-lg" onClick={() => setZoomCommand(cmdObj)}>
                        <Maximize2 className="w-3.5 h-3.5" />
                        Agrandir
                      </Button>
                    </div>
                    <code className="block font-mono text-xs text-app-text whitespace-pre-wrap break-all select-all">
                      {code}
                    </code>
                  </div>
                );
              })}
            </Card>
          ))}
        </div>
      )}

      {/* MODE FOCUS (1 étape + grande photo) */}
      {hasSteps && viewMode === 'focus' && currentStep && (
        <Card padding="md" className="space-y-4">
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-2">
                <Badge tone="primary">
                  Étape {safeStepIndex + 1} / {guide.steps.length}
                </Badge>
                {currentStep.title && (
                  <h3 className="text-sm sm:text-base font-bold text-app-text">
                    {currentStep.title}
                  </h3>
                )}
              </div>
              <Button
                variant="subtle"
                size="sm"
                onClick={() => toggleStepChecked(currentStep.stepid)}
              >
                <Check className="w-3.5 h-3.5" />
                {checkedSteps.has(currentStep.stepid) ? 'Étape faite' : 'Marquer faite'}
              </Button>
            </div>

            {/* Barre de progression GPU-only (scaleX) */}
            <div className="h-1.5 rounded-full bg-app-surface-subtle overflow-hidden">
              <div
                className="h-full w-full rounded-full bg-primary origin-left transition-transform duration-200"
                style={{
                  transform: `scaleX(${(safeStepIndex + 1) / Math.max(guide.steps.length, 1)})`
                }}
              />
            </div>
          </div>

          {currentImages.length > 0 && (
            <div className="space-y-2">
              <div className="relative rounded-xl bg-app-surface-subtle border border-app-card-border overflow-hidden aspect-[4/3] max-h-[340px] flex items-center justify-center">
                {mainImgUrl ? (
                  <>
                    <img
                      src={mainImgUrl}
                      alt={`Étape ${safeStepIndex + 1}`}
                      className="w-full h-full object-contain"
                    />
                    {fullImgUrl && (
                      <Button
                        variant="secondary"
                        size="sm"
                        aria-label="Afficher l'image en pleine résolution"
                        onClick={() => setZoomImgUrl(fullImgUrl)}
                        className="absolute bottom-2.5 right-2.5"
                      >
                        <ZoomIn className="w-3.5 h-3.5" />
                        Zoom HD
                      </Button>
                    )}
                  </>
                ) : (
                  <div className="flex flex-col items-center gap-1.5 text-app-text-muted p-6 text-center">
                    <ImageOff className="w-7 h-7 opacity-60" />
                    <span className="text-xs">Photo indisponible hors connexion sur cet appareil</span>
                  </div>
                )}
              </div>

              {currentImages.length > 1 && (
                <div className="flex flex-wrap gap-2">
                  {currentImages.map((img, i) => {
                    const thumb = pickImage(allowRemoteImages, img.embeddedDataUrl, img.thumbnail, img.medium);
                    return (
                      <button
                        key={i}
                        type="button"
                        onClick={() => setImgIndex(i)}
                        className={`w-16 h-12 rounded-lg overflow-hidden border-2 shrink-0 transition-colors ${
                          i === imgIndex ? 'border-primary' : 'border-app-card-border opacity-75 hover:opacity-100'
                        }`}
                      >
                        {thumb ? (
                          <img src={thumb} alt="" className="w-full h-full object-cover" />
                        ) : (
                          <span className="w-full h-full bg-app-surface-subtle flex items-center justify-center text-xs text-app-text-muted">
                            {i + 1}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          <GuideStepBody
            step={currentStep}
            copiedCmdId={copiedCmdId}
            onCopyCommand={handleCopyCommand}
            onZoomCommand={setZoomCommand}
          />

          <div className="flex items-center justify-between gap-2 pt-2 border-t border-app-card-border">
            <Button
              variant="subtle"
              size="md"
              onClick={() => setStepIndex((i) => Math.max(0, i - 1))}
              disabled={safeStepIndex === 0}
            >
              <ArrowLeft className="w-4 h-4" />
              Précédente
            </Button>

            <span className="text-xs font-semibold text-app-text-muted">
              {safeStepIndex + 1} / {guide.steps.length}
            </span>

            <Button
              variant="primary"
              size="md"
              onClick={() => setStepIndex((i) => Math.min(guide.steps.length - 1, i + 1))}
              disabled={safeStepIndex >= guide.steps.length - 1}
            >
              Suivante
              <ArrowRight className="w-4 h-4" />
            </Button>
          </div>
        </Card>
      )}

      {/* VUE LISTE SCANNABLE (fiches Insertech & mode checklist) */}
      {hasSteps && viewMode === 'list' && (
        <div className="space-y-2.5">
          {guide.steps.map((step, idx) => {
            const done = checkedSteps.has(step.stepid);
            const firstImg = step.images?.[0];
            const stepThumb = firstImg
              ? pickImage(allowRemoteImages, firstImg.embeddedDataUrl, firstImg.medium, firstImg.thumbnail)
              : '';
            return (
              <Card
                key={step.stepid}
                variant={done ? 'subtle' : 'default'}
                padding="md"
                className="space-y-3"
              >
                <div className="flex items-start justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => toggleStepChecked(step.stepid)}
                    className="flex items-start gap-3 text-left min-w-0 flex-1"
                  >
                    <span
                      className={`w-7 h-7 rounded-lg border flex items-center justify-center shrink-0 mt-0.5 transition-colors ${
                        done
                          ? 'bg-success text-white border-success'
                          : 'bg-app-primary-soft border-app-primary-soft-border text-app-primary-ink'
                      }`}
                    >
                      {done ? <Check className="w-4 h-4" /> : <span className="text-xs font-extrabold">{idx + 1}</span>}
                    </span>
                    <div className="min-w-0">
                      <h3
                        className={`text-sm sm:text-base font-extrabold leading-snug ${
                          done ? 'line-through text-app-text-muted' : 'text-app-text'
                        }`}
                      >
                        {step.title || `Étape ${idx + 1}`}
                      </h3>
                    </div>
                  </button>
                  <Badge tone={done ? 'success' : 'neutral'}>
                    {idx + 1}/{guide.steps.length}
                  </Badge>
                </div>

                {stepThumb && (
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      aria-label="Afficher l'image en pleine résolution"
                      onClick={() => setZoomImgUrl(stepThumb)}
                      className="rounded-xl overflow-hidden border border-app-card-border w-32 h-24 shrink-0 relative group cursor-pointer"
                    >
                      <img src={stepThumb} alt={step.title} className="w-full h-full object-cover" />
                    </button>
                  </div>
                )}

                <GuideStepBody
                  step={step}
                  copiedCmdId={copiedCmdId}
                  onCopyCommand={handleCopyCommand}
                  onZoomCommand={setZoomCommand}
                />
              </Card>
            );
          })}
        </div>
      )}

      {/* Critères d'arrêt clairs */}
      {guide.stopCriteria && (
        <Card variant="subtle" padding="md" className="space-y-2.5">
          <h3 className="text-sm font-extrabold text-app-text">Quand passer au bilan final ?</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
            <div className="rounded-xl bg-success-soft border border-success-border p-2.5">
              <p className="font-bold text-success">Réparé</p>
              <p className="text-app-text mt-0.5">{guide.stopCriteria.repare}</p>
            </div>
            <div className="rounded-xl bg-info-soft border border-info-border p-2.5">
              <p className="font-bold text-info">Pièce à commander</p>
              <p className="text-app-text mt-0.5">{guide.stopCriteria.pieceACommander}</p>
            </div>
            <div className="rounded-xl bg-warning-soft border border-warning-border p-2.5">
              <p className="font-bold text-warning">Boutique Insertech</p>
              <p className="text-app-text mt-0.5">{guide.stopCriteria.boutiqueInsertech}</p>
            </div>
            <div className="rounded-xl bg-danger-soft border border-danger-border p-2.5">
              <p className="font-bold text-danger">Irréparable</p>
              <p className="text-app-text mt-0.5">{guide.stopCriteria.irreparable}</p>
            </div>
          </div>
        </Card>
      )}

      {/* Articles iFixit associés (sur une fiche locale) */}
      {((guide.ifixitLinks && guide.ifixitLinks.length > 0) || guide.ifixitRecherche) && (
        <Card variant="subtle" padding="sm" className="space-y-2">
          <p className="text-xs font-bold text-app-text inline-flex items-center gap-1.5">
            <FileText className="w-3.5 h-3.5 text-app-primary-ink" />
            Articles iFixit associés (démontage en images)
          </p>
          <div className="flex flex-wrap gap-2">
            {guide.ifixitLinks?.map((link) => {
              const isLoading = openingArticleId === link.guideId;
              return (
                <Button
                  key={`${link.lang}-${link.guideId}`}
                  variant="secondary"
                  size="sm"
                  onClick={() => onOpenArticle?.(link)}
                  disabled={openingArticleId != null}
                >
                  {isLoading ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <ExternalLink className="w-3.5 h-3.5" />
                  )}
                  {link.title} ({link.lang.toUpperCase()})
                </Button>
              );
            })}
            {guide.ifixitRecherche && onSearchIfixit && (
              <Button
                variant="subtle"
                size="sm"
                onClick={() => onSearchIfixit(guide.ifixitRecherche!)}
              >
                <Search className="w-3.5 h-3.5" />
                Chercher sur iFixit ({guide.ifixitRecherche})
              </Button>
            )}
          </div>
        </Card>
      )}

      {/* Notes d'atelier + vote Utile / À améliorer */}
      {!hideFeedback && (
        <Card variant="subtle" padding="sm" className="space-y-3">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-2">
              <StickyNote className="w-4 h-4 text-app-primary-ink" />
              <span className="text-xs font-bold text-app-text">
                Notes d’atelier ({matchingNotes.length})
              </span>
            </div>
            <Button
              variant="subtle"
              size="sm"
              onClick={() => setShowNoteForm((v) => !v)}
            >
              <MessageSquarePlus className="w-3.5 h-3.5" />
              Ajouter une note
            </Button>
          </div>

          {noteSavedMsg && (
            <p className="text-xs font-semibold text-success">
              Note partagée en direct avec toute l’équipe !
            </p>
          )}

          {showNoteForm && (
            <form onSubmit={(e) => void handleSaveWorkshopNote(e)} className="space-y-2">
              <textarea
                rows={2}
                value={noteText}
                onChange={(e) => setNoteText(e.target.value)}
                placeholder="Ex. Attention à la nappe trackpad sous la batterie sur ce modèle…"
                className="w-full rounded-xl bg-app-card border border-app-card-border p-2.5 text-sm text-app-text placeholder:text-app-text-muted focus:outline-none focus:ring-2 focus:ring-primary/40"
              />
              <div className="flex justify-end gap-2">
                <Button variant="ghost" size="sm" onClick={() => setShowNoteForm(false)}>
                  Annuler
                </Button>
                <Button type="submit" variant="primary" size="sm" disabled={!noteText.trim()}>
                  Publier pour l’équipe
                </Button>
              </div>
            </form>
          )}

          {matchingNotes.length > 0 && (
            <div className="space-y-1.5">
              {matchingNotes.slice(0, 4).map((note) => (
                <div
                  key={note.id}
                  className="rounded-xl bg-app-card border border-app-card-border p-2.5 text-xs space-y-1"
                >
                  <p className="text-app-text font-medium">{note.text}</p>
                  <p className="text-app-text-muted">
                    Par {note.author} · {note.deviceLabel} ·{' '}
                    {new Date(note.createdAt).toLocaleDateString('fr-CA')}
                  </p>
                </div>
              ))}
            </div>
          )}

          <div className="pt-2 border-t border-app-card-border space-y-2">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <span className="text-xs font-semibold text-app-text-muted">
                Cette fiche t’a aidé ?
              </span>
              <div className="flex items-center gap-2">
                <Button
                  variant={feedbackVote === 'utile' ? 'primary' : 'subtle'}
                  size="sm"
                  onClick={() => void handleSubmitVote('utile')}
                >
                  <ThumbsUp className="w-3.5 h-3.5" />
                  Utile
                </Button>
                <Button
                  variant={feedbackVote === 'a_ameliorer' ? 'danger' : 'subtle'}
                  size="sm"
                  onClick={() => {
                    setFeedbackVote('a_ameliorer');
                    setFeedbackSent(false);
                  }}
                >
                  <ThumbsDown className="w-3.5 h-3.5" />
                  À améliorer
                </Button>
              </div>
            </div>

            {feedbackVote === 'a_ameliorer' && !feedbackSent && (
              <div className="rounded-xl bg-app-card border border-app-card-border p-3 space-y-2">
                <div className="flex flex-wrap gap-1.5">
                  {FEEDBACK_REASONS.map((r) => (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => setFeedbackReason(r.id)}
                      className={`px-2.5 py-1 rounded-lg text-xs font-semibold border ${
                        feedbackReason === r.id
                          ? 'bg-app-primary-soft border-app-primary-soft-border text-app-primary-ink'
                          : 'bg-app-surface-subtle border-app-card-border text-app-text-muted'
                      }`}
                    >
                      {r.label}
                    </button>
                  ))}
                </div>
                <input
                  type="text"
                  value={feedbackComment}
                  onChange={(e) => setFeedbackComment(e.target.value)}
                  placeholder="Précision rapide (optionnel)…"
                  className="w-full h-9 px-3 rounded-lg bg-app-surface-subtle border border-app-card-border text-xs text-app-text"
                />
                <div className="flex justify-end">
                  <Button
                    variant="primary"
                    size="sm"
                    className="rounded-lg"
                    onClick={() => void handleSubmitVote('a_ameliorer', feedbackReason, feedbackComment)}
                  >
                    Envoyer le retour
                  </Button>
                </div>
              </div>
            )}

            {feedbackSent && (
              <p className="text-xs font-semibold text-success">
                Merci ! Ton retour a été enregistré pour améliorer l’encyclopédie.
              </p>
            )}
          </div>
        </Card>
      )}

      {attributionText && (
        <div
          data-testid="attribution-ifixit"
          className="text-xs text-app-text-muted text-center px-2 flex flex-wrap items-center justify-center gap-2"
        >
          <span>{attributionText}</span>
          {allowRemoteImages && guide.url && (
            <a
              href={guide.url}
              target="_blank"
              rel="noopener noreferrer"
              className="font-bold text-app-primary-ink underline"
            >
              Voir sur iFixit
            </a>
          )}
        </div>
      )}

      {/* Modale Zoom photo HD */}
      <Modal
        isOpen={Boolean(zoomImgUrl)}
        onClose={() => setZoomImgUrl(null)}
        title="Image étape en pleine résolution"
        icon={ZoomIn}
        maxWidth="max-w-4xl"
      >
        {zoomImgUrl && (
          <div className="flex flex-col items-center gap-3">
            <img
              src={zoomImgUrl}
              alt="Vue agrandie"
              className="max-h-[70dvh] w-auto object-contain rounded-xl"
            />
            <Button variant="primary" size="md" onClick={() => setZoomImgUrl(null)}>
              Fermer
            </Button>
          </div>
        )}
      </Modal>

      {/* Modale commande plein écran lisible à 1 mètre */}
      <Modal
        isOpen={Boolean(zoomCommand)}
        onClose={() => setZoomCommand(null)}
        title={zoomCommand?.label || 'Commande à recopier'}
        icon={Terminal}
        maxWidth="max-w-3xl"
      >
        {zoomCommand && (
          <div className="space-y-4">
            <div className="rounded-xl bg-app-surface-subtle border-2 border-app-primary-soft-border p-5">
              <code className="block font-mono text-xl sm:text-2xl font-bold text-app-text whitespace-pre-wrap break-all leading-relaxed select-all">
                {zoomCommand.command}
              </code>
            </div>
            {zoomCommand.explanation && (
              <p className="text-sm text-app-text-muted">{zoomCommand.explanation}</p>
            )}
            <div className="flex justify-end gap-2">
              <Button
                variant="secondary"
                size="md"
                onClick={() => void handleCopyCommand(zoomCommand.id, zoomCommand.command)}
              >
                {copiedCmdId === zoomCommand.id ? (
                  <Check className="w-4 h-4" />
                ) : (
                  <Copy className="w-4 h-4" />
                )}
                {copiedCmdId === zoomCommand.id ? 'Copié' : 'Copier'}
              </Button>
              <Button variant="primary" size="md" onClick={() => setZoomCommand(null)}>
                Fermer
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
