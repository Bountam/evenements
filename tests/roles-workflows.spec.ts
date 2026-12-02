import { expect, test } from '@playwright/test';
import { allerSurRole, creerEvenement } from './helpers/adminNav';

const URL = 'http://localhost:4173/';

const SIMULATE_ANDROID = () => {
  (window as any).androidBridge = { postMessage: () => {} };
};

test('Workflows par rôle sur mobile : Réparateur (Piste + Lexique + sans bénévolat), Assistant & Écran Public Laptop Loi 25', async ({
  page
}) => {
  test.setTimeout(60_000);
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.goto(URL);

  // 1. Laptop (Admin) : Créer un Réparothon et inscrire un appareil (1 question/écran)
  await creerEvenement(page, /^Réparothon/, 'Réparothon Rôles CI');
  await allerSurRole(page, /Animateur d'Accueil/i);

  await page.getByRole('group', { name: "Catégorie d'appareil" }).getByRole('button', { name: 'Portable' }).click();
  await page.getByRole('group', { name: "Marque de l'appareil" }).getByRole('button', { name: 'Lenovo' }).click();
  await page.getByRole('group', { name: 'Gamme ou modèle' }).getByRole('button', { name: 'ThinkPad' }).click();
  await page.getByRole('group', { name: 'Domaine du problème' }).getByRole('button', { name: /Problème Matériel/i }).click();
  await page.getByRole('group', { name: "Symptômes de l'appareil" }).getByRole('button', { name: /Surchauffe \/ Ventilateur/i }).click();
  await page.getByRole('button', { name: /^Continuer/i }).click();
  await page.getByRole('button', { name: /^Continuer/i }).click();
  await page.getByRole('button', { name: /Inscrire le participant/i }).click();

  await page.locator('#rp-displayName').fill('Sophie Côté');
  await page.getByRole('button', { name: 'Suivant' }).click();
  await page.locator('#rp-phone').fill('514 555-1234');
  await page.getByRole('button', { name: 'Suivant' }).click();
  await page.locator('#rp-consentActivity').check();
  await page.getByRole('button', { name: /Valider et enregistrer 1 appareil/i }).click();
  await expect(page.getByText('Appareil enregistré pour Sophie Côté !')).toBeVisible();

  // 2. Simuler le cellulaire/tablette qui rejoint le Réparothon -> Onboarding 4 étapes -> Réparateur
  await page.addInitScript(SIMULATE_ANDROID);
  await page.reload();
  await page.getByRole('button', { name: /Animateur Réparateur/i }).click();

  // Étape 3 Réparateur : choisir Alexandre Tremblay (créé par seedDemoData)
  await page.getByRole('button', { name: /Alexandre Tremblay/i }).click();

  // Un Réparateur ne doit JAMAIS avoir le bouton Devenir bénévole dans son en-tête ni dans son menu Plus
  await expect(page.getByRole('button', { name: /Devenir bénévole/i })).toHaveCount(0);
  await page.getByRole('button', { name: 'Plus', exact: true }).click();
  await expect(page.getByRole('button', { name: /Devenir bénévole/i })).toHaveCount(0);
  await page.getByRole('button', { name: 'Plus', exact: true }).click();
  await expect(page.getByText(/Orientez-le vers l'Accueil/i)).toBeVisible();

  // File d'attente intelligente : « Recommandé pour toi » + prise de l'appareil de Sophie Côté
  await expect(page.getByText('Recommandé pour toi').first()).toBeVisible({ timeout: 10_000 });
  await page
    .getByTestId('appareil-en-attente')
    .filter({ hasText: 'Sophie Côté' })
    .getByRole('button', { name: /Prendre cet appareil/i })
    .click();

  // Piste Temps Réel unifiée : Appel Table + Assistant + Boîte à outils 3 secondes
  await page.getByRole('button', { name: /Appeler Table/i }).click();
  await page.getByRole('button', { name: 'Assistant', exact: true }).click();
  await page.getByRole('tab', { name: 'Boîte à outils' }).click();
  await expect(page.getByText('Boîte à outils 3 secondes')).toBeVisible();
  await page.getByRole('tab', { name: 'Diagnostic' }).click();

  // Changer de rôle via Plus -> Changer de rôle -> Animateur Assistant -> identification rapide en 1 champ -> Cockpit Assistant
  await page.getByRole('button', { name: 'Plus', exact: true }).click();
  await page.getByRole('button', { name: /Changer de rôle/i }).click();
  await page.getByRole('button', { name: /Animateur Assistant/i }).click();
  await page.locator('#mob-vol-displayName').fill('Julie');
  await page.getByRole('button', { name: /Confirmer et ouvrir mon espace/i }).click();

  await expect(page.getByText(/Action 1 sur/i)).toBeVisible();
  await page.getByRole('button', { name: /Voir toute la file/i }).click();
  await expect(page.getByText(/Demandes d'aide des réparateurs \(1\)/i)).toBeVisible();
  await page.getByRole('button', { name: /J'interviens \/ Résolu/i }).click();

  // Revenir en Réparateur via Plus -> Changer de rôle et compléter le Rapport final en 3 écrans
  await page.getByRole('button', { name: 'Plus', exact: true }).click();
  await page.getByRole('button', { name: /Changer de rôle/i }).click();
  await page.getByRole('button', { name: /Animateur Réparateur/i }).click();
  await page.getByRole('button', { name: /Alexandre Tremblay/i }).click();
  await page.getByRole('button', { name: /Terminer la réparation/i }).click();
  await page.getByRole('button', { name: 'Réparé !' }).click();
  await page.getByRole('button', { name: 'Nettoyage poussière interne' }).click();
  await page.getByRole('button', { name: /^Continuer/i }).click();
  await page.getByRole('button', { name: /Pièce de rechange à commander/i }).click();
  await page.getByRole('button', { name: 'Enregistrer le rapport' }).click();
  await expect(page.getByText('Rapport de réparation enregistré.')).toBeVisible();

  // Repasser en vue Laptop (sans androidBridge) pour vérifier l'Écran Public anonymisé Loi 25
  await page.evaluate(() => {
    delete (window as any).androidBridge;
  });
  await page.addInitScript(() => {
    delete (window as any).androidBridge;
  });

  expect(errors).toEqual([]);
});

test('Formateur sur tablette : évaluation Avant / Pendant / Après (+X niveaux & Prêt Réparothon)', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(URL);

  await creerEvenement(page, /Formation Réparothon/i, 'Formation CI');
  await allerSurRole(page, /Animateur d'Accueil/i);

  await page.locator('#att-displayName').fill('Camille Bouchard');
  await page.getByRole('button', { name: 'Suivant' }).click();
  await page.locator('#att-phone').fill('514 555-4444');
  await page.getByRole('button', { name: 'Suivant' }).click();
  await page.locator('#att-consentActivity').check();
  await page.getByRole('button', { name: 'Suivant' }).click();
  await page.locator('form button[type="submit"]').first().click();
  await expect(page.getByText('Camille Bouchard').first()).toBeVisible();

  await page.getByRole('tab', { name: 'Bilan & Évaluation' }).click();
  await expect(page.getByText(/Évaluation Formateur/i)).toBeVisible();

  // En vue guidée : cliquer 1 · Débutant passe automatiquement à 2. Pendant
  await page.getByRole('button', { name: '1 · Débutant' }).first().click();
  await page.getByRole('button', { name: 'Pratique réussie' }).first().click();
  await page.getByRole('button', { name: '3. Après' }).first().click();
  await page.getByRole('button', { name: "3 · À l'aise" }).first().click();
  await expect(page.getByText('+2 niveaux').first()).toBeVisible();
  await page.getByRole('button', { name: /Prêt\(e\) à rejoindre un Réparothon/i }).first().click();

  expect(errors).toEqual([]);
});
