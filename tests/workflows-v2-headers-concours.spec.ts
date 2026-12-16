import { expect, test } from '@playwright/test';
import { creerEvenement } from './helpers/adminNav';

const URL = 'http://localhost:4173/';

const SIMULATE_ANDROID = () => {
  (window as any).androidBridge = { postMessage: () => {} };
};

test('Kiosque-Concours Animateur Juge (2 joueurs max, départ commun, 2 arrêts séparés, résultat + prix) & En-têtes minimalistes', async ({
  page
}) => {
  test.setTimeout(60_000);
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));

  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(URL);

  // 1. Laptop (Admin) crée le Kiosque-Concours et vérifie l'interface unifiée
  await creerEvenement(page, /Kiosque-concours/, 'Concours Juges CI');

  await expect(page.getByRole('tab', { name: 'Direct' })).toBeVisible();
  await expect(page.getByRole('tab', { name: 'Rôles' })).toBeVisible();
  await expect(page.getByRole('tab', { name: 'Réglages' })).toBeVisible();
  await expect(page.getByRole('tab', { name: 'Public' })).toBeVisible();
  // Icône synchro sans texte (uniquement aria-label « Synchronisation réseau : ... »)
  const syncBtn = page.getByRole('button', { name: /Synchronisation réseau/i });
  await expect(syncBtn).toBeVisible();
  await expect(syncBtn).toHaveText('');
  // Le sélecteur d'événement + Tour de contrôle est dans le bouton d'icône d'événement à gauche
  await expect(page.getByRole('button', { name: /Changer d'événement/i })).toBeVisible();

  // 2. Verrouillage optionnel du Laptop via le code par défaut 0000 (depuis Plus dans Réglages)
  await page.getByRole('tab', { name: 'Réglages' }).click();
  await page.getByRole('button', { name: /^Plus/ }).click();
  await page.getByRole('button', { name: /Verrouiller le poste/i }).click();
  await expect(page.getByRole('dialog', { name: 'Déverrouiller la tablette' })).toBeVisible();
  await page.locator('#pin-code').fill('0000');
  await page.getByRole('button', { name: 'Déverrouiller', exact: true }).click();
  await expect(page.getByText('Poste administrateur déverrouillé.')).toBeVisible();

  // 3. Passer en Mobile/Tablette -> Onboarding 4 étapes -> Animateur Juge (1 seul champ surnom accepté même inconnu en BD)
  await page.addInitScript(SIMULATE_ANDROID);
  await page.reload();
  await page.getByRole('button', { name: /Animateur Juge/i }).click();
  await page.locator('#mob-vol-displayName').fill('Marc Juge');
  await page.getByRole('button', { name: /M'enregistrer comme/i }).click();

  // En rôle Juge : pas d'Écran Public, pas de Tirage, pas de Rapport d'Impact ; Changer de rôle est dans Plus
  await expect(page.getByRole('tab', { name: /Tirage/i })).toHaveCount(0);
  await expect(page.getByRole('tab', { name: /Écran public/i })).toHaveCount(0);
  await expect(page.getByTestId('btn-open-impact-report')).toHaveCount(0);
  await page.getByRole('button', { name: 'Plus', exact: true }).click();
  await expect(page.getByRole('button', { name: /Changer de rôle \(Animateur Juge\)/i })).toBeVisible();
  await page.getByRole('button', { name: 'Plus', exact: true }).click();

  // 4. Inscrire 2 joueurs directement dans l'écran des pistes (sans modale)
  await expect(page.getByRole('dialog')).toHaveCount(0);
  const registerCard = page.getByTestId('judge-inline-register-card');
  await registerCard.getByRole('button', { name: /Inscrire un joueur/i }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.locator('#juge-displayName').fill('Alice Roy');
  await page.getByRole('button', { name: 'Suivant' }).click();
  await page.locator('#juge-phone').fill('514 555-1111');
  await page.getByRole('button', { name: 'Suivant' }).click();
  await page.locator('#juge-consentActivity').check();
  await page.getByRole('button', { name: 'Suivant' }).click();
  await page.getByRole('button', { name: /Inscrire et placer devant moi/i }).click();

  // 1 seul joueur devant le juge : pas de bouton commun tant qu'un 2e joueur n'est pas inscrit
  await expect(page.getByRole('button', { name: /Démarrer le chronomètre commun/i })).toHaveCount(0);

  await registerCard.getByRole('button', { name: /Inscrire un joueur/i }).click();
  await page.locator('#juge-displayName').fill('Bob Leduc');
  await page.getByRole('button', { name: 'Suivant' }).click();
  await page.locator('#juge-phone').fill('514 555-2222');
  await page.getByRole('button', { name: 'Suivant' }).click();
  await page.locator('#juge-consentActivity').check();
  await page.getByRole('button', { name: 'Suivant' }).click();
  await page.getByRole('button', { name: /Inscrire et placer devant moi/i }).click();

  // Max 2 joueurs devant le juge : la carte d'inscription disparaît et le bouton commun s'affiche
  await expect(page.getByText('Les joueurs de Marc Juge')).toBeVisible();
  await expect(registerCard).toHaveCount(0);

  // Démarrer les 2 joueurs ensemble, puis 2 arrêts séparés -> Enregistrer le temps
  await page.getByRole('button', { name: /Démarrer le chronomètre commun \(2 joueurs\)/i }).click();
  await expect(page.getByRole('button', { name: 'Arrêter Alice Roy' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Arrêter Bob Leduc' })).toBeVisible();

  await page.waitForTimeout(250);
  await page.getByRole('button', { name: 'Arrêter Alice Roy' }).click();
  await page.getByRole('button', { name: 'Enregistrer le temps de Alice Roy' }).click();
  await page.waitForTimeout(150);
  await page.getByRole('button', { name: 'Arrêter Bob Leduc' }).click();
  await page.getByRole('button', { name: 'Enregistrer le temps de Bob Leduc' }).click();

  // Écran de fin de défi : podium Top 3, dernier(s) participant(s), rappel des prix et bouton Nouvelle compétition
  await expect(page.getByRole('heading', { name: /Résultat du défi/i })).toBeVisible();
  await expect(page.getByText(/Podium du concours \(Top 3\)/i)).toBeVisible();
  await expect(page.getByText(/Place #1/i)).toBeVisible();
  await expect(page.getByText(/Rappel des prix à gagner/i)).toBeVisible();
  await page.getByRole('button', { name: /Nouvelle compétition/i }).click();
  await expect(page.getByText('Aucun joueur en attente.')).toBeVisible();

  expect(errors).toEqual([]);
});
