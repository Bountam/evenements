import { expect, test, type Page } from '@playwright/test';

const URL = 'http://localhost:4173/';

const SIMULATE_ANDROID = () => {
  (window as any).androidBridge = { postMessage: () => {} };
};

async function inscrireAppareil(page: Page, visitorName: string, phone: string) {
  await page.getByRole('group', { name: "Catégorie d'appareil" }).getByRole('button', { name: 'Portable' }).click();
  await page.getByRole('group', { name: "Marque de l'appareil" }).getByRole('button', { name: 'Lenovo' }).click();
  await page.getByRole('group', { name: 'Gamme ou modèle' }).getByRole('button', { name: 'ThinkPad' }).click();
  await page.getByRole('group', { name: 'Domaine du problème' }).getByRole('button', { name: /Problème Matériel/i }).click();
  await page.getByRole('group', { name: "Symptômes de l'appareil" }).getByRole('button', { name: /Surchauffe \/ Nettoyage/i }).click();
  await page.getByRole('button', { name: /^Continuer/i }).click();
  await page.getByRole('button', { name: /Inscrire le participant/i }).click();
  await page.locator('#rp-displayName').fill(visitorName);
  await page.getByRole('button', { name: 'Suivant' }).click();
  await page.locator('#rp-phone').fill(phone);
  await page.getByRole('button', { name: 'Suivant' }).click();
  await page.locator('#rp-consentActivity').check();
  await page.getByRole('button', { name: /Valider et enregistrer 1 appareil/i }).click();
  await expect(page.getByText(`Appareil enregistré pour ${visitorName} !`)).toBeVisible();
}

test('Réparateur : Remettre en file un appareil pris par erreur puis en prendre un autre', async ({ page }) => {
  test.setTimeout(60_000);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(URL);

  // 1. Créer un Réparothon et inscrire deux appareils
  await page.getByRole('radio', { name: /^Réparothon/ }).click();
  await page.locator('#eventName').fill('Réparothon Retour File');
  await page.getByPlaceholder('Ex. Montréal, QC').fill('Montréal');
  await page.getByRole('button', { name: "Créer l'activité" }).click();

  await inscrireAppareil(page, 'Sophie Côté', '514 555-1001');
  await inscrireAppareil(page, 'Marc Bouchard', '514 555-1002');

  // 2. Basculer sur tablette en Réparateur
  await page.addInitScript(SIMULATE_ANDROID);
  await page.reload();
  await page.getByRole('button', { name: /Animateur Réparateur/i }).click();
  await page.getByRole('button', { name: /Alexandre Tremblay/i }).click();

  // Prendre l'appareil de Sophie Côté par erreur
  const carteSophie = page.getByTestId('appareil-en-attente').filter({ hasText: 'Sophie Côté' });
  await expect(carteSophie).toBeVisible();
  await carteSophie.getByRole('button', { name: /Prendre cet appareil/i }).click();
  await expect(page.getByRole('region', { name: "Fiche technique de l'appareil" })).toContainText('Sophie Côté');

  // Annuler d'abord la confirmation : l'appareil reste assigné
  await page.getByTestId('btn-remettre-en-file').click();
  const dialog = page.getByRole('alertdialog');
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: 'Annuler' }).click();
  await expect(page.getByRole('region', { name: "Fiche technique de l'appareil" })).toContainText('Sophie Côté');

  // Confirmer le retour en file : l'appareil redevient disponible dans la file
  await page.getByTestId('btn-remettre-en-file').click();
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: 'Remettre en file' }).click();

  await expect(page.getByTestId('appareil-en-attente').filter({ hasText: 'Sophie Côté' })).toBeVisible();
  await expect(page.getByTestId('appareil-en-attente').filter({ hasText: 'Marc Bouchard' })).toBeVisible();

  // Prendre le bon appareil (Marc Bouchard)
  await page
    .getByTestId('appareil-en-attente')
    .filter({ hasText: 'Marc Bouchard' })
    .getByRole('button', { name: /Prendre cet appareil/i })
    .click();
  await expect(page.getByRole('region', { name: "Fiche technique de l'appareil" })).toContainText('Marc Bouchard');
});
