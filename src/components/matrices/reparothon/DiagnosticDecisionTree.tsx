import React, { useEffect, useMemo, useState } from 'react';
import {
  Stethoscope,
  CheckCircle,
  XCircle,
  RotateCcw,
  ArrowLeft,
  BookOpenCheck,
  ChevronDown,
  AlertTriangle,
  Check,
  ListChecks,
  Compass
} from 'lucide-react';
import type { RepairTicket, TriageDetails } from '../../../types';
import {
  getDiagnosticSuggestions,
  getRecommendedTreesForTicket,
  resolveInitialNodeForTree,
  type DiagnosticDecisionTreeDef
} from '../../../utils/repairLexicon';

interface DiagnosticDecisionTreeProps {
  ticket: RepairTicket;
  checkedIds: string[];
  onToggleCheck: (id: string) => void | Promise<void>;
  onSelectGuideKeyword?: (keyword: string) => void;
  onSwitchToGuides?: () => void;
}

// Diagnostic interactif Oui / Non ou checklist guidée selon la piste et la catégorie d'appareil
export default function DiagnosticDecisionTree({
  ticket,
  checkedIds,
  onToggleCheck,
  onSelectGuideKeyword,
  onSwitchToGuides
}: DiagnosticDecisionTreeProps) {
  const { trees, recommendedTreeId } = useMemo(() => getRecommendedTreesForTicket(ticket), [ticket]);
  const suggestions = useMemo(() => getDiagnosticSuggestions(ticket), [ticket]);
  const triage = ticket.extraData?.triage as TriageDetails | undefined;

  const [selectedTreeId, setSelectedTreeId] = useState<string>(recommendedTreeId);
  const [history, setHistory] = useState<string[]>([]);
  const [currentNodeId, setCurrentNodeId] = useState<string>('');
  const [skippedReason, setSkippedReason] = useState<string | undefined>(undefined);
  const [freeMode, setFreeMode] = useState<boolean>(false);
  const [showAllTrees, setShowAllTrees] = useState<boolean>(false);
  const [showExtraChecks, setShowExtraChecks] = useState(false);

  const activeTree: DiagnosticDecisionTreeDef = useMemo(
    () => trees.find((t) => t.id === selectedTreeId) || trees[0],
    [trees, selectedTreeId]
  );

  // Réinitialise l'arbre uniquement quand l'identifiant du ticket actif change
  useEffect(() => {
    setSelectedTreeId(recommendedTreeId);
    const first = trees.find((t) => t.id === recommendedTreeId) || trees[0];
    const resolved = resolveInitialNodeForTree(first, ticket);
    setCurrentNodeId(resolved.nodeId);
    setSkippedReason(resolved.skippedReason);
    setHistory([]);
    setFreeMode(false);
    setShowAllTrees(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ticket.id]);

  const switchTree = (treeId: string) => {
    const found = trees.find((t) => t.id === treeId);
    if (!found) return;
    const resolved = resolveInitialNodeForTree(found, ticket);
    setSelectedTreeId(treeId);
    setCurrentNodeId(resolved.nodeId);
    setSkippedReason(resolved.skippedReason);
    setHistory([]);
    setFreeMode(false);
    setShowAllTrees(false);
  };

  const node = activeTree.nodes[currentNodeId] || activeTree.nodes[activeTree.startNodeId];

  const handleAnswer = (answer: 'yes' | 'no') => {
    if (!node || node.type !== 'question') return;
    const nextId = answer === 'yes' ? node.yesNextId : node.noNextId;
    setHistory((prev) => [...prev, node.id]);
    setCurrentNodeId(nextId);
  };

  const handleStepBack = () => {
    setHistory((prev) => {
      if (prev.length === 0) return prev;
      const copy = [...prev];
      const previousId = copy.pop()!;
      setCurrentNodeId(previousId);
      return copy;
    });
  };

  const handleRestartFromBeginning = () => {
    setHistory([]);
    setSkippedReason(undefined);
    setCurrentNodeId(activeTree.startNodeId);
  };

  const handleEnterFreeMode = () => {
    setFreeMode(true);
    onSwitchToGuides?.();
  };

  const extraItems = useMemo(
    () => [
      ...suggestions.questions.map((q) => ({ id: q.id, label: q.label, tip: q.tip })),
      ...suggestions.quickChecks.map((c) => ({
        id: c.id,
        label: c.label,
        tip: c.category === 'securite' ? 'Sécurité' : c.category === 'materiel' ? 'Matériel' : 'Logiciel'
      }))
    ],
    [suggestions]
  );
  const extraDoneCount = extraItems.filter((item) => checkedIds.includes(item.id)).length;

  const checklistSteps = activeTree.checklistSteps || [];
  const checklistDoneCount = checklistSteps.filter((step) => checkedIds.includes(step.id)).length;

  return (
    <section
      aria-label="Diagnostic guidé interactif"
      className="bg-app-card border border-app-card-border p-4 sm:p-5 rounded-3xl shadow-lg space-y-4"
    >
      {/* Choix de la piste de panne (piste recommandée en premier) */}
      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="text-sm sm:text-base font-display font-bold uppercase text-app-text flex items-center gap-2">
            <Stethoscope size={17} className="text-app-primary-ink shrink-0" aria-hidden="true" />
            <span>Diagnostic pas à pas</span>
          </h4>

          <div className="flex flex-wrap items-center gap-1.5">
            {!freeMode && (
              <button
                type="button"
                onClick={handleEnterFreeMode}
                className="min-h-9 px-3 py-1 rounded-xl bg-app-input border border-app-card-border text-micro font-display font-bold uppercase text-app-primary-ink hover:border-primary/60 cursor-pointer inline-flex items-center gap-1"
              >
                <Compass size={13} aria-hidden="true" />
                <span>Passer au diagnostic libre / Guides</span>
              </button>
            )}

            {activeTree.mode === 'tree' && (history.length > 0 || skippedReason) && !freeMode && (
              <button
                type="button"
                onClick={handleRestartFromBeginning}
                className="min-h-9 px-3 py-1 rounded-xl bg-app-input border border-app-card-border text-micro font-display font-bold uppercase text-app-text-muted hover:text-app-text cursor-pointer inline-flex items-center gap-1"
              >
                <RotateCcw size={12} aria-hidden="true" />
                <span>Recommencer</span>
              </button>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <span
              data-testid="piste-active-badge"
              className="min-h-9 px-3 py-1 rounded-xl bg-primary text-secondary text-xs font-display font-black uppercase inline-flex items-center gap-1.5"
            >
              {activeTree.mode === 'checklist' && (
                <ListChecks size={13} className="shrink-0" aria-hidden="true" />
              )}
              <span>{activeTree.title}</span>
              {activeTree.id === recommendedTreeId && (
                <span className="px-1.5 py-0.5 rounded-full bg-secondary/20 text-secondary text-micro font-black">
                  Conseillé
                </span>
              )}
            </span>

            {trees.length > 1 && (
              <button
                type="button"
                aria-expanded={showAllTrees}
                onClick={() => setShowAllTrees((prev) => !prev)}
                className="min-h-9 px-3 py-1 rounded-xl bg-app-input border border-app-card-border text-xs font-display font-bold uppercase text-app-text-muted hover:text-app-primary-ink hover:border-primary/50 cursor-pointer inline-flex items-center gap-1"
              >
                <span>{showAllTrees ? 'Masquer les pistes' : 'Autre piste'}</span>
                <ChevronDown
                  size={13}
                  className={`transition-transform ${showAllTrees ? 'rotate-180' : ''}`}
                  aria-hidden="true"
                />
              </button>
            )}
          </div>
        </div>

        {showAllTrees && (
          <div className="flex flex-wrap gap-1.5 pt-1" role="group" aria-label="Pistes de panne">
            {trees.map((tree) => {
              const active = tree.id === activeTree.id;
              const recommended = tree.id === recommendedTreeId;
              return (
                <button
                  key={tree.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => switchTree(tree.id)}
                  className={`min-h-10 px-3 py-1.5 rounded-xl border text-xs font-display font-bold uppercase cursor-pointer inline-flex items-center gap-1.5 transition ${
                    active
                      ? 'bg-primary text-secondary border-primary font-black shadow-sm'
                      : 'bg-app-input text-app-text border-app-card-border hover:border-primary/50'
                  }`}
                >
                  {tree.mode === 'checklist' && (
                    <ListChecks size={13} className="shrink-0" aria-hidden="true" />
                  )}
                  <span>{tree.title}</span>
                  {recommended && (
                    <span
                      className={`px-1.5 py-0.5 rounded-full text-micro font-black ${
                        active ? 'bg-secondary/20 text-secondary' : 'bg-app-primary-soft text-app-primary-ink'
                      }`}
                    >
                      Conseillé
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {triage?.liquidOrDrop && (
        <div
          role="note"
          className="p-3 rounded-xl bg-danger/10 border border-danger/40 flex items-start gap-2 text-xs font-semibold text-danger"
        >
          <AlertTriangle size={16} className="shrink-0 mt-0.5" aria-hidden="true" />
          <span>
            Attention : chute ou liquide signalé à l&apos;accueil — inspecter toute trace d&apos;oxydation avant de remettre sous tension.
          </span>
        </div>
      )}

      {freeMode ? (
        <div className="p-4 sm:p-5 rounded-2xl bg-app-input border-2 border-app-primary-soft-border space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <span className="text-micro font-black uppercase tracking-wider text-app-primary-ink block">
                Diagnostic libre actif
              </span>
              <p className="text-sm font-semibold text-app-text mt-0.5">
                Utilisez directement les guides locaux et articles iFixit ci-contre ou les points de contrôle ci-dessous.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setFreeMode(false)}
              className="min-h-10 px-3.5 py-2 rounded-xl bg-primary text-secondary font-display font-bold uppercase text-xs cursor-pointer inline-flex items-center gap-1.5"
            >
              <Stethoscope size={14} aria-hidden="true" />
              <span>Rouvrir le diagnostic guidé</span>
            </button>
          </div>
        </div>
      ) : activeTree.mode === 'checklist' ? (
        <div className="p-4 sm:p-5 rounded-2xl bg-app-input border-2 border-primary/40 space-y-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <span className="text-micro font-bold uppercase tracking-wider text-app-primary-ink block">
                Étapes guidées · {activeTree.title}
              </span>
              <p className="text-xs text-app-text-muted mt-0.5">
                Cochez chaque étape effectuée avec le participant.
              </p>
            </div>
            <span className="px-2.5 py-1 rounded-full bg-app-primary-soft text-app-primary-ink text-micro font-mono font-black">
              {checklistDoneCount}/{checklistSteps.length} faites
            </span>
          </div>

          {activeTree.checklistSafetyBanner && (
            <div className="p-3 rounded-xl bg-warning/15 border border-warning/40 flex items-start gap-2 text-xs font-semibold text-warning">
              <AlertTriangle size={16} className="shrink-0 mt-0.5" aria-hidden="true" />
              <span>{activeTree.checklistSafetyBanner}</span>
            </div>
          )}

          <div className="space-y-2" role="group" aria-label={`Étapes guidées ${activeTree.title}`}>
            {checklistSteps.map((step) => {
              const checked = checkedIds.includes(step.id);
              return (
                <button
                  key={step.id}
                  type="button"
                  aria-pressed={checked}
                  onClick={() => void onToggleCheck(step.id)}
                  className={`w-full min-h-14 p-3 rounded-xl border-2 text-left cursor-pointer flex items-start justify-between gap-3 transition ${
                    checked
                      ? 'bg-primary text-secondary border-primary'
                      : 'bg-app-card text-app-text border-app-card-border hover:border-primary/60'
                  }`}
                >
                  <div className="min-w-0 space-y-0.5">
                    <span className="text-xs sm:text-sm font-display font-bold block leading-snug">
                      {step.title}
                    </span>
                    <span className={`text-xs block ${checked ? 'text-secondary/90' : 'text-app-text-muted'}`}>
                      {step.detail}
                    </span>
                    {step.safetyWarning && (
                      <span className={`text-micro font-bold block mt-1 ${checked ? 'text-secondary' : 'text-warning'}`}>
                        Sécurité : {step.safetyWarning}
                      </span>
                    )}
                  </div>
                  <span
                    className={`w-6 h-6 rounded-lg border flex items-center justify-center shrink-0 mt-0.5 ${
                      checked ? 'bg-secondary text-app-primary-ink border-secondary' : 'border-app-card-border'
                    }`}
                  >
                    {checked && <Check size={14} aria-hidden="true" />}
                  </span>
                </button>
              );
            })}
          </div>

          {activeTree.checklistGuideKeyword && onSelectGuideKeyword && (
            <button
              type="button"
              onClick={() => onSelectGuideKeyword(activeTree.checklistGuideKeyword!)}
              className="min-h-11 px-4 py-2 rounded-xl bg-app-card border border-primary/50 text-app-primary-ink font-display font-bold uppercase text-xs cursor-pointer inline-flex items-center gap-2 hover:bg-app-primary-soft"
            >
              <BookOpenCheck size={15} aria-hidden="true" />
              <span>Cibler les guides ({activeTree.checklistGuideKeyword})</span>
            </button>
          )}
        </div>
      ) : (
        <>
          {skippedReason && history.length === 0 && (
            <div className="px-3 py-2 rounded-xl bg-app-primary-soft border border-app-primary-soft-border flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="text-app-primary-ink font-semibold">
                Pré-rempli depuis l&apos;accueil : {skippedReason}
              </span>
              <button
                type="button"
                onClick={handleRestartFromBeginning}
                className="text-micro font-display font-bold uppercase text-app-text underline cursor-pointer"
              >
                Tout reprendre
              </button>
            </div>
          )}

          {node && node.type === 'question' ? (
            <div className="p-4 sm:p-5 rounded-2xl bg-app-input border-2 border-primary/40 space-y-4">
              <div className="space-y-1.5">
                <span className="text-micro font-bold uppercase tracking-wider text-app-primary-ink block" aria-live="polite">
                  Question {history.length + 1} · {activeTree.title}
                </span>
                <p className="text-base sm:text-lg font-display font-bold text-app-text leading-snug">
                  {node.prompt}
                </p>
                <p className="text-xs sm:text-sm text-app-text-muted">{node.falcTip}</p>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => handleAnswer('yes')}
                  className="min-h-14 px-4 py-3 rounded-2xl bg-success/15 border-2 border-success/60 hover:bg-success/25 text-success font-display font-black uppercase text-base cursor-pointer inline-flex items-center justify-center gap-2 transition active:scale-95"
                >
                  <CheckCircle size={20} aria-hidden="true" />
                  <span>Oui</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleAnswer('no')}
                  className="min-h-14 px-4 py-3 rounded-2xl bg-danger/15 border-2 border-danger/60 hover:bg-danger/25 text-danger font-display font-black uppercase text-base cursor-pointer inline-flex items-center justify-center gap-2 transition active:scale-95"
                >
                  <XCircle size={20} aria-hidden="true" />
                  <span>Non</span>
                </button>
              </div>

              {history.length > 0 && (
                <button
                  type="button"
                  onClick={handleStepBack}
                  className="min-h-10 px-3 py-1.5 rounded-xl bg-app-card border border-app-card-border text-xs font-display font-bold uppercase text-app-text-muted hover:text-app-text cursor-pointer inline-flex items-center gap-1.5"
                >
                  <ArrowLeft size={14} aria-hidden="true" />
                  <span>Question précédente</span>
                </button>
              )}
            </div>
          ) : (
            node &&
            node.type === 'leaf' && (
              <div
                className="p-4 sm:p-5 rounded-2xl bg-app-primary-soft border-2 border-primary space-y-3.5"
                aria-live="polite"
              >
                <div className="space-y-1">
                  <span className="text-micro font-black uppercase tracking-wider text-app-primary-ink block">
                    Piste identifiée
                  </span>
                  <h5 className="text-base sm:text-lg font-display font-bold text-app-text">
                    {node.cause}
                  </h5>
                  <p className="text-xs sm:text-sm text-app-text">{node.action}</p>
                </div>

                <div className="p-3 rounded-xl bg-warning/15 border border-warning/40 flex items-start gap-2 text-xs font-semibold text-warning">
                  <AlertTriangle size={16} className="shrink-0 mt-0.5" aria-hidden="true" />
                  <span>Sécurité : {node.safetyWarning}</span>
                </div>

                <div className="flex flex-wrap gap-2 pt-1">
                  {(() => {
                    const checkKey = node.quickCheckId || node.id;
                    const isChecked = checkedIds.includes(checkKey);
                    return (
                      <button
                        type="button"
                        aria-pressed={isChecked}
                        onClick={() => void onToggleCheck(checkKey)}
                        className={`min-h-12 px-4 py-2 rounded-xl border-2 font-display font-bold uppercase text-xs cursor-pointer inline-flex items-center gap-2 transition ${
                          isChecked
                            ? 'bg-primary text-secondary border-primary font-black'
                            : 'bg-app-card text-app-text border-app-card-border hover:border-primary'
                        }`}
                      >
                        <Check size={15} aria-hidden="true" />
                        <span>{isChecked ? 'Vérification faite' : 'Marquer cette action faite'}</span>
                      </button>
                    );
                  })()}

                  {node.guideKeyword && onSelectGuideKeyword && (
                    <button
                      type="button"
                      onClick={() => onSelectGuideKeyword(node.guideKeyword!)}
                      className="min-h-12 px-4 py-2 rounded-xl bg-app-card border border-primary/50 text-app-primary-ink font-display font-bold uppercase text-xs cursor-pointer inline-flex items-center gap-2 hover:bg-app-primary-soft"
                    >
                      <BookOpenCheck size={15} aria-hidden="true" />
                      <span>Cibler les guides ({node.guideKeyword})</span>
                    </button>
                  )}

                  {history.length > 0 && (
                    <button
                      type="button"
                      onClick={handleStepBack}
                      className="min-h-12 px-3.5 py-2 rounded-xl bg-app-input border border-app-card-border text-xs font-display font-bold uppercase text-app-text-muted hover:text-app-text cursor-pointer inline-flex items-center gap-1.5"
                    >
                      <ArrowLeft size={14} aria-hidden="true" />
                      <span>Retour</span>
                    </button>
                  )}
                </div>
              </div>
            )
          )}
        </>
      )}

      {/* Liste repliable des vérifications complémentaires hors-ligne */}
      {extraItems.length > 0 && (
        <div className="border-t border-app-card-border pt-3">
          <button
            type="button"
            aria-expanded={showExtraChecks}
            onClick={() => setShowExtraChecks((prev) => !prev)}
            className="w-full min-h-11 px-3 py-2 rounded-xl bg-app-input border border-app-card-border text-xs font-display font-bold uppercase text-app-text flex items-center justify-between gap-2 cursor-pointer hover:border-primary/50"
          >
            <span>
              Points de contrôle complémentaires ({extraDoneCount}/{extraItems.length})
            </span>
            <ChevronDown
              size={15}
              className={`transition-transform ${showExtraChecks ? 'rotate-180' : ''}`}
              aria-hidden="true"
            />
          </button>

          {showExtraChecks && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-3">
              {extraItems.map((item) => {
                const checked = checkedIds.includes(item.id);
                return (
                  <button
                    key={item.id}
                    type="button"
                    aria-pressed={checked}
                    onClick={() => void onToggleCheck(item.id)}
                    className={`min-h-12 p-3 rounded-xl border-2 text-left cursor-pointer flex items-start justify-between gap-2 transition ${
                      checked
                        ? 'bg-primary text-secondary border-primary'
                        : 'bg-app-input text-app-text border-app-card-border hover:border-primary/50'
                    }`}
                  >
                    <div className="min-w-0 space-y-0.5">
                      <span className="text-xs font-bold block">{item.label}</span>
                      <span className={`text-micro block ${checked ? 'text-secondary/90' : 'text-app-text-muted'}`}>
                        {item.tip}
                      </span>
                    </div>
                    {checked && <Check size={15} className="shrink-0 mt-0.5" aria-hidden="true" />}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
