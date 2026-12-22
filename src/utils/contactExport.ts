import { db } from '../db';
import { buildXlsxBlob } from './excel';
import { saveFile } from './saveFile';
import type { ContactSource, EventSettings } from '../types';
import { CONTACT_EXPORT_HEADER, contactExportCells, protectFormula, readContact } from './contact';

const SOURCE_LABELS: Record<ContactSource, string> = {
  kiosque_concours: 'Concours',
  reparothon: 'Réparothon',
  install_fest_linux: 'Install Fest',
  activite: 'Activité',
  sondage_benevole: 'Sondage bénévole'
};

const isoDate = (ms: number) => (ms ? new Date(ms).toISOString().slice(0, 10) : '');

// Source d'une fiche : celle du formulaire commun, sinon déduite de l'activité (anciennes fiches)
const sourceOf = (record: { extraData?: Record<string, any> }, event: EventSettings): string => {
  const stored = record.extraData?.contact?.source || record.extraData?.source;
  if (stored && stored in SOURCE_LABELS) return SOURCE_LABELS[stored as ContactSource];
  if (event.type === 'kiosque_concours') return SOURCE_LABELS.kiosque_concours;
  if (event.type === 'reparothon') return SOURCE_LABELS.reparothon;
  if (event.type === 'install_fest_linux') return SOURCE_LABELS.install_fest_linux;
  return SOURCE_LABELS.activite;
};

export const ALL_CONTACTS_HEADER = ['Activité', "Date de l'activité", 'Source', ...CONTACT_EXPORT_HEADER, "Date d'inscription"];

// Toutes les personnes de toutes les activités, une ligne par fiche, pour filtrer les bénévoles dans Excel
export async function buildAllContactsRows(): Promise<string[][]> {
  const [events, participants, tickets, attendees] = await Promise.all([
    db.events.toArray(),
    db.participants.toArray(),
    db.tickets.toArray(),
    db.attendees.toArray()
  ]);
  const eventsById = new Map(events.map((e) => [e.id, e]));
  const rows: Array<{ at: number; cells: string[] }> = [];
  const add = (record: any, at: number) => {
    const event = eventsById.get(record.eventId);
    if (!event) return;
    rows.push({ at, cells: [event.name, event.date, sourceOf(record, event), ...contactExportCells(readContact(record)), isoDate(at)] });
  };
  const linkedAttendeeIds = new Set<string>(
    tickets
      .map((t) => t.extraData?.preRegisteredAttendeeId)
      .filter((id): id is string => typeof id === 'string' && id.length > 0)
  );
  const seenTicketPersonKeys = new Set<string>();

  participants.forEach((p) => add(p, p.registeredAt));
  tickets.forEach((t) => {
    // Éviter le double export si un préinscrit ou un lot dépose plusieurs appareils dans le même événement
    const preId = typeof t.extraData?.preRegisteredAttendeeId === 'string' ? t.extraData.preRegisteredAttendeeId : '';
    const batchId = typeof t.extraData?.batchId === 'string' ? t.extraData.batchId : '';
    const dedupKey = preId
      ? `${t.eventId}|pre:${preId}`
      : batchId
        ? `${t.eventId}|lot:${batchId}`
        : '';
    if (dedupKey) {
      if (seenTicketPersonKeys.has(dedupKey)) return;
      seenTicketPersonKeys.add(dedupKey);
    }
    add(t, t.createdAt);
  });
  attendees.forEach((a) => {
    if (a.extraData?.odooStatus === 'Annulé') return;
    if (linkedAttendeeIds.has(a.id)) return;
    add(a, a.registeredAt);
  });
  return rows.sort((a, b) => b.at - a.at).map((r) => r.cells.map((c) => protectFormula(c)));
}

// Onglet unique « Contacts »
export async function downloadAllContactsXlsx(): Promise<number> {
  const rows = await buildAllContactsRows();
  const blob = await buildXlsxBlob([{ name: 'Contacts', rows: [ALL_CONTACTS_HEADER, ...rows] }]);
  // Même enregistrement que les exports par activité : téléchargement sur PC, Documents/Insertech sur Android
  const saved = await saveFile(
    `contacts_insertech_${new Date().toISOString().slice(0, 10)}.xlsx`,
    blob
  );
  // -1 : l'enregistrement a échoué sur Android (le message d'erreur est déjà affiché)
  return saved === 'enregistre' ? rows.length : -1;
}
