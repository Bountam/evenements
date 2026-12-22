import { expect, test } from '@playwright/test';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { allerSurReglages, allerSurRole, creerEvenement } from './helpers/adminNav';

const URL = 'http://localhost:4173/';

const ODOO_HEADERS = [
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
];

function padRow(cells: Array<string | number | boolean | null>): Array<string | number | boolean | null> {
  const out = [...cells];
  while (out.length < 28) out.push('');
  return out;
}

async function writeOdooFixtureXlsx(filePath: string, rows: Array<Array<string | number | boolean | null>>) {
  const { default: writeXlsxFile } = await import('write-excel-file/node');
  const data = rows.map((row) =>
    padRow(row).map((val) => {
      if (val === null || val === undefined || val === '') return null;
      if (typeof val === 'number') return { value: val, type: Number };
      if (typeof val === 'boolean') return { value: val, type: Boolean };
      return { value: String(val), type: String };
    })
  );
  await writeXlsxFile(data as any, { sheet: 'Sheet1' }).toFile(filePath);
}

function buildInitialOdooRows(): Array<Array<string | number | boolean | null>> {
  const r = (cols: Record<number, string | number | boolean>) => {
    const arr: Array<string | number | boolean | null> = new Array(28).fill('');
    Object.entries(cols).forEach(([idx, val]) => {
      arr[Number(idx)] = val;
    });
    return arr;
  };

  return [
    [...ODOO_HEADERS],
    // Ligne 2 : Métadonnées événement + Ticket Participant + Participant 1 (Rim O., sans téléphone)
    r({
      0: 'Réparothon de la rentrée',
      1: 'Annoncé',
      3: 'RÉPAROTHON',
      5: true,
      6: 'fr_CA',
      7: '2026-08-15 10:00:00',
      8: '2026-08-15 13:00:00',
      9: 'La Puce',
      10: '4689 Av. Papineau',
      12: 'Montréal',
      13: 'H2H 1V4',
      14: 'Luka Boutin',
      15: 'Insertech',
      16: 0,
      17: 8,
      18: 'Participant',
      19: 7,
      20: 0,
      21: 0,
      22: 'Rim O.',
      23: 'Inscrit',
      24: 'Participant',
      25: 'rim.otmani@outlook.fr',
      27: 'Rim O.'
    }),
    // Ligne 3 : Ticket Bénévole (cols S-V) avec col AB vide (fidèle au modèle joint)
    r({ 18: 'Bénévole', 19: 1, 20: 0, 21: 0 }),
    r({ 27: 'rim.otmani@outlook.fr' }),
    r({ 27: 'H2Y 1C8' }),
    r({ 27: "J'accepte" }),

    // Christine : téléphone en notation scientifique en col AA, texte brut en col AB, code postal sans espace
    r({
      22: 'Christine',
      23: 'Inscrit',
      24: 'Participant',
      25: 'christinechel@yahoo.fr',
      26: '1.514500e+10',
      27: 'Christine'
    }),
    r({ 27: 'christinechel@yahoo.fr' }),
    r({ 27: '514-499 9585' }),
    r({ 27: 'H2T2Y5' }),
    r({ 27: "J'accepte" }),

    // bornaves : faute OCR code postal H1KOK6 → H1K 0K6
    r({
      22: 'bornaves',
      23: 'Inscrit',
      24: 'Participant',
      25: 'sbornaves@gmail.com',
      26: '+15144527210',
      27: 'bornaves'
    }),
    r({ 27: 'sbornaves@gmail.com' }),
    r({ 27: '+15144527210' }),
    r({ 27: 'H1KOK6' }),
    r({ 27: "J'accepte" }),

    // Famille partageant le même courriel (doivent être conservés tous les deux)
    r({
      22: 'Arely Huarote',
      23: 'Inscrit',
      24: 'Participant',
      25: 'jphuarote_7425@hotmail.com',
      26: '+15148032574',
      27: 'H2B 2L9'
    }),
    r({ 27: "J'accepte" }),
    r({
      22: 'Jesus Paulo Huarote Alday',
      23: 'Inscrit',
      24: 'Participant',
      25: 'jphuarote_7425@hotmail.com',
      26: '+15148032574',
      27: 'H2B 2L9'
    }),
    r({ 27: "J'accepte" }),

    // Doublon exact Karine × 2 (avec espace final sur le premier)
    r({
      22: 'Karine ',
      23: 'Inscrit',
      24: 'Participant',
      25: 'massoklb@gmail.com',
      26: '+15146791984',
      27: 'H2m2c8'
    }),
    r({ 27: "J'accepte" }),
    r({
      22: 'Karine',
      23: 'Inscrit',
      24: 'Participant',
      25: 'massoklb@gmail.com',
      26: '+15146791984',
      27: 'H2m2c8'
    }),
    r({ 27: "J'accepte" }),

    // Desrosiers France : Annulé puis réinscrite (seule la fiche Inscrit doit rester)
    r({
      22: 'Desrosiers France',
      23: 'Annulé',
      24: 'Participant',
      25: 'jrbechard@videotron.ca',
      26: '+14506642600',
      27: 'H7E5B1'
    }),
    r({
      22: 'Desrosiers France',
      23: 'Inscrit',
      24: 'Participant',
      25: 'jrbechard@videotron.ca',
      26: '+14506642600',
      27: 'H7E5B1'
    }),
    r({ 27: "J'accepte" }),

    // Josée Andrée Mailloux : uniquement Annulé (exclue par défaut)
    r({
      22: 'Josée Andrée Mailloux',
      23: 'Annulé',
      24: 'Participant',
      25: 'jamaill0@yahoo.ca',
      26: '+15147033878',
      27: 'H3H 1V7'
    }),

    // Billet Bénévole : Alex Bénévole
    r({
      22: 'Alex Bénévole',
      23: 'Inscrit',
      24: 'Bénévole',
      25: 'alex.benevole@insertech.ca',
      26: '+15145550101',
      27: "J'accepte"
    })
  ];
}

test('Import/Export Odoo 28 colonnes, Préinscrits Accueil, Fusion intelligente & Sauvegarde JSON multi-événements', async ({
  page
}) => {
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));

  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'insertech-odoo-'));
  const initialXlsx = path.join(tmpDir, 'odoo_reparothon_initial.xlsx');
  const updatedXlsx = path.join(tmpDir, 'odoo_reparothon_maj.xlsx');

  const initialRows = buildInitialOdooRows();
  await writeOdooFixtureXlsx(initialXlsx, initialRows);

  // Version mise à jour du fichier Odoo : ajout d'une nouvelle inscrite (Nadia Nouvelle)
  const updatedRows = [
    ...initialRows,
    (() => {
      const arr: Array<string | number | boolean | null> = new Array(28).fill('');
      arr[22] = 'Nadia Nouvelle';
      arr[23] = 'Inscrit';
      arr[24] = 'Participant';
      arr[25] = 'nadia@exemple.ca';
      arr[26] = '+15145550202';
      arr[27] = 'H2W 1Y4';
      return arr;
    })(),
    (() => {
      const arr: Array<string | number | boolean | null> = new Array(28).fill('');
      arr[27] = "J'accepte";
      return arr;
    })()
  ];
  await writeOdooFixtureXlsx(updatedXlsx, updatedRows);

  await page.setViewportSize({ width: 1366, height: 800 });
  await page.goto(URL);

  // 1. Importer le fichier Odoo depuis la Tour de contrôle
  await page.locator('#jsonImport').setInputFiles(initialXlsx);

  // Vérifier la modale d'aperçu unifiée et les compteurs
  await expect(page.getByTestId('import-format-badge')).toHaveText('Odoo (.xlsx)');
  await expect(page.getByText(/8 actifs/i)).toBeVisible(); // 7 participants actifs uniques + 1 bénévole
  await expect(page.getByText(/1 bénévole/i)).toBeVisible();
  await expect(page.getByText(/1 annulé/i)).toBeVisible(); // Josée uniquement (Desrosiers active l'emporte)
  await expect(page.getByText(/1 doublon fusionné/i)).toBeVisible(); // Karine × 2

  await page.getByTestId('btn-confirm-unified-import').click();
  await expect(page.getByText(/Réparothon de la rentrée/i).first()).toBeVisible();

  // 2. Passer en rôle Accueil et utiliser le sélecteur « Préinscrits Odoo »
  await allerSurRole(page, /Animateur d'Accueil/i);
  await expect(page.getByTestId('preregistered-banner')).toBeVisible();
  await expect(page.getByTestId('preregistered-banner')).toContainText('7 attendus / 7');

  // Ouvrir le picker et vérifier famille + déduplication + exclusion annulé
  await page.getByTestId('btn-open-preregistered-picker').click();
  await expect(page.getByText('Arely Huarote')).toBeVisible();
  await expect(page.getByText('Jesus Paulo Huarote Alday')).toBeVisible();
  await expect(page.getByText('Desrosiers France')).toBeVisible();
  await expect(page.getByText('H1K 0K6')).toBeVisible(); // OCR H1KOK6 corrigé !
  await expect(page.getByText('Josée Andrée Mailloux')).toHaveCount(0);

  // Sélectionner Christine (téléphone scientifique récupéré depuis col AB : 514 499-9585, code postal H2T 2Y5)
  await page.getByTestId('input-search-preregistered').fill('Christine');
  await page.getByRole('button', { name: /Christine/i }).click();
  await expect(page.getByTestId('preregistered-banner')).toContainText('Préinscrit : Christine');

  // Enregistrer l'appareil de Christine en vérifiant le pré-remplissage des coordonnées
  await page.getByRole('group', { name: "Catégorie d'appareil" }).getByRole('button', { name: 'Portable' }).click();
  await page.getByRole('group', { name: "Marque de l'appareil" }).getByRole('button', { name: 'Dell' }).click();
  await page.getByRole('group', { name: 'Gamme ou modèle' }).getByRole('button', { name: 'Latitude' }).click();
  await page.getByRole('group', { name: 'Domaine du problème' }).getByRole('button', { name: /Problème Matériel/i }).click();
  await page.getByRole('group', { name: "Symptômes de l'appareil" }).getByRole('button', { name: /Surchauffe \/ Ventilateur/i }).click();
  await page.getByRole('button', { name: /^Continuer/i }).click();
  await page.getByRole('button', { name: /^Continuer/i }).click();
  await page.getByRole('button', { name: /Inscrire le participant/i }).click();

  await expect(page.locator('#rp-displayName')).toHaveValue('Christine');
  await page.getByRole('button', { name: 'Suivant' }).click();
  await expect(page.locator('#rp-phone')).toHaveValue('514 499-9585');
  await expect(page.locator('#rp-email')).toHaveValue('christinechel@yahoo.fr');
  await page.getByRole('button', { name: 'Suivant' }).click();
  await expect(page.locator('#rp-postalCode')).toHaveValue('H2T 2Y5');
  await expect(page.locator('#rp-consentActivity')).toBeChecked();
  await page.getByRole('button', { name: /Valider et enregistrer/i }).click();

  await expect(page.getByText(/Bienvenue Christine !/i)).toBeVisible();
  await page.getByRole('button', { name: /Inscrire le prochain visiteur/i }).click();
  await expect(page.getByTestId('preregistered-banner')).toContainText('6 attendus / 7');

  // 3. Ajouter un visiteur walk-in (non inscrit sur Odoo)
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

  // 4. Revenir en Admin → Réglages → Fusion intelligente avec la version mise à jour du fichier Odoo
  await page.getByRole('button', { name: 'Retour Admin' }).click();
  await allerSurReglages(page, /Rapports, Sauvegardes & Fin/i);
  await page.locator('#activeEventImport').setInputFiles(updatedXlsx);

  await expect(page.getByTestId('import-format-badge')).toHaveText('Odoo (.xlsx)');
  // Mode fusion pré-sélectionné automatiquement
  await expect(page.getByText(/Événement cible/i)).toBeVisible();
  await page.getByTestId('btn-confirm-unified-import').click();

  // 5. Exporter au format Odoo (.xlsx) depuis le Centre de Rapport d'Impact et vérifier les 28 colonnes + statuts
  await page.getByTestId('btn-open-impact-report').click();
  const [odooDownload] = await Promise.all([
    page.waitForEvent('download'),
    page.getByTestId('btn-export-odoo-xlsx').click()
  ]);

  const { default: readXlsxFile } = await import('read-excel-file/node');
  const sheets = await readXlsxFile((await odooDownload.path())!);
  expect(sheets).toHaveLength(1);
  const exportedRows = sheets[0].data;
  expect(exportedRows[0]).toEqual(ODOO_HEADERS);

  // Vérifier la ligne d'en-tête d'événement (métadonnées préservées)
  expect(exportedRows[1][0]).toBe('Réparothon de la rentrée');
  expect(exportedRows[1][3]).toBe('RÉPAROTHON');
  expect(exportedRows[1][7]).toBe('2026-08-15 10:00:00');
  expect(exportedRows[1][9]).toBe('La Puce');
  expect(exportedRows[1][10]).toBe('4689 Av. Papineau');
  expect(exportedRows[1][12]).toBe('Montréal');
  expect(exportedRows[1][13]).toBe('H2H 1V4');

  // Extraire les participants exportés (col 22 = Nom, col 23 = Statut, col 24 = Ticket)
  const exportedPeople = exportedRows
    .slice(1)
    .filter((row) => row[22])
    .map((row) => ({
      name: String(row[22]),
      status: String(row[23]),
      ticket: String(row[24]),
      email: String(row[25] || ''),
      phone: String(row[26] || '')
    }));

  // Christine (préinscrite venue) → Présent + téléphone restauré +15144999585
  const christine = exportedPeople.find((p) => p.name === 'Christine');
  expect(christine).toMatchObject({
    status: 'Présent',
    ticket: 'Participant',
    email: 'christinechel@yahoo.fr',
    phone: '+15144999585'
  });

  // Marc Walkin (ajouté sur place) → Présent
  const walkin = exportedPeople.find((p) => p.name === 'Marc Walkin');
  expect(walkin).toMatchObject({ status: 'Présent', ticket: 'Participant' });

  // Nadia Nouvelle (ajoutée par fusion intelligente) → Inscrit
  const nadia = exportedPeople.find((p) => p.name === 'Nadia Nouvelle');
  expect(nadia).toMatchObject({ status: 'Inscrit', ticket: 'Participant' });

  // Alex Bénévole → Bénévole
  const alex = exportedPeople.find((p) => p.name === 'Alex Bénévole');
  expect(alex?.ticket).toBe('Bénévole');

  // Vérifier l'export Odoo CSV également
  const [csvDownload] = await Promise.all([
    page.waitForEvent('download'),
    page.getByTestId('btn-export-odoo-csv').click()
  ]);
  const csvContent = await fs.readFile((await csvDownload.path())!, 'utf8');
  expect(csvContent).toContain("Ticket d'événement/Nom");
  expect(csvContent).toContain('Marc Walkin');
  expect(csvContent).toContain('Nadia Nouvelle');

  // Fermer la modale Impact et créer un 2e événement pour tester la sauvegarde JSON multi-événements
  await page.getByRole('button', { name: 'Fermer la boîte de dialogue' }).click();
  await page.getByRole('button', { name: /Retour à la Tour de contrôle|Menu principal/i }).first().click();
  await creerEvenement(page, /Kiosque-concours/i, 'Concours X40 Test');
  await page.getByRole('button', { name: /Retour à la Tour de contrôle|Menu principal/i }).first().click();

  // 6. Télécharger la sauvegarde JSON multi-événements (v2.0) depuis la Tour de contrôle
  await page.getByRole('button', { name: 'Menu administrateur' }).click();
  const [jsonDownload] = await Promise.all([
    page.waitForEvent('download'),
    page.getByTestId('btn-tower-backup-json').click()
  ]);
  const jsonPath = (await jsonDownload.path())!;
  const backupData = JSON.parse(await fs.readFile(jsonPath, 'utf8'));
  expect(backupData.exportVersion).toBe('2.0');
  expect(backupData.kind).toBe('multi_event');
  expect(backupData.events).toHaveLength(2);

  // Vider la base locale et restaurer les 2 événements d'un seul coup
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
  await expect(page.getByTestId('import-format-badge')).toHaveText('Sauvegarde JSON multi-événements');
  await expect(page.getByText(/2 événements détectés/i)).toBeVisible();
  await page.getByTestId('btn-confirm-unified-import').click();

  await expect(page.getByText('Réparothon de la rentrée')).toBeVisible();
  await expect(page.getByText('Concours X40 Test')).toBeVisible();

  await fs.rm(tmpDir, { recursive: true, force: true });
  expect(errors).toEqual([]);
});
