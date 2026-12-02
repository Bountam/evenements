import React, { useState } from 'react';
import { Megaphone, MonitorUp, Moon, Sun, Trash2 } from 'lucide-react';
import type { EventSettings } from '../../types';
import { networkManager } from '../../network';
import Button from '../shared/Button';
import Card from '../shared/Card';
import ScrollZone from '../shared/ScrollZone';
import { showToast } from '../shared/Toast';
import { fieldInputClass, fieldLabelClass } from '../shared/TextField';

interface AdminPublicControlViewProps {
  event: EventSettings;
  isMobileDevice: boolean;
  isLightTheme: boolean;
  onToggleTheme: () => void;
  onOpenPublicWindow: () => void;
  children?: React.ReactNode;
}

export default function AdminPublicControlView({
  event,
  isMobileDevice,
  isLightTheme,
  onToggleTheme,
  onOpenPublicWindow,
  children
}: AdminPublicControlViewProps) {
  const [flashText, setFlashText] = useState('');
  const activeFlash = event.extraData?.publicFlash?.text ? String(event.extraData.publicFlash.text) : '';

  const sendFlash = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!flashText.trim()) return;
    await networkManager.writeToDatabase('events', 'put', {
      ...event,
      extraData: {
        ...(event.extraData || {}),
        publicFlash: { text: flashText.trim(), timestamp: Date.now() }
      }
    });
    setFlashText('');
    showToast('Message flash envoyé sur l’Écran Public.', 'success');
  };

  const clearFlash = async () => {
    await networkManager.writeToDatabase('events', 'put', {
      ...event,
      extraData: { ...(event.extraData || {}), publicFlash: null }
    });
    showToast('Message flash retiré.', 'info');
  };

  return (
    <div className="flex-1 min-h-0 flex flex-col gap-3">
      {/* Barre de pilotage Écran Public */}
      <Card padding="sm" className="shrink-0 flex flex-wrap items-center justify-between gap-2">
        <form onSubmit={sendFlash} className="flex flex-1 min-w-[220px] items-center gap-2">
          <label htmlFor="admin-public-flash" className="sr-only">
            Message flash Écran Public
          </label>
          <input
            id="admin-public-flash"
            type="text"
            value={flashText}
            onChange={(e) => setFlashText(e.target.value)}
            placeholder="Message flash vers l'Écran Public…"
            className={`${fieldInputClass} flex-1 min-w-0`}
          />
          <Button type="submit" variant="primary" size="md" disabled={!flashText.trim()}>
            <Megaphone size={15} aria-hidden="true" />
            <span>Diffuser</span>
          </Button>
          {activeFlash && (
            <Button type="button" variant="danger" size="icon" onClick={() => void clearFlash()} aria-label="Effacer le message flash">
              <Trash2 size={15} aria-hidden="true" />
            </Button>
          )}
        </form>

        <div className="flex items-center gap-2 shrink-0">
          <Button size="md" variant="secondary" onClick={onToggleTheme}>
            {isLightTheme ? <Moon size={15} aria-hidden="true" /> : <Sun size={15} aria-hidden="true" />}
            <span>{isLightTheme ? 'Sombre' : 'Clair'}</span>
          </Button>
          {!isMobileDevice && (
            <Button variant="primary" size="md" onClick={onOpenPublicWindow}>
              <MonitorUp size={15} aria-hidden="true" />
              <span>Ouvrir le projecteur</span>
            </Button>
          )}
        </div>
      </Card>

      {/* Aperçu direct sur PC/Tablette ou télécommande épurée sur cellulaire */}
      {isMobileDevice ? (
        <ScrollZone className="flex-1 min-h-0">
          <Card padding="md" className="space-y-3">
            <span className={fieldLabelClass}>Télécommande Écran Public</span>
            <p className="text-xs text-app-text-muted">
              Diffusez des annonces en direct sur le téléviseur ou projecteur connecté au PC hôte.
            </p>
            {activeFlash ? (
              <div className="p-3 rounded-xl bg-app-primary-soft border border-app-primary-soft-border text-app-primary-ink text-sm font-display font-bold">
                Affiché actuellement : {activeFlash}
              </div>
            ) : (
              <p className="text-xs text-app-text-muted">Aucun message flash affiché actuellement.</p>
            )}
          </Card>
        </ScrollZone>
      ) : (
        <div className="flex-1 min-h-0 flex flex-col overflow-hidden rounded-2xl border border-app-card-border bg-app-card p-2">
          {children}
        </div>
      )}
    </div>
  );
}
