import { expect, test } from '@playwright/test';

const URL = 'http://localhost:4173/';

const SIMULATE_ANDROID = () => {
  (window as any).androidBridge = { postMessage: () => {} };
};

test('Pré-triage & arbres stricts : Cellulaire et PC Tour ne voient jamais de cartes ni questions inadaptées', async ({
  page
}) => {
  test.setTimeout(60_000);
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(URL);

  await page.getByRole('radio', { name: /^Réparothon/ }).click();
  await page.locator('#eventName').fill('Réparothon Triage Catégories');
  await page.getByPlaceholder('Ex. Montréal, QC').fill('Montréal');
  await page.getByRole('button', { name: "Créer l'activité" }).click();

  // 1. Cellulaire : aucune carte Ventilateur / Charnière / Clavier en matériel
  await page.getByRole('group', { name: "Catégorie d'appareil" }).getByRole('button', { name: 'Cellulaire' }).click();
  await page.getByRole('group', { name: "Marque de l'appareil" }).getByRole('button', { name: 'Apple' }).click();
  await page.getByRole('group', { name: 'Gamme ou modèle' }).getByRole('button', { name: /iPhone/i }).first().click();
  await page.getByRole('group', { name: 'Domaine du problème' }).getByRole('button', { name: /Problème Matériel/i }).click();

  const sympGroup = page.getByRole('group', { name: "Symptômes de l'appareil" });
  await expect(sympGroup.getByRole('button', { name: /Écran \/ Tactile/i })).toBeVisible();
  await expect(sympGroup.getByRole('button', { name: /Surchauffe/i })).toHaveCount(0);
  await expect(sympGroup.getByRole('button', { name: /Charnière/i })).toHaveCount(0);
  await expect(sympGroup.getByRole('button', { name: /Clavier/i })).toHaveCount(0);

  await sympGroup.getByRole('button', { name: /Écran \/ Tactile/i }).click();
  await page.getByRole('button', { name: /^Continuer/i }).click();

  // Nouvel écran Précision rapide : Écran totalement noir + Chute ou liquide
  await page.getByRole('group', { name: 'Précisions du symptôme' }).getByRole('button', { name: 'Écran totalement noir' }).click();
  await page.getByRole('group', { name: "État rapide de l'appareil" }).getByRole('button', { name: 'Chute ou liquide' }).click();
  await page.getByRole('button', { name: /^Continuer/i }).click();

  // 2. Deuxième appareil dans la même fiche : PC Tour -> aucune carte Batterie ni Charnière
  await page.getByRole('button', { name: /Ajouter un autre appareil/i }).click();
  await page.getByRole('group', { name: "Catégorie d'appareil" }).getByRole('button', { name: 'Ordinateur Tour' }).click();
  await page.getByRole('group', { name: "Marque de l'appareil" }).getByRole('button', { name: 'Dell' }).click();
  await page.getByRole('group', { name: 'Gamme ou modèle' }).getByRole('button', { name: /OptiPlex/i }).click();
  await page.getByRole('group', { name: 'Domaine du problème' }).getByRole('button', { name: /Problème Matériel/i }).click();

  await expect(sympGroup.getByRole('button', { name: /Ne démarre pas \/ Alimentation/i })).toBeVisible();
  await expect(sympGroup.getByRole('button', { name: /Batterie/i })).toHaveCount(0);
  await expect(sympGroup.getByRole('button', { name: /Charnière/i })).toHaveCount(0);
  await sympGroup.getByRole('button', { name: /Ne démarre pas \/ Alimentation/i }).click();
  await page.getByRole('button', { name: /^Continuer/i }).click();
  await page.getByRole('button', { name: /^Continuer/i }).click();

  await page.getByRole('button', { name: /Inscrire le participant/i }).click();
  await page.locator('#rp-displayName').fill('Nadia Benali');
  await page.getByRole('button', { name: 'Suivant' }).click();
  await page.locator('#rp-phone').fill('514 555-8899');
  await page.getByRole('button', { name: 'Suivant' }).click();
  await page.locator('#rp-consentActivity').check();
  await page.getByRole('button', { name: /Valider et enregistrer 2 appareils/i }).click();
  await expect(page.getByText(/2 appareils enregistrés pour Nadia Benali/i)).toBeVisible();

  // 3. Passer en Réparateur sur mobile
  await page.addInitScript(SIMULATE_ANDROID);
  await page.reload();
  await page.getByRole('button', { name: /Animateur Réparateur/i }).click();
  await page.getByRole('button', { name: /Alexandre Tremblay/i }).click();

  // Prendre l'iPhone : vérifier badges de pré-triage, filtrage strict des pistes et saut automatique
  await page
    .getByTestId('appareil-en-attente')
    .filter({ hasText: 'iPhone' })
    .getByRole('button', { name: /Prendre cet appareil/i })
    .click();

  const fiche = page.getByRole('region', { name: "Fiche technique de l'appareil" });
  const badges = fiche.getByLabel('Indices de pré-triage');
  await expect(badges.getByText(/Chute \/ Liquide signalé/i)).toBeVisible();
  await expect(badges.getByText('Écran totalement noir')).toBeVisible();
  await expect(fiche.getByTestId('pastille-file-attente')).toContainText(/personne.*en file.*attente max/i);

  // Par défaut : Guides ouvert, puis passage optionnel sur Diagnostic pas à pas
  await expect(page.getByRole('tab', { name: 'Guides', exact: true })).toHaveAttribute('aria-selected', 'true');
  await page.getByRole('tab', { name: /Diagnostic pas à pas/i }).click();

  const diag = page.getByRole('region', { name: 'Diagnostic guidé interactif' });
  await expect(diag.getByTestId('piste-active-badge')).toContainText(/Écran \/ Tactile/i);

  // Unfold « Autre piste » pour vérifier le filtrage strict des pistes mobiles
  await diag.getByRole('button', { name: /Autre piste/i }).click();
  const pistes = diag.getByRole('group', { name: 'Pistes de panne' });
  await expect(pistes.getByRole('button', { name: /Écran \/ Tactile/i })).toBeVisible();
  await expect(pistes.getByRole('button', { name: /Chauffe \/ Ventilateur/i })).toHaveCount(0);
  await expect(pistes.getByRole('button', { name: /Clavier \/ Pavé/i })).toHaveCount(0);

  // Saut automatique : n'affiche pas "vitre fissurée", démarre sur vibre/sonne + bandeau pré-rempli
  await expect(diag.getByText(/Pré-rempli depuis l'accueil : Écran noir/i)).toBeVisible();
  await expect(diag.getByText(/vibre-t-il ou sonne-t-il/i)).toBeVisible();

  // Passer au diagnostic libre / Guides ramène proprement sur l'onglet Guides
  await diag.getByRole('button', { name: /Passer au diagnostic libre \/ Guides/i }).click();
  await expect(page.getByRole('tab', { name: 'Guides', exact: true })).toHaveAttribute('aria-selected', 'true');

  // Remettre en file puis vérifier le PC Tour : zéro piste Batterie ni Clavier/Charnière
  await page.getByTestId('btn-remettre-en-file').click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Remettre en file' }).click();

  await page
    .getByTestId('appareil-en-attente')
    .filter({ hasText: 'OptiPlex' })
    .getByRole('button', { name: /Prendre cet appareil/i })
    .click();

  await page.getByRole('tab', { name: /Diagnostic pas à pas/i }).click();
  await expect(diag.getByTestId('piste-active-badge')).toContainText(/Alimentation PC Tour/i);
  await diag.getByRole('button', { name: /Autre piste/i }).click();
  await expect(pistes.getByRole('button', { name: /Alimentation PC Tour/i })).toBeVisible();
  await expect(pistes.getByRole('button', { name: /Batterie \/ Charge/i })).toHaveCount(0);
  await expect(pistes.getByRole('button', { name: /Clavier \/ Pavé/i })).toHaveCount(0);
  await expect(diag.getByText(/interrupteur arrière du bloc d’alimentation/i)).toBeVisible();

  expect(errors).toEqual([]);
});

test('Portable : Clavier cible la piste Clavier/Charnière (jamais HDMI) & Installer Linux ouvre une checklist guidée', async ({
  page
}) => {
  test.setTimeout(60_000);
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(URL);

  await page.getByRole('radio', { name: /^Réparothon/ }).click();
  await page.locator('#eventName').fill('Réparothon Clavier & Linux');
  await page.getByPlaceholder('Ex. Montréal, QC').fill('Montréal');
  await page.getByRole('button', { name: "Créer l'activité" }).click();

  // Appareil 1 : Portable avec souci Clavier
  await page.getByRole('group', { name: "Catégorie d'appareil" }).getByRole('button', { name: 'Portable' }).click();
  await page.getByRole('group', { name: "Marque de l'appareil" }).getByRole('button', { name: 'HP' }).click();
  await page.getByRole('group', { name: 'Gamme ou modèle' }).getByRole('button', { name: 'ProBook' }).click();
  await page.getByRole('group', { name: 'Domaine du problème' }).getByRole('button', { name: /Problème Matériel/i }).click();
  await page.getByRole('group', { name: "Symptômes de l'appareil" }).getByRole('button', { name: /Clavier \/ Pavé tactile/i }).click();
  await page.getByRole('button', { name: /^Continuer/i }).click();
  await page.getByRole('group', { name: 'Précisions du symptôme' }).getByRole('button', { name: 'Certaines touches ne répondent plus' }).click();
  await page.getByRole('button', { name: /^Continuer/i }).click();

  // Appareil 2 : Portable pour Installer Linux avec sauvegarde faite
  await page.getByRole('button', { name: /Ajouter un autre appareil/i }).click();
  await page.getByRole('group', { name: "Catégorie d'appareil" }).getByRole('button', { name: 'Portable' }).click();
  await page.getByRole('group', { name: "Marque de l'appareil" }).getByRole('button', { name: 'Dell' }).click();
  await page.getByRole('group', { name: 'Gamme ou modèle' }).getByRole('button', { name: 'Latitude' }).click();
  await page.getByRole('group', { name: 'Domaine du problème' }).getByRole('button', { name: /Problème Logiciel/i }).click();
  await page.getByRole('group', { name: "Symptômes de l'appareil" }).getByRole('button', { name: /Installer Linux \/ Réinstaller l'OS/i }).click();
  await page.getByRole('button', { name: /^Continuer/i }).click();
  await page.getByRole('group', { name: 'Précisions du symptôme' }).getByRole('button', { name: 'Passer à Linux (remplacer Windows)' }).click();
  await page.getByRole('group', { name: "État rapide de l'appareil" }).getByRole('button', { name: 'Sauvegarde faite' }).click();
  await page.getByRole('button', { name: /^Continuer/i }).click();

  await page.getByRole('button', { name: /Inscrire le participant/i }).click();
  await page.locator('#rp-displayName').fill('Luc Moreau');
  await page.getByRole('button', { name: 'Suivant' }).click();
  await page.locator('#rp-phone').fill('514 555-7744');
  await page.getByRole('button', { name: 'Suivant' }).click();
  await page.locator('#rp-consentActivity').check();
  await page.getByRole('button', { name: /Valider et enregistrer 2 appareils/i }).click();
  await expect(page.getByText(/2 appareils enregistrés pour Luc Moreau/i)).toBeVisible();

  await page.addInitScript(SIMULATE_ANDROID);
  await page.reload();
  await page.getByRole('button', { name: /Animateur Réparateur/i }).click();
  await page.getByRole('button', { name: /Alexandre Tremblay/i }).click();

  // Prendre le HP ProBook (Clavier) -> piste conseillée doit être Clavier / Pavé / Charnière et poser question clavier USB
  await page
    .getByTestId('appareil-en-attente')
    .filter({ hasText: 'ProBook' })
    .getByRole('button', { name: /Prendre cet appareil/i })
    .click();

  await page.getByRole('tab', { name: /Diagnostic pas à pas/i }).click();
  const diag = page.getByRole('region', { name: 'Diagnostic guidé interactif' });
  await expect(diag.getByTestId('piste-active-badge')).toContainText(/Clavier \/ Pavé \/ Charnière/i);
  await expect(diag.getByTestId('piste-active-badge')).toContainText('Conseillé');
  await expect(diag.getByText(/clavier ou une souris USB externe/i)).toBeVisible();

  // Remettre en file et prendre le Latitude (Installer Linux) -> checklist cochable + badge Sauvegarde faite
  await page.getByTestId('btn-remettre-en-file').click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Remettre en file' }).click();

  await page
    .getByTestId('appareil-en-attente')
    .filter({ hasText: 'Latitude' })
    .getByRole('button', { name: /Prendre cet appareil/i })
    .click();

  await expect(
    page.getByRole('region', { name: "Fiche technique de l'appareil" }).getByLabel('Indices de pré-triage').getByText('Sauvegarde faite')
  ).toBeVisible();
  await page.getByRole('tab', { name: /Diagnostic pas à pas/i }).click();
  await expect(diag.getByText(/Étapes guidées · Installer Linux/i)).toBeVisible();
  const step1 = diag.getByRole('button', { name: /1\. Confirmer la sauvegarde/i });
  await expect(step1).toHaveAttribute('aria-pressed', 'false');
  await step1.click();
  await expect(step1).toHaveAttribute('aria-pressed', 'true');
  await expect(diag.getByText('1/5 faites')).toBeVisible();

  expect(errors).toEqual([]);
});
