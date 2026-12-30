import React from 'react';
import { AlertTriangle, Download, ExternalLink, RefreshCw, Sparkles } from 'lucide-react';
import type { ReleaseUpdateInfo } from '../../utils/updateCheck';
import Badge from './Badge';
import Button from './Button';
import Modal from './Modal';
import ScrollZone from './ScrollZone';

export interface SystemUpdatePanelProps {
  release: ReleaseUpdateInfo | null;
  currentVersion: string;
  isCheckingUpdate?: boolean;
  onCheckUpdates?: () => void;
  isBlocked: boolean;
  onPostpone: () => void;
  onIgnore: () => void;
  onTriggerUpdate: () => void;
  isX40AutoUpdate?: boolean;
  isUpdatingX40?: boolean;
}

export function SystemUpdatePanel({
  release,
  currentVersion,
  isCheckingUpdate = false,
  onCheckUpdates,
  isBlocked,
  onPostpone,
  onIgnore,
  onTriggerUpdate,
  isX40AutoUpdate = false,
  isUpdatingX40 = false
}: SystemUpdatePanelProps) {
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl bg-app-surface-subtle border border-app-card-border">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="text-app-text-muted">Version installée</span>
          <Badge tone="neutral" className="tabular-nums font-bold text-app-text">
            v{currentVersion}
          </Badge>
          {release && (
            <Badge tone="primary" className="tabular-nums font-bold">
              <Sparkles size={12} aria-hidden="true" />
              <span>v{release.version}</span>
            </Badge>
          )}
        </div>

        {onCheckUpdates && (
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={onCheckUpdates}
            disabled={isCheckingUpdate}
          >
            <RefreshCw
              size={14}
              className={isCheckingUpdate ? 'animate-spin' : ''}
              aria-hidden="true"
            />
            <span>{isCheckingUpdate ? 'Recherche…' : 'Rechercher une mise à jour'}</span>
          </Button>
        )}
      </div>

      {release && (
        <div className="space-y-3 p-3 sm:p-4 rounded-xl bg-app-surface-subtle border border-app-primary-soft-border">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <Sparkles size={15} className="text-app-primary-ink shrink-0" aria-hidden="true" />
              <span className="font-display font-bold text-sm text-app-text text-balance">
                Version {release.version} disponible
              </span>
            </div>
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

          {isBlocked && (
            <div
              role="alert"
              className="flex items-center gap-2.5 p-3 rounded-lg bg-warning-soft border border-warning-border text-warning text-xs font-semibold"
            >
              <AlertTriangle size={16} className="shrink-0" aria-hidden="true" />
              <span>Termine la session pour mettre à jour</span>
            </div>
          )}

          <ScrollZone className="max-h-48 p-3 rounded-lg bg-app-input border border-app-card-border text-xs text-app-text whitespace-pre-wrap leading-relaxed font-sans">
            {release.notes || 'Aucune note de version fournie pour cette publication.'}
          </ScrollZone>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <Button type="button" variant="ghost" size="sm" className="rounded-lg" onClick={onIgnore}>
              Ignorer cette version
            </Button>
            <div className="flex flex-wrap items-center gap-2 ml-auto">
              <Button type="button" variant="secondary" size="sm" className="rounded-lg" onClick={onPostpone}>
                Plus tard
              </Button>
              <Button
                type="button"
                variant="primary"
                size="sm"
                className="rounded-lg"
                disabled={isBlocked || isUpdatingX40}
                onClick={onTriggerUpdate}
                title={
                  isBlocked
                    ? 'Termine la session pour mettre à jour'
                    : `Installer la version ${release.version}`
                }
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
        </div>
      )}
    </div>
  );
}

export interface UpdateModalProps {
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
    >
      <SystemUpdatePanel
        release={release}
        currentVersion={currentVersion}
        isBlocked={isBlocked}
        onPostpone={onPostpone}
        onIgnore={onIgnore}
        onTriggerUpdate={onTriggerUpdate}
        isX40AutoUpdate={isX40AutoUpdate}
        isUpdatingX40={isUpdatingX40}
      />
    </Modal>
  );
}
