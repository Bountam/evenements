import React, { useEffect, useState } from 'react';
import { ArrowLeft, ArrowRight, Check, Focus, GraduationCap, HandHeart, List, TrendingUp } from 'lucide-react';
import type { GenericAttendee, LearnerCoachStatus, LearnerProgression, ProgressionLevel } from '../../../types';
import { networkManager } from '../../../network';
import Badge from '../../shared/Badge';
import Button from '../../shared/Button';
import Card from '../../shared/Card';
import EmptyState from '../../shared/EmptyState';
import KpiFilterBar from '../../shared/KpiFilterBar';
import ScrollZone from '../../shared/ScrollZone';

interface FormateurEvaluationPanelProps {
  attendees: GenericAttendee[];
  onReload: () => Promise<void>;
}

const LEVELS: { level: ProgressionLevel; label: string }[] = [
  { level: 1, label: '1 · Débutant' },
  { level: 2, label: '2 · Bases' },
  { level: 3, label: "3 · À l'aise" },
  { level: 4, label: '4 · Autonome' }
];

const MILESTONES: { id: string; label: string }[] = [
  { id: 'securite_diagnostic', label: 'Sécurité & Diagnostic' },
  { id: 'manipulation', label: 'Manipulation' },
  { id: 'pratique_reussie', label: 'Pratique réussie' },
  { id: 'posture_entraide', label: 'Posture & Entraide' }
];

const COACH_STATUSES: { id: LearnerCoachStatus; label: string }[] = [
  { id: 'a_aider', label: 'À aider' },
  { id: 'en_bonne_voie', label: 'En bonne voie' },
  { id: 'maitrise', label: 'Maîtrisé' }
];

export default function FormateurEvaluationPanel({ attendees, onReload }: FormateurEvaluationPanelProps) {
  const [viewMode, setViewMode] = useState<'guided' | 'list'>('guided');
  const [phase, setPhase] = useState<'avant' | 'pendant' | 'apres' | 'recap'>('avant');
  const [selectedIndex, setSelectedIndex] = useState(0);

  useEffect(() => {
    if (attendees.length > 0 && selectedIndex >= attendees.length) {
      setSelectedIndex(attendees.length - 1);
    }
  }, [attendees.length, selectedIndex]);

  const updateProgression = async (attendee: GenericAttendee, patch: Partial<LearnerProgression>) => {
    const prev: LearnerProgression = attendee.extraData?.progression || {};
    const next: LearnerProgression = { ...prev, ...patch };
    await networkManager.writeToDatabase('attendees', 'put', {
      ...attendee,
      extraData: { ...attendee.extraData, progression: next }
    });
    await onReload();
  };

  const gains = attendees
    .map((a) => {
      const p: LearnerProgression | undefined = a.extraData?.progression;
      if (typeof p?.levelBefore === 'number' && typeof p?.levelAfter === 'number') {
        return p.levelAfter - p.levelBefore;
      }
      return null;
    })
    .filter((g): g is number => g !== null);

  const avgGain = gains.length > 0 ? (gains.reduce((s, g) => s + g, 0) / gains.length).toFixed(1) : '—';
  const beforeDone = attendees.filter((a) => typeof a.extraData?.progression?.levelBefore === 'number').length;
  const duringDone = attendees.filter((a) => (a.extraData?.progression?.milestonesDuring?.length || 0) > 0).length;
  const afterDone = attendees.filter((a) => typeof a.extraData?.progression?.levelAfter === 'number').length;
  const readyCount = attendees.filter((a) => a.extraData?.progression?.readyForReparothon).length;

  const currentLearner = attendees[selectedIndex] || null;
  const listPhase: 'avant' | 'pendant' | 'apres' = phase === 'recap' ? 'apres' : phase;

  const renderAttendeeStepContent = (
    a: GenericAttendee,
    activePhase: 'avant' | 'pendant' | 'apres' | 'recap',
    autoAdvance: boolean
  ) => {
    const prog: LearnerProgression = a.extraData?.progression || {};
    const milestones = Array.isArray(prog.milestonesDuring) ? prog.milestonesDuring : [];
    const gain =
      typeof prog.levelBefore === 'number' && typeof prog.levelAfter === 'number'
        ? prog.levelAfter - prog.levelBefore
        : null;

    return (
      <Card key={a.id} variant="subtle" padding="sm" className="sm:p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="font-display font-bold text-sm sm:text-base text-app-text">{a.name}</span>
          {gain !== null && (
            <Badge tone="primary" className="font-mono">
              {gain >= 0 ? `+${gain}` : gain} niveau{Math.abs(gain) > 1 ? 'x' : ''}
            </Badge>
          )}
        </div>

        {activePhase === 'avant' && (
          <div className="space-y-2">
            <p className="text-xs text-app-text-muted">Quel est son niveau de départ avant la séance ?</p>
            <div className="grid grid-cols-2 @lg:grid-cols-4 gap-2">
              {LEVELS.map((lv) => (
                <button
                  key={lv.level}
                  type="button"
                  onClick={async () => {
                    await updateProgression(a, { levelBefore: lv.level, evaluatedBeforeAt: Date.now() });
                    if (autoAdvance) setPhase('pendant');
                  }}
                  className={`min-h-12 px-3 py-2 rounded-xl border-2 text-xs font-bold cursor-pointer transition-colors ${
                    prog.levelBefore === lv.level
                      ? 'bg-primary text-secondary border-primary font-black'
                      : 'bg-app-card text-app-text border-app-card-border hover:border-primary/50'
                  }`}
                >
                  {lv.label}
                </button>
              ))}
            </div>
          </div>
        )}

        {activePhase === 'pendant' && (
          <div className="space-y-3">
            <p className="text-xs text-app-text-muted">Cochez les jalons observés pendant la pratique.</p>
            <div className="grid grid-cols-2 @lg:grid-cols-4 gap-2">
              {MILESTONES.map((m) => {
                const checked = milestones.includes(m.id);
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => {
                      const next = checked ? milestones.filter((id) => id !== m.id) : [...milestones, m.id];
                      void updateProgression(a, { milestonesDuring: next });
                    }}
                    className={`min-h-12 px-3 py-2 rounded-xl border-2 text-xs font-bold cursor-pointer flex items-center justify-between gap-1 transition-colors ${
                      checked
                        ? 'bg-primary text-secondary border-primary'
                        : 'bg-app-card text-app-text border-app-card-border'
                    }`}
                  >
                    <span>{m.label}</span>
                    {checked && <Check size={14} className="shrink-0" aria-hidden="true" />}
                  </button>
                );
              })}
            </div>
            <div className="flex flex-wrap gap-2">
              {COACH_STATUSES.map((st) => (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => void updateProgression(a, { coachStatus: st.id })}
                  className={`min-h-10 px-3.5 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer transition-colors ${
                    prog.coachStatus === st.id
                      ? 'bg-app-primary-soft text-app-primary-ink border-primary'
                      : 'bg-app-card text-app-text-muted border-app-card-border'
                  }`}
                >
                  {st.label}
                </button>
              ))}
            </div>
            {autoAdvance && (
              <div className="flex justify-between gap-2 pt-2 border-t border-app-card-border">
                <Button variant="secondary" size="sm" onClick={() => setPhase('avant')}>
                  <ArrowLeft size={14} aria-hidden="true" />
                  <span>1. Avant</span>
                </Button>
                <Button variant="primary" size="sm" onClick={() => setPhase('apres')}>
                  <span>3. Après</span>
                  <ArrowRight size={14} aria-hidden="true" />
                </Button>
              </div>
            )}
          </div>
        )}

        {activePhase === 'apres' && (
          <div className="space-y-3">
            <p className="text-xs text-app-text-muted">Niveau constaté en fin de formation :</p>
            <div className="grid grid-cols-2 @lg:grid-cols-4 gap-2">
              {LEVELS.map((lv) => (
                <button
                  key={lv.level}
                  type="button"
                  onClick={() =>
                    void updateProgression(a, { levelAfter: lv.level, evaluatedAfterAt: Date.now() })
                  }
                  className={`min-h-12 px-3 py-2 rounded-xl border-2 text-xs font-bold cursor-pointer transition-colors ${
                    prog.levelAfter === lv.level
                      ? 'bg-primary text-secondary border-primary font-black'
                      : 'bg-app-card text-app-text border-app-card-border'
                  }`}
                >
                  {lv.label}
                </button>
              ))}
            </div>
            <Button
              variant={prog.readyForReparothon ? 'primary' : 'secondary'}
              size="md"
              onClick={() => void updateProgression(a, { readyForReparothon: !prog.readyForReparothon })}
            >
              <HandHeart size={15} aria-hidden="true" />
              <span>Prêt(e) à rejoindre un Réparothon</span>
            </Button>
            {autoAdvance && (
              <div className="flex justify-between gap-2 pt-2 border-t border-app-card-border">
                <Button variant="secondary" size="sm" onClick={() => setPhase('pendant')}>
                  <ArrowLeft size={14} aria-hidden="true" />
                  <span>2. Pendant</span>
                </Button>
                <Button variant="primary" size="sm" onClick={() => setPhase('recap')}>
                  <span>Récapitulatif</span>
                  <ArrowRight size={14} aria-hidden="true" />
                </Button>
              </div>
            )}
          </div>
        )}

        {activePhase === 'recap' && (
          <div className="space-y-3">
            <div className="p-3.5 rounded-xl bg-app-card border border-app-card-border space-y-1 text-xs sm:text-sm">
              <p className="text-app-text">
                Avant : <strong>{prog.levelBefore ? `Niveau ${prog.levelBefore}` : '—'}</strong> · Après :{' '}
                <strong>{prog.levelAfter ? `Niveau ${prog.levelAfter}` : '—'}</strong>
                {gain !== null ? ` (${gain >= 0 ? `+${gain}` : gain})` : ''}
              </p>
              <p className="text-app-text-muted">
                Jalons validés : {milestones.length} / {MILESTONES.length}
                {prog.readyForReparothon ? ' · Prêt(e) Réparothon' : ''}
              </p>
            </div>
            <div className="flex flex-wrap justify-between gap-2">
              <Button variant="secondary" size="sm" onClick={() => setPhase('avant')}>
                Modifier
              </Button>
              {attendees.length > 1 && (
                <Button
                  variant="primary"
                  size="sm"
                  onClick={() => {
                    setSelectedIndex((prev) => (prev + 1) % attendees.length);
                    setPhase('avant');
                  }}
                >
                  <span>Apprenant suivant</span>
                  <ArrowRight size={14} aria-hidden="true" />
                </Button>
              )}
            </div>
          </div>
        )}
      </Card>
    );
  };

  return (
    <Card
      as="section"
      padding="sm"
      className="h-full min-h-0 flex flex-col gap-3 sm:p-5 court:p-3 court:grid court:grid-cols-[minmax(0,0.40fr)_minmax(0,0.60fr)] court:gap-3"
    >
      {/* Colonne de contrôle : indicateurs cliquables + bascule guidé/liste */}
      <div className="shrink-0 flex flex-col gap-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-app-card-border">
          <div>
            <h3 className="text-base sm:text-lg font-display font-bold text-app-text flex items-center gap-2">
              <GraduationCap size={19} className="text-app-primary-ink" aria-hidden="true" />
              <span>Évaluation Formateur</span>
            </h3>
            <p className="text-xs text-app-text-muted">
              Gain moyen :{' '}
              <strong className="text-app-primary-ink">
                {avgGain !== '—' ? `+${avgGain} niveaux` : '—'}
              </strong>{' '}
              • Prêts : <strong className="text-app-primary-ink">{readyCount}</strong>
            </p>
          </div>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => setViewMode((m) => (m === 'guided' ? 'list' : 'guided'))}
          >
            {viewMode === 'guided' ? (
              <>
                <List size={14} aria-hidden="true" />
                <span>Vue liste</span>
              </>
            ) : (
              <>
                <Focus size={14} aria-hidden="true" />
                <span>Vue guidée</span>
              </>
            )}
          </Button>
        </div>

        <KpiFilterBar
          ariaLabel="Progression par phase"
          items={[
            {
              id: 'avant',
              label: '1. Avant',
              value: `${beforeDone}/${attendees.length}`,
              tone: 'neutral',
              active: (viewMode === 'list' ? listPhase : phase) === 'avant',
              onClick: () => setPhase('avant')
            },
            {
              id: 'pendant',
              label: '2. Pendant',
              value: `${duringDone}/${attendees.length}`,
              tone: 'info',
              active: (viewMode === 'list' ? listPhase : phase) === 'pendant',
              onClick: () => setPhase('pendant')
            },
            {
              id: 'apres',
              label: '3. Après',
              value: `${afterDone}/${attendees.length}`,
              tone: 'primary',
              active: (viewMode === 'list' ? listPhase : phase) === 'apres',
              onClick: () => setPhase('apres')
            },
            {
              id: 'ready',
              label: 'Prêts Réparothon',
              value: readyCount,
              tone: 'success',
              icon: TrendingUp
            }
          ]}
        />

        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Phase d'évaluation">
          {[
            { id: 'avant' as const, label: '1. Avant' },
            { id: 'pendant' as const, label: '2. Pendant' },
            { id: 'apres' as const, label: '3. Après' }
          ].map((tab) => {
            const active = (viewMode === 'list' ? listPhase : phase) === tab.id;
            return (
              <Button
                key={tab.id}
                variant={active ? 'primary' : 'secondary'}
                size="sm"
                aria-pressed={active}
                onClick={() => setPhase(tab.id)}
              >
                {tab.label}
              </Button>
            );
          })}
        </div>
      </div>

      {/* Colonne de contenu : ScrollZone unique */}
      <ScrollZone className="flex-1 min-h-0 @container space-y-3 pr-1">
        {attendees.length === 0 ? (
          <EmptyState
            icon={GraduationCap}
            title="Aucun formé inscrit pour le moment"
            description="Inscrivez des participants depuis l'onglet Présences & Inscriptions pour démarrer l'évaluation."
            className="rounded-xl"
          />
        ) : viewMode === 'guided' && currentLearner ? (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Badge tone="primary" aria-live="polite">
                Apprenant {selectedIndex + 1} sur {attendees.length}
              </Badge>
              {attendees.length > 1 && (
                <div className="flex flex-wrap gap-1.5">
                  {attendees.map((att, idx) => (
                    <button
                      key={att.id}
                      type="button"
                      onClick={() => {
                        setSelectedIndex(idx);
                        setPhase('avant');
                      }}
                      className={`min-h-9 px-3 py-1 rounded-lg border text-xs font-semibold cursor-pointer transition-colors ${
                        idx === selectedIndex
                          ? 'bg-primary text-secondary border-primary font-bold'
                          : 'bg-app-input text-app-text-muted border-app-card-border hover:text-app-text'
                      }`}
                    >
                      {att.name}
                    </button>
                  ))}
                </div>
              )}
            </div>
            {renderAttendeeStepContent(currentLearner, phase, true)}
          </div>
        ) : (
          <div className="space-y-3">
            {attendees.map((a) => renderAttendeeStepContent(a, listPhase, false))}
          </div>
        )}
      </ScrollZone>
    </Card>
  );
}
