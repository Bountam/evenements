import { expect, test } from '@playwright/test';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { allerSurReglages, allerSurRole, creerEvenement } from './helpers/adminNav';

const URL = 'http://localhost:4173/';

const ODOO_EVENT_HEADERS = [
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
];

const ODOO_REGISTRATION_HEADERS = [
  'id',
  'event_id/id',
  'event_ticket_id/id',
  'email',
  'name',
  'state',
  'phone',
  'registration_answer_ids'
];

async function writeFixtureXlsx(
  filePath: string,
  rows: Array<Array<string | number | boolean | null>>
) {
  const { default: writeXlsxFile } = await import('write-excel-file/node');
  const colCount = Math.max(...rows.map((r) => r.length));
  const data = rows.map((row) => {
    const padded = [...row];
    while (padded.length < colCount) padded.push('');
    return padded.map((val) => {
      if (val === null || val === undefined || val === '') return null;
      if (typeof val === 'number') return { value: val, type: Number };
      if (typeof val === 'boolean') return { value: val, type: Boolean };
      return { value: String(val), type: String };
    });
  });
  await writeXlsxFile(data as any, { sheet: 'Sheet1' }).toFile(filePath);
}

test('Odoo 17 CE — Workflow 2 fichiers : event.event (12+id, étiquettes sur 1 ligne) + event.registration (8 col., avec/sans réponses, fusion IDs externes)', async ({
  page
}) => {
  test.setTimeout(60_000);
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));

  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'insertech-odoo17-'));
  const eventsXlsx = path.join(tmpDir, 'odoo_events_12cols.xlsx');
  const regsInitialXlsx = path.join(tmpDir, 'odoo_registrations_8cols.xlsx');
  const regsUpdateXlsx = path.join(tmpDir, 'odoo_registrations_update.xlsx');

  const EVENT_EXT_ID = '__export__.event_event_42_abc';
  const TICKET_PARTICIPANT_ID = '__export__.event_event_ticket_101_part';

  // 1. Fichier event.event (12 col. + id) avec étiquettes empilées sur des lignes de continuation (export brut Odoo)
  await writeFixtureXlsx(eventsXlsx, [
    [...ODOO_EVENT_HEADERS],
    [
      EVENT_EXT_ID,
      'Réparothon de la rentrée',
      'Annoncé',
      '',
      'SNR26',
      '',
      true,
      'fr_CA',
      '2026-08-15 10:00:00',
      '2026-08-15 13:00:00',
      'La Puce',
      'Luka Boutin',
      'Insertech'
    ],
    ['', '', '', '', 'RÉPAROTHON', '', '', '', '', '', '', '', ''],
    ['', '', '', '', 'MONTRÉAL', '', '', '', '', '', '', '', ''],
    ['', '', '', '', 'TOUT PUBLIC', '', '', '', '', '', '', '', '']
  ]);

  // 2. Fichier event.registration (32+ lignes, 8 colonnes + doublon id.1 + Activités à ignorer)
  const regHeadersWithNoise = [
    'id',
    'id.1',
    'event_id/id',
    'event_ticket_id/id',
    'email',
    'name',
    'state',
    'phone',
    'registration_answer_ids',
    'Activités'
  ];
  const regRow = (
    id: string,
    evId: string,
    tktId: string,
    email: string,
    name: string,
    state: string,
    phone: string,
    answer: string
  ) => [id, id ? 'IGNORE_DUP_ID' : '', evId, tktId, email, name, state, phone, answer, ''];

  await writeFixtureXlsx(regsInitialXlsx, [
    regHeadersWithNoise,
    // Christine : téléphone scientifique en col phone, texte brut + code postal sans espace dans registration_answer_ids
    regRow('__export__.event_registration_1', EVENT_EXT_ID, TICKET_PARTICIPANT_ID, 'christinechel@yahoo.fr', 'Christine', 'Inscrit', '1.514727e+10', 'Christine'),
    regRow('', '', '', '', '', '', '', 'christinechel@yahoo.fr'),
    regRow('', '', '', '', '', '', '', '514-727 1234'),
    regRow('', '', '', '', '', '', '', 'H2T2Y5'),
    regRow('', '', '', '', '', '', '', "J'accepte"),

    // bornaves : code postal OCR H1KOK6 → H1K 0K6
    regRow('__export__.event_registration_2', EVENT_EXT_ID, TICKET_PARTICIPANT_ID, 'sbornaves@gmail.com', 'bornaves', 'Inscrit', '+15144527210', 'bornaves'),
    regRow('', '', '', '', '', '', '', 'sbornaves@gmail.com'),
    regRow('', '', '', '', '', '', '', '+15144527210'),
    regRow('', '', '', '', '', '', '', 'H1KOK6'),
    regRow('', '', '', '', '', '', '', "J'accepte"),

    // Rim O. : sans téléphone
    regRow('__export__.event_registration_3', EVENT_EXT_ID, TICKET_PARTICIPANT_ID, 'rim.otmani@outlook.fr', 'Rim O.', 'Inscrit', '', 'Rim O.'),
    regRow('', '', '', '', '', '', '', 'rim.otmani@outlook.fr'),
    regRow('', '', '', '', '', '', '', 'H2Y 1C8'),
    regRow('', '', '', '', '', '', '', "J'accepte"),

    // Famille partageant le même courriel (les deux conservés)
    regRow('__export__.event_registration_4', EVENT_EXT_ID, TICKET_PARTICIPANT_ID, 'famille@hotmail.com', 'Arely Huarote', 'Inscrit', '+15148032574', 'Arely Huarote'),
    regRow('', '', '', '', '', '', '', 'H2B 2L9'),
    regRow('', '', '', '', '', '', '', "J'accepte"),
    regRow('__export__.event_registration_5', EVENT_EXT_ID, TICKET_PARTICIPANT_ID, 'famille@hotmail.com', 'Jesus Paulo Huarote Alday', 'Inscrit', '+15148032574', 'Jesus Paulo Huarote Alday'),
    regRow('', '', '', '', '', '', '', 'H2B 2L9'),
    regRow('', '', '', '', '', '', '', "J'accepte"),

    // Doublon exact Karine × 2
    regRow('__export__.event_registration_6', EVENT_EXT_ID, TICKET_PARTICIPANT_ID, 'massoklb@gmail.com', 'Karine ', 'Inscrit', '+15146791984', 'H2m2c8'),
    regRow('', '', '', '', '', '', '', "J'accepte"),
    regRow('__export__.event_registration_7', EVENT_EXT_ID, TICKET_PARTICIPANT_ID, 'massoklb@gmail.com', 'Karine', 'Inscrit', '+15146791984', 'H2m2c8'),
    regRow('', '', '', '', '', '', '', "J'accepte"),

    // Desrosiers France : Annulé puis Inscrit (seule active conservée)
    regRow('__export__.event_registration_8', EVENT_EXT_ID, TICKET_PARTICIPANT_ID, 'jrbechard@videotron.ca', 'Desrosiers France', 'Annulé', '+14506642600', 'H7E5B1'),
    regRow('__export__.event_registration_9', EVENT_EXT_ID, TICKET_PARTICIPANT_ID, 'jrbechard@videotron.ca', 'Desrosiers France', 'Inscrit', '+14506642600', 'H7E5B1'),
    regRow('', '', '', '', '', '', '', "J'accepte"),

    // Josée Andrée Mailloux : uniquement Annulé (exclue par défaut)
    regRow('__export__.event_registration_10', EVENT_EXT_ID, TICKET_PARTICIPANT_ID, 'jamaill0@yahoo.ca', 'Josée Andrée Mailloux', 'Annulé', '+15147033878', 'H3H 1V7'),
    regRow('', '', '', '', '', '', '', 'jamaill0@yahoo.ca'),
    regRow('', '', '', '', '', '', '', '514-703-3878'),
    regRow('', '', '', '', '', '', '', "J'accepte"),
    regRow('', '', '', '', '', '', '', 'Note supplémentaire'),

    // Cas réels Odoo 17 CE : 2e billet opaque sans réponses (Jean-Marc), inscrit sans billet (remi), indicatif 263 + Punycode + code postal partiel J5y
    regRow('__export__.event_registration_520', EVENT_EXT_ID, '__export__.event_event_ticket_21_d7ba29e4', 'jmheneman@hotmail.com', 'Jean-Marc Heneman', 'Inscrit', '+15148021024', ''),
    regRow('__export__.event_registration_10_noticket', EVENT_EXT_ID, '', 'pullvota@hotmail.ca', 'remi jean carole ', 'Inscrit', '', 'remi jean carole '),
    regRow('', '', '', '', '', '', '', 'pullvota@hotmail.ca'),
    regRow('', '', '', '', '', '', '', 'h2L 4b6'),
    regRow('__export__.event_registration_326', EVENT_EXT_ID, TICKET_PARTICIPANT_ID, 'lobos.walterj@gmail.xn--com-fhb', 'Christina', 'Inscrit', '+12633812163', 'J5B  2C4'),
    regRow('__export__.event_registration_61', EVENT_EXT_ID, TICKET_PARTICIPANT_ID, 'fafane1411@gmail.com', 'Franceia', 'Inscrit', '', 'J5y')
  ]);

  // 3. Fichier event.registration de mise à jour : même id pour Rim O. (nom corrigé) + nouvelle inscrite Nadia Nouvelle
  await writeFixtureXlsx(regsUpdateXlsx, [
    [...ODOO_REGISTRATION_HEADERS],
    ['__export__.event_registration_3', EVENT_EXT_ID, TICKET_PARTICIPANT_ID, 'rim.otmani@outlook.fr', 'Rim Otmani', 'Inscrit', '', 'H2Y 1C8'],
    ['', '', '', '', '', '', '', "J'accepte"],
    ['__export__.event_registration_11', EVENT_EXT_ID, TICKET_PARTICIPANT_ID, 'nadia@exemple.ca', 'Nadia Nouvelle', 'Inscrit', '+15145550202', 'H2W 1Y4'],
    ['', '', '', '', '', '', '', "J'accepte"]
  ]);

  await page.setViewportSize({ width: 1366, height: 800 });
  await page.goto(URL);

  // ÉTAPE A : Importer event.event (12+id) — aperçu inline sans modale
  await page.locator('#jsonImport').setInputFiles(eventsXlsx);
  await expect(page.locator('dialog[open]')).toHaveCount(0);
  await expect(page.getByTestId('import-format-badge')).toHaveText('Odoo Événements (event.event)');
  await page.getByTestId('btn-confirm-unified-import').click();
  await expect(page.getByText(/Réparothon de la rentrée/i).first()).toBeVisible();

  // ÉTAPE B : Exporter event.event (.xlsx) depuis Données & Impact
  await allerSurReglages(page, /Données & Impact/i);
  await expect(page.locator('dialog[open]')).toHaveCount(0);
  const [eventExportDl] = await Promise.all([
    page.waitForEvent('download'),
    page.getByTestId('btn-export-odoo-xlsx').click()
  ]);
  const { default: readXlsxFile } = await import('read-excel-file/node');
  const eventExportSheets = await readXlsxFile((await eventExportDl.path())!);
  const evRows = eventExportSheets[0].data;
  expect(evRows[0]).toEqual(ODOO_EVENT_HEADERS);
  // Exactement 1 ligne d'en-tête + 1 ligne d'événement (zéro ligne de continuation pour les étiquettes)
  expect(evRows).toHaveLength(2);
  expect(evRows[1][0]).toBe(EVENT_EXT_ID);
  expect(evRows[1][1]).toBe('Réparothon de la rentrée');
  expect(evRows[1][4]).toBe('SNR26,RÉPAROTHON,MONTRÉAL,TOUT PUBLIC');
  expect(evRows[1][8]).toBe('2026-08-15 10:00:00');
  expect(evRows[1][9]).toBe('2026-08-15 13:00:00');
  expect(evRows[1][10]).toBe('La Puce');
  expect(evRows[1][11]).toBe('Luka Boutin');
  expect(evRows[1][12]).toBe('Insertech');

  // ÉTAPE C : Importer event.registration (8 col. + id.1 ignoré) → fusion automatique via event_id/id !
  await page.locator('#activeEventImport').setInputFiles(regsInitialXlsx);
  await expect(page.locator('dialog[open]')).toHaveCount(0);
  await expect(page.getByTestId('import-format-badge')).toHaveText('Odoo Participants (event.registration)');
  await expect(page.getByText(/Cible : Réparothon de la rentrée/i)).toBeVisible();
  await expect(page.getByText(/11 actifs/i)).toBeVisible();
  await expect(page.getByText(/1 annulé/i)).toBeVisible();
  await expect(page.getByText(/1 doublon fusionné/i)).toBeVisible();
  await page.getByTestId('btn-confirm-unified-import').click();

  // ÉTAPE D : Parcours terrain Accueil (Préinscrits Odoo + walk-in)
  await allerSurRole(page, /Animateur d'Accueil/i);
  await expect(page.getByTestId('preregistered-banner')).toContainText('11 attendus / 11');

  await page.getByTestId('btn-open-preregistered-picker').click();
  await expect(page.getByText('Arely Huarote')).toBeVisible();
  await expect(page.getByText('Jesus Paulo Huarote Alday')).toBeVisible();
  await expect(page.getByText('H1K 0K6')).toBeVisible();
  await expect(page.getByText('Josée Andrée Mailloux')).toHaveCount(0);

  await page.getByTestId('input-search-preregistered').fill('Christine');
  await page.getByRole('button', { name: /Christine/i }).click();

  await page.getByRole('group', { name: "Catégorie d'appareil" }).getByRole('button', { name: 'Portable' }).click();
  await page.getByRole('group', { name: "Marque de l'appareil" }).getByRole('button', { name: 'Dell' }).click();
  await page.getByRole('group', { name: 'Gamme ou modèle' }).getByRole('button', { name: 'Latitude' }).click();
  await page.getByRole('group', { name: 'Domaine du problème' }).getByRole('button', { name: /Problème Matériel/i }).click();
  await page.getByRole('group', { name: "Symptômes de l'appareil" }).getByRole('button', { name: /Surchauffe \/ Ventilateur/i }).click();
  await page.getByRole('button', { name: /^Continuer/i }).click();
  await page.getByRole('button', { name: /^Continuer/i }).click();
  await page.getByRole('button', { name: /Inscrire le participant/i }).click();

  // Vérifier téléphone scientifique récupéré (514 727-1234) + code postal (H2T 2Y5) + consentement
  await expect(page.locator('#rp-displayName')).toHaveValue('Christine');
  await page.getByRole('button', { name: 'Suivant' }).click();
  await expect(page.locator('#rp-phone')).toHaveValue('514 727-1234');
  await expect(page.locator('#rp-email')).toHaveValue('christinechel@yahoo.fr');
  await page.getByRole('button', { name: 'Suivant' }).click();
  await expect(page.locator('#rp-postalCode')).toHaveValue('H2T 2Y5');
  await expect(page.locator('#rp-consentActivity')).toBeChecked();
  await page.getByRole('button', { name: /Valider et enregistrer/i }).click();
  await page.getByRole('button', { name: /Inscrire le prochain visiteur/i }).click();

  // Ajouter un walk-in (Marc Walkin)
  await page.getByRole('group', { name: "Catégorie d'appareil" }).getByRole('button', { name: 'Portable' }).click();
  await page.getByRole('group', { name: "Marque de l'appareil" }).getByRole('button', { name: 'Lenovo' }).click();
  await page.getByRole('group', { name: 'Gamme ou modèle' }).getByRole('button', { name: 'ThinkPad' }).click();
  await page.getByRole('group', { name: 'Domaine du problème' }).getByRole('button', { name: /Problème Matériel/i }).click();
  await page.getByRole('group', { name: "Symptômes de l'appareil" }).getByRole('button', { name: /Surchauffe \/ Ventilateur/i }).click();
  await page.getByRole('button', { name: /^Continuer/i }).click();
  await page.getByRole('button', { name: /^Continuer/i }).click();
  await page.getByRole('button', { name: /Inscrire le participant/i }).click();
  await page.locator('#rp-displayName').fill('Marc Walkin');
  await page.getByRole('button', { name: 'Suivant' }).click();
  await page.locator('#rp-email').fill('marc.walkin@exemple.ca');
  await page.getByRole('button', { name: 'Suivant' }).click();
  await page.locator('#rp-postalCode').fill('H2X 1Y4');
  await page.locator('#rp-consentActivity').check();
  await page.getByRole('button', { name: /Valider et enregistrer/i }).click();
  await page.getByRole('button', { name: /Inscrire le prochain visiteur/i }).click();

  // ÉTAPE E : Fusion par `odooRegistrationId` (Rim O. → Rim Otmani sur même id, + Nadia Nouvelle)
  await page.getByRole('button', { name: 'Retour Admin' }).click();
  await allerSurReglages(page, /Données & Impact/i);
  await page.locator('#activeEventImport').setInputFiles(regsUpdateXlsx);
  await expect(page.locator('dialog[open]')).toHaveCount(0);
  await expect(page.getByTestId('import-format-badge')).toHaveText('Odoo Participants (event.registration)');
  await page.getByTestId('btn-confirm-unified-import').click();

  // ÉTAPE F : Réexport Participants Odoo 8 colonnes SANS réponses (directement sur Données & Impact)
  await allerSurReglages(page, /Données & Impact/i);
  await expect(page.getByTestId('chk-odoo-include-answers')).not.toBeChecked();

  const [regsFlatDl] = await Promise.all([
    page.waitForEvent('download'),
    page.getByTestId('btn-export-odoo-registrations-xlsx').click()
  ]);
  const regsFlatSheets = await readXlsxFile((await regsFlatDl.path())!);
  const flatRows = regsFlatSheets[0].data;
  expect(flatRows[0]).toEqual(ODOO_REGISTRATION_HEADERS);

  // Aucune ligne de continuation : chaque ligne de données a un `name` (col 4) et col 7 vide
  const flatData = flatRows.slice(1);
  expect(flatData.every((r) => Boolean(r[4]) && !r[7])).toBe(true);
  // 11 préinscrits initiaux (Rim O. fusionné en Rim Otmani par odooRegistrationId) + Nadia Nouvelle + Marc Walkin = 13
  expect(flatData).toHaveLength(13);

  const jeanMarcRow = flatData.find((r) => r[0] === '__export__.event_registration_520');
  expect(jeanMarcRow?.[2]).toBe('__export__.event_event_ticket_21_d7ba29e4');

  // Inscrit existant sans billet dans Odoo : conserve un event_ticket_id/id vide
  const remiRow = flatData.find((r) => r[0] === '__export__.event_registration_10_noticket');
  expect(remiRow?.[2]).toBeNull();
  expect(remiRow?.[4]).toBe('remi jean carole');

  // Courriel Punycode + indicatif 263 + code postal double-espace normalisé
  const christinaRow = flatData.find((r) => r[0] === '__export__.event_registration_326');
  expect(christinaRow?.[3]).toBe('lobos.walterj@gmail.xn--com-fhb');
  expect(christinaRow?.[6]).toBe('+12633812163');

  const christineRow = flatData.find((r) => r[4] === 'Christine');
  expect(christineRow).toEqual([
    '__export__.event_registration_1',
    EVENT_EXT_ID,
    TICKET_PARTICIPANT_ID,
    'christinechel@yahoo.fr',
    'Christine',
    'Présent',
    '+15147271234',
    null
  ]);

  const rimRow = flatData.find((r) => r[0] === '__export__.event_registration_3');
  expect(rimRow?.[4]).toBe('Rim Otmani');
  expect(rimRow?.[5]).toBe('Inscrit');

  const nadiaRow = flatData.find((r) => r[4] === 'Nadia Nouvelle');
  expect(nadiaRow?.[0]).toBe('__export__.event_registration_11');
  expect(nadiaRow?.[5]).toBe('Inscrit');

  const walkinRow = flatData.find((r) => r[4] === 'Marc Walkin');
  expect(walkinRow?.[0]).toBeNull(); // Nouveau participant sur place : pas d'ID externe préalable
  expect(walkinRow?.[1]).toBe(EVENT_EXT_ID);
  expect(walkinRow?.[2]).toBe(TICKET_PARTICIPANT_ID); // Hérite de l'ID externe billet Participant !
  expect(walkinRow?.[5]).toBe('Présent');

  // ÉTAPE G : Réexport Participants Odoo 8 colonnes AVEC réponses (.xlsx et .csv)
  await page.getByTestId('chk-odoo-include-answers').check();
  const [regsWithAnswersDl] = await Promise.all([
    page.waitForEvent('download'),
    page.getByTestId('btn-export-odoo-registrations-xlsx').click()
  ]);
  const regsWithAnsSheets = await readXlsxFile((await regsWithAnswersDl.path())!);
  const ansRows = regsWithAnsSheets[0].data;
  expect(ansRows[0]).toEqual(ODOO_REGISTRATION_HEADERS);
  // Doit contenir des lignes de continuation avec les réponses (ex. H2T 2Y5, H1K 0K6, J'accepte)
  expect(ansRows.length).toBeGreaterThan(flatRows.length);
  const allAnswerCells = ansRows.slice(1).map((r) => String(r[7] || ''));
  expect(allAnswerCells).toContain('H2T 2Y5');
  expect(allAnswerCells).toContain('H1K 0K6');
  expect(allAnswerCells).toContain("J'accepte");

  const [regsCsvDl] = await Promise.all([
    page.waitForEvent('download'),
    page.getByTestId('btn-export-odoo-registrations-csv').click()
  ]);
  const regsCsv = await fs.readFile((await regsCsvDl.path())!, 'utf8');
  expect(regsCsv).toContain('id,event_id/id,event_ticket_id/id,email,name,state,phone,registration_answer_ids');
  expect(regsCsv).toContain('__export__.event_registration_1');
  expect(regsCsv).toContain('Marc Walkin');

  // ÉTAPE H : Sauvegarde & restauration JSON multi-événements (v2.0) via le pôle Données & Impact
  await page.getByRole('button', { name: /Retour à la Tour de contrôle|Menu principal/i }).first().click();
  await creerEvenement(page, /Kiosque-concours/i, 'Concours X40 Test');
  await page.getByRole('button', { name: /Retour à la Tour de contrôle|Menu principal/i }).first().click();

  await page.getByTestId('tower-nav-donnees').click();
  await expect(page.locator('dialog[open]')).toHaveCount(0);
  const [jsonDownload] = await Promise.all([
    page.waitForEvent('download'),
    page.getByTestId('btn-hub-backup-json').click()
  ]);
  const jsonPath = (await jsonDownload.path())!;
  const backupData = JSON.parse(await fs.readFile(jsonPath, 'utf8'));
  expect(backupData.exportVersion).toBe('2.0');
  expect(backupData.kind).toBe('multi_event');
  expect(backupData.events).toHaveLength(2);

  await page.evaluate(async () => {
    const req = indexedDB.deleteDatabase('insertech_events_db');
    await new Promise((resolve) => {
      req.onsuccess = resolve;
      req.onerror = resolve;
      req.onblocked = resolve;
    });
  });
  await page.reload();
  await page.locator('#jsonImport').setInputFiles(jsonPath);
  await expect(page.locator('dialog[open]')).toHaveCount(0);
  await expect(page.getByTestId('import-format-badge')).toHaveText('Sauvegarde JSON multi-événements');
  await expect(page.getByText(/2 événements détectés/i)).toBeVisible();
  await page.getByTestId('btn-confirm-unified-import').click();

  await expect(page.getByTestId('tower-nav-evenements')).toHaveAttribute('aria-current', 'page');
  await expect(page.getByText('Concours X40 Test')).toBeVisible();
  await page.getByRole('tab', { name: /À venir/i }).click();
  await expect(page.getByText('Réparothon de la rentrée')).toBeVisible();

  await fs.rm(tmpDir, { recursive: true, force: true });
  expect(errors).toEqual([]);
});
