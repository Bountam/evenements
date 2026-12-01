import React, { useState, useEffect, useRef } from 'react';
import { Play, Square, RotateCcw, Zap, Trophy } from 'lucide-react';
import { StopwatchState } from '../../types';

interface StopwatchProps {
  state: StopwatchState;
  onStart: () => void;
  onStop: () => void;
  onReset: () => void;
  readOnly?: boolean;
  bestTimeMs?: number | null;
}

export function splitTimeParts(ms: number): { mStr: string; sStr: string; msStr: string } {
  const safeMs = Math.max(0, ms);
  const minutes = Math.floor(safeMs / 60000);
  const seconds = Math.floor((safeMs % 60000) / 1000);
  const milliseconds = Math.floor((safeMs % 1000) / 10);

  return {
    mStr: minutes.toString().padStart(2, '0'),
    sStr: seconds.toString().padStart(2, '0'),
    msStr: milliseconds.toString().padStart(2, '0')
  };
}

export function formatTime(ms: number): string {
  const { mStr, sStr, msStr } = splitTimeParts(ms);
  return `${mStr}:${sStr}.${msStr}`;
}

interface LcdSegmentProps {
  digits: string;
  label: string;
  digitColorClass: string;
  sizeClass?: string;
}

function LcdSegment({ digits, label, digitColorClass, sizeClass = 'text-4xl sm:text-5xl' }: LcdSegmentProps) {
  return (
    <div className="stopwatch-segment-box px-2.5 py-1 rounded-xl bg-app-input border border-app-input-border">
      <span className={`${sizeClass} font-mono font-black tabular-nums ${digitColorClass}`}>{digits}</span>
      <span className="block text-micro uppercase tracking-wider text-app-text-muted font-sans -mt-0.5 font-semibold">
        {label}
      </span>
    </div>
  );
}

export default function Stopwatch({
  state,
  onStart,
  onStop,
  onReset,
  readOnly = false,
  bestTimeMs = null
}: StopwatchProps) {
  const [time, setTime] = useState(0);
  const intervalRef = useRef<number | null>(null);

  useEffect(() => {
    if (state.isRunning && state.startTime !== null) {
      const tick = () => {
        const elapsed = Date.now() - state.startTime! + state.elapsedBeforeStart;
        setTime(elapsed);
      };

      tick();
      intervalRef.current = window.setInterval(tick, 10);
    } else {
      if (intervalRef.current !== null) {
        clearInterval(intervalRef.current);
        intervalRef.current = null;
      }
      setTime(state.elapsedBeforeStart);
    }

    return () => {
      if (intervalRef.current !== null) {
        clearInterval(intervalRef.current);
      }
    };
  }, [state.isRunning, state.startTime, state.elapsedBeforeStart]);

  const { mStr, sStr, msStr } = splitTimeParts(time);
  const digitColorClass = state.isRunning
    ? 'text-app-primary-ink stopwatch-digits-running'
    : 'text-app-text stopwatch-digits-idle';

  // Calcul de la jauge de rythme par rapport au record (1re place)
  const hasBestRecord = typeof bestTimeMs === 'number' && bestTimeMs > 0;
  const showPaceGauge = hasBestRecord && (state.isRunning || time > 0);
  const paceRatio = hasBestRecord ? time / bestTimeMs! : 0;
  const pacePercent = Math.min(100, Math.max(0, paceRatio * 100));

  let paceBarColor = 'bg-primary';
  let paceStatusText = 'En avance sur le record';
  let paceTone: 'lead' | 'crit' | 'over' = 'lead';
  if (paceRatio >= 1) {
    paceBarColor = 'bg-danger';
    paceStatusText = `Record dépassé (+${((time - bestTimeMs!) / 1000).toFixed(2)}s)`;
    paceTone = 'over';
  } else if (paceRatio >= 0.75) {
    paceBarColor = 'bg-warning';
    paceStatusText = 'Zone critique du record';
    paceTone = 'crit';
  }

  return (
    <div className="flex flex-col items-center justify-center p-5 surface-card rounded-2xl">
      <div className="text-micro font-semibold text-app-text-muted mb-2 font-sans flex items-center gap-1.5">
        <span
          className={`w-2 h-2 rounded-full ${
            state.isRunning ? 'bg-primary animate-ping' : time > 0 ? 'bg-warning' : 'bg-app-card-border'
          }`}
          aria-hidden="true"
        />
        <span>Télémétrie chrono</span>
      </div>

      {/* Région accessible non intrusive pour lecteurs d'écran */}
      <div className="sr-only" aria-live="polite">
        {!state.isRunning && time > 0 ? `Chronomètre arrêté à ${formatTime(time)}` : ''}
      </div>

      {/* Affichage digital télémétrique segmenté */}
      <div
        aria-hidden="true"
        className={`stopwatch-lcd font-mono font-bold tracking-wider tabular-nums px-4 py-3.5 rounded-2xl border transition-colors duration-200 mb-4 w-full text-center flex items-baseline justify-center gap-1 sm:gap-1.5 ${
          state.isRunning ? 'border-app-primary-soft-border' : 'border-app-card-border'
        }`}
      >
        <LcdSegment digits={mStr} label="MIN" digitColorClass={digitColorClass} />

        <span
          className={`text-3xl sm:text-4xl font-black ${digitColorClass} ${
            state.isRunning ? 'animate-pulse' : ''
          }`}
        >
          :
        </span>

        <LcdSegment digits={sStr} label="SEC" digitColorClass={digitColorClass} />

        <span className={`text-2xl sm:text-3xl font-black ${digitColorClass}`}>.</span>

        <LcdSegment digits={msStr} label="CS" digitColorClass={digitColorClass} sizeClass="text-2xl sm:text-3xl" />
      </div>

      {/* Jauge de rythme en direct face au record (1re place) accélérée par GPU */}
      {showPaceGauge && (
        <div className="w-full mb-4 space-y-1">
          <div className="flex items-center justify-between text-micro font-semibold">
            <span className="flex items-center gap-1 text-app-text-muted">
              {paceTone === 'lead' ? (
                <Trophy size={11} className="text-app-primary-ink" aria-hidden="true" />
              ) : (
                <Zap size={11} className={paceTone === 'over' ? 'text-danger' : 'text-warning'} aria-hidden="true" />
              )}
              <span>{paceStatusText}</span>
            </span>
            <span className="tabular-nums text-app-text-muted font-bold">
              Cible : {formatTime(bestTimeMs!)}
            </span>
          </div>
          <div className="w-full h-2 rounded-full bg-app-input border border-app-input-border overflow-hidden p-0.5">
            <div
              className={`h-full rounded-full transition-transform duration-75 origin-left ${paceBarColor}`}
              style={{ transform: `scaleX(${pacePercent / 100})` }}
            />
          </div>
        </div>
      )}

      {/* Boutons de contrôle (masqués si affichage public uniquement) */}
      {!readOnly && (
        <div className="flex items-center gap-2.5 w-full">
          {!state.isRunning ? (
            <button
              type="button"
              onClick={onStart}
              aria-label={time > 0 ? 'Reprendre le chronomètre' : 'Démarrer le chronomètre'}
              className="flex-grow min-h-11 flex items-center justify-center gap-2 py-2.5 px-5 rounded-xl bg-primary text-secondary font-display font-bold text-sm hover:brightness-95 transition-colors duration-150 cursor-pointer shadow-xs"
            >
              <Play size={17} fill="currentColor" aria-hidden="true" />
              <span>{time > 0 ? 'Reprendre' : 'Démarrer'}</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={onStop}
              aria-label="Arrêter le chronomètre"
              className="flex-grow min-h-11 flex items-center justify-center gap-2 py-2.5 px-5 rounded-xl bg-danger text-white font-display font-bold text-sm hover:brightness-95 transition-colors duration-150 cursor-pointer shadow-xs"
            >
              <Square size={17} fill="currentColor" aria-hidden="true" />
              <span>Arrêter</span>
            </button>
          )}

          <button
            type="button"
            onClick={onReset}
            disabled={state.isRunning || time === 0}
            title="Remettre à zéro"
            aria-label="Remettre à zéro"
            className="min-h-11 min-w-11 p-3 rounded-xl bg-app-surface-subtle text-app-text-muted hover:text-app-text hover:border-app-primary-soft-border disabled:opacity-40 disabled:cursor-not-allowed transition-colors duration-150 cursor-pointer border border-app-card-border"
          >
            <RotateCcw size={18} aria-hidden="true" />
          </button>
        </div>
      )}
    </div>
  );
}
