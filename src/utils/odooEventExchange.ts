import { db } from '../db';
import type {
  ContactInfo,
  ContactSource,
  EventSettings,
  EventStatus,
  EventType,
  GenericAttendee,
  OdooEventMetadata,
  OdooTicketMeta,
  Participant,
  RepairTicket,
  Technician
} from '../types';
import {
  formatPhone,
  fullName,
  isValidEmail,
  normalizeEmail,
  normalizePhone,
  readContact,
  splitDisplayName
} from './contact';
import { buildCsvBlob } from './csv';
import { buildXlsxBlob, type ExcelCellInput } from './excel';
import { defaultStatusForDate, resolveEventStatus, todayIsoDate } from './eventStatus';
import { saveFile, type SaveFileResult } from './saveFile';

/**
 * Format épuré Odoo 17 CE (`event.event`, 12 colonnes + `id` externe = 13 colonnes)
 * avec les noms techniques exacts générés par « Je veux mettre à jour les données ».
 * Les étiquettes sont jointes par des virgules sur la ligne unique de l'événement (aucune ligne de continuation).
 */
export const ODOO_EVENT_HEADERS = [
  'id',
  'name',
  'stage_id',
  'event_type_id',
  'tag_ids',
  'website_id',
  'is_published',
  'lang',
  'date_begin',
  'date_end',
  'address_id',
  'user_id',
  'organizer_id'
] as const;

/**
 * Format dédié Odoo 17 CE (`event.registration`, 8 colonnes) compatible avec
 * « Je veux mettre à jour les données (export compatible avec l'import) ».
 */
export const ODOO_REGISTRATION_HEADERS = [
  'id',
  'event_id/id',
  'event_ticket_id/id',
  'email',
  'name',
  'state',
  'phone',
  'registration_answer_ids'
] as const;

export type OdooRegistrationStatus = 'Inscrit' | 'Présent' | 'Annulé';

export interface OdooParsedRegistration {
  row: number;
  odooRegistrationId?: string;
  odooEventExternalId?: string;
  odooTicketExternalId?: string;
  name: string;
  status: OdooRegistrationStatus;
  ticketName: string;
  isVolunteerTicket: boolean;
  email: string;
  phone: string;
  rawPhone: string;
  postalCode: string;
  consentActivity: boolean;
  rawAnswers: string[];
  extraAnswers: string[];
}

export interface ImportIssue {
  row: number;
  cell: string;
  severity: 'error' | 'warning' | 'info';
  message: string;
  actionTaken: string;
}

export interface OdooParsedEventBlock {
  sourceRow: number;
  /** Indique si le bloc provient d'un fichier `event.registration` (participants seuls) */
  isRegistrationOnly?: boolean;
  odooEventExternalId?: string;
  name: string;
  type: EventType;
  status: EventStatus;
  date: string;
  location: string;
  place: string;
  partner: string;
  tags: string[];
  odooMeta: OdooEventMetadata;
  activeRegistrations: OdooParsedRegistration[];
  cancelledRegistrations: OdooParsedRegistration[];
  duplicatesMerged: number;
  issues: ImportIssue[];
}

const PHONE_CA_STRICT = /^[2-9]\d{2}[2-9]\d{6}$/;
const POSTAL_CA_COMPACT = /^[ABCEGHJ-NPRSTVXY]\d[ABCEGHJ-NPRSTV-Z]\d[ABCEGHJ-NPRSTV-Z]\d$/;

function normalizeHeader(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[’']/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizePersonKey(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

export function registrationIdentityKey(name: string, email: string, phone: string): string {
  const n = normalizePersonKey(name);
  const e = normalizeEmail(email);
  const p = normalizePhone(phone);
  return `${n}|${e || p}`;
}

function findHeaderIndex(normalizedHeaders: string[], candidates: string[]): number {
  for (const cand of candidates) {
    const target = normalizeHeader(cand);
    const idx = normalizedHeaders.indexOf(target);
    if (idx !== -1) return idx;
  }
  return -1;
}

/**
 * Détecte si une matrice correspond à un export Odoo `event.registration` (8 colonnes).
 * Reconnaît la présence de `event_id/id` + (`event_ticket_id/id` ou `registration_answer_ids` ou `name`/`state`)
 * sans colonne principale `Événement` de `event.event`.
 */
export function isOdooRegistrationTable(rows: string[][]): boolean {
  if (!rows || rows.length === 0) return false;
  const headers = rows[0].map(normalizeHeader);

  const hasEventMainCol = headers.some((h) => h === 'evenement' || h === 'event' || h === 'event name');
  if (hasEventMainCol) return false;

  const hasEventRef =
    findHeaderIndex(headers, ['event_id/id', 'Événement/Identifiant', 'Événement/ID externe']) !== -1;
  const hasTicketRef =
    findHeaderIndex(headers, [
      'event_ticket_id/id',
      "Ticket d'événement/Identifiant",
      "Ticket d'événement/ID externe"
    ]) !== -1;
  const hasAnswers =
    findHeaderIndex(headers, ['registration_answer_ids', 'Réponses des participants']) !== -1;
  const hasId = findHeaderIndex(headers, ['id', 'Identifiant', 'ID externe']) !== -1;

  return hasEventRef && (hasTicketRef || hasAnswers || hasId);
}

/**
 * Détecte si une matrice correspond à un export Odoo `event.event` :
 * - nouveau format épuré 12 colonnes (+ `id` externe), ou
 * - ancien format complet 28 colonnes (rétrocompatibilité).
 */
export function isOdooEventTable(rows: string[][]): boolean {
  if (!rows || rows.length === 0) return false;
  if (isOdooRegistrationTable(rows)) return false;

  const headers = rows[0].map(normalizeHeader);
  const hasEventCol = headers.some(
    (h) => h === 'evenement' || h === 'event' || h === 'event name' || h === 'name'
  );
  if (!hasEventCol) return false;

  // Signature ancien format 28 colonnes
  const hasLegacyRelational = headers.some(
    (h) =>
      h.startsWith('participants/') ||
      h.startsWith('attendees/') ||
      h.startsWith("ticket d'evenement/") ||
      h.startsWith('event ticket/')
  );
  if (hasLegacyRelational) return true;

  // Signature format épuré 12 colonnes (+ id) : au moins 3 colonnes Odoo d'événement caractéristiques
  const signatureColumns = [
    ['Étape', 'stage_id', 'Stage'],
    ['Modèle', 'event_type_id', 'Template'],
    ['Étiquettes', 'tag_ids', 'Tags'],
    ['Site Web', 'website_id', 'Website'],
    ['Est publié', 'is_published', 'Is Published'],
    ['Date de début', 'date_begin', 'Start Date'],
    ['Date de fin', 'date_end', 'End Date'],
    ['Responsable', 'user_id', 'Responsible'],
    ['Organisateur', 'organizer_id', 'Organizer']
  ];
  const matchedCount = signatureColumns.filter((aliases) => findHeaderIndex(headers, aliases) !== -1).length;
  return matchedCount >= 3;
}

/**
 * Extrait un code postal canadien depuis une réponse brute, avec correction tolérante
 * des fautes fréquentes sur les chiffres (`O`→`0`, `I`/`L`→`1`, ex. `H1KOK6` → `H1K 0K6`),
 * normalisation majuscules et espacement `A1A 1A1`.
 */
export function tryExtractCanadianPostal(raw: string): { formatted: string; corrected: boolean } | null {
  const compact = raw.toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (compact.length !== 6) return null;

  if (POSTAL_CA_COMPACT.test(compact)) {
    return { formatted: `${compact.slice(0, 3)} ${compact.slice(3)}`, corrected: false };
  }

  const chars = compact.split('');
  let corrected = false;
  for (const idx of [1, 3, 5]) {
    if (chars[idx] === 'O') {
      chars[idx] = '0';
      corrected = true;
    } else if (chars[idx] === 'I' || chars[idx] === 'L') {
      chars[idx] = '1';
      corrected = true;
    }
  }
  const fixed = chars.join('');
  if (POSTAL_CA_COMPACT.test(fixed)) {
    return { formatted: `${fixed.slice(0, 3)} ${fixed.slice(3)}`, corrected };
  }
  return null;
}

function isConsentAnswer(raw: string): boolean {
  const norm = normalizeHeader(raw);
  return (
    norm === "j'accepte" ||
    norm === 'accepte' ||
    norm === 'oui' ||
    norm === 'yes' ||
    norm.startsWith("j'accepte") ||
    norm.includes('consent')
  );
}

function isCorruptedScientificPhone(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return false;
  return /^[+-]?\d+(?:[.,]\d+)?e[+-]?\d+$/i.test(trimmed);
}

function looksLikePhoneAnswer(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed || isCorruptedScientificPhone(trimmed)) return false;
  const digits = trimmed.replace(/\D/g, '');
  if (digits.length < 7 || digits.length > 15) return false;
  if (trimmed.includes('@') || /[a-zA-Z]{2,}/.test(trimmed)) return false;
  return true;
}

/**
 * Déduit le `EventType` Insertech à partir des étiquettes, du modèle et du titre Odoo.
 */
export function detectEventTypeFromOdoo(tagsRaw: string, template: string, eventName: string): EventType {
  const haystack = normalizeHeader(`${tagsRaw} ${template} ${eventName}`);
  if (haystack.includes('formation') && (haystack.includes('reparothon') || haystack.includes('repar'))) {
    return 'formation_reparothon';
  }
  if (haystack.includes('install') && haystack.includes('linux')) {
    return 'install_fest_linux';
  }
  if (haystack.includes('install fest') || haystack.includes('installfest')) {
    return 'install_fest_linux';
  }
  if (haystack.includes('reparothon') || haystack.includes('repair cafe')) {
    return 'reparothon';
  }
  if (haystack.includes('fresque')) {
    return 'fresque_numerique';
  }
  if (haystack.includes('prolonger')) {
    return 'prolonger_vie_ordi';
  }
  if (
    haystack.includes('kiosque') ||
    haystack.includes('concours') ||
    haystack.includes('teardown') ||
    haystack.includes('assemblage')
  ) {
    return 'kiosque_concours';
  }
  if (haystack.includes('conference') || haystack.includes('pollution')) {
    return 'conference_pollution';
  }
  if (haystack.includes('linux')) {
    return 'install_fest_linux';
  }
  return 'communaute_pratique';
}

export function mapOdooStageToStatus(stage: string, isoDate: string): EventStatus {
  const norm = normalizeHeader(stage);
  if (norm.includes('termine') || norm.includes('ended') || norm.includes('fini') || norm.includes('passe')) {
    return 'termine';
  }
  if (norm.includes('en cours') || norm.includes('ongoing') || norm.includes('actif')) {
    return 'en_cours';
  }
  if (norm.includes('archiv') || norm.includes('annul')) {
    return 'archive';
  }
  if (
    norm.includes('nouveau') ||
    norm.includes('annonce') ||
    norm.includes('venir') ||
    norm.includes('new') ||
    norm.includes('booked')
  ) {
    return 'a_venir';
  }
  return defaultStatusForDate(isoDate);
}

export function mapStatusToOdooStage(status: EventStatus, originalStage?: string): string {
  if (originalStage && originalStage.trim()) {
    if (mapOdooStageToStatus(originalStage, '') === status) {
      return originalStage.trim();
    }
  }
  switch (status) {
    case 'a_venir':
      return 'Annoncé';
    case 'en_cours':
      return 'En cours';
    case 'termine':
      return 'Terminé';
    case 'archive':
      return 'Terminé';
  }
}

export function defaultOdooTagForEventType(type: EventType): string {
  switch (type) {
    case 'reparothon':
      return 'RÉPAROTHON';
    case 'formation_reparothon':
      return 'FORMATION RÉPAROTHON';
    case 'fresque_numerique':
      return 'FRESQUE DU NUMÉRIQUE';
    case 'prolonger_vie_ordi':
      return 'PROLONGER LA VIE';
    case 'kiosque_concours':
      return 'KIOSQUE-CONCOURS';
    case 'install_fest_linux':
      return 'INSTALL FEST LINUX';
    case 'conference_pollution':
      return 'CONFÉRENCE';
    case 'communaute_pratique':
      return 'COMMUNAUTÉ DE PRATIQUE';
  }
}

function normalizeOdooRegistrationStatus(raw: string): OdooRegistrationStatus {
  const norm = normalizeHeader(raw);
  if (norm === 'cancel' || norm.includes('annul') || norm.includes('cancel')) return 'Annulé';
  if (
    norm === 'done' ||
    norm.includes('present') ||
    norm.includes('attend') ||
    norm.includes('done') ||
    norm.includes('venu') ||
    norm.includes('termine')
  ) {
    return 'Présent';
  }
  return 'Inscrit';
}

function isVolunteerTicketName(ticketName: string): boolean {
  const norm = normalizeHeader(ticketName);
  return (
    norm.includes('benevole') ||
    norm.includes('volunteer') ||
    norm.includes('technicien') ||
    norm.includes('reparateur')
  );
}

function extractIsoDate(rawDateTime: string): string {
  const m = rawDateTime.match(/(\d{4}-\d{2}-\d{2})/);
  if (m) return m[1];
  const dmy = rawDateTime.match(/^(\d{2})[/-](\d{2})[/-](\d{4})/);
  if (dmy) return `${dmy[3]}-${dmy[2]}-${dmy[1]}`;
  return todayIsoDate();
}

function parseIntSafe(val: string): number {
  const n = parseInt(val.replace(/[^\d-]/g, ''), 10);
  return Number.isFinite(n) ? n : 0;
}

function parseBooleanOdoo(val: string): boolean {
  const norm = normalizeHeader(val);
  return norm === 'true' || norm === 'oui' || norm === '1' || norm === 'vrai';
}

function contactSourceForEventType(type: EventType): ContactSource {
  if (type === 'reparothon') return 'reparothon';
  if (type === 'kiosque_concours') return 'kiosque_concours';
  if (type === 'install_fest_linux') return 'install_fest_linux';
  return 'activite';
}

function mergeTagsList(rawTagChunks: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const chunk of rawTagChunks) {
    for (const part of chunk.split(/[,;]+/)) {
      const cleaned = part.trim();
      if (!cleaned) continue;
      const key = normalizeHeader(cleaned);
      if (!seen.has(key)) {
        seen.add(key);
        out.push(cleaned);
      }
    }
  }
  return out;
}

interface RawRegistrationInput {
  row: number;
  odooRegistrationId?: string;
  odooEventExternalId?: string;
  odooTicketExternalId?: string;
  name: string;
  status: OdooRegistrationStatus;
  ticketName: string;
  email: string;
  phone: string;
  answers: string[];
}

/**
 * Parse une liste brute d'inscriptions Odoo (utilisée à la fois pour `event.registration`
 * et pour la rétrocompatibilité `event.event` 28 colonnes) : réponses multi-lignes,
 * récupération téléphone scientifique, OCR code postal, déduplication et annulés.
 */
function finalizeParsedRegistrations(
  rawRegs: RawRegistrationInput[],
  issues: ImportIssue[]
): {
  activeRegistrations: OdooParsedRegistration[];
  cancelledRegistrations: OdooParsedRegistration[];
  duplicatesMerged: number;
} {
  const parsedRegs: OdooParsedRegistration[] = rawRegs.map((reg) => {
    let email = normalizeEmail(reg.email);
    const colAAPhoneRaw = reg.phone.trim();
    const colAAScientific = isCorruptedScientificPhone(colAAPhoneRaw);
    let rawPhone = colAAScientific ? '' : colAAPhoneRaw;
    let phone = colAAScientific ? '' : normalizePhone(colAAPhoneRaw);
    let recoveredFromAnswers = false;
    let postalCode = '';
    let consentActivity = false;
    const extraAnswers: string[] = [];
    const normName = normalizePersonKey(reg.name);

    for (const ans of reg.answers) {
      const trimmed = ans.trim();
      if (!trimmed) continue;

      if (normalizePersonKey(trimmed) === normName) continue;

      if (isConsentAnswer(trimmed)) {
        consentActivity = true;
        continue;
      }

      if (trimmed.includes('@') && isValidEmail(trimmed)) {
        if (!email) email = normalizeEmail(trimmed);
        continue;
      }

      const postalMatch = tryExtractCanadianPostal(trimmed);
      if (postalMatch) {
        if (!postalCode) {
          postalCode = postalMatch.formatted;
          if (postalMatch.corrected) {
            issues.push({
              row: reg.row,
              cell: 'Code postal',
              severity: 'warning',
              message: `Code postal « ${trimmed} » corrigé automatiquement pour ${reg.name}.`,
              actionTaken: `Normalisé en ${postalMatch.formatted}`
            });
          }
        }
        continue;
      }

      if (looksLikePhoneAnswer(trimmed)) {
        const candDigits = normalizePhone(trimmed);
        const colAALooksTruncated =
          colAAScientific || !phone || !PHONE_CA_STRICT.test(phone) || /0000$/.test(phone);
        if (colAALooksTruncated && (PHONE_CA_STRICT.test(candDigits) || !phone)) {
          if (colAAScientific && PHONE_CA_STRICT.test(candDigits)) {
            recoveredFromAnswers = true;
          }
          phone = candDigits;
          rawPhone = trimmed;
        }
        continue;
      }

      extraAnswers.push(trimmed);
    }

    if (recoveredFromAnswers) {
      issues.push({
        row: reg.row,
        cell: 'Téléphone',
        severity: 'info',
        message: `Téléphone en notation scientifique (« ${colAAPhoneRaw} ») récupéré depuis les réponses pour ${reg.name}.`,
        actionTaken: `Restauré en ${formatPhone(phone)}`
      });
    } else if (colAAScientific && !phone) {
      issues.push({
        row: reg.row,
        cell: 'Téléphone',
        severity: 'warning',
        message: `Téléphone tronqué en notation scientifique (« ${colAAPhoneRaw} ») sans copie texte pour ${reg.name}.`,
        actionTaken: 'Téléphone laissé vide'
      });
    }

    if (email && !isValidEmail(email)) {
      issues.push({
        row: reg.row,
        cell: 'Courriel',
        severity: 'warning',
        message: `Courriel « ${reg.email} » invalide pour ${reg.name}.`,
        actionTaken: 'Conservé vide (fiche importée)'
      });
      email = '';
    }

    if (phone && !PHONE_CA_STRICT.test(phone)) {
      issues.push({
        row: reg.row,
        cell: 'Téléphone',
        severity: 'warning',
        message: `Téléphone « ${rawPhone || phone} » incomplet pour ${reg.name}.`,
        actionTaken: 'Numéro brut conservé à titre indicatif'
      });
    }

    return {
      row: reg.row,
      odooRegistrationId: reg.odooRegistrationId || undefined,
      odooEventExternalId: reg.odooEventExternalId || undefined,
      odooTicketExternalId: reg.odooTicketExternalId || undefined,
      name: reg.name.trim(),
      status: reg.status,
      ticketName: reg.ticketName,
      isVolunteerTicket: isVolunteerTicketName(reg.ticketName),
      email,
      phone,
      rawPhone,
      postalCode,
      consentActivity,
      rawAnswers: reg.answers,
      extraAnswers
    };
  });

  const activeByKey = new Map<string, OdooParsedRegistration>();
  const activeRegistrations: OdooParsedRegistration[] = [];
  const cancelledRaw: OdooParsedRegistration[] = [];
  let duplicatesMerged = 0;

  for (const reg of parsedRegs) {
    if (reg.status === 'Annulé') {
      cancelledRaw.push(reg);
      continue;
    }
    const key = registrationIdentityKey(reg.name, reg.email, reg.phone);
    const existing = activeByKey.get(key);
    if (existing) {
      duplicatesMerged++;
      if (!existing.odooRegistrationId && reg.odooRegistrationId) {
        existing.odooRegistrationId = reg.odooRegistrationId;
      }
      if (!existing.odooTicketExternalId && reg.odooTicketExternalId) {
        existing.odooTicketExternalId = reg.odooTicketExternalId;
      }
      if (!existing.email && reg.email) existing.email = reg.email;
      if ((!existing.phone || !PHONE_CA_STRICT.test(existing.phone)) && reg.phone) {
        existing.phone = reg.phone;
        existing.rawPhone = reg.rawPhone;
      }
      if (!existing.postalCode && reg.postalCode) existing.postalCode = reg.postalCode;
      if (reg.consentActivity) existing.consentActivity = true;
      if (reg.status === 'Présent') existing.status = 'Présent';
      issues.push({
        row: reg.row,
        cell: 'Doublon',
        severity: 'info',
        message: `Inscription en double détectée pour ${reg.name}.`,
        actionTaken: 'Fusionnée en une seule fiche'
      });
    } else {
      activeByKey.set(key, reg);
      activeRegistrations.push(reg);
    }
  }

  const cancelledByKey = new Map<string, OdooParsedRegistration>();
  const cancelledRegistrations: OdooParsedRegistration[] = [];
  for (const reg of cancelledRaw) {
    const key = registrationIdentityKey(reg.name, reg.email, reg.phone);
    if (activeByKey.has(key)) {
      issues.push({
        row: reg.row,
        cell: 'Statut',
        severity: 'info',
        message: `${reg.name} a une inscription annulée et une inscription active.`,
        actionTaken: 'Inscription active conservée, annulation ignorée'
      });
      continue;
    }
    if (!cancelledByKey.has(key)) {
      cancelledByKey.set(key, reg);
      cancelledRegistrations.push(reg);
    }
  }

  return { activeRegistrations, cancelledRegistrations, duplicatesMerged };
}

/**
 * Parse un tableau Odoo `event.event` :
 * - nouveau format épuré 12 colonnes (+ `id` externe), étiquettes sur 1 ligne (virgules) OU empilées verticalement ;
 * - rétrocompatibilité totale avec l'ancien format 28 colonnes (billets + participants intégrés).
 */
export function parseOdooEventRows(rows: string[][]): OdooParsedEventBlock[] {
  if (rows.length < 2) return [];

  const normalizedHeaders = rows[0].map(normalizeHeader);
  const col = {
    externalId: findHeaderIndex(normalizedHeaders, ['id', 'ID externe', 'Identifiant', 'External ID']),
    event: findHeaderIndex(normalizedHeaders, ['Événement', 'name', 'Event', 'Event Name']),
    stage: findHeaderIndex(normalizedHeaders, ['Étape', 'stage_id', 'Stage']),
    template: findHeaderIndex(normalizedHeaders, ['Modèle', 'event_type_id', 'Template']),
    tags: findHeaderIndex(normalizedHeaders, ['Étiquettes', 'tag_ids', 'Tags']),
    website: findHeaderIndex(normalizedHeaders, ['Site Web', 'website_id', 'Website']),
    isPublished: findHeaderIndex(normalizedHeaders, ['Est publié', 'is_published', 'Is Published']),
    lang: findHeaderIndex(normalizedHeaders, ['Langue', 'lang', 'Language']),
    startDate: findHeaderIndex(normalizedHeaders, ['Date de début', 'date_begin', 'Start Date']),
    endDate: findHeaderIndex(normalizedHeaders, ['Date de fin', 'date_end', 'End Date']),
    venue: findHeaderIndex(normalizedHeaders, ['Lieu', 'address_id', 'Venue']),
    street: findHeaderIndex(normalizedHeaders, ['Lieu/Rue', 'Venue/Street']),
    street2: findHeaderIndex(normalizedHeaders, ['Lieu/Rue 2', 'Venue/Street 2']),
    city: findHeaderIndex(normalizedHeaders, ['Lieu/Ville', 'Venue/City']),
    zip: findHeaderIndex(normalizedHeaders, ['Lieu/Code postal', 'Venue/Zip']),
    responsible: findHeaderIndex(normalizedHeaders, ['Responsable', 'user_id', 'Responsible']),
    organizer: findHeaderIndex(normalizedHeaders, ['Organisateur', 'organizer_id', 'Organizer']),
    ticketName: findHeaderIndex(normalizedHeaders, ["Ticket d'événement/Nom", 'Event Ticket/Name']),
    ticketReserved: findHeaderIndex(normalizedHeaders, [
      "Ticket d'événement/Places réservées",
      'Event Ticket/Reserved Seats'
    ]),
    ticketUsed: findHeaderIndex(normalizedHeaders, [
      "Ticket d'événement/Places utilisées",
      'Event Ticket/Used Seats'
    ]),
    ticketAvailable: findHeaderIndex(normalizedHeaders, [
      "Ticket d'événement/Places disponibles",
      'Event Ticket/Available Seats'
    ]),
    partName: findHeaderIndex(normalizedHeaders, [
      'Participants/Nom du participant',
      'Attendees/Attendee Name'
    ]),
    partStatus: findHeaderIndex(normalizedHeaders, ['Participants/Statut', 'Attendees/Status']),
    partTicket: findHeaderIndex(normalizedHeaders, [
      "Participants/Ticket d'événement",
      'Attendees/Event Ticket'
    ]),
    partEmail: findHeaderIndex(normalizedHeaders, ['Participants/E-mail', 'Attendees/Email']),
    partPhone: findHeaderIndex(normalizedHeaders, ['Participants/Téléphone', 'Attendees/Phone']),
    partAnswers: findHeaderIndex(normalizedHeaders, [
      'Participants/Réponses des participants',
      'Attendees/Attendee Answers'
    ])
  };

  const cell = (row: string[], idx: number): string =>
    idx >= 0 && idx < row.length ? (row[idx] ?? '').trim() : '';

  interface RawEventAcc {
    sourceRow: number;
    externalId: string;
    name: string;
    stage: string;
    template: string;
    tagChunks: string[];
    website: string;
    isPublished: boolean;
    lang: string;
    startDateTime: string;
    endDateTime: string;
    venueName: string;
    street: string;
    street2: string;
    city: string;
    zip: string;
    responsible: string;
    organizer: string;
    ticketsMeta: OdooTicketMeta[];
    registrations: RawRegistrationInput[];
  }

  const accEvents: RawEventAcc[] = [];
  let currentEvent: RawEventAcc | null = null;
  let currentReg: RawRegistrationInput | null = null;

  for (let i = 1; i < rows.length; i++) {
    const row = rows[i];
    if (!row || row.every((c) => !c || !c.trim())) continue;

    const eventName = cell(row, col.event);
    if (eventName) {
      const initialTags = cell(row, col.tags);
      currentEvent = {
        sourceRow: i + 1,
        externalId: cell(row, col.externalId),
        name: eventName,
        stage: cell(row, col.stage),
        template: cell(row, col.template),
        tagChunks: initialTags ? [initialTags] : [],
        website: cell(row, col.website),
        isPublished: parseBooleanOdoo(cell(row, col.isPublished)),
        lang: cell(row, col.lang) || 'fr_CA',
        startDateTime: cell(row, col.startDate),
        endDateTime: cell(row, col.endDate),
        venueName: cell(row, col.venue),
        street: cell(row, col.street),
        street2: cell(row, col.street2),
        city: cell(row, col.city),
        zip: cell(row, col.zip),
        responsible: cell(row, col.responsible),
        organizer: cell(row, col.organizer),
        ticketsMeta: [],
        registrations: []
      };
      accEvents.push(currentEvent);
      currentReg = null;
    } else if (currentEvent) {
      // Étiquettes empilées verticalement sur les lignes de continuation (export brut Odoo)
      const continuationTag = cell(row, col.tags);
      if (continuationTag) {
        currentEvent.tagChunks.push(continuationTag);
      }
    }

    if (!currentEvent) continue;

    const tName = cell(row, col.ticketName);
    if (tName) {
      currentEvent.ticketsMeta.push({
        name: tName,
        seatsReserved: parseIntSafe(cell(row, col.ticketReserved)),
        seatsUsed: parseIntSafe(cell(row, col.ticketUsed)),
        seatsAvailable: parseIntSafe(cell(row, col.ticketAvailable))
      });
    }

    const pName = cell(row, col.partName);
    if (pName) {
      currentReg = {
        row: i + 1,
        odooEventExternalId: currentEvent.externalId || undefined,
        name: pName,
        status: normalizeOdooRegistrationStatus(cell(row, col.partStatus)),
        ticketName: cell(row, col.partTicket) || 'Participant',
        email: cell(row, col.partEmail),
        phone: cell(row, col.partPhone),
        answers: []
      };
      currentEvent.registrations.push(currentReg);
    }

    const answerVal = cell(row, col.partAnswers);
    if (answerVal && currentReg) {
      currentReg.answers.push(answerVal);
    }
  }

  return accEvents.map((raw): OdooParsedEventBlock => {
    const issues: ImportIssue[] = [];
    const date = extractIsoDate(raw.startDateTime);
    const tags = mergeTagsList(raw.tagChunks);
    const tagsRaw = tags.join(',');
    const type = detectEventTypeFromOdoo(tagsRaw, raw.template, raw.name);
    const status = mapOdooStageToStatus(raw.stage, date);

    const addressParts = [raw.street, raw.street2, raw.city, raw.zip].filter(Boolean);
    const location = addressParts.join(', ') || raw.venueName || 'Montréal, QC';
    const place = raw.venueName;
    const partner = raw.organizer || 'Insertech';

    const { activeRegistrations, cancelledRegistrations, duplicatesMerged } =
      finalizeParsedRegistrations(raw.registrations, issues);

    const odooMeta: OdooEventMetadata = {
      ...(raw.externalId ? { externalId: raw.externalId } : {}),
      stage: raw.stage || mapStatusToOdooStage(status),
      template: raw.template,
      tagsRaw: tagsRaw || defaultOdooTagForEventType(type),
      website: raw.website,
      isPublished: raw.isPublished,
      lang: raw.lang || 'fr_CA',
      startDateTime: raw.startDateTime || `${date} 10:00:00`,
      endDateTime: raw.endDateTime || `${date} 13:00:00`,
      venueName: raw.venueName,
      ...(raw.street ? { street: raw.street } : {}),
      ...(raw.street2 ? { street2: raw.street2 } : {}),
      ...(raw.city ? { city: raw.city } : {}),
      ...(raw.zip ? { zip: raw.zip } : {}),
      responsible: raw.responsible,
      organizer: raw.organizer || 'Insertech',
      ...(raw.ticketsMeta.length > 0 ? { ticketsMeta: raw.ticketsMeta } : {}),
      importedAt: Date.now()
    };

    return {
      sourceRow: raw.sourceRow,
      odooEventExternalId: raw.externalId || undefined,
      name: raw.name,
      type,
      status,
      date,
      location,
      place,
      partner,
      tags,
      odooMeta,
      activeRegistrations,
      cancelledRegistrations,
      duplicatesMerged,
      issues
    };
  });
}

/**
 * Parse un tableau Odoo `event.registration` (8 colonnes) :
 * `id`, `event_id/id`, `event_ticket_id/id`, `email`, `name`, `state`, `phone`, `registration_answer_ids`.
 * Ignore automatiquement `id.1` et regroupe les inscriptions par `event_id/id`.
 */
export function parseOdooRegistrationRows(rows: string[][]): OdooParsedEventBlock[] {
  if (rows.length < 2) return [];

  const normalizedHeaders = rows[0].map(normalizeHeader);
  // Prendre explicitement la première colonne `id` (ignore `id.1` ou tout doublon ultérieur)
  const col = {
    id: findHeaderIndex(normalizedHeaders, ['id', 'Identifiant', 'ID externe']),
    eventId: findHeaderIndex(normalizedHeaders, [
      'event_id/id',
      'Événement/Identifiant',
      'Événement/ID externe'
    ]),
    ticketId: findHeaderIndex(normalizedHeaders, [
      'event_ticket_id/id',
      "Ticket d'événement/Identifiant",
      "Ticket d'événement/ID externe"
    ]),
    email: findHeaderIndex(normalizedHeaders, ['email', 'E-mail', 'Courriel']),
    name: findHeaderIndex(normalizedHeaders, ['name', 'Nom du participant', 'Nom']),
    state: findHeaderIndex(normalizedHeaders, ['state', 'Statut']),
    phone: findHeaderIndex(normalizedHeaders, ['phone', 'Téléphone']),
    answers: findHeaderIndex(normalizedHeaders, [
      'registration_answer_ids',
      'Réponses des participants'
    ])
  };

  const cell = (row: string[], idx: number): string =>
    idx >= 0 && idx < row.length ? (row[idx] ?? '').trim() : '';

  const groupedByEvent = new Map<
    string,
    { sourceRow: number; eventExternalId: string; registrations: RawRegistrationInput[] }
  >();

  let currentReg: RawRegistrationInput | null = null;
  let lastEventExternalId = '';

  for (let i = 1; i < rows.length; i++) {
    const row = rows[i];
    if (!row || row.every((c) => !c || !c.trim())) continue;

    const regId = cell(row, col.id);
    const evId = cell(row, col.eventId);
    const pName = cell(row, col.name);
    const answerVal = cell(row, col.answers);

    // Une nouvelle inscription commence dès qu'on a un `id` non vide OU un `name` non vide avec `event_id/id`
    const startsNewRegistration = Boolean(regId) || Boolean(pName && (evId || !currentReg));

    if (startsNewRegistration) {
      const effectiveEventId = evId || lastEventExternalId || 'odoo_event_sans_id';
      if (evId) lastEventExternalId = evId;

      const ticketExtId = cell(row, col.ticketId);
      const rawName = pName || answerVal || `Participant #${i}`;
      const reg: RawRegistrationInput = {
        row: i + 1,
        odooRegistrationId: regId || undefined,
        odooEventExternalId: evId || lastEventExternalId || undefined,
        odooTicketExternalId: ticketExtId || undefined,
        name: rawName,
        status: normalizeOdooRegistrationStatus(cell(row, col.state)),
        ticketName: isVolunteerTicketName(ticketExtId) ? 'Bénévole' : 'Participant',
        email: cell(row, col.email),
        phone: cell(row, col.phone),
        answers: answerVal ? [answerVal] : []
      };

      let group = groupedByEvent.get(effectiveEventId);
      if (!group) {
        group = {
          sourceRow: i + 1,
          eventExternalId: evId || lastEventExternalId || '',
          registrations: []
        };
        groupedByEvent.set(effectiveEventId, group);
      }
      group.registrations.push(reg);
      currentReg = reg;
    } else if (answerVal && currentReg) {
      // Ligne de continuation `registration_answer_ids` rattachée au dernier `id` non vide
      currentReg.answers.push(answerVal);
    }
  }

  const today = todayIsoDate();
  const blocks: OdooParsedEventBlock[] = [];

  for (const [, group] of groupedByEvent) {
    const issues: ImportIssue[] = [];
    const { activeRegistrations, cancelledRegistrations, duplicatesMerged } =
      finalizeParsedRegistrations(group.registrations, issues);

    // Mémoriser le ticket externe le plus fréquent pour les walk-ins au réexport
    const participantTicketCounts = new Map<string, number>();
    let volunteerTicketExtId: string | undefined;
    for (const r of [...activeRegistrations, ...cancelledRegistrations]) {
      if (!r.odooTicketExternalId) continue;
      if (r.isVolunteerTicket) {
        if (!volunteerTicketExtId) volunteerTicketExtId = r.odooTicketExternalId;
      } else {
        participantTicketCounts.set(
          r.odooTicketExternalId,
          (participantTicketCounts.get(r.odooTicketExternalId) || 0) + 1
        );
      }
    }
    let defaultParticipantTicketExternalId: string | undefined;
    let maxCount = 0;
    for (const [tid, count] of participantTicketCounts) {
      if (count > maxCount) {
        maxCount = count;
        defaultParticipantTicketExternalId = tid;
      }
    }

    const displayName = group.eventExternalId
      ? `Participants Odoo (${group.eventExternalId})`
      : 'Participants Odoo importés';

    const odooMeta: OdooEventMetadata = {
      ...(group.eventExternalId ? { externalId: group.eventExternalId } : {}),
      stage: 'Annoncé',
      template: '',
      tagsRaw: '',
      website: '',
      isPublished: true,
      lang: 'fr_CA',
      startDateTime: `${today} 10:00:00`,
      endDateTime: `${today} 13:00:00`,
      venueName: '',
      responsible: '',
      organizer: 'Insertech',
      ...(defaultParticipantTicketExternalId ? { defaultParticipantTicketExternalId } : {}),
      ...(volunteerTicketExtId ? { defaultVolunteerTicketExternalId: volunteerTicketExtId } : {}),
      importedAt: Date.now()
    };

    blocks.push({
      sourceRow: group.sourceRow,
      isRegistrationOnly: true,
      odooEventExternalId: group.eventExternalId || undefined,
      name: displayName,
      type: 'reparothon',
      status: 'a_venir',
      date: today,
      location: 'Montréal, QC',
      place: '',
      partner: 'Insertech',
      tags: [],
      odooMeta,
      activeRegistrations,
      cancelledRegistrations,
      duplicatesMerged,
      issues
    });
  }

  return blocks;
}

function buildContactFromOdooReg(reg: OdooParsedRegistration, type: EventType, now: number): ContactInfo {
  const { firstName, lastName } = splitDisplayName(reg.name);
  return {
    firstName,
    lastName,
    pronouns: '',
    phone: reg.phone,
    email: reg.email,
    postalCode: reg.postalCode,
    outsideCanada: false,
    wantsToVolunteer: reg.isVolunteerTicket,
    ...(reg.isVolunteerTicket
      ? {
          volunteer: {
            roles: ['technique'],
            techSkills: [],
            hasVehicle: false,
            tshirtSize: '',
            dietaryRestrictions: '',
            birthDay: null,
            birthMonth: null
          }
        }
      : {}),
    consent: {
      activity: reg.consentActivity ? now : null,
      volunteer: reg.isVolunteerTicket && reg.consentActivity ? now : null,
      newsletter: null
    },
    source: contactSourceForEventType(type),
    updatedAt: now
  };
}

/**
 * Convertit un bloc Odoo parsé vers les enregistrements Dexie correspondant au `EventType` choisi.
 */
export function buildRecordsFromOdooBlock(
  block: OdooParsedEventBlock,
  targetEventId: string,
  targetType: EventType,
  includeCancelled: boolean
): {
  participants: Participant[];
  attendees: GenericAttendee[];
  technicians: Technician[];
} {
  const now = Date.now();
  const regs = includeCancelled
    ? [...block.activeRegistrations, ...block.cancelledRegistrations]
    : [...block.activeRegistrations];

  const participants: Participant[] = [];
  const attendees: GenericAttendee[] = [];
  const technicians: Technician[] = [];

  regs.forEach((reg, idx) => {
    const contact = buildContactFromOdooReg(reg, targetType, now + idx);
    const odooExtra = {
      contact,
      odooRegistration: true,
      odooStatus: reg.status,
      odooTicketName: reg.ticketName,
      ...(reg.odooRegistrationId ? { odooRegistrationId: reg.odooRegistrationId } : {}),
      ...(reg.odooEventExternalId ? { odooEventExternalId: reg.odooEventExternalId } : {}),
      ...(reg.odooTicketExternalId ? { odooTicketExternalId: reg.odooTicketExternalId } : {}),
      ...(reg.extraAnswers.length > 0 ? { odooExtraAnswers: reg.extraAnswers } : {})
    };

    if (reg.isVolunteerTicket && (targetType === 'reparothon' || targetType === 'install_fest_linux')) {
      if (reg.status !== 'Annulé') {
        technicians.push({
          id: 'tech-' + Math.random().toString(36).substring(2, 11),
          eventId: targetEventId,
          name: reg.name,
          specialties: ['laptop'],
          softwareSpecialties: targetType === 'install_fest_linux' ? ['linux'] : [],
          status: 'libre',
          currentTicketId: null,
          tableNumber: null,
          createdAt: now + idx
        });
      }
      attendees.push({
        id: 'att-' + Math.random().toString(36).substring(2, 11),
        eventId: targetEventId,
        name: reg.name,
        email: reg.email || undefined,
        presenceConfirmed: reg.status === 'Présent',
        registeredAt: now + idx,
        extraData: odooExtra,
        tags: ['Odoo', 'Bénévole']
      });
      return;
    }

    if (targetType === 'kiosque_concours' && !reg.isVolunteerTicket) {
      participants.push({
        id: 'p-' + Math.random().toString(36).substring(2, 11),
        eventId: targetEventId,
        name: reg.name,
        email: reg.email,
        postalCode: reg.postalCode,
        timeMs: null,
        registeredAt: now + idx,
        extraData: odooExtra,
        tags: ['Odoo']
      });
      return;
    }

    attendees.push({
      id: 'att-' + Math.random().toString(36).substring(2, 11),
      eventId: targetEventId,
      name: reg.name,
      email: reg.email || undefined,
      presenceConfirmed: reg.status === 'Présent',
      registeredAt: now + idx,
      extraData: odooExtra,
      tags: reg.isVolunteerTicket ? ['Odoo', 'Bénévole'] : ['Odoo']
    });
  });

  return { participants, attendees, technicians };
}

// ============================================================================
// EXPORTATION VERS ODOO 17 CE
// 1) `event.event` : 12 colonnes + `id` externe (1 ligne par événement, étiquettes jointes par ',')
// 2) `event.registration` : 8 colonnes compatibles mise à jour Odoo
// ============================================================================

export interface OdooExportEventBundle {
  event: EventSettings;
  tickets: RepairTicket[];
  technicians: Technician[];
  participants: Participant[];
  attendees: GenericAttendee[];
}

interface ExportableOdooParticipant {
  odooRegistrationId: string;
  odooEventExternalId: string;
  odooTicketExternalId: string;
  name: string;
  status: OdooRegistrationStatus;
  ticketName: string;
  email: string;
  phone: string;
  postalCode: string;
  consentActivity: boolean;
  extraAnswers: string[];
}

function formatOdooPhone(phone: string): string {
  const digits = normalizePhone(phone);
  if (PHONE_CA_STRICT.test(digits)) return `+1${digits}`;
  return phone.trim();
}

function collectExportParticipants(bundle: OdooExportEventBundle): ExportableOdooParticipant[] {
  const { event, tickets, technicians, participants, attendees } = bundle;
  const meta = event.extraData?.odoo as OdooEventMetadata | undefined;
  const eventExtId = meta?.externalId || '';
  const defaultParticipantTicketExtId = meta?.defaultParticipantTicketExternalId || '';
  const defaultVolunteerTicketExtId = meta?.defaultVolunteerTicketExternalId || '';

  const result: ExportableOdooParticipant[] = [];
  const seenByRegId = new Map<string, ExportableOdooParticipant>();
  const seenByIdentity = new Map<string, ExportableOdooParticipant>();

  const linkedAttendeeIds = new Set<string>(
    tickets
      .map((t) => t.extraData?.preRegisteredAttendeeId)
      .filter((id): id is string => typeof id === 'string' && id.length > 0)
  );

  const upsert = (entry: ExportableOdooParticipant) => {
    if (!entry.name.trim()) return;
    const idKey = entry.odooRegistrationId ? entry.odooRegistrationId.trim() : '';
    const personKey = registrationIdentityKey(entry.name, entry.email, entry.phone);
    const existing = (idKey ? seenByRegId.get(idKey) : undefined) || seenByIdentity.get(personKey);

    if (existing) {
      if (entry.status === 'Présent') existing.status = 'Présent';
      if (!existing.odooRegistrationId && entry.odooRegistrationId) {
        existing.odooRegistrationId = entry.odooRegistrationId;
        seenByRegId.set(entry.odooRegistrationId, existing);
      }
      if (!existing.odooEventExternalId && entry.odooEventExternalId) {
        existing.odooEventExternalId = entry.odooEventExternalId;
      }
      if (!existing.odooTicketExternalId && entry.odooTicketExternalId) {
        existing.odooTicketExternalId = entry.odooTicketExternalId;
      }
      if (!existing.email && entry.email) existing.email = entry.email;
      if (!existing.phone && entry.phone) existing.phone = entry.phone;
      if (!existing.postalCode && entry.postalCode) existing.postalCode = entry.postalCode;
      if (entry.consentActivity) existing.consentActivity = true;
      return;
    }

    if (idKey) seenByRegId.set(idKey, entry);
    seenByIdentity.set(personKey, entry);
    result.push(entry);
  };

  // 1. Préinscrits & inscrits génériques (attendees)
  for (const att of attendees) {
    if (att.extraData?.source === 'sondage_benevole') continue;
    const contact = readContact(att);
    const name = fullName(contact) || att.name;
    const isCancelled = att.extraData?.odooStatus === 'Annulé';
    const isCheckedIn = att.presenceConfirmed || linkedAttendeeIds.has(att.id);
    const status: OdooRegistrationStatus = isCheckedIn ? 'Présent' : isCancelled ? 'Annulé' : 'Inscrit';
    const ticketName =
      typeof att.extraData?.odooTicketName === 'string' && att.extraData.odooTicketName.trim()
        ? att.extraData.odooTicketName.trim()
        : contact.wantsToVolunteer
          ? 'Bénévole'
          : 'Participant';
    const isVol = isVolunteerTicketName(ticketName);
    const extraAnswers = Array.isArray(att.extraData?.odooExtraAnswers)
      ? att.extraData.odooExtraAnswers.map((v: unknown) => String(v))
      : [];

    const existingRegId = String(att.extraData?.odooRegistrationId || '');
    const explicitTicketExtId =
      typeof att.extraData?.odooTicketExternalId === 'string'
        ? att.extraData.odooTicketExternalId
        : '';

    upsert({
      odooRegistrationId: existingRegId,
      odooEventExternalId: String(att.extraData?.odooEventExternalId || eventExtId),
      // Si l'inscription provient déjà d'Odoo (id externe présent), conserver son event_ticket_id/id exact
      // (même s'il était vide) ; seuls les nouveaux inscrits sur place héritent du billet par défaut.
      odooTicketExternalId: existingRegId
        ? explicitTicketExtId
        : explicitTicketExtId || (isVol ? defaultVolunteerTicketExtId : defaultParticipantTicketExtId),
      name,
      status,
      ticketName,
      email: contact.email || att.email || '',
      phone: contact.phone || '',
      postalCode: contact.postalCode || '',
      consentActivity: Boolean(contact.consent?.activity),
      extraAnswers
    });
  }

  // 2. Walk-ins et visiteurs Réparothon / Install Fest (tickets)
  for (const tkt of tickets) {
    const contact = readContact(tkt);
    const name = fullName(contact) || tkt.visitorName;
    upsert({
      odooRegistrationId: String(tkt.extraData?.odooRegistrationId || ''),
      odooEventExternalId: String(tkt.extraData?.odooEventExternalId || eventExtId),
      odooTicketExternalId: String(tkt.extraData?.odooTicketExternalId || defaultParticipantTicketExtId),
      name,
      status: 'Présent',
      ticketName: 'Participant',
      email: contact.email || tkt.visitorEmail || '',
      phone: contact.phone || '',
      postalCode: contact.postalCode || '',
      consentActivity: Boolean(contact.consent?.activity),
      extraAnswers: []
    });
  }

  // 3. Participants Kiosque-concours
  for (const p of participants) {
    const contact = readContact(p);
    const name = fullName(contact) || p.name;
    const isCancelled = p.extraData?.odooStatus === 'Annulé';
    const isPresent = p.timeMs !== null || !p.extraData?.odooRegistration;
    const status: OdooRegistrationStatus = isPresent ? 'Présent' : isCancelled ? 'Annulé' : 'Inscrit';
    const existingPartRegId = String(p.extraData?.odooRegistrationId || '');
    const explicitPartTicketExtId =
      typeof p.extraData?.odooTicketExternalId === 'string'
        ? p.extraData.odooTicketExternalId
        : '';
    upsert({
      odooRegistrationId: existingPartRegId,
      odooEventExternalId: String(p.extraData?.odooEventExternalId || eventExtId),
      odooTicketExternalId: existingPartRegId
        ? explicitPartTicketExtId
        : explicitPartTicketExtId || defaultParticipantTicketExtId,
      name,
      status,
      ticketName:
        typeof p.extraData?.odooTicketName === 'string' && p.extraData.odooTicketName.trim()
          ? p.extraData.odooTicketName.trim()
          : 'Participant',
      email: contact.email || p.email || '',
      phone: contact.phone || '',
      postalCode: contact.postalCode || p.postalCode || '',
      consentActivity: Boolean(contact.consent?.activity),
      extraAnswers: Array.isArray(p.extraData?.odooExtraAnswers)
        ? p.extraData.odooExtraAnswers.map((v: unknown) => String(v))
        : []
    });
  }

  // 4. Techniciens / Bénévoles présents sur place
  if (event.type === 'reparothon' || event.type === 'install_fest_linux') {
    for (const tech of technicians) {
      upsert({
        odooRegistrationId: '',
        odooEventExternalId: eventExtId,
        odooTicketExternalId: defaultVolunteerTicketExtId,
        name: tech.name,
        status: 'Présent',
        ticketName: 'Bénévole',
        email: '',
        phone: '',
        postalCode: '',
        consentActivity: false,
        extraAnswers: []
      });
    }
  }

  return result;
}

function buildParticipantAnswers(p: ExportableOdooParticipant): string[] {
  const answers: string[] = [p.name];
  if (p.email) answers.push(p.email);
  if (p.phone) answers.push(formatPhone(p.phone));
  if (p.postalCode) answers.push(p.postalCode);
  if (p.consentActivity) answers.push("J'accepte");
  for (const extra of p.extraAnswers) {
    if (extra.trim()) answers.push(extra.trim());
  }
  return answers;
}

/**
 * Construit les lignes Odoo `event.event` au format épuré 12 colonnes + `id` externe (13 colonnes).
 * Règle Odoo 17 CE : 1 seule ligne par événement, étiquettes jointes par des virgules (sans lignes de continuation).
 */
export function buildOdooEventRows(bundles: OdooExportEventBundle[]): Array<Array<ExcelCellInput>> {
  const rows: Array<Array<ExcelCellInput>> = [[...ODOO_EVENT_HEADERS]];

  for (const bundle of bundles) {
    const { event } = bundle;
    const meta = event.extraData?.odoo as OdooEventMetadata | undefined;
    const resolvedStatus = resolveEventStatus(event);
    const stage = mapStatusToOdooStage(resolvedStatus, meta?.stage);

    // Joindre toutes les étiquettes sur la première ligne séparées par des virgules (ex. SNR26,RÉPAROTHON,MONTRÉAL)
    const tagList = mergeTagsList([
      ...(meta?.tagsRaw ? [meta.tagsRaw] : []),
      ...(event.tags && event.tags.length > 0 ? event.tags : [])
    ]);
    const tagsStr = tagList.length > 0 ? tagList.join(',') : defaultOdooTagForEventType(event.type);

    const startDateTime = meta?.startDateTime || `${event.date || todayIsoDate()} 10:00:00`;
    const endDateTime = meta?.endDateTime || `${event.date || todayIsoDate()} 13:00:00`;
    const venueName = meta?.venueName || event.place || event.location || '';

    rows.push([
      meta?.externalId || '',
      event.name,
      stage,
      meta?.template ?? '',
      tagsStr,
      meta?.website ?? '',
      meta?.isPublished ?? true,
      meta?.lang || 'fr_CA',
      startDateTime,
      endDateTime,
      venueName,
      meta?.responsible ?? '',
      meta?.organizer || event.partner || 'Insertech'
    ]);
  }

  return rows;
}

/**
 * Construit les lignes Odoo `event.registration` (8 colonnes exactes) pour 1 ou N événements.
 * - `includeAnswers: false` (défaut) : 1 seule ligne par participant, `registration_answer_ids` vide
 *   (réimport direct de mise à jour de statuts sans erreur One2many dans Odoo 17 CE).
 * - `includeAnswers: true` : génère les lignes de continuation `registration_answer_ids`.
 */
export function buildOdooRegistrationRows(
  bundles: OdooExportEventBundle[],
  options: { includeAnswers?: boolean } = {}
): Array<Array<ExcelCellInput>> {
  const includeAnswers = Boolean(options.includeAnswers);
  const rows: Array<Array<ExcelCellInput>> = [[...ODOO_REGISTRATION_HEADERS]];

  for (const bundle of bundles) {
    const people = collectExportParticipants(bundle);

    for (const p of people) {
      if (!includeAnswers) {
        rows.push([
          p.odooRegistrationId,
          p.odooEventExternalId,
          p.odooTicketExternalId,
          p.email,
          p.name,
          p.status,
          formatOdooPhone(p.phone),
          ''
        ]);
      } else {
        const answers = buildParticipantAnswers(p);
        rows.push([
          p.odooRegistrationId,
          p.odooEventExternalId,
          p.odooTicketExternalId,
          p.email,
          p.name,
          p.status,
          formatOdooPhone(p.phone),
          answers[0] ?? ''
        ]);
        for (let i = 1; i < answers.length; i++) {
          rows.push(['', '', '', '', '', '', '', answers[i]]);
        }
      }
    }
  }

  return rows;
}

async function loadExportBundles(eventIds: string[]): Promise<OdooExportEventBundle[]> {
  const allEvents = await db.events.toArray();
  const targets =
    eventIds.length > 0 ? allEvents.filter((e) => eventIds.includes(e.id)) : allEvents;

  if (targets.length === 0) {
    throw new Error('Aucun événement à exporter vers Odoo.');
  }

  return Promise.all(
    targets.map(async (event) => {
      const [tickets, technicians, participants, attendees] = await Promise.all([
        db.tickets.where('eventId').equals(event.id).toArray(),
        db.technicians.where('eventId').equals(event.id).toArray(),
        db.participants.where('eventId').equals(event.id).toArray(),
        db.attendees.where('eventId').equals(event.id).toArray()
      ]);
      return { event, tickets, technicians, participants, attendees };
    })
  );
}

/**
 * Exporte 1 ou plusieurs événements de la base locale au format Odoo 17 CE `event.event` (12 colonnes + `id`).
 */
export async function exportEventsToOdoo(
  eventIds: string[],
  format: 'xlsx' | 'csv' = 'xlsx'
): Promise<{ status: SaveFileResult; fileName: string; eventCount: number }> {
  const bundles = await loadExportBundles(eventIds);
  const rows = buildOdooEventRows(bundles);
  const datePart = todayIsoDate();
  const baseName =
    bundles.length === 1
      ? `odoo_evenement_${bundles[0].event.name.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 40)}_${bundles[0].event.date || datePart}`
      : `odoo_${bundles.length}_evenements_${datePart}`;
  const fileName = `${baseName}.${format}`;

  const blob =
    format === 'xlsx'
      ? await buildXlsxBlob([{ name: 'Sheet1', rows }])
      : buildCsvBlob(rows, ',', { protectFormulas: false });

  const status = await saveFile(fileName, blob);
  return { status, fileName, eventCount: bundles.length };
}

/**
 * Exporte les participants de 1 ou plusieurs événements au format Odoo 17 CE `event.registration` (8 colonnes).
 */
export async function exportRegistrationsToOdoo(
  eventIds: string[],
  format: 'xlsx' | 'csv' = 'xlsx',
  options: { includeAnswers?: boolean } = {}
): Promise<{ status: SaveFileResult; fileName: string; eventCount: number; participantCount: number }> {
  const bundles = await loadExportBundles(eventIds);
  const rows = buildOdooRegistrationRows(bundles, options);
  const participantCount = rows.slice(1).filter((r) => Boolean(r[4])).length;
  const datePart = todayIsoDate();
  const baseName =
    bundles.length === 1
      ? `odoo_participants_${bundles[0].event.name.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 40)}_${bundles[0].event.date || datePart}`
      : `odoo_participants_${bundles.length}_evenements_${datePart}`;
  const fileName = `${baseName}.${format}`;

  const blob =
    format === 'xlsx'
      ? await buildXlsxBlob([{ name: 'Sheet1', rows }])
      : buildCsvBlob(rows, ',', { protectFormulas: false });

  const status = await saveFile(fileName, blob);
  return { status, fileName, eventCount: bundles.length, participantCount };
}

/**
 * Télécharge un fichier modèle Odoo `event.event` (12 colonnes + `id`) prêt à être testé ou rempli.
 */
export async function downloadOdooExampleXlsx(): Promise<void> {
  const today = todayIsoDate();
  const sampleEvent: EventSettings = {
    id: 'evt-exemple-odoo',
    name: 'Réparothon Exemple Odoo',
    type: 'reparothon',
    date: today,
    location: 'La Puce, Montréal',
    place: 'La Puce',
    partner: 'Insertech',
    status: 'a_venir',
    tags: ['SNR26', 'RÉPAROTHON', 'MONTRÉAL', 'TOUT PUBLIC'],
    createdAt: Date.now(),
    extraData: {
      odoo: {
        externalId: '__export__.event_event_1_exemple',
        stage: 'Annoncé',
        template: '',
        tagsRaw: 'SNR26,RÉPAROTHON,MONTRÉAL,TOUT PUBLIC',
        website: '',
        isPublished: true,
        lang: 'fr_CA',
        startDateTime: `${today} 10:00:00`,
        endDateTime: `${today} 13:00:00`,
        venueName: 'La Puce',
        responsible: 'Équipe Insertech',
        organizer: 'Insertech'
      } satisfies OdooEventMetadata
    }
  };

  const rows = buildOdooEventRows([
    {
      event: sampleEvent,
      tickets: [],
      technicians: [],
      participants: [],
      attendees: []
    }
  ]);

  const blob = await buildXlsxBlob([{ name: 'Sheet1', rows }]);
  await saveFile('modele_odoo_evenement.xlsx', blob);
}
