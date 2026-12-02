import React, { useState } from 'react';
import {
  BarChart3,
  CheckCircle2,
  ClipboardList,
  GraduationCap,
  Megaphone,
  Ticket,
  Timer,
  Trash2,
  Zap
} from 'lucide-react';
import type { EventSettings, EventStatus, WorkRole } from '../../types';
import { networkManager } from '../../network';
import {
  EVENT_STATUSES,
  EVENT_STATUS_LABELS,
  resolveEventStatus
} from '../../utils/eventStatus';
import Modal from '../shared/Modal';
import Button from '../shared/Button';
import { showToast } from '../shared/Toast';
import { fieldInputClass, fieldLabelClass } from '../shared/TextField';

interface AdminQuickActionsSheetProps {
  isOpen: boolean;
  onClose: () => void;
  event: EventSettings;
  onUpdateEvent: (updated: EventSettings) => Promise<void>;
  onSwitchRole: (role: WorkRole) => void;
  onOpenImpactReport: () => void;
  onSelectDirectSection?: (sectionId: string) => void;
}

const FLASH_PRESETS = [
  'Bienvenue ! Inscription à l’accueil.',
  'Derniers appels en cours aux tables.',
  'Tirage au sort dans 5 minutes !'
];

export default function AdminQuickActionsSheet({
  isOpen,
  onClose,
  event,
  onUpdateEvent,
  onSwitchRole,
  onOpenImpactReport,
  onSelectDirectSection
}: AdminQuickActionsSheetProps) {
  const [flashText, setFlashText] = useState('');
  const currentStatus = resolveEventStatus(event);
  const activeFlash = event.extraData?.publicFlash?.text ? String(event.extraData.publicFlash.text) : '';

  const sendFlash = async (text: string) => {
    const trimmed = text.trim();
    if (!trimmed) return;
    await networkManager.writeToDatabase('events', 'put', {
      ...event,
      extraData: {
        ...(event.extraData || {}),
        publicFlash: { text: trimmed, timestamp: Date.now() }
      }
    });
    setFlashText('');
    showToast('Message flash diffusé sur l’Écran Public.', 'success');
    onClose();
  };

  const clearFlash = async () => {
    await networkManager.writeToDatabase('events', 'put', {
      ...event,
      extraData: {
        ...(event.extraData || {}),
        publicFlash: null
      }
    });
    showToast('Message flash effacé.', 'info');
  };

  const handleStatusChange = async (next: EventStatus) => {
    if (next === currentStatus) return;
    await onUpdateEvent({ ...event, status: next });
    if (next === 'termine') {
      showToast('Activité marquée comme terminée.', 'success', {
        label: "Rapport d'Impact",
        onClick: onOpenImpactReport
      });
    } else {
      showToast(`État changé : ${EVENT_STATUS_LABELS[next]}.`, 'success');
    }
    onClose();
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Actions rapides" icon={Zap} maxWidth="max-w-lg">
      <div className="space-y-5">
        {/* Raccourcis terrain selon le type */}
        <div className="space-y-2">
          <span className={fieldLabelClass}>Accès rapide au poste</span>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <Button
              variant="secondary"
              size="md"
              onClick={() => {
                onClose();
                onSwitchRole('accueil');
              }}
              className="!justify-start"
            >
              <ClipboardList size={15} className="text-app-primary-ink" aria-hidden="true" />
              <span>Ouvrir Accueil</span>
            </Button>

            {event.type === 'kiosque_concours' && (
              <>
                <Button
                  variant="secondary"
                  size="md"
                  onClick={() => {
                    onClose();
                    onSwitchRole('juge');
                  }}
                  className="!justify-start"
                >
                  <Timer size={15} className="text-app-primary-ink" aria-hidden="true" />
                  <span>Ouvrir Juge (Pistes)</span>
                </Button>
                {onSelectDirectSection && (
                  <Button
                    variant="primary"
                    size="md"
                    onClick={() => {
                      onSelectDirectSection('tirage');
                      onClose();
                    }}
                    className="!justify-start sm:col-span-2"
                  >
                    <Ticket size={15} aria-hidden="true" />
                    <span>Aller au Tirage au sort</span>
                  </Button>
                )}
              </>
            )}

            {event.type !== 'reparothon' &&
              event.type !== 'kiosque_concours' &&
              event.type !== 'install_fest_linux' && (
                <Button
                  variant="secondary"
                  size="md"
                  onClick={() => {
                    onClose();
                    onSwitchRole('formateur');
                  }}
                  className="!justify-start"
                >
                  <GraduationCap size={15} className="text-app-primary-ink" aria-hidden="true" />
                  <span>Ouvrir Formateur</span>
                </Button>
              )}
          </div>
        </div>

        {/* Message flash Écran Public */}
        <div className="space-y-2 pt-3 border-t border-app-card-border">
          <div className="flex items-center justify-between gap-2">
            <label htmlFor="quick-flash-input" className={fieldLabelClass}>
              Message flash Écran Public
            </label>
            {activeFlash && (
              <Button size="sm" variant="ghost" onClick={() => void clearFlash()} className="text-danger">
                <Trash2 size={13} aria-hidden="true" />
                <span>Effacer</span>
              </Button>
            )}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void sendFlash(flashText);
            }}
            className="flex items-center gap-2"
          >
            <input
              id="quick-flash-input"
              type="text"
              value={flashText}
              onChange={(e) => setFlashText(e.target.value)}
              placeholder="Annonce affichée en grand sur l'écran..."
              className={`${fieldInputClass} flex-1 min-w-0`}
            />
            <Button type="submit" variant="primary" size="md" disabled={!flashText.trim()}>
              <Megaphone size={15} aria-hidden="true" />
              <span>Diffuser</span>
            </Button>
          </form>

          <div className="flex flex-wrap gap-1.5">
            {FLASH_PRESETS.map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => void sendFlash(preset)}
                className="min-h-8 px-2.5 py-1 rounded-lg bg-app-surface-subtle border border-app-card-border hover:border-app-primary-soft-border text-micro font-medium text-app-text cursor-pointer"
              >
                {preset}
              </button>
            ))}
          </div>
        </div>

        {/* État de l'événement */}
        <div className="@container space-y-2 pt-3 border-t border-app-card-border">
          <span className={fieldLabelClass}>État de l'événement</span>
          <div className="grid grid-cols-2 @md:grid-cols-4 gap-1.5">
            {EVENT_STATUSES.map((st) => {
              const active = st === currentStatus;
              return (
                <button
                  key={st}
                  type="button"
                  onClick={() => void handleStatusChange(st)}
                  className={`min-h-10 px-2.5 py-1.5 rounded-xl border text-xs font-semibold cursor-pointer inline-flex items-center justify-center gap-1 ${
                    active
                      ? 'bg-primary text-secondary border-primary font-bold'
                      : 'bg-app-surface-subtle text-app-text border-app-card-border hover:border-app-primary-soft-border'
                  }`}
                >
                  {active && <CheckCircle2 size={13} aria-hidden="true" />}
                  <span>{EVENT_STATUS_LABELS[st]}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Raccourci Rapport d'Impact */}
        <div className="pt-2 border-t border-app-card-border flex justify-end">
          <Button
            variant="subtle"
            size="md"
            onClick={() => {
              onClose();
              onOpenImpactReport();
            }}
            className="w-full sm:w-auto !bg-app-primary-soft !border-app-primary-soft-border text-app-primary-ink"
          >
            <BarChart3 size={15} aria-hidden="true" />
            <span>Ouvrir le Rapport d'Impact</span>
          </Button>
        </div>
      </div>
    </Modal>
  );
}
