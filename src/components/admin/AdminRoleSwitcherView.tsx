import React, { useEffect, useState } from 'react';
import {
  ClipboardList,
  GraduationCap,
  HandHeart,
  MonitorSmartphone,
  ShieldCheck,
  Timer,
  UserCheck,
  Wrench
} from 'lucide-react';
import type { EventSettings, Technician, WorkRole } from '../../types';
import { db } from '../../db';
import { getAvailableRolesForEvent, WORK_ROLE_LABELS } from '../../utils/modeLock';
import Card from '../shared/Card';
import Button from '../shared/Button';
import ScrollZone from '../shared/ScrollZone';

interface AdminRoleSwitcherViewProps {
  event: EventSettings;
  onSwitchRole: (role: WorkRole, techId?: string) => void;
}

const ROLE_META: Record<
  Exclude<WorkRole, 'admin' | 'ecran_public'>,
  { description: string; icon: React.ComponentType<{ size?: number; className?: string }> }
> = {
  accueil: {
    description: 'Inscrire les visiteurs, trier les besoins et gérer la file.',
    icon: ClipboardList
  },
  reparateur: {
    description: 'Prendre un appareil, suivre le diagnostic et clôturer.',
    icon: Wrench
  },
  assistant: {
    description: "Répondre aux demandes d'aide et orienter vers les tables.",
    icon: HandHeart
  },
  juge: {
    description: 'Chronométrer les pistes et lancer les départs groupés.',
    icon: Timer
  },
  formateur: {
    description: 'Évaluer les apprenants Avant / Pendant / Après.',
    icon: GraduationCap
  },
  kiosque_formulaire: {
    description: 'Vue libre-service pour le visiteur (verrouillable par PIN).',
    icon: MonitorSmartphone
  }
};

export default function AdminRoleSwitcherView({ event, onSwitchRole }: AdminRoleSwitcherViewProps) {
  const roles = getAvailableRolesForEvent(event.type);
  const [technicians, setTechnicians] = useState<Technician[]>([]);
  const [pickingTech, setPickingTech] = useState(false);

  useEffect(() => {
    if (!roles.includes('reparateur')) return;
    db.technicians
      .where('eventId')
      .equals(event.id)
      .toArray()
      .then((list) => setTechnicians(list))
      .catch(() => setTechnicians([]));
  }, [event.id, roles]);

  const handleRoleClick = (role: WorkRole) => {
    if (role === 'reparateur' && technicians.length > 0 && !pickingTech) {
      setPickingTech(true);
      return;
    }
    onSwitchRole(role);
  };

  return (
    <div className="flex-1 min-h-0 flex flex-col gap-3">
      <div className="shrink-0 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="font-display font-bold text-lg sm:text-xl text-app-text">
            Basculer vers un poste terrain
          </h2>
          <p className="text-xs text-app-text-muted">
            Un tap suffit — le bouton « Retour Admin » reste disponible sans code PIN.
          </p>
        </div>
      </div>

      <ScrollZone className="flex-1 min-h-0">
        {pickingTech ? (
          <Card padding="md" className="space-y-4 max-w-2xl">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Wrench size={18} className="text-app-primary-ink" aria-hidden="true" />
                <h3 className="font-display font-bold text-base text-app-text">
                  Ouvrir l'espace Réparateur sous quel poste ?
                </h3>
              </div>
              <Button size="sm" variant="ghost" onClick={() => setPickingTech(false)}>
                Annuler
              </Button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {technicians.map((tech) => (
                <button
                  key={tech.id}
                  type="button"
                  onClick={() => onSwitchRole('reparateur', tech.id)}
                  className="min-h-12 p-3 rounded-xl bg-app-surface-subtle border border-app-card-border hover:border-app-primary-soft-border text-left flex items-center justify-between gap-2 cursor-pointer"
                >
                  <div className="min-w-0">
                    <span className="font-display font-bold text-sm text-app-text block truncate">
                      {tech.name}
                    </span>
                    <span className="text-micro text-app-text-muted block truncate">
                      {tech.tableNumber ? `Table ${tech.tableNumber}` : 'Table mobile'}
                    </span>
                  </div>
                  <UserCheck size={16} className="text-app-primary-ink shrink-0" aria-hidden="true" />
                </button>
              ))}
            </div>

            <div className="pt-2 border-t border-app-card-border">
              <Button variant="primary" size="md" onClick={() => onSwitchRole('reparateur')} className="w-full sm:w-auto">
                <ShieldCheck size={15} aria-hidden="true" />
                <span>Ouvrir sans fiche assignée</span>
              </Button>
            </div>
          </Card>
        ) : (
          <div className="grid grid-cols-2 md:grid-cols-3 court:grid-cols-4 gap-3 pb-2">
            {roles.map((role) => {
              const meta = ROLE_META[role as Exclude<WorkRole, 'admin' | 'ecran_public'>];
              if (!meta) return null;
              const Icon = meta.icon;
              return (
                <button
                  key={role}
                  type="button"
                  onClick={() => handleRoleClick(role)}
                  className="min-h-24 sm:min-h-28 court:min-h-20 p-3.5 sm:p-5 rounded-2xl surface-card hover:border-app-primary-soft-border text-left flex flex-col justify-between gap-2.5 cursor-pointer transition-colors duration-150"
                >
                  <div className="w-10 h-10 rounded-xl bg-app-primary-soft border border-app-primary-soft-border text-app-primary-ink flex items-center justify-center shrink-0">
                    <Icon size={20} aria-hidden="true" />
                  </div>
                  <div className="space-y-1 min-w-0">
                    <span className="font-display font-bold text-sm sm:text-base text-app-text block leading-tight">
                      {WORK_ROLE_LABELS[role]}
                    </span>
                    <span className="text-xs text-app-text-muted block leading-snug max-sm:hidden court:hidden">
                      {meta.description}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </ScrollZone>
    </div>
  );
}
