import { db, notifySync } from '../db';
import type {
  DeviceCategory,
  EventSettings,
  EventStatus,
  EventType,
  GenericAttendee,
  MultiEventBackupPayload,
  OperatingSystem,
  Participant,
  RepairTicket,
  SingleEventBackupPayload,
  Technician,
  TicketStatus
} from '../types';
import {
  CONTACT_IMPORT_IGNORED,
  isValidEmail,
  normalizeEmail,
  normalizePhone,
  normalizePostal,
  readContact,
  splitDisplayName
} from './contact';
import { readSpreadsheetFile } from './excel';
import { defaultStatusForDate, todayIsoDate } from './eventStatus';
import {
  buildRecordsFromOdooBlock,
  isOdooEventTable,
  isOdooRegistrationTable,
  normalizePersonKey,
  parseOdooEventRows,
  parseOdooRegistrationRows,
  registrationIdentityKey,
  type ImportIssue,
  type OdooParsedEventBlock
} from './odooEventExchange';
import { clampNumber, sanitizeFileName } from './security';

export type ImportSourceFormat =
  | 'odoo_event_xlsx'
  | 'odoo_event_csv'
  | 'odoo_registration_xlsx'
  | 'odoo_registration_csv'
  | 'json_single'
  | 'json_multi'
  | 'spreadsheet_generic'
  | 'markdown'
  | 'latex';

export interface ImportEventCandidate {
  key: string;
  selected: boolean;
  name: string;
  type: EventType;
  status: EventStatus;
  date: string;
  location: string;
  place: string;
  partner: string;
  tags?: string[];
  extraData?: Record<string, any>;
  /** Identifiant d'origine si issu d'une sauvegarde JSON */
  sourceEventId?: string;
  /** Événement existant détecté comme cible de fusion */
  matchedEventId: string | null;
  matchedEventName: string | null;
  mode: 'create' | 'merge';
  /** Bloc Odoo brut (permet de re-ventiler si l'utilisateur change le type ou inclut les annulés) */
  odooBlock?: OdooParsedEventBlock;
  includeCancelled: boolean;
  /** Données pré-parsées (pour JSON, tableur générique, MD, LaTeX) */
  tickets: RepairTicket[];
  technicians: Technician[];
  participants: Participant[];
  attendees: GenericAttendee[];
  /** Compteurs d'aperçu */
  activeCount: number;
  volunteerCount: number;
  cancelledCount: number;
  duplicatesMerged: number;
  issues: ImportIssue[];
}

export interface ImportPreviewBundle {
  fileName: string;
  format: ImportSourceFormat;
  candidates: ImportEventCandidate[];
  globalError?: string;
}

export interface ImportCommitResult {
  createdCount: number;
  mergedCount: number;
  totalAddedRecords: number;
  lastEvent: EventSettings | null;
}

function normalizeTitleForMatch(title: string): string {
  return title
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function findMatchingExistingEvent(
  candidate: { sourceEventId?: string; odooExternalId?: string; name: string; date: string },
  existingEvents: EventSettings[]
): EventSettings | null {
  if (candidate.sourceEventId) {
    const byId = existingEvents.find((e) => e.id === candidate.sourceEventId);
    if (byId) return byId;
  }
  if (candidate.odooExternalId) {
    const byExtId = existingEvents.find((e) => e.extraData?.odoo?.externalId === candidate.odooExternalId);
    if (byExtId) return byExtId;
  }
  const targetTitle = normalizeTitleForMatch(candidate.name);
  if (!targetTitle) return null;
  const byTitleAndDate = existingEvents.find(
    (e) => normalizeTitleForMatch(e.name) === targetTitle && e.date === candidate.date
  );
  if (byTitleAndDate) return byTitleAndDate;
  return null;
}

function isValidEventType(raw: unknown): raw is EventType {
  return (
    raw === 'reparothon' ||
    raw === 'formation_reparothon' ||
    raw === 'fresque_numerique' ||
    raw === 'prolonger_vie_ordi' ||
    raw === 'kiosque_concours' ||
    raw === 'install_fest_linux' ||
    raw === 'conference_pollution' ||
    raw === 'communaute_pratique'
  );
}

function parseJsonBackup(
  text: string,
  fileName: string,
  existingEvents: EventSettings[]
): ImportPreviewBundle {
  const parsed = JSON.parse(text);

  // Format v2.0 multi-événements
  if (parsed && parsed.kind === 'multi_event' && Array.isArray(parsed.events)) {
    const payload = parsed as MultiEventBackupPayload;
    const candidates: ImportEventCandidate[] = payload.events
      .filter((item): item is SingleEventBackupPayload => Boolean(item?.event?.id && item?.event?.type))
      .map((item, idx) => {
        const ev = item.event;
        const match = findMatchingExistingEvent(
          { sourceEventId: ev.id, name: ev.name, date: ev.date },
          existingEvents
        );
        const tickets = Array.isArray(item.tickets) ? item.tickets : [];
        const technicians = Array.isArray(item.technicians) ? item.technicians : [];
        const participants = Array.isArray(item.participants) ? item.participants : [];
        const attendees = Array.isArray(item.attendees) ? item.attendees : [];
        const total = tickets.length + participants.length + attendees.length;

        return {
          key: `json-${idx}-${ev.id}`,
          selected: true,
          name: ev.name,
          type: isValidEventType(ev.type) ? ev.type : 'communaute_pratique',
          status: ev.status || defaultStatusForDate(ev.date),
          date: ev.date || todayIsoDate(),
          location: ev.location || '',
          place: ev.place || '',
          partner: ev.partner || '',
          tags: ev.tags,
          extraData: ev.extraData,
          sourceEventId: ev.id,
          matchedEventId: match?.id ?? null,
          matchedEventName: match?.name ?? null,
          mode: match ? 'merge' : 'create',
          includeCancelled: false,
          tickets,
          technicians,
          participants,
          attendees,
          activeCount: total,
          volunteerCount: technicians.length,
          cancelledCount: 0,
          duplicatesMerged: 0,
          issues: []
        };
      });

    if (candidates.length === 0) {
      return {
        fileName,
        format: 'json_multi',
        candidates: [],
        globalError: 'La sauvegarde multi-événements ne contient aucun événement valide.'
      };
    }

    return { fileName, format: 'json_multi', candidates };
  }

  // Format v1.0 événement unique
  if (parsed && parsed.event && parsed.event.type) {
    const ev = parsed.event as EventSettings;
    const match = findMatchingExistingEvent(
      { sourceEventId: ev.id, name: ev.name, date: ev.date },
      existingEvents
    );
    const tickets = Array.isArray(parsed.tickets) ? parsed.tickets : [];
    const technicians = Array.isArray(parsed.technicians) ? parsed.technicians : [];
    const participants = Array.isArray(parsed.participants) ? parsed.participants : [];
    const attendees = Array.isArray(parsed.attendees) ? parsed.attendees : [];
    const total = tickets.length + participants.length + attendees.length;

    return {
      fileName,
      format: 'json_single',
      candidates: [
        {
          key: `json-0-${ev.id || 'single'}`,
          selected: true,
          name: ev.name || 'Événement importé',
          type: isValidEventType(ev.type) ? ev.type : 'communaute_pratique',
          status: ev.status || defaultStatusForDate(ev.date),
          date: ev.date || todayIsoDate(),
          location: ev.location || '',
          place: ev.place || '',
          partner: ev.partner || '',
          tags: ev.tags,
          extraData: ev.extraData,
          sourceEventId: ev.id,
          matchedEventId: match?.id ?? null,
          matchedEventName: match?.name ?? null,
          mode: match ? 'merge' : 'create',
          includeCancelled: false,
          tickets,
          technicians,
          participants,
          attendees,
          activeCount: total,
          volunteerCount: technicians.length,
          cancelledCount: 0,
          duplicatesMerged: 0,
          issues: []
        }
      ]
    };
  }

  return {
    fileName,
    format: 'json_single',
    candidates: [],
    globalError: "Format de sauvegarde JSON non reconnu (clé 'event' ou 'events' introuvable)."
  };
}

function parseGenericRowsToCandidate(
  rawRows: string[][],
  meta: {
    fileName: string;
    title: string;
    type: EventType;
    date: string;
    location: string;
    partner: string;
    place: string;
    hasHeaderRow: boolean;
  },
  existingEvents: EventSettings[]
): ImportEventCandidate {
  const issues: ImportIssue[] = [];
  const tempEventId = 'evt-tmp';
  let type: EventType = meta.type;

  let idxVisitorName = 0;
  let idxVisitorEmail = -1;
  let idxPhone = -1;
  let idxPostal = -1;
  let idxObjectName = 1;
  let idxCategory = 2;
  let idxOS = 3;
  let idxDiagnosis = 4;
  let idxTechName = 5;
  let idxTableNumber = -1;
  let idxStatus = 6;
  let idxResultRemarks = -1;
  let idxWeight = -1;

  let idxFirstName = -1;
  let idxLastName = -1;
  const contactName = (cols: string[]) =>
    idxFirstName !== -1 && idxLastName !== -1 ? `${cols[idxFirstName] || ''} ${cols[idxLastName] || ''}`.trim() : '';

  let idxPartName = 0;
  let idxPartEmail = 1;
  let idxPartPostal = 2;
  let idxPartTime = 3;

  let idxAttName = 0;
  let idxAttEmail = 1;
  let idxAttPresence = 2;
  let idxAttNotes = 3;
  let idxAttFeedbackScore = -1;
  let idxAttFeedbackText = -1;

  if (rawRows.length > 0 && meta.hasHeaderRow) {
    const headersRaw = rawRows[0].map((h) => h.toLowerCase().trim());
    const hasReparothon = headersRaw.some(
      (h) => h.includes('diagnostic') || h.includes('visiteur') || h.includes('panne') || h.includes('appareil')
    );
    const hasLinux = headersRaw.some((h) => h.includes('distribution') || h.includes('distro') || h.includes('dual boot'));
    const hasContactColumns = headersRaw.includes('prénom');
    const hasKiosque = headersRaw.some(
      (h) => h.includes('temps') || h.includes('chrono') || (h.includes('postal') && !hasContactColumns) || h.includes('joueur')
    );

    if (hasLinux) type = 'install_fest_linux';
    else if (hasReparothon) type = 'reparothon';
    else if (hasKiosque) type = 'kiosque_concours';

    headersRaw.forEach((h, index) => {
      if (h === 'prénom') {
        idxFirstName = index;
        return;
      }
      if (h === 'nom') {
        idxLastName = index;
        return;
      }
      if (h.includes('téléphone') || h.includes('telephone') || h === 'tel') {
        idxPhone = index;
        return;
      }
      if (h.includes('postal')) {
        idxPostal = index;
        idxPartPostal = index;
        return;
      }
      if (CONTACT_IMPORT_IGNORED.has(h)) return;

      if (h.includes('nom') && (h.includes('visiteur') || h.includes('client') || h.includes('personne'))) {
        idxVisitorName = index;
      } else if (h.includes('courriel') || h.includes('email') || h.includes('mail')) {
        idxVisitorEmail = index;
        idxPartEmail = index;
        idxAttEmail = index;
      } else if (h.includes('appareil') || h.includes('objet') || h.includes("nom de l") || h.includes('modèle') || h.includes('modele')) {
        idxObjectName = index;
      } else if (h.includes('catégorie') || h.includes('categorie') || h.includes("type d'appareil")) {
        idxCategory = index;
      } else if (h.includes('système') || h.includes('systeme') || h.includes('os') || h.includes('exploitation')) {
        idxOS = index;
      } else if (h.includes('diagnostic') || h.includes('problème') || h.includes('probleme') || h.includes('panne') || h.includes('description')) {
        idxDiagnosis = index;
      } else if (h.includes('technicien') || h.includes('tech') || h.includes('réparateur') || h.includes('reparateur')) {
        idxTechName = index;
      } else if (h.includes('table')) {
        idxTableNumber = index;
      } else if (h.includes('statut') || h.includes('état') || h.includes('etat') || h.includes('status')) {
        idxStatus = index;
      } else if (h.includes('remarque') || h.includes('résolution') || h.includes('resolution')) {
        idxResultRemarks = index;
      } else if (h.includes('poids') || h.includes('kg') || h.includes('masse')) {
        idxWeight = index;
      }

      if (h.includes('nom') && (h.includes('participant') || h.includes('joueur'))) idxPartName = index;
      else if (h.includes('temps') || h.includes('chrono') || h.includes('ms') || h.includes('score')) idxPartTime = index;

      if (h.includes('nom') && (h.includes('inscrit') || h.includes('membre') || h.includes('présent') || h.includes('present'))) {
        idxAttName = index;
      } else if (h.includes('présence') || h.includes('present') || h.includes('arriv') || h.includes('confirme')) {
        idxAttPresence = index;
      } else if (h.includes('notes') || h.includes('note') || h.includes('remarque')) {
        idxAttNotes = index;
      } else if (h.includes('satisfaction') || h.includes('evaluation') || h.includes('évaluation')) {
        idxAttFeedbackScore = index;
      } else if (h.includes('commentaire') || h.includes('avis') || h.includes('rétroaction') || h.includes('feedback')) {
        idxAttFeedbackText = index;
      }
    });
  }

  const startIdx = meta.hasHeaderRow ? 1 : 0;
  const tickets: RepairTicket[] = [];
  const technicians: Technician[] = [];
  const participants: Participant[] = [];
  const attendees: GenericAttendee[] = [];

  for (let i = startIdx; i < rawRows.length; i++) {
    const cols = rawRows[i];
    if (!cols || cols.every((c) => !String(c ?? '').trim())) continue;

    const now = Date.now() + i;
    const phoneVal = idxPhone !== -1 ? normalizePhone(cols[idxPhone] || '') : '';
    const postalVal = idxPostal !== -1 ? normalizePostal(cols[idxPostal] || '') : '';

    if (type === 'reparothon' || type === 'install_fest_linux') {
      const visitorName = contactName(cols) || cols[idxVisitorName] || '';
      const rawEmail = idxVisitorEmail !== -1 ? cols[idxVisitorEmail] || '' : '';
      const visitorEmail = rawEmail && isValidEmail(rawEmail) ? normalizeEmail(rawEmail) : undefined;
      let objectName = cols[idxObjectName] || '';
      const rawCat = (cols[idxCategory] || '').toLowerCase();
      const rawOS = (cols[idxOS] || '').toLowerCase();
      const diagnosis = cols[idxDiagnosis] || '';
      const techName = cols[idxTechName] || null;
      const rawTable = idxTableNumber !== -1 ? cols[idxTableNumber] || '' : '';
      const rawStat = (cols[idxStatus] || '').toLowerCase();
      const resultRemarks = idxResultRemarks !== -1 ? cols[idxResultRemarks] || '' : '';
      const weightKgRaw = idxWeight !== -1 ? cols[idxWeight] : null;
      const weightKg = weightKgRaw ? clampNumber(weightKgRaw, 0.05, 50, 1.5) : 1.5;

      if (!visitorName) {
        issues.push({
          row: i + 1,
          cell: 'Nom visiteur',
          severity: 'warning',
          message: 'Nom du visiteur manquant.',
          actionTaken: 'Ligne ignorée'
        });
        continue;
      }
      if (!objectName) objectName = 'Appareil';

      let category: DeviceCategory = 'laptop';
      if (rawCat.includes('tour') || rawCat.includes('fixe') || rawCat.includes('desktop')) category = 'pc_tour';
      else if (rawCat.includes('cellulaire') || rawCat.includes('téléphone') || rawCat.includes('phone') || rawCat.includes('mobile')) category = 'cellulaire';
      else if (rawCat.includes('tablette') || rawCat.includes('ipad') || rawCat.includes('tablet')) category = 'tablette';
      else if (rawCat && !rawCat.includes('portable') && !rawCat.includes('laptop') && !rawCat.includes('macbook')) category = 'autre';

      let os: OperatingSystem = 'windows';
      if (rawOS.includes('mac') || rawOS.includes('ios') || rawOS.includes('apple')) os = 'mac';
      else if (rawOS.includes('linux') || rawOS.includes('ubuntu') || rawOS.includes('debian')) os = 'linux';
      else if (rawOS.includes('aucun') || rawOS.includes('android')) os = 'aucun';
      else if (rawOS && !rawOS.includes('windows')) os = 'autre';

      let status: TicketStatus = 'en_attente';
      if (rawStat.includes('irrépar') || rawStat.includes('irrepar') || rawStat.includes('non_reparable') || rawStat.includes('non répar') || rawStat.includes('echec') || rawStat.includes('échec')) status = 'non_reparable';
      else if (rawStat.includes('réparable') || rawStat.includes('reparable') || rawStat.includes('partiel') || rawStat.includes('semi')) status = 'semi_repare';
      else if (rawStat.includes('repare') || rawStat.includes('réparé') || rawStat.includes('succes') || rawStat.includes('succès')) status = 'repare';
      else if (rawStat.includes('abandon') || rawStat.includes('parti')) status = 'abandonne';
      else if (rawStat.includes('cours') || rawStat.includes('progress')) status = 'en_cours';
      else if (rawStat.includes('assign')) status = 'assigne';

      const { firstName, lastName } = splitDisplayName(visitorName);
      tickets.push({
        id: 'tkt-' + Math.random().toString(36).substring(2, 11),
        eventId: tempEventId,
        visitorName,
        visitorEmail,
        objectName,
        objectCategory: category,
        operatingSystem: os,
        initialDiagnosis: diagnosis,
        status,
        assignedTechId: null,
        assignedTechName: techName,
        resultRemarks,
        weightKg,
        createdAt: now,
        updatedAt: now,
        ...(phoneVal || postalVal || visitorEmail
          ? {
              extraData: {
                contact: {
                  firstName,
                  lastName,
                  phone: phoneVal,
                  email: visitorEmail || '',
                  postalCode: postalVal,
                  outsideCanada: false,
                  wantsToVolunteer: false,
                  consent: { activity: null, volunteer: null, newsletter: null },
                  source: type === 'install_fest_linux' ? 'install_fest_linux' : 'reparothon',
                  updatedAt: now
                }
              }
            }
          : {})
      });

      if (techName && !technicians.some((t) => normalizePersonKey(t.name) === normalizePersonKey(techName))) {
        const tableMatch = rawTable.match(/\d+/);
        technicians.push({
          id: 'tech-' + Math.random().toString(36).substring(2, 11),
          eventId: tempEventId,
          name: techName,
          specialties: [category],
          softwareSpecialties: os !== 'aucun' && os !== 'autre' ? [os] : [],
          status: 'libre',
          currentTicketId: null,
          tableNumber: tableMatch ? parseInt(tableMatch[0], 10) : null,
          createdAt: now
        });
      }
    } else if (type === 'kiosque_concours') {
      const name = contactName(cols) || cols[idxPartName] || '';
      const rawEmail = idxPartEmail !== -1 ? cols[idxPartEmail] || '' : '';
      const email = rawEmail && isValidEmail(rawEmail) ? normalizeEmail(rawEmail) : '';
      const postalCode = postalVal || (idxPartPostal !== -1 ? normalizePostal(cols[idxPartPostal] || '') : '');
      const timeStr = idxPartTime !== -1 ? cols[idxPartTime] : '';
      let timeMs: number | null = null;

      if (!name) {
        issues.push({
          row: i + 1,
          cell: 'Nom',
          severity: 'warning',
          message: 'Nom du participant manquant.',
          actionTaken: 'Ligne ignorée'
        });
        continue;
      }

      if (timeStr) {
        const parsedTime = parseInt(timeStr, 10);
        if (!Number.isNaN(parsedTime)) timeMs = parsedTime;
      }

      participants.push({
        id: 'p-' + Math.random().toString(36).substring(2, 11),
        eventId: tempEventId,
        name,
        email,
        postalCode,
        timeMs,
        registeredAt: now
      });
    } else {
      const name = contactName(cols) || cols[idxAttName] || '';
      const rawEmail = idxAttEmail !== -1 ? cols[idxAttEmail] || '' : '';
      const email = rawEmail && isValidEmail(rawEmail) ? normalizeEmail(rawEmail) : undefined;
      const presenceStr = idxAttPresence !== -1 ? (cols[idxAttPresence] || '').toLowerCase() : '';
      const notes = idxAttNotes !== -1 ? cols[idxAttNotes] || undefined : undefined;
      const feedbackScoreRaw = idxAttFeedbackScore !== -1 ? cols[idxAttFeedbackScore] : '';
      const feedbackText = idxAttFeedbackText !== -1 ? cols[idxAttFeedbackText] || undefined : undefined;
      const feedbackScore = feedbackScoreRaw ? Math.round(clampNumber(feedbackScoreRaw, 1, 5, 5)) : undefined;

      if (!name) {
        issues.push({
          row: i + 1,
          cell: 'Nom',
          severity: 'warning',
          message: "Nom de l'inscrit manquant.",
          actionTaken: 'Ligne ignorée'
        });
        continue;
      }

      const { firstName, lastName } = splitDisplayName(name);
      attendees.push({
        id: 'att-' + Math.random().toString(36).substring(2, 11),
        eventId: tempEventId,
        name,
        email,
        presenceConfirmed: presenceStr === 'oui' || presenceStr === 'true' || presenceStr === '1' || presenceStr === 'présent',
        notes,
        feedbackScore,
        feedbackText,
        registeredAt: now,
        ...(phoneVal || postalVal || email
          ? {
              extraData: {
                contact: {
                  firstName,
                  lastName,
                  phone: phoneVal,
                  email: email || '',
                  postalCode: postalVal,
                  outsideCanada: false,
                  wantsToVolunteer: false,
                  consent: { activity: null, volunteer: null, newsletter: null },
                  source: 'activite',
                  updatedAt: now
                }
              }
            }
          : {})
      });
    }
  }

  const match = findMatchingExistingEvent({ name: meta.title, date: meta.date }, existingEvents);
  const activeCount = tickets.length + participants.length + attendees.length;

  return {
    key: `generic-0`,
    selected: true,
    name: meta.title,
    type,
    status: defaultStatusForDate(meta.date),
    date: meta.date,
    location: meta.location,
    place: meta.place,
    partner: meta.partner,
    matchedEventId: match?.id ?? null,
    matchedEventName: match?.name ?? null,
    mode: match ? 'merge' : 'create',
    includeCancelled: false,
    tickets,
    technicians,
    participants,
    attendees,
    activeCount,
    volunteerCount: technicians.length,
    cancelledCount: 0,
    duplicatesMerged: 0,
    issues
  };
}

function parseMarkdownFile(
  content: string,
  fileName: string,
  existingEvents: EventSettings[]
): ImportPreviewBundle {
  let title = sanitizeFileName(fileName.replace(/\.[^/.]+$/, '')) || 'Événement importé';
  let type: EventType = 'communaute_pratique';
  let date = todayIsoDate();
  let location = 'Montréal, QC';
  let partner = '';
  let place = '';
  const rawRows: string[][] = [];

  const lines = content.split('\n');
  for (const line of lines) {
    if (line.startsWith('# ')) {
      title = line.replace('# ', '').trim();
    } else if (/\*\*date\s*:?\*\*/i.test(line)) {
      date = line.split(/:/i).slice(1).join(':').replace(/\*\*/g, '').trim() || date;
    } else if (/\*\*lieu spécifique\s*:?\*\*|\*\*lieu specifique\s*:?\*\*/i.test(line)) {
      place = line.split(/:/i).slice(1).join(':').replace(/\*\*/g, '').trim();
    } else if (/\*\*lieu\s*:?\*\*/i.test(line)) {
      location = line.split(/:/i).slice(1).join(':').replace(/\*\*/g, '').trim() || location;
    } else if (/\*\*type\s*:?\*\*/i.test(line)) {
      const rawType = line.split(/:/i).slice(1).join(':').toLowerCase();
      if (rawType.includes('repar') || rawType.includes('répar')) type = 'reparothon';
      else if (rawType.includes('kiosque') || rawType.includes('concours')) type = 'kiosque_concours';
      else if (rawType.includes('linux') || rawType.includes('install')) type = 'install_fest_linux';
    } else if (/\*\*partenaire\s*:?\*\*/i.test(line)) {
      partner = line.split(/:/i).slice(1).join(':').replace(/\*\*/g, '').trim();
    }
  }

  let inTable = false;
  for (const line of lines) {
    if (line.includes('|') && line.trim().startsWith('|')) {
      const cols = line
        .split('|')
        .map((c) => c.trim())
        .filter((c) => c !== '');
      if (cols.length === 0) continue;
      if (cols[0].startsWith('---') || cols[0].startsWith(':---')) {
        inTable = true;
        continue;
      }
      if (!inTable) {
        const h = cols.map((item) => item.toLowerCase());
        if (h.some((item) => item.includes('diagnostic') || item.includes('visiteur'))) type = 'reparothon';
        else if (h.some((item) => item.includes('postal') || item.includes('chrono') || item.includes('temps'))) {
          type = 'kiosque_concours';
        }
      } else {
        rawRows.push(cols);
      }
    } else {
      inTable = false;
    }
  }

  const candidate = parseGenericRowsToCandidate(
    rawRows,
    { fileName, title, type, date, location, partner, place, hasHeaderRow: false },
    existingEvents
  );
  return { fileName, format: 'markdown', candidates: [candidate] };
}

function parseLatexFile(
  content: string,
  fileName: string,
  existingEvents: EventSettings[]
): ImportPreviewBundle {
  let title = sanitizeFileName(fileName.replace(/\.[^/.]+$/, '')) || 'Événement importé';
  let type: EventType = 'communaute_pratique';
  let date = todayIsoDate();
  let location = 'Montréal, QC';
  let partner = '';
  let place = '';
  const rawRows: string[][] = [];

  const lines = content.split('\n');
  for (const line of lines) {
    if (line.includes('\\title')) {
      const match = line.match(/\\title\{([^}]+)\}/);
      if (match) title = match[1];
    } else if (line.includes('\\date')) {
      const match = line.match(/\\date\{([^}]+)\}/);
      if (match) date = match[1];
    } else if (line.includes('\\subsection') || line.includes('\\section')) {
      const raw = line.toLowerCase();
      if (raw.includes('repar') || raw.includes('répar')) type = 'reparothon';
      else if (raw.includes('kiosque') || raw.includes('teardown')) type = 'kiosque_concours';
      const matchLoc = line.match(/Lieu\s*:\s*([^,}]+)/i);
      if (matchLoc) location = matchLoc[1].trim();
      const matchPlace = line.match(/Lieu\s+sp[ée]cifique\s*:\s*([^,}]+)/i);
      if (matchPlace) place = matchPlace[1].trim();
      const matchPartner = line.match(/Partenaire\s*:\s*([^,}]+)/i);
      if (matchPartner) partner = matchPartner[1].trim();
    }
  }

  let inTabular = false;
  for (const line of lines) {
    if (line.includes('\\begin{tabular}')) {
      inTabular = true;
      continue;
    }
    if (line.includes('\\end{tabular}')) {
      inTabular = false;
      continue;
    }
    if (inTabular && line.includes('&') && !line.trim().startsWith('%')) {
      const cols = line
        .replace(/\\\\$/, '')
        .split('&')
        .map((c) => c.replace(/\\hline/, '').trim());
      if (
        cols[0].toLowerCase().includes('nom') ||
        cols[0].toLowerCase().includes('visiteur') ||
        cols[0].toLowerCase().includes('participant')
      ) {
        continue;
      }
      rawRows.push(cols);
    }
  }

  const candidate = parseGenericRowsToCandidate(
    rawRows,
    { fileName, title, type, date, location, partner, place, hasHeaderRow: false },
    existingEvents
  );
  return { fileName, format: 'latex', candidates: [candidate] };
}

/**
 * Analyse n'importe quel fichier pris en charge (Odoo .xlsx/.csv, JSON v1/v2, Excel/CSV générique, MD, LaTeX)
 * et produit un aperçu éditable avant écriture en base.
 */
export async function parseImportFile(
  file: File,
  existingEvents: EventSettings[]
): Promise<ImportPreviewBundle> {
  const hasDot = file.name.includes('.');
  const ext = hasDot ? file.name.split('.').pop()?.toLowerCase() || '' : '';

  try {
    const looksJsonByMeta = ext === 'json' || file.type.includes('json');
    if (looksJsonByMeta) {
      const text = await file.text();
      return parseJsonBackup(text, file.name, existingEvents);
    }

    if (ext === 'md') {
      const text = await file.text();
      return parseMarkdownFile(text, file.name, existingEvents);
    }

    if (ext === 'tex' || ext === 'latex') {
      const text = await file.text();
      return parseLatexFile(text, file.name, existingEvents);
    }

    // Repli par contenu si l'extension est absente (ex. URI Android ou fichier temporaire)
    if (!ext) {
      const text = await file.text();
      const trimmed = text.replace(/^\uFEFF/, '').trimStart();
      if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
        return parseJsonBackup(text, file.name, existingEvents);
      }
    }

    if (ext === 'xlsx' || ext === 'xls' || ext === 'csv' || ext === 'tsv') {
      const rows = await readSpreadsheetFile(file);
      if (rows.length === 0) {
        return {
          fileName: file.name,
          format: 'spreadsheet_generic',
          candidates: [],
          globalError: 'Le fichier est vide.'
        };
      }

      // 1. Détection automatique du format Odoo `event.registration` (8 colonnes — participants)
      if (isOdooRegistrationTable(rows)) {
        const blocks = parseOdooRegistrationRows(rows);
        if (blocks.length === 0) {
          return {
            fileName: file.name,
            format: ext === 'csv' ? 'odoo_registration_csv' : 'odoo_registration_xlsx',
            candidates: [],
            globalError: "Aucun participant n'a été détecté dans ce fichier Odoo (event.registration)."
          };
        }

        const candidates: ImportEventCandidate[] = blocks.map((block, idx) => {
          const match =
            findMatchingExistingEvent(
              { odooExternalId: block.odooEventExternalId, name: '', date: '' },
              existingEvents
            ) || (existingEvents.length === 1 ? existingEvents[0] : null);
          const volunteerCount = block.activeRegistrations.filter((r) => r.isVolunteerTicket).length;

          return {
            key: `odoo-reg-${idx}-${block.sourceRow}`,
            selected: true,
            name: match ? match.name : block.name,
            type: match ? match.type : block.type,
            status: match ? match.status || defaultStatusForDate(match.date) : block.status,
            date: match ? match.date : block.date,
            location: match ? match.location : block.location,
            place: match ? match.place || '' : block.place,
            partner: match ? match.partner || '' : block.partner,
            tags: match?.tags,
            extraData: { odoo: block.odooMeta },
            matchedEventId: match?.id ?? null,
            matchedEventName: match?.name ?? null,
            mode: match ? 'merge' : 'create',
            odooBlock: block,
            includeCancelled: false,
            tickets: [],
            technicians: [],
            participants: [],
            attendees: [],
            activeCount: block.activeRegistrations.length,
            volunteerCount,
            cancelledCount: block.cancelledRegistrations.length,
            duplicatesMerged: block.duplicatesMerged,
            issues: block.issues
          };
        });

        return {
          fileName: file.name,
          format: ext === 'csv' ? 'odoo_registration_csv' : 'odoo_registration_xlsx',
          candidates
        };
      }

      // 2. Détection automatique du format Odoo `event.event` (12+id colonnes ou 28 colonnes hérité)
      if (isOdooEventTable(rows)) {
        const blocks = parseOdooEventRows(rows);
        if (blocks.length === 0) {
          return {
            fileName: file.name,
            format: ext === 'csv' ? 'odoo_event_csv' : 'odoo_event_xlsx',
            candidates: [],
            globalError: "Aucun événement n'a été détecté dans ce fichier Odoo (event.event)."
          };
        }

        const candidates: ImportEventCandidate[] = blocks.map((block, idx) => {
          const match = findMatchingExistingEvent(
            { odooExternalId: block.odooMeta.externalId, name: block.name, date: block.date },
            existingEvents
          );
          const volunteerCount = block.activeRegistrations.filter((r) => r.isVolunteerTicket).length;
          return {
            key: `odoo-${idx}-${block.sourceRow}`,
            selected: true,
            name: block.name,
            type: block.type,
            status: block.status,
            date: block.date,
            location: block.location,
            place: block.place,
            partner: block.partner,
            tags: block.tags,
            extraData: { odoo: block.odooMeta },
            matchedEventId: match?.id ?? null,
            matchedEventName: match?.name ?? null,
            mode: match ? 'merge' : 'create',
            odooBlock: block,
            includeCancelled: false,
            tickets: [],
            technicians: [],
            participants: [],
            attendees: [],
            activeCount: block.activeRegistrations.length,
            volunteerCount,
            cancelledCount: block.cancelledRegistrations.length,
            duplicatesMerged: block.duplicatesMerged,
            issues: block.issues
          };
        });

        return {
          fileName: file.name,
          format: ext === 'csv' ? 'odoo_event_csv' : 'odoo_event_xlsx',
          candidates
        };
      }

      // Tableur générique Insertech
      const title = sanitizeFileName(file.name.replace(/\.[^/.]+$/, '')) || 'Événement importé';
      const candidate = parseGenericRowsToCandidate(
        rows,
        {
          fileName: file.name,
          title,
          type: 'communaute_pratique',
          date: todayIsoDate(),
          location: 'Montréal, QC',
          partner: '',
          place: '',
          hasHeaderRow: true
        },
        existingEvents
      );

      return {
        fileName: file.name,
        format: 'spreadsheet_generic',
        candidates: [candidate]
      };
    }

    return {
      fileName: file.name,
      format: 'spreadsheet_generic',
      candidates: [],
      globalError: `Extension « .${ext} » non prise en charge.`
    };
  } catch (err) {
    console.error('Erreur analyse fichier importé :', err);
    return {
      fileName: file.name,
      format: ext === 'json' ? 'json_single' : 'spreadsheet_generic',
      candidates: [],
      globalError:
        err instanceof Error
          ? `Impossible de lire le fichier : ${err.message}`
          : 'Impossible de lire le fichier sélectionné.'
    };
  }
}

/**
 * Applique en base Dexie les événements validés dans la modale d'aperçu, avec création ou fusion intelligente.
 */
export async function commitImportCandidates(
  candidates: ImportEventCandidate[]
): Promise<ImportCommitResult> {
  const selected = candidates.filter((c) => c.selected);
  let createdCount = 0;
  let mergedCount = 0;
  let totalAddedRecords = 0;
  let lastEvent: EventSettings | null = null;

  await db.transaction(
    'rw',
    [db.events, db.tickets, db.technicians, db.participants, db.attendees],
    async () => {
      for (const cand of selected) {
        const isMerge = cand.mode === 'merge' && Boolean(cand.matchedEventId);

        if (isMerge && cand.matchedEventId) {
          const existing = await db.events.get(cand.matchedEventId);
          if (!existing) continue;

          const isRegOnly = Boolean(cand.odooBlock?.isRegistrationOnly);
          const existingOdoo = (existing.extraData?.odoo || {}) as Record<string, any>;
          const incomingOdoo = (cand.extraData?.odoo || {}) as Record<string, any>;

          // En import `event.registration` (participants seuls), préserver toutes les métadonnées d'événement
          // et n'enrichir que l'ID externe + les IDs de billets par défaut.
          const mergedOdoo = isRegOnly
            ? {
                ...existingOdoo,
                ...(!existingOdoo.externalId && incomingOdoo.externalId
                  ? { externalId: incomingOdoo.externalId }
                  : {}),
                ...(incomingOdoo.defaultParticipantTicketExternalId
                  ? { defaultParticipantTicketExternalId: incomingOdoo.defaultParticipantTicketExternalId }
                  : {}),
                ...(incomingOdoo.defaultVolunteerTicketExternalId
                  ? { defaultVolunteerTicketExternalId: incomingOdoo.defaultVolunteerTicketExternalId }
                  : {})
              }
            : {
                ...existingOdoo,
                ...incomingOdoo,
                ...(existingOdoo.defaultParticipantTicketExternalId &&
                !incomingOdoo.defaultParticipantTicketExternalId
                  ? {
                      defaultParticipantTicketExternalId:
                        existingOdoo.defaultParticipantTicketExternalId
                    }
                  : {}),
                ...(existingOdoo.defaultVolunteerTicketExternalId &&
                !incomingOdoo.defaultVolunteerTicketExternalId
                  ? {
                      defaultVolunteerTicketExternalId:
                        existingOdoo.defaultVolunteerTicketExternalId
                    }
                  : {})
              };

          const updatedEvent: EventSettings = isRegOnly
            ? {
                ...existing,
                extraData: {
                  ...(existing.extraData || {}),
                  odoo: mergedOdoo
                }
              }
            : {
                ...existing,
                name: cand.name.trim() || existing.name,
                date: cand.date || existing.date,
                location: cand.location || existing.location,
                place: cand.place || existing.place,
                partner: cand.partner || existing.partner,
                tags: cand.tags?.length ? cand.tags : existing.tags,
                extraData: {
                  ...(existing.extraData || {}),
                  ...(cand.extraData || {}),
                  ...(Object.keys(mergedOdoo).length > 0 ? { odoo: mergedOdoo } : {})
                }
              };
          await db.events.put(updatedEvent);
          lastEvent = updatedEvent;
          mergedCount++;

          const eventId = existing.id;

          if (cand.odooBlock) {
            const { participants, attendees, technicians } = buildRecordsFromOdooBlock(
              cand.odooBlock,
              eventId,
              existing.type,
              cand.includeCancelled
            );

            // Fusion intelligente des préinscrits / attendees :
            // matching prioritaire par `odooRegistrationId`, puis par clé nom + courriel/téléphone
            const existingAttendees = await db.attendees.where('eventId').equals(eventId).toArray();
            const existingTickets = await db.tickets.where('eventId').equals(eventId).toArray();
            const linkedAttendeeIds = new Set(
              existingTickets
                .map((t) => t.extraData?.preRegisteredAttendeeId)
                .filter((id): id is string => typeof id === 'string')
            );

            const attByRegId = new Map<string, GenericAttendee>();
            const attByKey = new Map<string, GenericAttendee>();
            for (const a of existingAttendees) {
              const regId = typeof a.extraData?.odooRegistrationId === 'string' ? a.extraData.odooRegistrationId.trim() : '';
              if (regId) attByRegId.set(regId, a);
              const c = readContact(a);
              attByKey.set(registrationIdentityKey(a.name, c.email || a.email || '', c.phone), a);
            }

            for (const incoming of attendees) {
              const regId =
                typeof incoming.extraData?.odooRegistrationId === 'string'
                  ? incoming.extraData.odooRegistrationId.trim()
                  : '';
              const c = readContact(incoming);
              const key = registrationIdentityKey(incoming.name, c.email || incoming.email || '', c.phone);
              const current = (regId ? attByRegId.get(regId) : undefined) || attByKey.get(key);

              if (!current) {
                await db.attendees.put(incoming);
                if (regId) attByRegId.set(regId, incoming);
                attByKey.set(key, incoming);
                totalAddedRecords++;
              } else {
                const alreadyCheckedIn = current.presenceConfirmed || linkedAttendeeIds.has(current.id);
                // Préserver toujours la présence terrain / tickets existants, tout en enrichissant les IDs externes Odoo
                const mergedAttendee: GenericAttendee = {
                  ...current,
                  name: alreadyCheckedIn ? current.name : incoming.name || current.name,
                  email: current.email || incoming.email,
                  presenceConfirmed: alreadyCheckedIn ? true : incoming.presenceConfirmed,
                  extraData: {
                    ...(current.extraData || {}),
                    odooRegistration: true,
                    ...(regId ? { odooRegistrationId: regId } : {}),
                    ...(incoming.extraData?.odooEventExternalId
                      ? { odooEventExternalId: incoming.extraData.odooEventExternalId }
                      : {}),
                    ...(incoming.extraData?.odooTicketExternalId
                      ? { odooTicketExternalId: incoming.extraData.odooTicketExternalId }
                      : {}),
                    odooStatus: alreadyCheckedIn
                      ? 'Présent'
                      : incoming.extraData?.odooStatus ?? current.extraData?.odooStatus,
                    odooTicketName: incoming.extraData?.odooTicketName ?? current.extraData?.odooTicketName,
                    contact: alreadyCheckedIn
                      ? current.extraData?.contact || incoming.extraData?.contact
                      : incoming.extraData?.contact || current.extraData?.contact
                  }
                };
                await db.attendees.put(mergedAttendee);
                if (regId) attByRegId.set(regId, mergedAttendee);
                attByKey.set(key, mergedAttendee);
              }
            }

            // Mettre à jour en « Annulé » les préinscrits nouvellement annulés sur Odoo (si absents/sans ticket)
            for (const cancelled of cand.odooBlock.cancelledRegistrations) {
              const regId = cancelled.odooRegistrationId?.trim() || '';
              const key = registrationIdentityKey(cancelled.name, cancelled.email, cancelled.phone);
              const current = (regId ? attByRegId.get(regId) : undefined) || attByKey.get(key);
              if (current && !current.presenceConfirmed && !linkedAttendeeIds.has(current.id)) {
                await db.attendees.put({
                  ...current,
                  extraData: {
                    ...(current.extraData || {}),
                    ...(regId ? { odooRegistrationId: regId } : {}),
                    odooStatus: 'Annulé'
                  }
                });
              }
            }

            // Fusion intelligente des participants Kiosque-concours (matching prioritaire par odooRegistrationId)
            if (participants.length > 0) {
              const existingParts = await db.participants.where('eventId').equals(eventId).toArray();
              const partByRegId = new Map<string, Participant>();
              const partByKey = new Map<string, Participant>();
              for (const p of existingParts) {
                const rid = typeof p.extraData?.odooRegistrationId === 'string' ? p.extraData.odooRegistrationId.trim() : '';
                if (rid) partByRegId.set(rid, p);
                const c = readContact(p);
                partByKey.set(registrationIdentityKey(p.name, c.email || p.email, c.phone), p);
              }
              for (const p of participants) {
                const rid = typeof p.extraData?.odooRegistrationId === 'string' ? p.extraData.odooRegistrationId.trim() : '';
                const c = readContact(p);
                const key = registrationIdentityKey(p.name, c.email || p.email, c.phone);
                const current = (rid ? partByRegId.get(rid) : undefined) || partByKey.get(key);
                if (!current) {
                  await db.participants.put(p);
                  if (rid) partByRegId.set(rid, p);
                  partByKey.set(key, p);
                  totalAddedRecords++;
                } else {
                  await db.participants.put({
                    ...current,
                    email: current.email || p.email,
                    postalCode: current.postalCode || p.postalCode,
                    extraData: {
                      ...(current.extraData || {}),
                      ...(rid ? { odooRegistrationId: rid } : {}),
                      ...(p.extraData?.odooEventExternalId ? { odooEventExternalId: p.extraData.odooEventExternalId } : {}),
                      ...(p.extraData?.odooTicketExternalId ? { odooTicketExternalId: p.extraData.odooTicketExternalId } : {})
                    }
                  });
                }
              }
            }

            // Fusion intelligente des techniciens (billets Bénévole)
            if (technicians.length > 0) {
              const existingTechs = await db.technicians.where('eventId').equals(eventId).toArray();
              const techNames = new Set(existingTechs.map((t) => normalizePersonKey(t.name)));
              for (const t of technicians) {
                const key = normalizePersonKey(t.name);
                if (!techNames.has(key)) {
                  await db.technicians.put(t);
                  techNames.add(key);
                  totalAddedRecords++;
                }
              }
            }
          } else {
            // Fusion JSON / tableur générique : upsert par id ou ajout sans supprimer les fiches terrain
            const existingTicketIds = new Set(
              (await db.tickets.where('eventId').equals(eventId).toArray()).map((t) => t.id)
            );
            const existingTechNames = new Set(
              (await db.technicians.where('eventId').equals(eventId).toArray()).map((t) =>
                normalizePersonKey(t.name)
              )
            );
            const existingPartIds = new Set(
              (await db.participants.where('eventId').equals(eventId).toArray()).map((p) => p.id)
            );
            const existingAttIds = new Set(
              (await db.attendees.where('eventId').equals(eventId).toArray()).map((a) => a.id)
            );

            for (const t of cand.tickets) {
              const item = { ...t, eventId };
              await db.tickets.put(item);
              if (!existingTicketIds.has(item.id)) totalAddedRecords++;
            }
            for (const tech of cand.technicians) {
              if (!existingTechNames.has(normalizePersonKey(tech.name))) {
                await db.technicians.put({ ...tech, eventId });
                existingTechNames.add(normalizePersonKey(tech.name));
                totalAddedRecords++;
              }
            }
            for (const p of cand.participants) {
              const item = { ...p, eventId };
              await db.participants.put(item);
              if (!existingPartIds.has(item.id)) totalAddedRecords++;
            }
            for (const a of cand.attendees) {
              const item = { ...a, eventId };
              await db.attendees.put(item);
              if (!existingAttIds.has(item.id)) totalAddedRecords++;
            }
          }
        } else {
          // Création d'un nouvel événement
          const eventId =
            cand.sourceEventId && !(await db.events.get(cand.sourceEventId))
              ? cand.sourceEventId
              : 'evt-' + Math.random().toString(36).substring(2, 11);

          const newEvent: EventSettings = {
            id: eventId,
            name: cand.name.trim() || 'Événement importé',
            type: cand.type,
            date: cand.date || todayIsoDate(),
            location: cand.location || 'Montréal, QC',
            place: cand.place || undefined,
            partner: cand.partner || undefined,
            status: cand.status,
            tags: cand.tags?.length ? cand.tags : undefined,
            extraData: cand.extraData,
            createdAt: Date.now()
          };
          await db.events.put(newEvent);
          lastEvent = newEvent;
          createdCount++;

          if (cand.odooBlock) {
            const { participants, attendees, technicians } = buildRecordsFromOdooBlock(
              cand.odooBlock,
              eventId,
              cand.type,
              cand.includeCancelled
            );
            if (technicians.length > 0) await db.technicians.bulkPut(technicians);
            if (participants.length > 0) await db.participants.bulkPut(participants);
            if (attendees.length > 0) await db.attendees.bulkPut(attendees);
            totalAddedRecords += participants.length + attendees.length;
          } else {
            const tickets = cand.tickets.map((t) => ({ ...t, eventId }));
            const technicians = cand.technicians.map((t) => ({ ...t, eventId }));
            const participants = cand.participants.map((p) => ({ ...p, eventId }));
            const attendees = cand.attendees.map((a) => ({ ...a, eventId }));

            if (tickets.length > 0) await db.tickets.bulkPut(tickets);
            if (technicians.length > 0) await db.technicians.bulkPut(technicians);
            if (participants.length > 0) await db.participants.bulkPut(participants);
            if (attendees.length > 0) await db.attendees.bulkPut(attendees);
            totalAddedRecords += tickets.length + participants.length + attendees.length;
          }
        }
      }
    }
  );

  notifySync();
  return { createdCount, mergedCount, totalAddedRecords, lastEvent };
}
