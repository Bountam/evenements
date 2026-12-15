import { expect, test } from '@playwright/test';
import { allerSurReglages, allerSurRole, creerEvenement } from './helpers/adminNav';

const URL = 'http://localhost:4173/';

test('Audit UX & Centre de Rapport d\'Impact : Billet Peak-End, Formateur 1-tap, Écran Public dynamique & Excel 3 onglets', async ({
  page
}) => {
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));
  await page.setViewportSize({ width: 1366, height: 800 });
  await page.goto(URL);

  // 1. Créer un Réparothon et inscrire un appareil depuis le rôle Accueil
  await creerEvenement(page, /^Réparothon/, 'Réparothon Impact CI');
  await allerSurRole(page, /Animateur d'Accueil/i);

  await page.getByRole('group', { name: "Catégorie d'appareil" }).getByRole('button', { name: 'Portable' }).click();
  await page.getByRole('group', { name: "Marque de l'appareil" }).getByRole('button', { name: 'Lenovo' }).click();
  await page.getByRole('group', { name: 'Gamme ou modèle' }).getByRole('button', { name: 'ThinkPad' }).click();
  await page.getByRole('group', { name: 'Domaine du problème' }).getByRole('button', { name: /Problème Matériel/i }).click();
  await page.getByRole('group', { name: "Symptômes de l'appareil" }).getByRole('button', { name: /Surchauffe \/ Ventilateur/i }).click();
  await page.getByRole('button', { name: /^Continuer/i }).click();
  await page.getByRole('button', { name: /^Continuer/i }).click();

  // Ajouter un 2e appareil et ouvrir le panier directement via le badge « Fiche : 1 appareil » avant « Continuer »
  await page.getByRole('button', { name: /Ajouter un autre appareil/i }).click();
  await page.getByRole('group', { name: "Catégorie d'appareil" }).getByRole('button', { name: 'Tablette' }).click();
  await page.getByRole('group', { name: "Marque de l'appareil" }).getByRole('button', { name: 'Samsung' }).click();
  await page.getByRole('group', { name: 'Gamme ou modèle' }).getByRole('button', { name: 'Galaxy Tab S' }).click();
  await page.getByRole('group', { name: 'Domaine du problème' }).getByRole('button', { name: /Problème Matériel/i }).click();
  await page.getByRole('group', { name: "Symptômes de l'appareil" }).getByRole('button', { name: /Charge \/ Batterie \/ Port/i }).click();
  await page.getByRole('button', { name: /Fiche : 1 appareil/i }).click();
  await expect(page.getByText(/Appareils de ce visiteur \(2\)/i)).toBeVisible();

  await page.getByRole('button', { name: /Inscrire le participant/i }).click();

  await page.locator('#rp-displayName').fill('Sophie Côté');
  await page.getByRole('button', { name: 'Suivant' }).click();
  await page.locator('#rp-phone').fill('514 555-1234');
  await page.locator('#rp-email').fill('sophie@insertech.ca');
  await page.getByRole('button', { name: 'Suivant' }).click();
  await page.locator('#rp-consentActivity').check();
  await page.locator('#rp-consentNewsletter').check();
  await page.getByRole('button', { name: /Valider et enregistrer 2 appareils/i }).click();

  // Vérifier le Billet de Confirmation Visiteur (« Peak-End Rule »)
  await expect(page.getByText(/Billet de Confirmation/i)).toBeVisible();
  await expect(page.getByText(/Bienvenue Sophie Côté !/i)).toBeVisible();
  await expect(page.getByText(/Attente estimée :/i)).toBeVisible();
  await page.getByRole('button', { name: /Inscrire le prochain visiteur/i }).click();
  await expect(page.getByText(/Billet de Confirmation/i)).toHaveCount(0);

  // 2. Revenir en Admin et vérifier le badge dynamique sur l'Écran Public (ne doit plus afficher « Concours Insertech »)
  await page.getByRole('button', { name: 'Retour Admin' }).click();
  await page.getByRole('tab', { name: 'Public' }).click();
  await expect(page.getByTestId('admin-public-preview-frame')).toBeVisible();
  await page.getByTestId('btn-admin-public-fullscreen').click();
  await expect(page.getByText('Concours Insertech')).toHaveCount(0);
  await page.mouse.move(100, 100);
  await page.getByRole('button', { name: /Basculer vers la console/i }).click();

  // 3. Ouvrir le Centre de Rapport d'Impact depuis Réglages -> Rapports et télécharger le classeur Excel (.xlsx) à 3 onglets
  await allerSurReglages(page, /Rapports, Sauvegardes & Fin/i);
  await page.getByTestId('btn-open-impact-report').click();
  await expect(page.getByRole('heading', { name: /Centre de Rapport d'Impact/i })).toBeVisible();
  await expect(page.getByText(/1\. Impact Écologique/i)).toBeVisible();
  await expect(page.getByText(/2\. Opérations & Boutique/i)).toBeVisible();
  await expect(page.getByText(/3\. Mobilisation & Loi 25/i)).toBeVisible();
  await expect(page.getByText(/4\. Pédagogie Formation/i)).toBeVisible();

  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: /Rapport Excel Complet \(\.xlsx — 3 onglets\)/i }).click()
  ]);

  const { default: readXlsxFile } = await import('read-excel-file/node');
  const sheets = await readXlsxFile((await download.path())!);
  expect(sheets.map((s) => s.sheet)).toEqual(["Sommaire d'Impact", 'Données Détaillées', 'Équipe & Tables']);

  const summaryRows = sheets[0].data;
  const newsletterRow = summaryRows.find((r) => String(r[0] || '').includes('Inscriptions infolettre'));
  expect(newsletterRow?.[1]).toBe(1);
  // Les données démo créées avec l'événement contiennent un appareil « Réparé » de 1.6 kg ;
  // aucun poids des appareils en attente de Sophie n'est ajouté prématurément.
  const weightRow = summaryRows.find((r) => String(r[0] || '').includes('Poids détourné'));
  expect(weightRow?.[1]).toBe(1.6);

  const detailRows = sheets[1].data;
  const headers = detailRows[0] as string[];
  const deviceCol = headers.indexOf("Nom de l'appareil");
  const lotCol = headers.indexOf('Lot / Appareil');
  const statusCol = headers.indexOf('Statut');
  const weightCol = headers.indexOf('Poids (kg)');
  expect(deviceCol).toBeGreaterThanOrEqual(0);
  expect(lotCol).toBe(deviceCol + 1);
  const firstCol = headers.indexOf('Prénom');
  const lastCol = headers.indexOf('Nom');
  const sophieRows = detailRows
    .slice(1)
    .filter((r) => String(r[firstCol] || '') === 'Sophie' && String(r[lastCol] || '') === 'Côté');
  expect(sophieRows).toHaveLength(2);
  expect(sophieRows.map((r) => [r[deviceCol], r[lotCol], r[statusCol], r[weightCol]])).toEqual([
    ['Lenovo ThinkPad', '1/2', 'En attente', 2],
    ['Samsung Galaxy Tab S', '2/2', 'En attente', 0.5]
  ]);

  expect(errors).toEqual([]);
});
