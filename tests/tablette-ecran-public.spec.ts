import { expect, test } from '@playwright/test';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { creerEvenement } from './helpers/adminNav';

const URL = pathToFileURL(path.resolve('dist/index.html')).href;

// Dans l'interface d'administration, l'onglet Public affiche d'abord un aperçu réduit + barre de pilotage,
// puis bascule en vue projecteur plein écran sans commandes au clic sur « Plein écran ».
test('Admin Écran public : aperçu réduit en régie puis plein écran sans commandes au repos', async ({ page }) => {
  test.setTimeout(45_000);
  const erreurs: string[] = [];
  page.on('pageerror', (e) => erreurs.push(e.message));

  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(URL);
  await creerEvenement(page, /Kiosque-concours/, 'Écran public CI');

  await page.getByRole('tab', { name: 'Public' }).click();
  await expect(page.getByTestId('admin-public-preview-frame')).toBeVisible();
  await expect(page.getByText('Tableau des Champions')).toBeVisible();

  await page.getByTestId('btn-admin-public-fullscreen').click();
  await expect(page.getByText('Tableau des Champions')).toBeVisible();

  // Rien à toucher dans le corps de l'écran public plein écran
  await expect(page.locator('main').locator('button, input, select, textarea, [contenteditable="true"]')).toHaveCount(0);

  // Au repos, le bouton Mode Régie redevient accessible au mouvement de la souris
  await page.mouse.move(640, 400);
  await expect(page.getByRole('button', { name: /console d'administration/i })).toBeVisible();
  expect(erreurs).toEqual([]);
});
