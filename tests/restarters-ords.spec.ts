import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { allerSurReglages, allerSurRole, choisirOuCreerReparateur } from './helpers/adminNav';

const URL = 'http://localhost:4173/';

test('Restarters.net & ORDS v0.3 : Import événement, collecte ORDS, Loi 25, Simulation & Écran Public enrichi', async ({
  page
}) => {
  test.setTimeout(60_000);
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));
  const futureDate = new Date(Date.now() + 7 * 86_400_000).toISOString().slice(0, 10);

  await page.route('https://restarters.net/api/v2/**', async (route) => {
    const reqUrl = route.request().url();
    if (/\/api\/v2\/groups\/29\/events/.test(reqUrl)) {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          data: [
            {
              id: 12001,
              title: 'Réparothon Hiver Insertech',
              start: `${futureDate}T13:00:00-05:00`,
              end: `${futureDate}T16:00:00-05:00`,
              location: '4820, rue Molson, Montréal (QC)',
              timezone: 'America/Toronto',
              updated_at: '2026-12-01T10:00:00+00:00'
            },
            {
              id: 7452,
              title: 'Réparothon Semaine de la Terre',
              start: '2023-04-22T15:00:00+00:00',
              end: '2023-04-22T18:00:00+00:00',
              location: '4820, rue Molson, Montréal (QC)',
              updated_at: '2023-04-23T10:00:00+00:00'
            }
          ]
        })
      });
      return;
    }
    if (/\/api\/v2\/groups\/29$/.test(reqUrl)) {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          data: {
            id: 29,
            name: 'Réparothons INSERTECH (Montreal)',
            location: { location: '4820, rue Molson, Montréal (QC)', area: 'Montréal' },
            hosts: 2,
            restarters: 23,
            updated_at: '2026-12-01T10:00:00+00:00'
          }
        })
      });
      return;
    }
    if (/\/api\/v2\/events\/12001/.test(reqUrl)) {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          data: {
            id: 12001,
            stats: {
              fixed_devices: 0,
              repairable_devices: 0,
              dead_devices: 0,
              co2_total: 0,
              waste_total: 0,
              participants: 0,
              hours_volunteered: 0
            }
          }
        })
      });
      return;
    }
    if (/\/api\/v2\/events\/7452/.test(reqUrl)) {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          data: {
            id: 7452,
            stats: {
              fixed_devices: 42,
              repairable_devices: 5,
              dead_devices: 8,
              co2_total: 5200,
              waste_total: 98.5,
              participants: 60,
              hours_volunteered: 110
            }
          }
        })
      });
      return;
    }
    await route.fulfill({ status: 404, body: '{}' });
  });

  await page.setViewportSize({ width: 1366, height: 800 });
  await page.goto(URL);

  // 1. Importer un événement depuis Restarters (#29) dans l'assistant de création
  await page.getByRole('button', { name: /Nouvel événement/i }).click();
  await page.getByTestId('btn-import-restarters-event').click();
  await page.getByTestId('restarters-event-pick-12001').click();
  await expect(page.locator('#eventName')).toHaveValue('Réparothon Hiver Insertech');
  await expect(page.locator('#eventDate')).toHaveValue(futureDate);
  await page.getByRole('button', { name: "Créer l'activité" }).click();
  await expect(page.getByRole('tab', { name: 'Direct' })).toBeVisible();

  // 2. Inscrire un appareil à l'Accueil avec un nom + courriel saisis dans le diagnostic (pour tester Loi 25)
  await allerSurRole(page, /Animateur d'Accueil/i);
  await page.getByRole('group', { name: "Catégorie d'appareil" }).getByRole('button', { name: 'Portable' }).click();
  await page.getByRole('group', { name: "Marque de l'appareil" }).getByRole('button', { name: 'Lenovo' }).click();
  await page.getByRole('group', { name: 'Gamme ou modèle' }).getByRole('button', { name: 'ThinkPad' }).click();
  await page.getByRole('group', { name: 'Domaine du problème' }).getByRole('button', { name: /Problème Matériel/i }).click();
  await page.getByRole('group', { name: "Symptômes de l'appareil" }).getByRole('button', { name: /Écran \/ Affichage/i }).click();
  await page.getByRole('button', { name: /\+ Note libre/i }).click();
  await page.locator('#reparo-custom-diagnosis').fill('Charnière cassée pour Jean Tremblay tel 514-555-8899 jean@exemple.ca H2W 1Y4');
  await page.getByRole('button', { name: /^Continuer/i }).click();
  await page.getByRole('button', { name: /^Continuer/i }).click();
  await page.getByRole('button', { name: /Inscrire le participant/i }).click();

  await page.locator('#rp-displayName').fill('Jean Tremblay');
  await page.getByRole('button', { name: 'Suivant' }).click();
  await page.locator('#rp-phone').fill('514 555-8899');
  await page.getByRole('button', { name: 'Suivant' }).click();
  await page.locator('#rp-consentActivity').check();
  await page.getByRole('button', { name: /Valider et enregistrer 1 appareil/i }).click();
  await expect(page.getByText(/Billet de Confirmation/i)).toBeVisible();
  await page.getByRole('button', { name: /Inscrire le prochain visiteur/i }).click();

  // 3. Passer en Réparateur et clôturer cet appareil en « Irréparable » avec obstacle + âge ORDS
  await page.getByRole('button', { name: 'Retour Admin' }).click();
  await allerSurRole(page, /Animateur Réparateur/i);
  await choisirOuCreerReparateur(page, 'Alexandre Tremblay');
  await page
    .getByTestId('appareil-en-attente')
    .filter({ hasText: 'Jean Tremblay' })
    .getByRole('button', { name: /Prendre cet appareil/i })
    .click();

  await page.getByRole('button', { name: /Terminer la réparation/i }).click();
  await page.getByRole('button', { name: 'Irréparable' }).click();
  await page.getByRole('button', { name: /^Continuer/i }).click();
  await page.getByRole('button', { name: 'Pièces trop chères' }).click();
  await page.getByRole('button', { name: '5–8 ans' }).click();
  await page.getByRole('button', { name: /Enregistrer le rapport/i }).click();
  await expect(page.getByText(/Rapport de réparation enregistré/i)).toBeVisible();

  // 4. Retour Admin -> Réglages -> Rapports -> synchroniser historique #29 + ouvrir Centre de Rapport
  await page.getByRole('button', { name: 'Retour Admin' }).click();
  await allerSurReglages(page, /Rapports, Sauvegardes & Fin/i);
  await page.getByTestId('btn-sync-restarters-history').click();
  await expect(page.getByTestId('restarters-history-cache-summary')).toContainText('42 appareils réparés');
  await expect(page.getByTestId('restarters-history-cache-summary')).toContainText('5200 kg CO2e');

  await page.getByTestId('btn-open-impact-report').click();
  await expect(page.getByRole('heading', { name: /Centre de Rapport d'Impact/i })).toBeVisible();

  // 5. Export ORDS v0.3 (CSV & JSON) et contrôle strict Loi 25
  const [ordsCsvDl] = await Promise.all([
    page.waitForEvent('download'),
    page.getByTestId('btn-export-ords-csv').click()
  ]);
  const ordsCsvText = readFileSync(await ordsCsvDl.path(), 'utf8');
  expect(ordsCsvText).toContain('product_category_id,brand,year_of_manufacture,product_age,repair_status,repair_barrier_if_end_of_life');
  expect(ordsCsvText).toContain('End of life');
  expect(ordsCsvText).toContain('Spare parts too expensive');
  expect(ordsCsvText).not.toContain('Jean Tremblay');
  expect(ordsCsvText).not.toContain('jean@exemple.ca');
  expect(ordsCsvText).not.toContain('514-555-8899');
  expect(ordsCsvText).not.toContain('H2W 1Y4');

  const [ordsJsonDl] = await Promise.all([
    page.waitForEvent('download'),
    page.getByTestId('btn-export-ords-json').click()
  ]);
  const ordsJson = JSON.parse(readFileSync(await ordsJsonDl.path(), 'utf8'));
  expect(ordsJson.version).toBe('0.3');
  expect(ordsJson.records.some((r: any) => r.repair_barrier_if_end_of_life === 'Spare parts too expensive')).toBe(true);

  // 6. Ouvrir la modale de publication Restarters.net -> vérifier masquage Loi 25 + simulation Dry-Run
  await page.getByTestId('btn-open-restarters-publish').click();
  await expect(page.getByRole('heading', { name: /Publier sur Restarters\.net/i })).toBeVisible();
  await expect(page.getByText(/Donnée perso masquée/i).first()).toBeVisible();
  await page.getByTestId('btn-restarters-dry-run').click();
  await expect(page.getByTestId('restarters-publish-result')).toContainText('Résultat de la simulation');
  await page.getByRole('dialog').last().getByRole('button', { name: 'Fermer', exact: true }).click();
  await page.getByRole('dialog').last().getByRole('button', { name: /Fermer/i }).first().click();

  // 7. Épingler une diapositive depuis Options de l'activité puis vérifier l'Écran Public enrichi sans élément interactif dans <main>
  await page.getByRole('button', { name: /Options de l'activité/i }).click();
  await page.getByTestId('settings-pin-slide-equivalences').click();

  await page.getByRole('tab', { name: 'Public' }).click();
  await expect(page.getByTestId('public-engagement-carousel')).toBeVisible();
  await expect(page.getByTestId('public-engagement-carousel')).toContainText('Empreinte carbone évitée aujourd’hui');
  await expect(page.getByTestId('public-engagement-banner')).toBeVisible();
  await expect(page.getByTestId('public-history-pill')).toContainText('Depuis 2015');
  await page.getByTestId('btn-admin-public-fullscreen').click();
  await expect(page.locator('main').locator('button, input, select, textarea, [contenteditable="true"]')).toHaveCount(0);

  expect(errors).toEqual([]);
});
