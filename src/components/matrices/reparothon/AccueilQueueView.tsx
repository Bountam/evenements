import React, { useState } from 'react';
import { CheckCircle2, Clock, HandHeart, Megaphone, PackagePlus, Search, Users, Wrench } from 'lucide-react';
import type { EventSettings, RepairTicket, Technician } from '../../../types';
import { networkManager } from '../../../network';
import { TICKET_STATUS_LABELS } from '../../../utils/repairLexicon';
import Badge from '../../shared/Badge';
import Button from '../../shared/Button';
import Card from '../../shared/Card';
import EmptyState from '../../shared/EmptyState';
import KpiFilterBar from '../../shared/KpiFilterBar';
import ScrollZone from '../../shared/ScrollZone';
import { showToast } from '../../shared/Toast';

interface AccueilQueueViewProps {
  event: EventSettings;
  tickets: RepairTicket[];
  technicians: Technician[];
  onReload: () => Promise<void>;
  onAddDeviceForVisitor: (ticket: RepairTicket) => void;
}

export default function AccueilQueueView({
  event,
  tickets,
  technicians,
  onReload,
  onAddDeviceForVisitor
}: AccueilQueueViewProps) {
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<'all' | 'waiting' | 'active' | 'done'>('all');

  const waitingCount = tickets.filter((t) => t.status === 'en_attente').length;
  const activeCount = tickets.filter((t) => t.status === 'assigne' || t.status === 'en_cours').length;
  const doneCount = tickets.filter((t) => ['repare', 'semi_repare', 'non_reparable', 'abandonne'].includes(t.status)).length;
  const freeTechsCount = Math.max(1, technicians.filter((t) => t.status === 'libre').length);
  const estimatedWaitMin = waitingCount === 0 ? 0 : Math.max(5, Math.round((waitingCount / freeTechsCount) * 30));

  const filtered = tickets.filter((t) => {
    const q = search.trim().toLowerCase();
    const matchesSearch =
      !q ||
      t.visitorName.toLowerCase().includes(q) ||
      t.objectName.toLowerCase().includes(q) ||
      (t.assignedTechName || '').toLowerCase().includes(q);
    if (!matchesSearch) return false;
    if (filter === 'waiting') return t.status === 'en_attente';
    if (filter === 'active') return t.status === 'assigne' || t.status === 'en_cours';
    if (filter === 'done') return ['repare', 'semi_repare', 'non_reparable', 'abandonne'].includes(t.status);
    return true;
  });

  const handleCallToTable = async (ticket: RepairTicket) => {
    const tech = technicians.find((tc) => tc.id === ticket.assignedTechId);
    const tableNum = ticket.extraData?.tableNumber ?? tech?.tableNumber ?? '?';
    try {
      const updated: RepairTicket = {
        ...ticket,
        updatedAt: Date.now(),
        extraData: {
          ...(ticket.extraData || {}),
          tableNumber: tableNum,
          tableCallAt: Date.now()
        }
      };
      await networkManager.writeToDatabase('tickets', 'put', updated);
      const channel = new BroadcastChannel(`insertech_reparothon_sync_${event.id}`);
      channel.postMessage({ type: 'TABLE_CALL', ticketId: ticket.id, tableNumber: tableNum });
      channel.close();
      await onReload();
      showToast(`Appel envoyé sur l'Écran Public (Table ${tableNum}) !`, 'success');
    } catch (err) {
      console.error(err);
    }
  };

  return (
    <Card
      padding="sm"
      className="h-full min-h-0 flex flex-col gap-3 sm:p-5 court:p-3 court:grid court:grid-cols-[minmax(0,0.40fr)_minmax(0,0.60fr)] court:gap-3"
    >
      {/* Colonne de contrôle : titre, recherche et KPIs filtrants */}
      <div className="shrink-0 flex flex-col gap-2.5 court:min-h-0">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-app-card-border">
          <div>
            <span className="text-micro font-bold text-app-primary-ink block">
              Animateur d'accueil
            </span>
            <h3 className="text-base sm:text-lg font-display font-bold text-app-text leading-tight">
              File d'attente & Tables ({filtered.length})
            </h3>
          </div>
          <Badge tone="neutral">
            <Clock size={12} className="text-app-primary-ink" aria-hidden="true" />
            <span>Attente : ~{estimatedWaitMin} min</span>
          </Badge>
        </div>

        <KpiFilterBar
          className="clavier:hidden"
          ariaLabel="Filtrer la file d'attente"
          items={[
            { id: 'all', label: 'Tous', value: tickets.length, tone: 'primary', active: filter === 'all', onClick: () => setFilter('all'), icon: Users },
            { id: 'waiting', label: 'En attente', value: waitingCount, tone: 'neutral', active: filter === 'waiting', onClick: () => setFilter('waiting'), icon: Clock },
            { id: 'active', label: 'Aux tables', value: activeCount, tone: 'warning', active: filter === 'active', onClick: () => setFilter('active'), icon: Wrench },
            { id: 'done', label: 'Terminés', value: doneCount, tone: 'success', active: filter === 'done', onClick: () => setFilter('done'), icon: CheckCircle2 }
          ]}
        />

        <div className="relative w-full">
          <Search size={15} className="absolute left-3 top-3.5 text-app-text-muted" aria-hidden="true" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Rechercher un visiteur ou appareil..."
            aria-label="Rechercher un visiteur ou appareil"
            className="w-full min-h-11 bg-app-input border border-app-input-border rounded-xl pl-9 pr-3 py-2 text-xs sm:text-sm text-app-text focus:outline-none focus:border-primary"
          />
        </div>
      </div>

      {/* Colonne de contenu : file défilable unique */}
      <div className="flex-1 min-h-0 flex flex-col">
        {filtered.length === 0 ? (
          <div className="flex-1 flex items-center justify-center">
            <EmptyState
              icon={Users}
              title="Aucun visiteur dans cette vue"
              description="Ajustez le filtre ou inscrivez un participant depuis la console d'accueil."
              actionLabel={filter !== 'all' || search ? 'Afficher tous' : undefined}
              onAction={filter !== 'all' || search ? () => { setFilter('all'); setSearch(''); } : undefined}
              className="w-full rounded-xl"
            />
          </div>
        ) : (
          <ScrollZone className="flex-1 min-h-0 space-y-2.5 pr-1">
            {filtered.map((t) => {
              const waitMin = Math.max(0, Math.round((Date.now() - t.createdAt) / 60000));
              const tech = technicians.find((tc) => tc.id === t.assignedTechId);
              const tableNum = t.extraData?.tableNumber ?? tech?.tableNumber;
              const isVolunteerCandidate = Boolean(t.extraData?.contact?.wantsToVolunteer);
              const visitorPronouns =
                typeof t.extraData?.contact?.pronouns === 'string'
                  ? t.extraData.contact.pronouns.trim()
                  : '';
              return (
                <Card
                  key={t.id}
                  variant="subtle"
                  padding="sm"
                  className="rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <h4 className="font-bold font-display text-app-text text-base leading-tight">
                        {t.visitorName}
                      </h4>
                      {visitorPronouns && (
                        <span className="text-xs text-app-text-muted">({visitorPronouns})</span>
                      )}
                      <Badge tone="primary">{t.objectName}</Badge>
                      {isVolunteerCandidate && (
                        <Badge tone="primary">
                          <HandHeart size={11} aria-hidden="true" />
                          <span>Futur bénévole</span>
                        </Badge>
                      )}
                    </div>
                    <p className="text-xs text-app-text-muted">
                      {t.status === 'en_attente'
                        ? `En attente depuis ${waitMin} min`
                        : t.assignedTechName
                          ? `${tableNum ? `Table ${tableNum} • ` : ''}${t.assignedTechName}`
                          : `Statut : ${TICKET_STATUS_LABELS[t.status]}`}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {(t.status === 'assigne' || t.status === 'en_cours') && (
                      <Button
                        variant="primary"
                        size="sm"
                        className="rounded-lg"
                        onClick={() => handleCallToTable(t)}
                      >
                        <Megaphone size={14} aria-hidden="true" />
                        <span>Appeler à la Table {tableNum ?? '?'}</span>
                      </Button>
                    )}
                    <Button
                      variant="secondary"
                      size="sm"
                      className="rounded-lg"
                      onClick={() => onAddDeviceForVisitor(t)}
                    >
                      <PackagePlus size={14} className="text-app-primary-ink" aria-hidden="true" />
                      <span>+ Ajouter un appareil à ce visiteur</span>
                    </Button>
                  </div>
                </Card>
              );
            })}
          </ScrollZone>
        )}
      </div>
    </Card>
  );
}
