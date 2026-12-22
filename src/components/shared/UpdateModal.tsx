import React from 'react';
import { Download, ExternalLink, Sparkles, AlertTriangle } from 'lucide-react';
import Modal from './Modal';
import Button from './Button';
import type { ReleaseUpdateInfo } from '../../utils/updateCheck';
import ScrollZone from './ScrollZone';

interface UpdateModalProps {
  isOpen: boolean;
  onClose: () => void;
  release: ReleaseUpdateInfo | null;
  currentVersion: string;
  isBlocked: boolean;
  onPostpone: () => void;
  onIgnore: () => void;
  onTriggerUpdate: () => void;
  isX40AutoUpdate?: boolean;
  isUpdatingX40?: boolean;
}

export default function UpdateModal({
  isOpen,
  onClose,
  release,
  currentVersion,
  isBlocked,
  onPostpone,
  onIgnore,
  onTriggerUpdate,
  isX40AutoUpdate = false,
  isUpdatingX40 = false
}: UpdateModalProps) {
  if (!release) return null;

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={`Version ${release.version} disponible`}
      icon={Sparkles}
      maxWidth="max-w-lg"
      id="update-modal-title"
      footer={
        <div className="w-full flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5">
          <Button variant="ghost" size="sm" onClick={onIgnore}>
            Ignorer cette version
          </Button>
          <div className="flex flex-wrap items-center justify-end gap-2">
            <Button variant="secondary" size="sm" onClick={onPostpone}>
              Plus tard
            </Button>
            <Button
              variant="primary"
              size="sm"
              disabled={isBlocked || isUpdatingX40}
              onClick={onTriggerUpdate}
              title={isBlocked ? 'Termine la session pour mettre à jour' : `Installer la version ${release.version}`}
            >
              <Download size={14} aria-hidden="true" />
              <span>
                {isX40AutoUpdate
                  ? isUpdatingX40
                    ? 'Installation…'
                    : 'Installer sur ce X40'
                  : 'Mettre à jour'}
              </span>
            </Button>
          </div>
        </div>
      }
    >
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl bg-app-surface-subtle border border-app-card-border text-xs">
          <span className="text-app-text-muted">
            Version installée : <strong className="text-app-text tabular-nums">v{currentVersion}</strong>
          </span>
          <span className="px-2.5 py-0.5 rounded-lg bg-app-primary-soft border border-app-primary-soft-border text-app-primary-ink tabular-nums font-bold">
            Nouvelle : v{release.version}
          </span>
        </div>

        {isBlocked && (
          <div
            role="alert"
            className="flex items-center gap-2.5 p-3 rounded-xl bg-warning-soft border border-warning-border text-warning text-xs font-semibold"
          >
            <AlertTriangle size={16} className="shrink-0" aria-hidden="true" />
            <span>Termine la session pour mettre à jour</span>
          </div>
        )}

        <div className="space-y-1.5">
          <div className="text-xs font-semibold text-app-text-muted">
            Notes de la version
          </div>
          <ScrollZone className="max-h-60 p-3.5 rounded-xl bg-app-input border border-app-card-border text-xs text-app-text whitespace-pre-wrap leading-relaxed font-sans">
            {release.notes || 'Aucune note de version fournie pour cette publication.'}
          </ScrollZone>
        </div>

        <div className="flex items-center justify-between pt-1">
          <a
            href={release.htmlUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-app-primary-ink hover:underline"
          >
            <ExternalLink size={13} aria-hidden="true" />
            <span>Voir la release sur GitHub</span>
          </a>
        </div>
      </div>
    </Modal>
  );
}
