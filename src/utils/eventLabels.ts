import type { EventType } from '../types';

export const EVENT_TYPE_LABELS: Record<EventType, string> = {
  reparothon: 'Réparothon',
  formation_reparothon: 'Formation Réparothon',
  fresque_numerique: 'Fresque du Numérique',
  prolonger_vie_ordi: "Prolonger la vie d'un ordinateur",
  kiosque_concours: 'Kiosque-concours : Assemblage',
  install_fest_linux: 'Install Fest : Linux',
  conference_pollution: 'Conférence : Pollution Numérique',
  communaute_pratique: 'Communauté de pratique'
};

/** Retourne le libellé français officiel d'un type d'événement. */
export function getEventTypeLabel(type: string): string {
  return EVENT_TYPE_LABELS[type as EventType] ?? type.replace(/_/g, ' ');
}
