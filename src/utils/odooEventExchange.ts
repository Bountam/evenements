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
 * Les 28 colonnes exactes du modèle d'export/import Odoo (`event.event`, français Canada).
 */
export const ODOO_EVENT_HEADERS = [
  'Événement',
  'Étape',
  'Modèle',
  'Étiquettes',
  'Site Web',
  'Est publié',
  'Langue',
  'Date de début',
  'Date de fin',
  'Lieu',
  'Lieu/Rue',
  'Lieu/Rue 2',
  'Lieu/Ville',
  'Lieu/Code postal',
  'Responsable',
  'Organisateur',
  'Nombre de participants',
  'Nombre de sièges occupés',
  "Ticket d'événement/Nom",
  "Ticket d'événement/Places réservées",
  "Ticket d'événement/Places utilisées",
  "Ticket d'événement/Places disponibles",
  'Participants/Nom du participant',
  'Participants/Statut',
  "Participants/Ticket d'événement",
  'Participants/E-mail',
  'Participants/Téléphone',
  'Participants/Réponses des participants'
] as const;

export type OdooRegistrationStatus = 'Inscrit' | 'Présent' | 'Annulé';

export interface OdooParsedRegistration {
  row: number;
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

/**
 * Détecte si une matrice de cellules correspond à un export Odoo `event.event` (FR ou EN).
 */
export function isOdooEventTable(rows: string[][]): boolean {
  if (!rows || rows.length === 0) return false;
  const headers = rows[0].map(normalizeHeader);
  const hasEventCol = headers.some((h) => h === 'evenement' || h === 'event' || h === 'event name');
  const hasOdooRelationalCol = headers.some(
    (h) =>
      h.startsWith('participants/') ||
      h.startsWith('attendees/') ||
      h.startsWith("ticket d'evenement/") ||
      h.startsWith('event ticket/')
  );
  return hasEventCol && hasOdooRelationalCol;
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
 * Extrait un code postal canadien depuis une réponse brute, avec correction tolérante
 * des fautes fréquentes sur les chiffres (`O`→`0`, `I`/`L`→`1`, ex. `H1KOK6` → `H1K 0K6`).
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
  // Un code postal ou courriel n'est pas un téléphone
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
  if (norm.includes('nouveau') || norm.includes('annonce') || norm.includes('venir') || norm.includes('new') || norm.includes('booked')) {
    return 'a_venir';
  }
  return defaultStatusForDate(isoDate);
}

export function mapStatusToOdooStage(status: EventStatus, originalStage?: string): string {
  if (originalStage && originalStage.trim()) {
    // Si le statut n'a pas changé par rapport à l'étape Odoo d'origine, conserver le libellé exact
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
  if (norm.includes('annul') || norm.includes('cancel')) return 'Annulé';
  if (norm.includes('present') || norm.includes('attend') || norm.includes('done') || norm.includes('venu')) {
    return 'Présent';
  }
  return 'Inscrit';
}

function isVolunteerTicketName(ticketName: string): boolean {
  const norm = normalizeHeader(ticketName);
  return norm.includes('benevole') || norm.includes('volunteer') || norm.includes('technicien') || norm.includes('reparateur');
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

/**
 * Parse un tableau Odoo `event.event` (1 ou plusieurs événements, lignes de continuation).
 */
export function parseOdooEventRows(rows: string[][]): OdooParsedEventBlock[] {
  if (rows.length < 2) return [];

  const normalizedHeaders = rows[0].map(normalizeHeader);
  const col = {
    externalId: findHeaderIndex(normalizedHeaders, ['ID externe', 'External ID', 'id']),
    event: findHeaderIndex(normalizedHeaders, ['Événement', 'Event', 'Event Name']),
    stage: findHeaderIndex(normalizedHeaders, ['Étape', 'Stage']),
    template: findHeaderIndex(normalizedHeaders, ['Modèle', 'Template']),
    tags: findHeaderIndex(normalizedHeaders, ['Étiquettes', 'Tags']),
    website: findHeaderIndex(normalizedHeaders, ['Site Web', 'Website']),
    isPublished: findHeaderIndex(normalizedHeaders, ['Est publié', 'Is Published']),
    lang: findHeaderIndex(normalizedHeaders, ['Langue', 'Language']),
    startDate: findHeaderIndex(normalizedHeaders, ['Date de début', 'Start Date']),
    endDate: findHeaderIndex(normalizedHeaders, ['Date de fin', 'End Date']),
    venue: findHeaderIndex(normalizedHeaders, ['Lieu', 'Venue']),
    street: findHeaderIndex(normalizedHeaders, ['Lieu/Rue', 'Venue/Street']),
    street2: findHeaderIndex(normalizedHeaders, ['Lieu/Rue 2', 'Venue/Street 2']),
    city: findHeaderIndex(normalizedHeaders, ['Lieu/Ville', 'Venue/City']),
    zip: findHeaderIndex(normalizedHeaders, ['Lieu/Code postal', 'Venue/Zip']),
    responsible: findHeaderIndex(normalizedHeaders, ['Responsable', 'Responsible']),
    organizer: findHeaderIndex(normalizedHeaders, ['Organisateur', 'Organizer']),
    ticketName: findHeaderIndex(normalizedHeaders, ["Ticket d'événement/Nom", 'Event Ticket/Name']),
    ticketReserved: findHeaderIndex(normalizedHeaders, ["Ticket d'événement/Places réservées", 'Event Ticket/Reserved Seats']),
    ticketUsed: findHeaderIndex(normalizedHeaders, ["Ticket d'événement/Places utilisées", 'Event Ticket/Used Seats']),
    ticketAvailable: findHeaderIndex(normalizedHeaders, ["Ticket d'événement/Places disponibles", 'Event Ticket/Available Seats']),
    partName: findHeaderIndex(normalizedHeaders, ['Participants/Nom du participant', 'Attendees/Attendee Name']),
    partStatus: findHeaderIndex(normalizedHeaders, ['Participants/Statut', 'Attendees/Status']),
    partTicket: findHeaderIndex(normalizedHeaders, ["Participants/Ticket d'événement", 'Attendees/Event Ticket']),
    partEmail: findHeaderIndex(normalizedHeaders, ['Participants/E-mail', 'Attendees/Email']),
    partPhone: findHeaderIndex(normalizedHeaders, ['Participants/Téléphone', 'Attendees/Phone']),
    partAnswers: findHeaderIndex(normalizedHeaders, ['Participants/Réponses des participants', 'Attendees/Attendee Answers'])
  };

  const cell = (row: string[], idx: number): string => (idx >= 0 && idx < row.length ? (row[idx] ?? '').trim() : '');

  interface RawEventAcc {
    sourceRow: number;
    externalId: string;
    name: string;
    stage: string;
    template: string;
    tagsRaw: string;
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
    registrations: Array<{
      row: number;
      name: string;
      status: OdooRegistrationStatus;
      ticketName: string;
      email: string;
      phone: string;
      answers: string[];
    }>;
  }

  const accEvents: RawEventAcc[] = [];
  let currentEvent: RawEventAcc | null = null;
  let currentReg: RawEventAcc['registrations'][number] | null = null;

  for (let i = 1; i < rows.length; i++) {
    const row = rows[i];
    if (!row || row.every((c) => !c || !c.trim())) continue;

    const eventName = cell(row, col.event);
    if (eventName) {
      currentEvent = {
        sourceRow: i + 1,
        externalId: cell(row, col.externalId),
        name: eventName,
        stage: cell(row, col.stage),
        template: cell(row, col.template),
        tagsRaw: cell(row, col.tags),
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
    }

    if (!currentEvent) continue;

    // Ligne de ticket d'événement (cols S-V)
    const tName = cell(row, col.ticketName);
    if (tName) {
      currentEvent.ticketsMeta.push({
        name: tName,
        seatsReserved: parseIntSafe(cell(row, col.ticketReserved)),
        seatsUsed: parseIntSafe(cell(row, col.ticketUsed)),
        seatsAvailable: parseIntSafe(cell(row, col.ticketAvailable))
      });
    }

    // Nouvelle inscription participant (cols W-AA)
    const pName = cell(row, col.partName);
    if (pName) {
      currentReg = {
        row: i + 1,
        name: pName,
        status: normalizeOdooRegistrationStatus(cell(row, col.partStatus)),
        ticketName: cell(row, col.partTicket) || 'Participant',
        email: cell(row, col.partEmail),
        phone: cell(row, col.partPhone),
        answers: []
      };
      currentEvent.registrations.push(currentReg);
    }

    // Réponse de participant (col AB) : rattachée au participant courant
    const answerVal = cell(row, col.partAnswers);
    if (answerVal && currentReg) {
      currentReg.answers.push(answerVal);
    }
  }

  return accEvents.map((raw): OdooParsedEventBlock => {
    const issues: ImportIssue[] = [];
    const date = extractIsoDate(raw.startDateTime);
    const type = detectEventTypeFromOdoo(raw.tagsRaw, raw.template, raw.name);
    const status = mapOdooStageToStatus(raw.stage, date);

    const addressParts = [raw.street, raw.street2, raw.city, raw.zip].filter(Boolean);
    const location = addressParts.join(', ') || raw.venueName || 'Montréal, QC';
    const place = raw.venueName;
    const partner = raw.organizer || 'Insertech';
    const tags = raw.tagsRaw
      ? raw.tagsRaw
          .split(/[,;]+/)
          .map((t) => t.trim())
          .filter(Boolean)
      : [];

    // 1. Parser chaque inscription et ses réponses multi-lignes
    const parsedRegs: OdooParsedRegistration[] = raw.registrations.map((reg) => {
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

        // Ignorer l'écho du nom du participant
        if (normalizePersonKey(trimmed) === normName) continue;

        // Consentement Loi 25 ("J'accepte")
        if (isConsentAnswer(trimmed)) {
          consentActivity = true;
          continue;
        }

        // Courriel
        if (trimmed.includes('@') && isValidEmail(trimmed)) {
          if (!email) email = normalizeEmail(trimmed);
          continue;
        }

        // Code postal canadien (avec correction tolérante ex. H1KOK6 → H1K 0K6, casse & espace A1A 1A1)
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

        // Téléphone : privilégier la réponse texte brut (col AB) si col AA est absente, scientifique ou invalide
        if (looksLikePhoneAnswer(trimmed)) {
          const candDigits = normalizePhone(trimmed);
          const colAALooksTruncated = colAAScientific || !phone || !PHONE_CA_STRICT.test(phone) || /0000$/.test(phone);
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

    // 2. Séparer actifs et annulés, et dédoublonner les doublons exacts
    // (même nom normalisé + même courriel ou téléphone ; préserve les membres d'une famille)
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
        // Enrichir la fiche conservée si le doublon a plus d'informations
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

    // Ne garder en « annulés » que ceux qui n'ont PAS une inscription active (ex. Desrosiers France réinscrite)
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

    const odooMeta: OdooEventMetadata = {
      ...(raw.externalId ? { externalId: raw.externalId } : {}),
      stage: raw.stage || mapStatusToOdooStage(status),
      template: raw.template,
      tagsRaw: raw.tagsRaw || defaultOdooTagForEventType(type),
      website: raw.website,
      isPublished: raw.isPublished,
      lang: raw.lang || 'fr_CA',
      startDateTime: raw.startDateTime || `${date} 10:00:00`,
      endDateTime: raw.endDateTime || `${date} 13:00:00`,
      venueName: raw.venueName,
      street: raw.street,
      street2: raw.street2,
      city: raw.city,
      zip: raw.zip,
      responsible: raw.responsible,
      organizer: raw.organizer || 'Insertech',
      ticketsMeta:
        raw.ticketsMeta.length > 0
          ? raw.ticketsMeta
          : [
              { name: 'Participant', seatsReserved: activeRegistrations.length, seatsUsed: 0, seatsAvailable: 0 },
              { name: 'Bénévole', seatsReserved: 0, seatsUsed: 0, seatsAvailable: 0 }
            ],
      importedAt: Date.now()
    };

    return {
      sourceRow: raw.sourceRow,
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
      ...(reg.extraAnswers.length > 0 ? { odooExtraAnswers: reg.extraAnswers } : {})
    };

    // Billets Bénévole en Réparothon / Install Fest → ajoutés à l'équipe technique (si non annulés)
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
      // On garde aussi une trace dans attendees avec odooTicketName='Bénévole' pour conserver les coordonnées à l'export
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

    // Kiosque-concours → participants en attente de chronométrage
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

    // Réparothon, Install Fest (participants préinscrits) et activités génériques → db.attendees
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
// EXPORTATION VERS ODOO (FORMAT EXACT 28 COLONNES `event.event`)
// ============================================================================

export interface OdooExportEventBundle {
  event: EventSettings;
  tickets: RepairTicket[];
  technicians: Technician[];
  participants: Participant[];
  attendees: GenericAttendee[];
}

interface ExportableOdooParticipant {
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
  const result: ExportableOdooParticipant[] = [];
  const seenKeys = new Map<string, ExportableOdooParticipant>();

  const linkedAttendeeIds = new Set<string>(
    tickets
      .map((t) => t.extraData?.preRegisteredAttendeeId)
      .filter((id): id is string => typeof id === 'string' && id.length > 0)
  );

  const upsert = (entry: ExportableOdooParticipant) => {
    if (!entry.name.trim()) return;
    const key = registrationIdentityKey(entry.name, entry.email, entry.phone);
    const existing = seenKeys.get(key);
    if (existing) {
      if (entry.status === 'Présent') existing.status = 'Présent';
      if (!existing.email && entry.email) existing.email = entry.email;
      if (!existing.phone && entry.phone) existing.phone = entry.phone;
      if (!existing.postalCode && entry.postalCode) existing.postalCode = entry.postalCode;
      if (entry.consentActivity) existing.consentActivity = true;
      return;
    }
    seenKeys.set(key, entry);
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
    const extraAnswers = Array.isArray(att.extraData?.odooExtraAnswers)
      ? att.extraData.odooExtraAnswers.map((v: unknown) => String(v))
      : [];

    upsert({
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
    upsert({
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
 * Construit les lignes complètes (en-tête + données multi-lignes) au format exact Odoo `event.event` (28 colonnes).
 */
export function buildOdooEventRows(bundles: OdooExportEventBundle[]): Array<Array<ExcelCellInput>> {
  const rows: Array<Array<ExcelCellInput>> = [[...ODOO_EVENT_HEADERS]];

  for (const bundle of bundles) {
    const { event } = bundle;
    const meta = event.extraData?.odoo as OdooEventMetadata | undefined;
    const resolvedStatus = resolveEventStatus(event);
    const stage = mapStatusToOdooStage(resolvedStatus, meta?.stage);
    const tagsStr =
      meta?.tagsRaw ||
      (event.tags && event.tags.length > 0 ? event.tags.join(', ') : defaultOdooTagForEventType(event.type));

    const startDateTime = meta?.startDateTime || `${event.date || todayIsoDate()} 10:00:00`;
    const endDateTime = meta?.endDateTime || `${event.date || todayIsoDate()} 13:00:00`;

    // Décomposer l'adresse si aucune métadonnée Odoo structurée n'existe
    let venueName = meta?.venueName ?? event.place ?? '';
    let street = meta?.street ?? '';
    const street2 = meta?.street2 ?? '';
    let city = meta?.city ?? '';
    let zip = meta?.zip ?? '';
    if (!meta && event.location) {
      const parts = event.location.split(',').map((s) => s.trim()).filter(Boolean);
      if (parts.length >= 3) {
        street = parts[0];
        city = parts[1];
        zip = parts.slice(2).join(' ');
      } else if (parts.length === 2) {
        street = parts[0];
        city = parts[1];
      } else if (parts.length === 1) {
        if (!venueName) venueName = parts[0];
        else city = parts[0];
      }
    }

    const people = collectExportParticipants(bundle);
    const nonCancelled = people.filter((p) => p.status !== 'Annulé');

    // Construire la liste des billets (au minimum Participant + Bénévole comme dans le modèle)
    const ticketNamesOrdered: string[] = [];
    const pushTicketName = (name: string) => {
      if (!ticketNamesOrdered.some((n) => normalizeHeader(n) === normalizeHeader(name))) {
        ticketNamesOrdered.push(name);
      }
    };
    if (meta?.ticketsMeta?.length) {
      meta.ticketsMeta.forEach((t) => pushTicketName(t.name));
    } else {
      pushTicketName('Participant');
      pushTicketName('Bénévole');
    }
    people.forEach((p) => pushTicketName(p.ticketName));

    const ticketSummaries: OdooTicketMeta[] = ticketNamesOrdered.map((tName) => {
      const norm = normalizeHeader(tName);
      const matching = nonCancelled.filter((p) => normalizeHeader(p.ticketName) === norm);
      const used = matching.filter((p) => p.status === 'Présent').length;
      const orig = meta?.ticketsMeta?.find((t) => normalizeHeader(t.name) === norm);
      return {
        name: tName,
        seatsReserved: matching.length,
        seatsUsed: used,
        seatsAvailable: orig?.seatsAvailable ?? 0
      };
    });

    // Construire les lignes participants + réponses (cols W..AB)
    const participantRows: Array<[string, string, string, string, string, string]> = [];
    for (const p of people) {
      const answers = buildParticipantAnswers(p);
      const firstAnswer = answers[0] ?? '';
      participantRows.push([
        p.name,
        p.status,
        p.ticketName,
        p.email,
        formatOdooPhone(p.phone),
        firstAnswer
      ]);
      for (let aIdx = 1; aIdx < answers.length; aIdx++) {
        participantRows.push(['', '', '', '', '', answers[aIdx]]);
      }
    }

    const totalEventRows = Math.max(1, ticketSummaries.length, participantRows.length);

    for (let r = 0; r < totalEventRows; r++) {
      const tRow = ticketSummaries[r];
      const pRow = participantRows[r];
      const line: ExcelCellInput[] = new Array(28).fill('');

      if (r === 0) {
        line[0] = event.name;
        line[1] = stage;
        line[2] = meta?.template ?? '';
        line[3] = tagsStr;
        line[4] = meta?.website ?? '';
        line[5] = meta?.isPublished ?? true;
        line[6] = meta?.lang || 'fr_CA';
        line[7] = startDateTime;
        line[8] = endDateTime;
        line[9] = venueName;
        line[10] = street;
        line[11] = street2;
        line[12] = city;
        line[13] = zip;
        line[14] = meta?.responsible ?? '';
        line[15] = meta?.organizer || event.partner || 'Insertech';
        line[16] = nonCancelled.filter((p) => p.status === 'Présent').length;
        line[17] = nonCancelled.length;
      }

      if (tRow) {
        line[18] = tRow.name;
        line[19] = tRow.seatsReserved;
        line[20] = tRow.seatsUsed;
        line[21] = tRow.seatsAvailable;
      }

      if (pRow) {
        line[22] = pRow[0];
        line[23] = pRow[1];
        line[24] = pRow[2];
        line[25] = pRow[3];
        line[26] = pRow[4];
        line[27] = pRow[5];
      }

      rows.push(line);
    }
  }

  return rows;
}

/**
 * Exporte 1 ou plusieurs événements de la base locale au format exact Odoo `event.event` (28 colonnes).
 */
export async function exportEventsToOdoo(
  eventIds: string[],
  format: 'xlsx' | 'csv' = 'xlsx'
): Promise<{ status: SaveFileResult; fileName: string; eventCount: number }> {
  const allEvents = await db.events.toArray();
  const targets =
    eventIds.length > 0 ? allEvents.filter((e) => eventIds.includes(e.id)) : allEvents;

  if (targets.length === 0) {
    throw new Error('Aucun événement à exporter vers Odoo.');
  }

  const bundles: OdooExportEventBundle[] = await Promise.all(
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

  const rows = buildOdooEventRows(bundles);
  const datePart = todayIsoDate();
  const baseName =
    targets.length === 1
      ? `odoo_${targets[0].name.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 40)}_${targets[0].date || datePart}`
      : `odoo_${targets.length}_evenements_${datePart}`;
  const fileName = `${baseName}.${format}`;

  const blob =
    format === 'xlsx'
      ? await buildXlsxBlob([{ name: 'Sheet1', rows }])
      : buildCsvBlob(rows, ',', { protectFormulas: false });

  const status = await saveFile(fileName, blob);
  return { status, fileName, eventCount: targets.length };
}

/**
 * Télécharge un fichier modèle Odoo (`.xlsx`) prêt à être testé ou rempli.
 */
export async function downloadOdooExampleXlsx(): Promise<void> {
  const today = todayIsoDate();
  const sampleEvent: EventSettings = {
    id: 'evt-exemple-odoo',
    name: 'Réparothon Exemple Odoo',
    type: 'reparothon',
    date: today,
    location: '4689 Av. Papineau, Montréal, H2H 1V4',
    place: 'La Puce',
    partner: 'Insertech',
    status: 'a_venir',
    createdAt: Date.now(),
    extraData: {
      odoo: {
        stage: 'Annoncé',
        template: '',
        tagsRaw: 'RÉPAROTHON',
        website: '',
        isPublished: true,
        lang: 'fr_CA',
        startDateTime: `${today} 10:00:00`,
        endDateTime: `${today} 13:00:00`,
        venueName: 'La Puce',
        street: '4689 Av. Papineau',
        street2: '',
        city: 'Montréal',
        zip: 'H2H 1V4',
        responsible: 'Équipe Insertech',
        organizer: 'Insertech',
        ticketsMeta: [
          { name: 'Participant', seatsReserved: 2, seatsUsed: 0, seatsAvailable: 18 },
          { name: 'Bénévole', seatsReserved: 1, seatsUsed: 0, seatsAvailable: 5 }
        ]
      } satisfies OdooEventMetadata
    }
  };

  const rows = buildOdooEventRows([
    {
      event: sampleEvent,
      tickets: [],
      technicians: [
        {
          id: 'tech-ex-1',
          eventId: sampleEvent.id,
          name: 'Alex Tremblay',
          specialties: ['laptop'],
          status: 'libre',
          currentTicketId: null,
          createdAt: Date.now()
        }
      ],
      participants: [],
      attendees: [
        {
          id: 'att-ex-1',
          eventId: sampleEvent.id,
          name: 'Sophie Côté',
          email: 'sophie.cote@exemple.ca',
          presenceConfirmed: false,
          registeredAt: Date.now(),
          extraData: {
            odooRegistration: true,
            odooStatus: 'Inscrit',
            odooTicketName: 'Participant',
            contact: {
              firstName: 'Sophie',
              lastName: 'Côté',
              phone: '5145550199',
              email: 'sophie.cote@exemple.ca',
              postalCode: 'H2H 1V4',
              outsideCanada: false,
              wantsToVolunteer: false,
              consent: { activity: Date.now(), volunteer: null, newsletter: null },
              source: 'reparothon',
              updatedAt: Date.now()
            }
          }
        }
      ]
    }
  ]);

  const blob = await buildXlsxBlob([{ name: 'Sheet1', rows }]);
  await saveFile('modele_odoo_evenement.xlsx', blob);
}
