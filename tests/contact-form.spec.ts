import { expect, test, type Page } from '@playwright/test';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { allerSurRole, creerEvenement } from './helpers/adminNav';

const URL = pathToFileURL(path.resolve('dist/index.html')).href;

async function openContest(page: Page) {
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.goto(URL);
  await creerEvenement(page, /Kiosque-concours/, 'Formulaire de contact CI');
  await allerSurRole(page, /Animateur d'Accueil/i);
  await page.getByRole('tab', { name: 'Participants' }).click();
}

const submit = (page: Page) => page.getByRole('button', { name: 'Inscrire le participant' }).click();

test('Formulaire de contact : identité unique, micro-étapes 1 question à la fois, auto-complétion QC/courriel et récapitulatif', async ({
  page
}) => {
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));
  await openContest(page);

  // Aucune option « Hors Canada »
  await expect(page.getByText(/Hors Canada/i)).toHaveCount(0);

  // Question 1 : Identité + pronoms
  await page.getByRole('button', { name: 'Suivant' }).click();
  await expect(page.getByText('Indiquez le nom, prénom ou surnom.')).toBeVisible();
  await expect(page.locator('#participant-displayName')).toBeFocused();

  await page.locator('#participant-displayName').fill('Martine Bouchard');
  await page.getByRole('button', { name: 'Elle / elle' }).click();
  await page.getByRole('button', { name: 'Suivant' }).click();

  // Question 2 : Téléphone ou courriel (1 seul obligatoire)
  await expect(page.getByText(/Hors Canada/i)).toHaveCount(0);
  await page.getByRole('button', { name: 'Suivant' }).click();
  await expect(page.getByText('Indiquez un téléphone ou un courriel.', { exact: true })).toBeVisible();

  await page.getByRole('button', { name: '514', exact: true }).click();
  await expect(page.locator('#participant-phone')).toHaveValue('514');
  await page.locator('#participant-phone').fill('5145551234');
  await expect(page.locator('#participant-phone')).toHaveValue('514 555-1234');

  await page.locator('#participant-email').fill('martine');
  await page.getByRole('button', { name: '@gmail.com' }).click();
  await expect(page.locator('#participant-email')).toHaveValue('martine@gmail.com');
  await page.getByRole('button', { name: 'Suivant' }).click();

  // Question 3 : Code postal CA & Loi 25 + bénévolat conditionnel
  await page.locator('#participant-postalCode').fill('h2w1y4');
  await expect(page.locator('#participant-postalCode')).toHaveValue('H2W 1Y4');
  await page.getByRole('button', { name: 'Suivant' }).click();
  await expect(page.getByText('Cochez ce consentement ou retirez les coordonnées.')).toBeVisible();
  await page.locator('#participant-consentActivity').check();
  await page.getByLabel('Je souhaite donner des heures de bénévolat').check();
  await page.getByRole('button', { name: 'Suivant' }).click();

  // Question 4 (Bénévolat) : Rôles -> Compétences (conditionnel à Technique)
  await expect(page.getByRole('group', { name: /Comment aimeriez-vous aider/ })).toBeVisible();
  await page.getByRole('button', { name: 'Suivant' }).click();
  await expect(page.getByText('Choisissez au moins un rôle.')).toBeVisible();

  await page.getByLabel('Technique', { exact: true }).check();
  await page.getByRole('button', { name: 'Suivant' }).click();
  await expect(page.getByLabel('Soudure')).toBeVisible();
  await page.getByRole('button', { name: 'Précédent' }).click();
  await page.getByLabel('Technique', { exact: true }).uncheck();
  await page.getByLabel('Accueil', { exact: true }).check();
  await page.getByRole('button', { name: 'Suivant' }).click();

  // Logistique -> Alimentation -> Consentement bénévole -> Récapitulatif
  await expect(page.getByLabel("J'ai un véhicule")).toBeVisible();
  await page.getByRole('button', { name: 'Suivant' }).click();
  await expect(page.locator('#participant-dietaryRestrictions')).toBeVisible();
  await page.getByRole('button', { name: 'Suivant' }).click();
  await page.getByRole('button', { name: 'Suivant' }).click();
  await expect(page.getByText('Ce consentement est requis pour le bénévolat.')).toBeVisible();
  await page.locator('#participant-consentVolunteer').check();
  await page.getByRole('button', { name: 'Suivant' }).click();

  await expect(page.getByText(/Récapitulatif avant validation/i)).toBeVisible();
  await submit(page);
  await expect(page.getByText('Martine Bouchard inscrit avec succès !')).toBeVisible();
  await expect(page.locator('#participant-displayName')).toHaveValue('');

  // Doublon avec surnom + téléphone seul
  await page.locator('#participant-displayName').fill('Alex');
  await page.getByRole('button', { name: 'Suivant' }).click();
  await page.locator('#participant-phone').fill('514 555-1234');
  await page.getByRole('button', { name: 'Suivant' }).click();
  await page.locator('#participant-consentActivity').check();
  await page.getByRole('button', { name: 'Suivant' }).click();
  await submit(page);
  await expect(page.getByText('Participant déjà inscrit')).toBeVisible();

  expect(errors).toEqual([]);
});

test('Formulaire de contact : réparothon et activité générique', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.goto(URL);

  await creerEvenement(page, /^Réparothon/, 'Réparothon CI');
  await allerSurRole(page, /Animateur d'Accueil/i);
  await page.getByRole('group', { name: "Catégorie d'appareil" }).getByRole('button', { name: 'Cellulaire' }).click();
  await page.getByRole('group', { name: "Marque de l'appareil" }).getByRole('button', { name: 'Samsung' }).click();
  await page.getByRole('group', { name: 'Gamme ou modèle' }).getByRole('button', { name: 'Galaxy S' }).click();
  await page.getByRole('group', { name: 'Domaine du problème' }).getByRole('button', { name: /Problème Matériel/i }).click();
  await page.getByRole('group', { name: "Symptômes de l'appareil" }).getByRole('button', { name: /Écran \/ Tactile/i }).click();
  await page.getByRole('button', { name: /^Continuer/i }).click();
  await page.getByRole('button', { name: /^Continuer/i }).click();
  await page.getByRole('button', { name: /Inscrire le participant/i }).click();

  await page.locator('#rp-displayName').fill('Sophie Côté');
  await page.getByRole('button', { name: 'Suivant' }).click();
  await page.locator('#rp-phone').fill('4385559876');
  await page.getByRole('button', { name: 'Suivant' }).click();
  await page.locator('form button[type="submit"]').first().click();
  await expect(page.getByText('Cochez ce consentement ou retirez les coordonnées.')).toBeVisible();
  await page.locator('#rp-consentActivity').check();
  await page.locator('form button[type="submit"]').first().click();
  await page.getByRole('tab', { name: "File d'attente & Tables" }).click();
  await expect(page.getByText('Sophie Côté').first()).toBeVisible();

  await page.getByRole('button', { name: 'Retour Admin' }).click();
  await page.getByRole('button', { name: /Changer d'événement/i }).click();
  await page.getByRole('button', { name: 'Tour de contrôle' }).click();
  await creerEvenement(page, /Fresque du Numérique/, 'Fresque CI');
  await allerSurRole(page, /Animateur d'Accueil/i);
  await page.locator('#att-displayName').fill('Jean Tremblay');
  await page.getByRole('button', { name: 'Suivant' }).click();
  await page.locator('#att-email').fill('jean');
  await page.getByRole('button', { name: '@proton.me' }).click();
  await expect(page.locator('#att-email')).toHaveValue('jean@proton.me');
  await page.getByRole('button', { name: 'Suivant' }).click();
  await page.locator('#att-consentActivity').check();
  await page.getByRole('button', { name: 'Suivant' }).click();
  await page.locator('form button[type="submit"]').first().click();
  await expect(page.getByText('Jean Tremblay').first()).toBeVisible();

  expect(errors).toEqual([]);
});

test('Devenir bénévole : sondage autonome pas à pas et registre des bénévoles', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.goto(URL);

  await page.getByRole('button', { name: 'Menu administrateur' }).click();
  await page.getByRole('button', { name: 'Devenir bénévole' }).click();
  const dialog = page.getByRole('dialog', { name: 'Devenir bénévole' });
  await expect(dialog).toBeVisible();

  await dialog.locator('#vol-displayName').fill('Gabriel Roy');
  await dialog.getByRole('button', { name: 'Suivant' }).click();
  await dialog.locator('#vol-email').fill('gabriel@exemple.com');
  await dialog.getByRole('button', { name: 'Suivant' }).click();
  // Code postal & infolettre
  await dialog.getByRole('button', { name: 'Suivant' }).click();

  // Rôles
  await dialog.getByRole('button', { name: 'Suivant' }).click();
  await expect(dialog.getByText('Choisissez au moins un rôle.')).toBeVisible();
  await dialog.getByLabel('Accueil', { exact: true }).check();
  await dialog.getByRole('button', { name: 'Suivant' }).click();

  // Logistique -> Alimentation & anniversaire
  await dialog.getByRole('button', { name: 'Suivant' }).click();
  await dialog.locator('#vol-birthDay').selectOption('31');
  await dialog.locator('#vol-birthMonth').selectOption('2');
  await dialog.getByRole('button', { name: 'Suivant' }).click();
  await expect(dialog.getByText("Date d'anniversaire invalide.")).toBeVisible();
  await dialog.locator('#vol-birthDay').selectOption('29');
  await dialog.getByRole('button', { name: 'Suivant' }).click();

  // Consentement -> Récapitulatif -> Enregistrer
  await dialog.locator('#vol-consentVolunteer').check();
  await dialog.getByRole('button', { name: 'Suivant' }).click();
  await dialog.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(page.getByText('Merci ! Fiche bénévole enregistrée.')).toBeVisible();
  await expect(dialog.locator('#vol-displayName')).toHaveValue('');
  await dialog.getByRole('button', { name: 'Annuler' }).click();

  await expect(page.getByText('Registre des bénévoles').first()).toBeVisible();
  expect(errors).toEqual([]);
});

test('Exporter tous les contacts : un onglet, colonnes de ciblage avec découpage auto du nom', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.goto(URL);
  await page.getByRole('button', { name: 'Menu administrateur' }).click();
  await page.getByRole('button', { name: 'Devenir bénévole' }).click();
  const dialog = page.getByRole('dialog', { name: 'Devenir bénévole' });
  await dialog.locator('#vol-displayName').fill('Nadia Pelletier');
  await dialog.getByRole('button', { name: 'Iel / ellui' }).click();
  await dialog.getByRole('button', { name: 'Suivant' }).click();
  await dialog.locator('#vol-phone').fill('5145551234');
  await dialog.getByRole('button', { name: 'Suivant' }).click();
  await dialog.getByRole('button', { name: 'Suivant' }).click();
  await dialog.getByLabel('Technique', { exact: true }).check();
  await dialog.getByRole('button', { name: 'Suivant' }).click();
  await dialog.getByLabel('Linux', { exact: true }).check();
  await dialog.getByRole('button', { name: 'Suivant' }).click();
  await dialog.getByRole('button', { name: 'Suivant' }).click();
  await dialog.getByRole('button', { name: 'Suivant' }).click();
  await dialog.locator('#vol-consentVolunteer').check();
  await dialog.getByRole('button', { name: 'Suivant' }).click();
  await dialog.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(page.getByText('Merci ! Fiche bénévole enregistrée.')).toBeVisible();
  await dialog.getByRole('button', { name: 'Annuler' }).click();

  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Menu administrateur' }).click();
  await page.getByTestId('btn-tower-data-hub').click();
  await page.getByTestId('btn-hub-export-contacts').click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toMatch(/^contacts_insertech_\d{4}-\d{2}-\d{2}\.xlsx$/);

  const { default: readXlsxFile } = await import('read-excel-file/node');
  const sheets = await readXlsxFile((await download.path())!);
  expect(sheets.map((s) => s.sheet)).toEqual(['Contacts']);
  const [headerRow, ...dataRows] = sheets[0].data;
  const rows = dataRows.map((row) => {
    const obj: Record<string, string> = {};
    headerRow.forEach((h, idx) => {
      const key = String(h ?? '');
      const val = row[idx];
      obj[key] = val === null || val === undefined ? '' : String(val);
    });
    return obj;
  });
  expect(rows).toHaveLength(1);
  expect(rows[0]).toMatchObject({
    Activité: 'Registre des bénévoles',
    Source: 'Sondage bénévole',
    Prénom: 'Nadia',
    Nom: 'Pelletier',
    Pronoms: 'Iel / ellui',
    Téléphone: '514 555-1234',
    Bénévole: 'Oui',
    Technique: 'Oui',
    Linux: 'Oui',
    Accueil: ''
  });
});

test("Réparothon : Étape 4 bénévolat conditionnelle et sobriété de l'Étape 3", async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));
  await page.setViewportSize({ width: 800, height: 1280 });
  await page.goto(URL);

  await creerEvenement(page, /^Réparothon/, 'Réparothon Étape 4 CI');
  await allerSurRole(page, /Animateur d'Accueil/i);

  await page.getByRole('group', { name: "Catégorie d'appareil" }).getByRole('button', { name: 'Portable' }).click();
  await page.getByRole('group', { name: "Marque de l'appareil" }).getByRole('button', { name: 'Lenovo' }).click();
  await page.getByRole('group', { name: 'Gamme ou modèle' }).getByRole('button', { name: 'ThinkPad' }).click();
  await page.getByRole('group', { name: 'Domaine du problème' }).getByRole('button', { name: /Problème Matériel/i }).click();
  await page.getByRole('button', { name: /Ne démarre pas \/ Alimentation/i }).click();
  await page.getByRole('button', { name: /Surchauffe \/ Ventilateur/i }).click();
  await page.getByRole('button', { name: /^Continuer/i }).click();
  await page.getByRole('button', { name: /^Continuer/i }).click();
  await page.getByRole('button', { name: /Inscrire le participant/i }).click();

  await expect(page.getByRole('heading', { name: /3\. Inscription d'un participant/i })).toBeVisible();
  await page.getByRole('button', { name: 'Suivant' }).click();
  await expect(page.getByText('Indiquez le nom, prénom ou surnom.')).toBeVisible();

  await page.locator('#rp-displayName').fill('Marc Lavoie');
  await page.getByRole('button', { name: 'Autre', exact: true }).click();
  await page.locator('#rp-pronounsCustom').fill('il / iel');
  await page.getByRole('button', { name: 'Suivant' }).click();

  await page.getByRole('button', { name: 'Suivant' }).click();
  await expect(page.getByText('Indiquez un téléphone ou un courriel.', { exact: true })).toBeVisible();
  await page.locator('#rp-phone').fill('5145552468');
  await page.getByRole('button', { name: 'Suivant' }).click();

  await page.getByLabel('Je souhaite donner des heures de bénévolat').check();
  const nextStep4Btn = page.getByRole('button', { name: /Étape 4 : Bénévolat/i });
  await nextStep4Btn.click();
  await expect(page.getByText('Cochez ce consentement ou retirez les coordonnées.')).toBeVisible();
  await page.locator('#rp-consentActivity').check();
  await nextStep4Btn.click();

  await expect(page.getByRole('heading', { name: /4\. Questions de bénévolat Insertech/i })).toBeVisible();
  await expect(page.getByText('Marc Lavoie (il / iel)')).toBeVisible();
  await page.getByLabel('Technique', { exact: true }).check();
  await page.getByRole('button', { name: 'Suivant' }).click();
  await page.getByLabel('Linux', { exact: true }).check();
  await page.getByRole('button', { name: 'Suivant' }).click();
  await page.getByLabel("J'ai un véhicule").check();
  await page.getByRole('button', { name: 'M', exact: true }).click();
  await page.getByRole('button', { name: 'Suivant' }).click();
  await page.getByRole('button', { name: 'Suivant' }).click();
  await page.locator('#rp-consentVolunteer').check();

  await page.getByRole('button', { name: /Valider et enregistrer 1 appareil/i }).click();
  await expect(page.getByText('Appareil enregistré pour Marc Lavoie !')).toBeVisible();

  await page.getByRole('tab', { name: "File d'attente & Tables" }).click();
  await expect(page.getByText('Marc Lavoie').first()).toBeVisible();
  await expect(page.getByText('(il / iel)').first()).toBeVisible();
  await expect(page.getByText('Futur bénévole').first()).toBeVisible();

  expect(errors).toEqual([]);
});

test("Infolettre : refusée sans courriel avec erreur et retour direct vers l'étape précédente", async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));
  await openContest(page);

  await page.locator('#participant-displayName').fill('Alex Gagnon');
  await page.getByRole('button', { name: 'Suivant' }).click();

  // Saisir seulement un téléphone (aucun courriel)
  await page.locator('#participant-phone').fill('514 555-7788');
  await page.getByRole('button', { name: 'Suivant' }).click();

  await page.locator('#participant-consentActivity').check();
  await page.locator('#participant-consentNewsletter').click();

  // La case infolettre reste décochée, l'alerte s'affiche et le bouton ramène au champ courriel
  await expect(page.locator('#participant-consentNewsletter')).not.toBeChecked();
  await expect(page.getByRole('alert')).toContainText(/courriel est requis pour recevoir l'infolettre/i);

  await page.getByRole('button', { name: /Ajouter mon courriel à l'étape précédente/i }).click();
  await expect(page.locator('#participant-email')).toBeVisible();
  await expect(page.locator('#participant-email')).toBeFocused();

  await page.locator('#participant-email').fill('alex@insertech.ca');
  await page.getByRole('button', { name: 'Suivant' }).click();

  await page.locator('#participant-consentNewsletter').check();
  await expect(page.locator('#participant-consentNewsletter')).toBeChecked();

  await page.getByRole('button', { name: 'Suivant' }).click();
  await submit(page);
  await expect(page.getByText('Alex Gagnon').first()).toBeVisible();

  expect(errors).toEqual([]);
});
