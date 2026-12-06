import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  BookOpenCheck,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Compass,
  ListChecks,
  RotateCcw,
  ShieldAlert,
  Stethoscope,
  Wrench
} from 'lucide-react';
import Card from '../../shared/Card';
import Button from '../../shared/Button';
import Badge, { type BadgeTone } from '../../shared/Badge';
import type {
  DiagnosticSavedResult,
  DiagnosticTrailEntry,
  RepairTicket,
  TriageDetails
} from '../../../types';
import {
  DIAGNOSTIC_DECISION_TREES,
  getDiagnosticSuggestions,
  getRecommendedTreesForTicket,
  resolveInitialNodeForTree,
  type DiagnosticChoice,
  type DiagnosticDecisionNode,
  type DiagnosticDecisionTreeDef
} from '../../../utils/repairLexicon';
import { GUIDES_LOCAUX } from '../../../data/guidesLocaux';

interface DiagnosticDecisionTreeProps {
  ticket: RepairTicket;
  checkedIds: string[];
  onToggleCheck: (id: string) => void | Promise<void>;
  onSelectGuideKeyword?: (keyword: string) => void;
  onOpenGuide?: (guideId: string) => void;
  onOpenTool?: (tab: 'bios' | 'commands' | 'errors', query?: string) => void;
  onSaveDiagnosticState?: (patch: {
    diagnosticTrail?: DiagnosticTrailEntry[];
    diagnosticResult?: DiagnosticSavedResult | null;
  }) => void | Promise<void>;
  onSwitchToGuides?: () => void;
}

const TOOL_LABELS: Record<'bios' | 'commands' | 'errors', string> = {
  bios: 'Touches BIOS',
  commands: 'Commandes',
  errors: "Codes d'erreur"
};

const CHOICE_TONE_CLASSES: Record<'neutral' | 'success' | 'warning' | 'danger', string> = {
  neutral:
    'bg-app-surface-subtle hover:bg-app-primary-soft border-app-card-border hover:border-app-primary-soft-border text-app-text',
  success:
    'bg-success-soft hover:bg-app-card border-success-border text-app-text',
  warning:
    'bg-warning-soft hover:bg-app-card border-warning-border text-app-text',
  danger:
    'bg-danger-soft hover:bg-app-card border-danger-border text-app-text'
};

function buildSavedResult(
  treeId: string,
  leaf: Extract<DiagnosticDecisionNode, { type: 'leaf' }>
): DiagnosticSavedResult {
  const preset = leaf.reportPreset;
  return {
    treeId,
    leafId: leaf.id,
    cause: leaf.cause,
    statusSuggestion: preset?.status,
    actions: preset?.actions,
    followUpType: preset?.followUpType,
    followUpPart: preset?.followUpPart
  };
}

function resolveInitialPosition(
  ticket: RepairTicket,
  trees: DiagnosticDecisionTreeDef[],
  recommendedTreeId: string
): {
  treeId: string;
  nodeId: string;
  trail: DiagnosticTrailEntry[];
  skippedReason?: string;
} {
  const triage = ticket.extraData?.triage as TriageDetails | undefined;
  const savedTrail = Array.isArray(ticket.extraData?.diagnosticTrail)
    ? ticket.extraData!.diagnosticTrail!
    : [];
  const savedResult = ticket.extraData?.diagnosticResult as DiagnosticSavedResult | null | undefined;

  if (savedResult && savedResult.treeId && savedResult.leafId) {
    const targetTree =
      DIAGNOSTIC_DECISION_TREES.find((t) => t.id === savedResult.treeId) ||
      trees.find((t) => t.id === recommendedTreeId) ||
      trees[0];
    if (targetTree && targetTree.nodes[savedResult.leafId]) {
      return {
        treeId: targetTree.id,
        nodeId: savedResult.leafId,
        trail: savedTrail
      };
    }
  }

  if (savedTrail.length > 0) {
    const last = savedTrail[savedTrail.length - 1];
    const lastTree = DIAGNOSTIC_DECISION_TREES.find((t) => t.id === last.treeId);
    const lastNode = lastTree?.nodes[last.nodeId];
    if (lastTree && lastNode && lastNode.type === 'question') {
      const matchedChoice = lastNode.choices.find((c) => c.label === last.choiceLabel);
      if (matchedChoice?.jumpToTreeId) {
        const jumpTree = DIAGNOSTIC_DECISION_TREES.find((t) => t.id === matchedChoice.jumpToTreeId);
        if (jumpTree) {
          const jumpNode =
            matchedChoice.jumpNodeId || resolveInitialNodeForTree(jumpTree, ticket).nodeId;
          return {
            treeId: jumpTree.id,
            nodeId: jumpNode,
            trail: savedTrail
          };
        }
      } else if (matchedChoice?.nextNodeId && lastTree.nodes[matchedChoice.nextNodeId]) {
        return {
          treeId: lastTree.id,
          nodeId: matchedChoice.nextNodeId,
          trail: savedTrail
        };
      }
    }
  }

  const initialTree = trees.find((t) => t.id === recommendedTreeId) || trees[0];
  if (!initialTree) {
    return { treeId: '', nodeId: '', trail: [] };
  }
  const resolved = resolveInitialNodeForTree(initialTree, ticket);
  return {
    treeId: initialTree.id,
    nodeId: resolved.nodeId,
    trail: [],
    skippedReason: resolved.skippedReason
  };
}

/**
 * Arbre de diagnostic interactif multi-choix avec fil d'Ariane cliquable,
 * ponts inter-arbres, persistance sur le ticket et liens directs vers fiches et outils.
 */
export default function DiagnosticDecisionTree({
  ticket,
  checkedIds,
  onToggleCheck,
  onSelectGuideKeyword,
  onOpenGuide,
  onOpenTool,
  onSaveDiagnosticState,
  onSwitchToGuides
}: DiagnosticDecisionTreeProps) {
  const { trees, recommendedTreeId } = useMemo(() => getRecommendedTreesForTicket(ticket), [ticket]);
  const suggestions = useMemo(() => getDiagnosticSuggestions(ticket), [ticket]);
  const triage = ticket.extraData?.triage as TriageDetails | undefined;

  const [selectedTreeId, setSelectedTreeId] = useState<string>(() =>
    resolveInitialPosition(ticket, trees, recommendedTreeId).treeId
  );
  const [currentNodeId, setCurrentNodeId] = useState<string>(() =>
    resolveInitialPosition(ticket, trees, recommendedTreeId).nodeId
  );
  const [trail, setTrail] = useState<DiagnosticTrailEntry[]>(() =>
    resolveInitialPosition(ticket, trees, recommendedTreeId).trail
  );
  const [skippedReason, setSkippedReason] = useState<string | undefined>(() =>
    resolveInitialPosition(ticket, trees, recommendedTreeId).skippedReason
  );
  const [showAllTrees, setShowAllTrees] = useState(false);
  const [showExtraChecks, setShowExtraChecks] = useState(false);

  const guideTitleById = useMemo(() => {
    const map = new Map<string, string>();
    for (const g of GUIDES_LOCAUX) map.set(g.id, g.title);
    return map;
  }, []);

  // Synchroniser uniquement lorsque l'on change d'appareil (changement d'ID de ticket)
  useEffect(() => {
    const pos = resolveInitialPosition(ticket, trees, recommendedTreeId);
    setSelectedTreeId(pos.treeId);
    setCurrentNodeId(pos.nodeId);
    setTrail(pos.trail);
    setSkippedReason(pos.skippedReason);
    setShowAllTrees(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ticket.id]);

  const activeTree: DiagnosticDecisionTreeDef | undefined = useMemo(
    () =>
      DIAGNOSTIC_DECISION_TREES.find((t) => t.id === selectedTreeId) ||
      trees.find((t) => t.id === selectedTreeId) ||
      trees[0],
    [selectedTreeId, trees]
  );

  const currentNode = activeTree?.nodes[currentNodeId];

  const handleSelectTree = (treeId: string) => {
    const nextTree =
      DIAGNOSTIC_DECISION_TREES.find((t) => t.id === treeId) ||
      trees.find((t) => t.id === treeId);
    if (!nextTree) return;
    const resolved = resolveInitialNodeForTree(nextTree, ticket);
    setSelectedTreeId(nextTree.id);
    setCurrentNodeId(resolved.nodeId);
    setTrail([]);
    setSkippedReason(resolved.skippedReason);
    setShowAllTrees(false);
    void onSaveDiagnosticState?.({ diagnosticTrail: [], diagnosticResult: null });
  };

  const handleChoose = (choice: DiagnosticChoice) => {
    if (!activeTree || !currentNode || currentNode.type !== 'question') return;

    const entry: DiagnosticTrailEntry = {
      treeId: activeTree.id,
      nodeId: currentNode.id,
      prompt: currentNode.prompt,
      choiceLabel: choice.label,
      timestamp: Date.now()
    };
    const nextTrail = [...trail, entry];

    if (choice.jumpToTreeId) {
      const targetTree = DIAGNOSTIC_DECISION_TREES.find((t) => t.id === choice.jumpToTreeId);
      if (targetTree) {
        const targetNodeId =
          choice.jumpNodeId || resolveInitialNodeForTree(targetTree, ticket).nodeId;
        const targetNode = targetTree.nodes[targetNodeId];
        setSelectedTreeId(targetTree.id);
        setCurrentNodeId(targetNodeId);
        setTrail(nextTrail);
        setSkippedReason(undefined);
        const result =
          targetNode?.type === 'leaf' ? buildSavedResult(targetTree.id, targetNode) : null;
        void onSaveDiagnosticState?.({ diagnosticTrail: nextTrail, diagnosticResult: result });
        return;
      }
    }

    if (choice.nextNodeId && activeTree.nodes[choice.nextNodeId]) {
      const nextNode = activeTree.nodes[choice.nextNodeId];
      setCurrentNodeId(choice.nextNodeId);
      setTrail(nextTrail);
      const result = nextNode.type === 'leaf' ? buildSavedResult(activeTree.id, nextNode) : null;
      void onSaveDiagnosticState?.({ diagnosticTrail: nextTrail, diagnosticResult: result });
    }
  };

  const handleRewindTo = (index: number) => {
    const target = trail[index];
    if (!target) return;
    const nextTrail = trail.slice(0, index);
    setSelectedTreeId(target.treeId);
    setCurrentNodeId(target.nodeId);
    setTrail(nextTrail);
    void onSaveDiagnosticState?.({ diagnosticTrail: nextTrail, diagnosticResult: null });
  };

  const handleStepBack = () => {
    if (trail.length === 0) return;
    handleRewindTo(trail.length - 1);
  };

  const handleRestart = () => {
    if (!activeTree) return;
    const resolved = resolveInitialNodeForTree(activeTree, ticket);
    setCurrentNodeId(resolved.nodeId);
    setTrail([]);
    setSkippedReason(resolved.skippedReason);
    void onSaveDiagnosticState?.({ diagnosticTrail: [], diagnosticResult: null });
  };

  const handleBridgeToTree = (bridgeTreeId: string) => {
    const targetTree = DIAGNOSTIC_DECISION_TREES.find((t) => t.id === bridgeTreeId);
    if (!targetTree) return;
    const resolved = resolveInitialNodeForTree(targetTree, ticket);
    setSelectedTreeId(targetTree.id);
    setCurrentNodeId(resolved.nodeId);
    setSkippedReason(resolved.skippedReason);
    void onSaveDiagnosticState?.({ diagnosticTrail: trail, diagnosticResult: null });
  };

  const quickChecks = suggestions.quickChecks || [];
  const checkedCount = quickChecks.filter((s) => checkedIds.includes(s.id)).length;

  return (
    <div role="region" aria-label="Diagnostic guidé interactif" className="space-y-3">
      {/* En-tête compact de piste + sélecteur d'autre piste */}
      <Card variant="subtle" padding="sm" className="space-y-2.5">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-app-primary-soft border border-app-primary-soft-border text-app-primary-ink flex items-center justify-center shrink-0">
              {activeTree?.mode === 'checklist' ? (
                <ListChecks className="w-4 h-4" />
              ) : (
                <Stethoscope className="w-4 h-4" />
              )}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span data-testid="piste-active-badge" className="text-sm font-bold text-app-text">
                  {activeTree ? activeTree.title : 'Diagnostic guidé'}
                </span>
                {activeTree?.id === recommendedTreeId && (
                  <Badge tone="primary">Piste recommandée</Badge>
                )}
              </div>
              <p className="text-xs text-app-text-muted">
                {activeTree?.mode === 'checklist'
                  ? 'Liste ordonnée pour cette catégorie'
                  : 'Choisis ce que tu observes pour isoler la cause'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            {trail.length > 0 && (
              <Button variant="subtle" size="sm" onClick={handleStepBack} aria-label="Revenir d'une étape">
                <ArrowLeft className="w-3.5 h-3.5" />
                Retour
              </Button>
            )}
            <Button
              variant="subtle"
              size="sm"
              onClick={() => setShowAllTrees((v) => !v)}
              aria-expanded={showAllTrees}
            >
              <Compass className="w-3.5 h-3.5" />
              Autre piste
              <ChevronDown
                className={`w-3.5 h-3.5 transition-transform duration-150 ${
                  showAllTrees ? 'rotate-180' : ''
                }`}
              />
            </Button>
          </div>
        </div>

        {showAllTrees && (
          <div
            role="group"
            aria-label="Pistes de panne"
            className="pt-2 border-t border-app-card-border flex flex-wrap gap-1.5"
          >
            {trees.map((t) => {
              const selected = t.id === activeTree?.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => handleSelectTree(t.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors min-h-[36px] ${
                    selected
                      ? 'bg-primary text-secondary border-primary'
                      : 'bg-app-card text-app-text border-app-card-border hover:bg-app-surface-subtle'
                  }`}
                >
                  {t.title}
                </button>
              );
            })}
          </div>
        )}

        {skippedReason && trail.length === 0 && (
          <div className="rounded-lg bg-info-soft border border-info-border px-3 py-1.5 text-xs text-info font-medium flex items-center gap-2">
            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
            <span>Déjà vérifié au pré-triage : {skippedReason}</span>
          </div>
        )}

        {/* Fil d'Ariane cliquable du parcours */}
        {trail.length > 0 && (
          <div
            className="pt-2 border-t border-app-card-border flex flex-wrap items-center gap-1.5"
            aria-label="Fil du diagnostic"
          >
            {trail.map((step, idx) => (
              <React.Fragment key={`${step.treeId}-${step.nodeId}-${idx}`}>
                <button
                  type="button"
                  onClick={() => handleRewindTo(idx)}
                  title={`Revenir à : ${step.prompt}`}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-app-card border border-app-card-border hover:border-app-primary-soft-border text-xs font-medium text-app-text transition-colors"
                >
                  <span className="font-bold text-app-primary-ink">{idx + 1}.</span>
                  <span className="truncate max-w-[180px]">{step.choiceLabel}</span>
                </button>
                {idx < trail.length - 1 && (
                  <ChevronRight className="w-3.5 h-3.5 text-app-text-muted shrink-0" />
                )}
              </React.Fragment>
            ))}
          </div>
        )}
      </Card>

      {/* Carte active : Mode checklist OU Question multi-choix OU Feuille de conclusion */}
      {activeTree?.mode === 'checklist' && activeTree.checklistSteps ? (
        <Card padding="md" className="space-y-3">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <span className="text-xs font-bold text-app-primary-ink">
              Étapes guidées · {activeTree.title}
            </span>
            <Badge tone="neutral">
              {activeTree.checklistSteps.filter((s) => checkedIds.includes(s.id)).length}/
              {activeTree.checklistSteps.length} faites
            </Badge>
          </div>
          {activeTree.checklistSafetyBanner && (
            <div className="rounded-xl bg-warning-soft border border-warning-border px-3 py-2 text-xs text-warning font-semibold flex items-start gap-2">
              <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{activeTree.checklistSafetyBanner}</span>
            </div>
          )}

          <div className="space-y-2">
            {activeTree.checklistSteps.map((step, idx) => {
              const checked = checkedIds.includes(step.id);
              return (
                <div
                  key={step.id}
                  className={`rounded-xl border transition-colors p-3 ${
                    checked
                      ? 'bg-success-soft border-success-border'
                      : 'bg-app-surface-subtle border-app-card-border'
                  }`}
                >
                  <button
                    type="button"
                    aria-pressed={checked}
                    onClick={() => void onToggleCheck(step.id)}
                    className="w-full text-left flex items-start gap-3"
                  >
                    <span
                      className={`w-6 h-6 rounded-lg border flex items-center justify-center shrink-0 mt-0.5 ${
                        checked
                          ? 'bg-success text-white border-success'
                          : 'bg-app-card text-app-text-muted border-app-card-border'
                      }`}
                    >
                      {checked ? <Check className="w-3.5 h-3.5" /> : <span className="text-xs font-bold">{idx + 1}</span>}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className={`text-sm font-bold ${checked ? 'line-through text-app-text-muted' : 'text-app-text'}`}>
                        {step.title}
                      </p>
                      <p className="text-xs text-app-text-muted mt-0.5">{step.detail}</p>
                      {step.safetyWarning && (
                        <p className="text-xs text-warning font-semibold mt-1 flex items-center gap-1">
                          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                          <span>{step.safetyWarning}</span>
                        </p>
                      )}
                    </div>
                  </button>

                  {step.recommendedGuideId && onOpenGuide && (
                    <div className="mt-2 pl-9">
                      <Button
                        variant="subtle"
                        size="sm"
                        className="rounded-lg"
                        onClick={() => onOpenGuide(step.recommendedGuideId!)}
                      >
                        <BookOpenCheck className="w-3.5 h-3.5" />
                        Ouvrir la fiche : {guideTitleById.get(step.recommendedGuideId) || 'Guide associé'}
                      </Button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-1">
            {(activeTree.checklistGuideIds || []).map((gId) => (
              <Button
                key={gId}
                variant="secondary"
                size="sm"
                onClick={() => onOpenGuide?.(gId)}
              >
                <BookOpenCheck className="w-3.5 h-3.5" />
                {guideTitleById.get(gId) || 'Ouvrir la fiche'}
              </Button>
            ))}
            {(!activeTree.checklistGuideIds || activeTree.checklistGuideIds.length === 0) &&
              activeTree.checklistGuideKeyword &&
              (onSelectGuideKeyword || onSwitchToGuides) && (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    onSelectGuideKeyword?.(activeTree.checklistGuideKeyword!);
                    onSwitchToGuides?.();
                  }}
                >
                  <BookOpenCheck className="w-3.5 h-3.5" />
                  Chercher les fiches liées
                </Button>
              )}
          </div>
        </Card>
      ) : currentNode?.type === 'question' ? (
        <Card padding="md" className="space-y-4">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <Badge tone="primary">Question {trail.length + 1}</Badge>
              {trail.length > 0 && (
                <button
                  type="button"
                  onClick={handleRestart}
                  className="text-xs font-semibold text-app-text-muted hover:text-app-text inline-flex items-center gap-1"
                >
                  <RotateCcw className="w-3 h-3" />
                  Recommencer
                </button>
              )}
            </div>
            <h3 className="text-base sm:text-lg font-extrabold text-app-text leading-snug">
              {currentNode.prompt}
            </h3>
            <p className="text-xs sm:text-sm text-app-text-muted leading-relaxed">
              {currentNode.falcTip}
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {currentNode.choices.map((choice) => {
              const tone = choice.tone || 'neutral';
              const isUnknown = choice.id === 'unknown' || choice.label.toLowerCase().includes('ne sais pas');
              return (
                <button
                  key={choice.id}
                  type="button"
                  onClick={() => handleChoose(choice)}
                  className={`text-left rounded-xl border p-3.5 min-h-[52px] transition-colors flex items-center justify-between gap-3 ${
                    isUnknown
                      ? 'bg-app-card hover:bg-app-surface-subtle border-dashed border-app-card-border text-app-text-muted sm:col-span-2'
                      : CHOICE_TONE_CLASSES[tone]
                  }`}
                >
                  <div className="min-w-0">
                    <div className="text-sm font-bold leading-snug">{choice.label}</div>
                    {choice.hint && (
                      <div className="text-xs text-app-text-muted mt-0.5 leading-snug">
                        {choice.hint}
                      </div>
                    )}
                  </div>
                  <ArrowRight className="w-4 h-4 shrink-0 text-app-text-muted" />
                </button>
              );
            })}
          </div>
        </Card>
      ) : currentNode?.type === 'leaf' ? (
        <Card variant="highlight" padding="md" className="space-y-3.5">
          <div className="flex items-start justify-between gap-2 flex-wrap">
            <div className="space-y-1 min-w-0">
              <Badge tone="success">Piste identifiée</Badge>
              <h3 className="text-base sm:text-lg font-extrabold text-app-text leading-snug">
                {currentNode.cause}
              </h3>
            </div>
            <Button variant="subtle" size="sm" onClick={handleRestart}>
              <RotateCcw className="w-3.5 h-3.5" />
              Recommencer
            </Button>
          </div>

          <div className="rounded-xl bg-app-card border border-app-card-border p-3.5 space-y-2">
            <p className="text-xs font-bold text-app-primary-ink">Action recommandée</p>
            <p className="text-sm text-app-text leading-relaxed">{currentNode.action}</p>
          </div>

          {currentNode.safetyWarning && (
            <div className="rounded-xl bg-warning-soft border border-warning-border px-3.5 py-2.5 text-xs text-warning font-semibold flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{currentNode.safetyWarning}</span>
            </div>
          )}

          {/* Liens directs actionnables : fiches, boîte à outils, validation, pont vers autre arbre */}
          <div className="flex flex-wrap items-center gap-2 pt-1">
            {currentNode.quickCheckId && (
              <Button
                variant={checkedIds.includes(currentNode.quickCheckId) ? 'secondary' : 'primary'}
                size="sm"
                aria-pressed={checkedIds.includes(currentNode.quickCheckId)}
                onClick={() => void onToggleCheck(currentNode.quickCheckId!)}
              >
                <Check className="w-3.5 h-3.5" />
                {checkedIds.includes(currentNode.quickCheckId)
                  ? 'Point validé'
                  : 'Marquer ce point vérifié'}
              </Button>
            )}

            {currentNode.recommendedGuideIds?.map((guideId) => (
              <Button
                key={guideId}
                variant="secondary"
                size="sm"
                onClick={() => onOpenGuide?.(guideId)}
              >
                <BookOpenCheck className="w-3.5 h-3.5" />
                Ouvrir la fiche : {guideTitleById.get(guideId) || guideId}
              </Button>
            ))}

            {(!currentNode.recommendedGuideIds || currentNode.recommendedGuideIds.length === 0) &&
              currentNode.guideKeyword &&
              (onSelectGuideKeyword || onSwitchToGuides) && (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    onSelectGuideKeyword?.(currentNode.guideKeyword!);
                    onSwitchToGuides?.();
                  }}
                >
                  <BookOpenCheck className="w-3.5 h-3.5" />
                  Chercher dans l’encyclopédie
                </Button>
              )}

            {currentNode.recommendedTool && onOpenTool && (
              <Button
                variant="subtle"
                size="sm"
                onClick={() =>
                  onOpenTool(currentNode.recommendedTool!.tab, currentNode.recommendedTool!.query)
                }
              >
                <Wrench className="w-3.5 h-3.5" />
                Outil : {TOOL_LABELS[currentNode.recommendedTool.tab]}
              </Button>
            )}

            {currentNode.nextTreeBridge && (
              <Button
                variant="subtle"
                size="sm"
                onClick={() => handleBridgeToTree(currentNode.nextTreeBridge!.treeId)}
              >
                <ArrowRight className="w-3.5 h-3.5" />
                {currentNode.nextTreeBridge.label}
              </Button>
            )}
          </div>
        </Card>
      ) : null}

      {/* Tiroir repliable : vérifications complémentaires générales */}
      {quickChecks.length > 0 && (
        <Card variant="subtle" padding="none" className="overflow-hidden">
          <button
            type="button"
            onClick={() => setShowExtraChecks((v) => !v)}
            aria-expanded={showExtraChecks}
            className="w-full px-3.5 py-2.5 flex items-center justify-between text-xs font-semibold text-app-text-muted hover:text-app-text hover:bg-app-card transition-colors"
          >
            <span className="inline-flex items-center gap-2">
              <ListChecks className="w-3.5 h-3.5" />
              Points de contrôle complémentaires ({checkedCount}/{quickChecks.length})
            </span>
            <ChevronDown
              className={`w-4 h-4 transition-transform duration-150 ${
                showExtraChecks ? 'rotate-180' : ''
              }`}
            />
          </button>

          {showExtraChecks && (
            <div className="p-3 pt-0 space-y-1.5 border-t border-app-card-border">
              {quickChecks.map((item) => {
                const checked = checkedIds.includes(item.id);
                const categoryTone: BadgeTone =
                  item.category === 'securite'
                    ? 'danger'
                    : item.category === 'materiel'
                      ? 'info'
                      : 'neutral';
                const categoryLabel =
                  item.category === 'securite'
                    ? 'Sécurité'
                    : item.category === 'materiel'
                      ? 'Matériel'
                      : 'Logiciel';
                return (
                  <button
                    key={item.id}
                    type="button"
                    aria-pressed={checked}
                    onClick={() => void onToggleCheck(item.id)}
                    className={`w-full text-left px-3 py-2 rounded-lg border flex items-start gap-2.5 transition-colors ${
                      checked
                        ? 'bg-success-soft border-success-border'
                        : 'bg-app-card border-app-card-border hover:bg-app-surface-subtle'
                    }`}
                  >
                    <span
                      className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 mt-0.5 ${
                        checked
                          ? 'bg-success text-white border-success'
                          : 'border-app-card-border bg-app-surface-subtle'
                      }`}
                    >
                      {checked && <Check className="w-3 h-3" />}
                    </span>
                    <div className="min-w-0 flex-1 flex items-center justify-between gap-2 flex-wrap">
                      <span className={`text-xs font-bold ${checked ? 'line-through text-app-text-muted' : 'text-app-text'}`}>
                        {item.label}
                      </span>
                      <Badge tone={categoryTone} className="rounded-sm">{categoryLabel}</Badge>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </Card>
      )}
    </div>
  );
}
