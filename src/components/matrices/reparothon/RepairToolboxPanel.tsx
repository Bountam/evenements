import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertOctagon,
  BookOpenCheck,
  Check,
  Copy,
  KeyRound,
  Maximize2,
  Search,
  Terminal,
  Wrench
} from 'lucide-react';
import Card from '../../shared/Card';
import Button from '../../shared/Button';
import Badge, { type BadgeTone } from '../../shared/Badge';
import EmptyState from '../../shared/EmptyState';
import Modal from '../../shared/Modal';
import type { GuideCommand, RepairTicket } from '../../../types';
import {
  BIOS_KEYS_CATALOG,
  ERROR_CODES_CATALOG,
  QUICK_COMMANDS_CATALOG,
  findBiosEntryForTicket,
  type BiosKeyEntry,
  type ErrorCodeEntry,
  type ToolboxCommandEntry
} from '../../../data/boiteAOutils';
import { scoreFuzzyMatch } from '../../../utils/encyclopedieSearch';

export type ToolboxSubTab = 'bios' | 'commands' | 'errors';

interface RepairToolboxPanelProps {
  ticket: RepairTicket;
  initialSubTab?: ToolboxSubTab;
  initialQuery?: string;
  onOpenGuide?: (guideId: string) => void;
}

const RISK_META: Record<GuideCommand['risk'], { label: string; tone: BadgeTone }> = {
  lecture: { label: 'Lecture seule', tone: 'info' },
  modification: { label: 'Modifie le système', tone: 'warning' },
  destructif: { label: 'Action risquée', tone: 'danger' }
};

const OS_LABELS: Record<'windows' | 'linux' | 'mac' | 'bios' | 'hardware', string> = {
  windows: 'Windows',
  linux: 'Linux',
  mac: 'macOS',
  bios: 'BIOS / UEFI',
  hardware: 'Matériel'
};

export default function RepairToolboxPanel({
  ticket,
  initialSubTab = 'bios',
  initialQuery = '',
  onOpenGuide
}: RepairToolboxPanelProps) {
  const [subTab, setSubTab] = useState<ToolboxSubTab>(initialSubTab);
  const [query, setQuery] = useState(initialQuery);
  const [osFilter, setOsFilter] = useState<'all' | 'windows' | 'linux' | 'mac' | 'hardware'>('all');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [zoomedCommand, setZoomedCommand] = useState<ToolboxCommandEntry | null>(null);

  useEffect(() => {
    setSubTab(initialSubTab);
  }, [initialSubTab]);

  useEffect(() => {
    if (initialQuery !== undefined) {
      setQuery(initialQuery);
    }
  }, [initialQuery]);

  const detectedBios = useMemo(() => findBiosEntryForTicket(ticket), [ticket]);

  const filteredBios: BiosKeyEntry[] = useMemo(() => {
    const q = query.trim();
    const list = !q
      ? BIOS_KEYS_CATALOG
      : BIOS_KEYS_CATALOG.map((b) => ({
          b,
          s: scoreFuzzyMatch(q, {
            title: b.brand,
            keywords: `${b.aliases.join(' ')} ${b.biosKey} ${b.bootMenuKey} ${b.recoveryKey}`,
            body: b.notes
          })
        }))
          .filter((x) => x.s > 0)
          .sort((a, b) => b.s - a.s)
          .map((x) => x.b);

    if (detectedBios) {
      const idx = list.findIndex((b) => b.id === detectedBios.id);
      if (idx > 0) {
        return [list[idx], ...list.slice(0, idx), ...list.slice(idx + 1)];
      }
    }
    return list;
  }, [query, detectedBios]);

  const filteredCommands: ToolboxCommandEntry[] = useMemo(() => {
    const q = query.trim();
    const byOs = QUICK_COMMANDS_CATALOG.filter(
      (c) => osFilter === 'all' || c.os === osFilter
    );
    if (!q) return byOs;
    return byOs
      .map((c) => ({
        c,
        s: scoreFuzzyMatch(q, {
          title: c.label,
          code: c.command,
          keywords: `${c.os} ${c.category}`,
          body: c.explanation
        })
      }))
      .filter((x) => x.s > 0)
      .sort((a, b) => b.s - a.s)
      .map((x) => x.c);
  }, [query, osFilter]);

  const filteredErrors: ErrorCodeEntry[] = useMemo(() => {
    const q = query.trim();
    const byOs = ERROR_CODES_CATALOG.filter(
      (e) => osFilter === 'all' || e.os === osFilter
    );
    if (!q) return byOs;
    return byOs
      .map((e) => ({
        e,
        s: scoreFuzzyMatch(q, {
          title: e.title,
          code: e.code,
          keywords: `${e.os} ${e.keywords.join(' ')}`,
          body: `${e.meaning} ${e.firstAction}`
        })
      }))
      .filter((x) => x.s > 0)
      .sort((a, b) => b.s - a.s)
      .map((x) => x.e);
  }, [query, osFilter]);

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard?.writeText(text);
    } catch {
      // Clipboard indisponible en contexte restreint : afficher tout de même l'état copié ou utiliser Agrandir
    }
    setCopiedId(id);
    window.setTimeout(() => {
      setCopiedId((prev) => (prev === id ? null : prev));
    }, 1800);
  };

  return (
    <div className="space-y-3">
      {/* En-tête de boîte à outils interne */}
      <Card variant="subtle" padding="sm" className="space-y-3">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-app-primary-soft border border-app-primary-soft-border text-app-primary-ink flex items-center justify-center shrink-0">
              <Wrench className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-app-text">Boîte à outils 3 secondes</h3>
              <p className="text-xs text-app-text-muted">
                Références rapides pour le technicien — touches BIOS, commandes et codes d’erreur
              </p>
            </div>
          </div>
          {detectedBios && (
            <Badge tone="primary">Marque détectée : {detectedBios.brand}</Badge>
          )}
        </div>

        {/* Sélecteur des 3 catégories d'outils */}
        <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Outils rapides">
          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'bios'}
            onClick={() => {
              setSubTab('bios');
              setQuery('');
            }}
            className={`px-3 py-2 rounded-xl text-xs font-bold border inline-flex items-center gap-1.5 min-h-[40px] transition-colors ${
              subTab === 'bios'
                ? 'bg-primary text-secondary border-primary'
                : 'bg-app-card text-app-text border-app-card-border hover:bg-app-surface-subtle'
            }`}
          >
            <KeyRound className="w-3.5 h-3.5" />
            Touches BIOS ({filteredBios.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'commands'}
            onClick={() => {
              setSubTab('commands');
              setQuery('');
            }}
            className={`px-3 py-2 rounded-xl text-xs font-bold border inline-flex items-center gap-1.5 min-h-[40px] transition-colors ${
              subTab === 'commands'
                ? 'bg-primary text-secondary border-primary'
                : 'bg-app-card text-app-text border-app-card-border hover:bg-app-surface-subtle'
            }`}
          >
            <Terminal className="w-3.5 h-3.5" />
            Commandes ({filteredCommands.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'errors'}
            onClick={() => {
              setSubTab('errors');
              setQuery('');
            }}
            className={`px-3 py-2 rounded-xl text-xs font-bold border inline-flex items-center gap-1.5 min-h-[40px] transition-colors ${
              subTab === 'errors'
                ? 'bg-primary text-secondary border-primary'
                : 'bg-app-card text-app-text border-app-card-border hover:bg-app-surface-subtle'
            }`}
          >
            <AlertOctagon className="w-3.5 h-3.5" />
            Codes d’erreur ({filteredErrors.length})
          </button>
        </div>

        {/* Recherche instantanée + filtre OS si Commandes ou Codes */}
        <div className="flex flex-col sm:flex-row gap-2">
          <div className="relative flex-1 min-w-0">
            <Search className="w-4 h-4 text-app-text-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={
                subTab === 'bios'
                  ? 'Filtrer par marque (Lenovo, Dell, Surface, Mac M1…)'
                  : subTab === 'commands'
                    ? 'Chercher une commande (bcdboot, smartctl, battery, dns…)'
                    : 'Chercher un code (0x7B, SMART C5, grub rescue, 3F0…)'
              }
              aria-label="Rechercher dans la boîte à outils"
              className="w-full h-10 pl-9 pr-3 rounded-xl bg-app-card border border-app-card-border text-sm text-app-text placeholder:text-app-text-muted focus:outline-none focus:ring-2 focus:ring-primary/40"
            />
          </div>

          {subTab !== 'bios' && (
            <div className="flex flex-wrap gap-1">
              {(
                [
                  { id: 'all', label: 'Tous OS' },
                  { id: 'windows', label: 'Windows' },
                  { id: 'linux', label: 'Linux' },
                  { id: 'mac', label: 'macOS' },
                  ...(subTab === 'errors' ? [{ id: 'hardware', label: 'Matériel' }] : [])
                ] as Array<{ id: 'all' | 'windows' | 'linux' | 'mac' | 'hardware'; label: string }>
              ).map((pill) => (
                <button
                  key={pill.id}
                  type="button"
                  onClick={() => setOsFilter(pill.id)}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold border min-h-[40px] transition-colors ${
                    osFilter === pill.id
                      ? 'bg-app-primary-soft border-app-primary-soft-border text-app-primary-ink'
                      : 'bg-app-card border-app-card-border text-app-text-muted hover:text-app-text'
                  }`}
                >
                  {pill.label}
                </button>
              ))}
            </div>
          )}
        </div>
      </Card>

      {/* Contenu BIOS */}
      {subTab === 'bios' && (
        <div className="space-y-2.5">
          {filteredBios.length === 0 ? (
            <EmptyState
              icon={KeyRound}
              title="Aucune marque trouvée"
              description="Essaie un autre mot-clé comme ThinkPad, HP, ASUS ou Mac."
            />
          ) : (
            filteredBios.map((entry) => {
              const isDetected = detectedBios?.id === entry.id;
              return (
                <Card
                  key={entry.id}
                  variant={isDetected ? 'highlight' : 'default'}
                  padding="sm"
                  className="space-y-2.5"
                >
                  <div className="flex items-start justify-between gap-2 flex-wrap">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h4 className="text-sm font-extrabold text-app-text">{entry.brand}</h4>
                      {isDetected && <Badge tone="primary">Appareil du ticket</Badge>}
                    </div>
                    {entry.guideId && onOpenGuide && (
                      <Button
                        variant="subtle"
                        size="sm"
                        onClick={() => onOpenGuide(entry.guideId!)}
                      >
                        <BookOpenCheck className="w-3.5 h-3.5" />
                        Ouvrir la fiche
                      </Button>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <div className="rounded-xl bg-app-surface-subtle border border-app-card-border p-2.5">
                      <p className="text-xs text-app-text-muted font-medium">BIOS / UEFI</p>
                      <p className="text-sm font-extrabold text-app-text mt-0.5">{entry.biosKey}</p>
                    </div>
                    <div className="rounded-xl bg-app-surface-subtle border border-app-card-border p-2.5">
                      <p className="text-xs text-app-text-muted font-medium">Menu de démarrage (USB)</p>
                      <p className="text-sm font-extrabold text-app-primary-ink mt-0.5">
                        {entry.bootMenuKey}
                      </p>
                    </div>
                    <div className="rounded-xl bg-app-surface-subtle border border-app-card-border p-2.5">
                      <p className="text-xs text-app-text-muted font-medium">Récupération</p>
                      <p className="text-sm font-bold text-app-text mt-0.5">{entry.recoveryKey}</p>
                    </div>
                  </div>

                  <p className="text-xs text-app-text-muted leading-relaxed">{entry.notes}</p>
                </Card>
              );
            })
          )}
        </div>
      )}

      {/* Contenu Commandes */}
      {subTab === 'commands' && (
        <div className="space-y-2.5">
          {filteredCommands.length === 0 ? (
            <EmptyState
              icon={Terminal}
              title="Aucune commande trouvée"
              description="Essaie ipconfig, sfc, smartctl, lsblk, bcdboot ou ddrescue."
            />
          ) : (
            filteredCommands.map((cmd) => {
              const riskMeta = RISK_META[cmd.risk];
              const isCopied = copiedId === cmd.id;
              return (
                <Card key={cmd.id} padding="sm" className="space-y-2.5">
                  <div className="flex items-start justify-between gap-2 flex-wrap">
                    <div className="space-y-1 min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <Badge tone="neutral">{OS_LABELS[cmd.os]}</Badge>
                        <Badge tone={riskMeta.tone}>{riskMeta.label}</Badge>
                        <span className="text-xs text-app-text-muted">{cmd.category}</span>
                      </div>
                      <h4 className="text-sm font-bold text-app-text">{cmd.label}</h4>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <Button
                        variant="subtle"
                        size="sm"
                        onClick={() => void handleCopy(cmd.id, cmd.command)}
                      >
                        {isCopied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                        {isCopied ? 'Copié' : 'Copier'}
                      </Button>
                      <Button
                        variant="subtle"
                        size="sm"
                        onClick={() => setZoomedCommand(cmd)}
                        aria-label={`Agrandir la commande ${cmd.label}`}
                      >
                        <Maximize2 className="w-3.5 h-3.5" />
                        Agrandir
                      </Button>
                    </div>
                  </div>

                  <div className="rounded-xl bg-app-surface-subtle border border-app-card-border px-3 py-2">
                    <code className="block font-mono text-xs sm:text-sm text-app-text whitespace-pre-wrap break-all select-all">
                      {cmd.command}
                    </code>
                  </div>

                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <p className="text-xs text-app-text-muted leading-relaxed">{cmd.explanation}</p>
                    {cmd.guideId && onOpenGuide && (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => onOpenGuide(cmd.guideId!)}
                      >
                        <BookOpenCheck className="w-3.5 h-3.5" />
                        Ouvrir la fiche
                      </Button>
                    )}
                  </div>
                </Card>
              );
            })
          )}
        </div>
      )}

      {/* Contenu Codes d'erreur */}
      {subTab === 'errors' && (
        <div className="space-y-2.5">
          {filteredErrors.length === 0 ? (
            <EmptyState
              icon={AlertOctagon}
              title="Aucun code trouvé"
              description="Essaie 0x7B, WHEA, SMART, grub rescue, 3F0 ou BitLocker."
            />
          ) : (
            filteredErrors.map((err) => (
              <Card key={err.id} padding="sm" className="space-y-2">
                <div className="flex items-start justify-between gap-2 flex-wrap">
                  <div className="space-y-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <Badge tone="danger">{OS_LABELS[err.os]}</Badge>
                      <code className="font-mono text-xs sm:text-sm font-bold text-app-text break-all">
                        {err.code}
                      </code>
                    </div>
                    <h4 className="text-sm font-extrabold text-app-text">{err.title}</h4>
                  </div>
                  {err.guideId && onOpenGuide && (
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => onOpenGuide(err.guideId!)}
                    >
                      <BookOpenCheck className="w-3.5 h-3.5" />
                      Ouvrir la fiche
                    </Button>
                  )}
                </div>

                <p className="text-xs text-app-text-muted leading-relaxed">{err.meaning}</p>

                <div className="rounded-xl bg-app-primary-soft border border-app-primary-soft-border px-3 py-2 text-xs text-app-primary-ink font-medium">
                  <span className="font-bold">Premier réflexe : </span>
                  {err.firstAction}
                </div>
              </Card>
            ))
          )}
        </div>
      )}

      {/* Modale plein écran lisible à 1 mètre pour recopier une commande sur le PC du participant */}
      <Modal
        isOpen={Boolean(zoomedCommand)}
        onClose={() => setZoomedCommand(null)}
        title={zoomedCommand?.label || 'Commande à recopier'}
        icon={Terminal}
        maxWidth="max-w-3xl"
      >
        {zoomedCommand && (
          <div className="space-y-4">
            <div className="flex items-center gap-2 flex-wrap">
              <Badge tone="neutral">{OS_LABELS[zoomedCommand.os]}</Badge>
              <Badge tone={RISK_META[zoomedCommand.risk].tone}>
                {RISK_META[zoomedCommand.risk].label}
              </Badge>
            </div>

            <div className="rounded-2xl bg-app-surface-subtle border-2 border-app-primary-soft-border p-5">
              <code className="block font-mono text-xl sm:text-2xl font-bold text-app-text whitespace-pre-wrap break-all leading-relaxed select-all">
                {zoomedCommand.command}
              </code>
            </div>

            <p className="text-sm text-app-text-muted leading-relaxed">
              {zoomedCommand.explanation}
            </p>

            <div className="flex items-center justify-end gap-2">
              <Button
                variant="secondary"
                size="md"
                onClick={() => void handleCopy(zoomedCommand.id, zoomedCommand.command)}
              >
                {copiedId === zoomedCommand.id ? (
                  <Check className="w-4 h-4" />
                ) : (
                  <Copy className="w-4 h-4" />
                )}
                {copiedId === zoomedCommand.id ? 'Copié dans le presse-papiers' : 'Copier'}
              </Button>
              <Button variant="primary" size="md" onClick={() => setZoomedCommand(null)}>
                Fermer
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
