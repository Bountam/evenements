import React, { useEffect, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  HardDrive,
  ShieldCheck,
  Smartphone,
  X
} from 'lucide-react';
import { networkManager } from '../../network';
import type { EtatReceptionMaj, PhaseReceptionMaj } from '../../net/miseAJour';
import Button from '../shared/Button';
import ScrollZone from '../shared/ScrollZone';

interface EtapeVisuelle {
  id: 'telechargement' | 'verification' | 'sauvegarde' | 'installation';
  libelle: string;
}

const ETAPES: EtapeVisuelle[] = [
  { id: 'telechargement', libelle: '1. Téléchargement' },
  { id: 'verification', libelle: '2. Vérification' },
  { id: 'sauvegarde', libelle: '3. Sauvegarde' },
  { id: 'installation', libelle: '4. Installation' }
];

function indexEtapeActive(phase: PhaseReceptionMaj): number {
  switch (phase) {
    case 'telechargement':
      return 0;
    case 'verification':
      return 1;
    case 'sauvegarde':
      return 2;
    case 'confirmation':
    case 'autorisation':
      return 3;
    case 'erreur':
      return -1;
  }
}

function descriptionPhase(etat: EtatReceptionMaj): string {
  switch (etat.phase) {
    case 'telechargement':
      return `Réception depuis le PC hôte sur le réseau local (${etat.recus} / ${etat.total} blocs)…`;
    case 'verification':
      return 'Contrôle de l’intégrité (SHA-256) et de la signature Insertech…';
    case 'sauvegarde':
      return 'Sauvegarde locale sécurisée des données avant le redémarrage…';
    case 'confirmation':
      return 'La mise à jour est prête ! Touchez « Mettre à jour » (ou « Installer ») sur la fenêtre Android qui vient de s’ouvrir.';
    case 'autorisation':
      return 'Activez « Autoriser depuis cette source » pour Insertech dans les réglages Android, puis renvoyez la mise à jour depuis le PC.';
    case 'erreur':
      return etat.erreur || 'La mise à jour n’a pas pu être terminée.';
  }
}

function badgeIcone(phase: PhaseReceptionMaj) {
  switch (phase) {
    case 'telechargement':
      return Download;
    case 'verification':
      return ShieldCheck;
    case 'sauvegarde':
      return HardDrive;
    case 'confirmation':
    case 'autorisation':
      return Smartphone;
    case 'erreur':
      return AlertTriangle;
  }
}

export default function TabletUpdateOverlay() {
  const [etat, setEtat] = useState<EtatReceptionMaj | null>(() => networkManager.getEtatReceptionMaj());
  const reduceMotion = useReducedMotion();

  useEffect(() => networkManager.onReceptionMajChange(setEtat), []);

  if (!etat) return null;

  const Icone = badgeIcone(etat.phase);
  const etapeActive = indexEtapeActive(etat.phase);
  const pourcent = Math.max(0, Math.min(100, etat.pourcentage));
  const estActionUtilisateur = etat.phase === 'confirmation' || etat.phase === 'autorisation';
  const estErreur = etat.phase === 'erreur';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="titre-maj-tablette"
      data-testid="tablet-update-overlay"
      className="fixed inset-0 z-50 bg-app-bg/95 backdrop-blur-sm flex items-center justify-center p-4 sm:p-6"
    >
      <ScrollZone className="w-full max-w-lg max-h-[92dvh]">
        <div className="bg-app-card border-2 border-primary/40 rounded-3xl p-6 sm:p-8 shadow-2xl space-y-6">
          <div className="flex flex-col items-center text-center space-y-4">
            <div className="relative flex items-center justify-center">
              {!estErreur && !reduceMotion && (
                <motion.div
                  aria-hidden="true"
                  className="absolute w-24 h-24 rounded-full bg-app-primary-soft"
                  animate={{ scale: [1, 1.18, 1], opacity: [0.65, 0.15, 0.65] }}
                  transition={{ duration: 1.8, repeat: Infinity, ease: 'easeInOut' }}
                />
              )}
              <div
                className={`relative w-18 h-18 rounded-2xl border-2 flex items-center justify-center ${
                  estErreur
                    ? 'bg-danger/15 border-danger/50 text-danger'
                    : estActionUtilisateur
                      ? 'bg-success/15 border-success/50 text-success'
                      : 'bg-app-primary-soft border-primary/50 text-app-primary-ink'
                }`}
              >
                <Icone size={34} aria-hidden="true" />
              </div>
            </div>

            <div className="space-y-1.5">
              <p className="text-xs font-bold uppercase tracking-wider text-app-primary-ink">
                {etat.automatique ? 'Mise à jour automatique' : 'Mise à jour depuis le PC'}
              </p>
              <h2 id="titre-maj-tablette" className="text-xl sm:text-2xl font-black font-display text-app-text">
                {estErreur
                  ? 'Mise à jour interrompue'
                  : `Version ${etat.versionName || 'en cours'}`}
              </h2>
              <p role="status" className="text-sm text-app-text-muted leading-relaxed">
                {descriptionPhase(etat)}
              </p>
            </div>
          </div>

          {!estErreur && (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between text-xs font-bold text-app-text">
                <span>Progression</span>
                <span className="font-mono text-app-primary-ink" data-testid="tablet-update-percent">
                  {pourcent} %
                </span>
              </div>
              <div
                role="progressbar"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={pourcent}
                className="w-full h-3.5 rounded-full bg-app-input border border-app-card-border overflow-hidden"
              >
                <motion.div
                  className="h-full rounded-full bg-primary"
                  initial={false}
                  animate={{ width: `${pourcent}%` }}
                  transition={reduceMotion ? { duration: 0 } : { duration: 0.25, ease: 'easeOut' }}
                />
              </div>
            </div>
          )}

          {!estErreur && (
            <ol className="grid grid-cols-2 gap-2" aria-label="Étapes de la mise à jour">
              {ETAPES.map((etape, idx) => {
                const terminee = etapeActive > idx || (etat.phase === 'confirmation' && idx === 3);
                const active = etapeActive === idx && !terminee;
                return (
                  <li
                    key={etape.id}
                    className={`flex items-center gap-2 p-2.5 rounded-xl border text-xs font-bold transition ${
                      terminee
                        ? 'bg-success/10 border-success/40 text-success'
                        : active
                          ? 'bg-app-primary-soft border-primary text-app-text'
                          : 'bg-app-input border-app-card-border text-app-text-muted'
                    }`}
                  >
                    <CheckCircle2
                      size={15}
                      className={terminee ? 'text-success shrink-0' : active ? 'text-app-primary-ink shrink-0' : 'text-app-text-muted/50 shrink-0'}
                      aria-hidden="true"
                    />
                    <span className="truncate">{etape.libelle}</span>
                  </li>
                );
              })}
            </ol>
          )}

          {(estActionUtilisateur || estErreur) && (
            <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-app-card-border">
              <Button
                variant={estErreur ? 'primary' : 'secondary'}
                size="md"
                onClick={() => networkManager.fermerEtatReceptionMaj()}
                className="min-h-11"
              >
                <X size={16} aria-hidden="true" />
                <span>{estErreur ? 'Fermer' : 'Masquer cet écran'}</span>
              </Button>
            </div>
          )}
        </div>
      </ScrollZone>
    </div>
  );
}
