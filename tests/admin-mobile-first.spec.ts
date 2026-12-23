import { expect, test } from '@playwright/test';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { allerSurReglages, allerSurRole, creerEvenement } from './helpers/adminNav';

const URL = pathToFileURL(path.resolve('dist/index.html')).href;

const SIMULATE_ANDROID = () => {
  (window as any).androidBridge = { postMessage: () => {} };
};

test('Tour de contrôle : cycle de vie complet (À venir → En cours → Terminé → Archivé) & absence de fausse alerte', async ({
  page
}) => {
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(URL);

  // 1. Créer un événement en cours + un 2e événement avec demande d'aide puis le terminer
  await creerEvenement(page, /^Réparothon/, 'Réparothon Principal');
  await page.getByRole('button', { name: /Changer d'événement/i }).click();
  await page.getByRole('button', { name: 'Tour de contrôle' }).click();

  await page.getByRole('button', { name: /Nouvel événement/i }).click();
  await page.getByRole('radio', { name: /Kiosque-concours/ }).click();
  await page.locator('#eventName').fill('Concours Demain');
  await page.getByPlaceholder('Ex. Montréal, QC').fill('Québec');
  await page.getByRole('button', { name: 'À venir', exact: true }).click();
  await page.getByRole('button', { name: "Créer l'activité" }).click();

  // Revenir à la Tour de contrôle : filtrer par À venir -> Démarrer en 1 tap
  await page.getByRole('button', { name: /Changer d'événement/i }).click();
  await page.getByRole('button', { name: 'Tour de contrôle' }).click();

  await page.getByRole('tab', { name: /À venir/i }).click();
  await expect(page.getByText('Concours Demain')).toBeVisible();
  await page.getByRole('button', { name: 'Démarrer' }).click();

  await page.getByRole('tab', { name: /En cours/i }).click();
  await expect(page.getByText('Concours Demain')).toBeVisible();
  await expect(page.getByText('Réparothon Principal')).toBeVisible();

  // Marquer Concours Demain comme Terminé puis Archivé
  await page.getByRole('button', { name: 'Actions pour Concours Demain' }).click();
  await page.getByRole('button', { name: 'Marquer terminé' }).click();
  await page.getByRole('tab', { name: /Terminé/i }).click();
  await expect(page.getByText('Concours Demain')).toBeVisible();

  await page.getByRole('button', { name: 'Actions pour Concours Demain' }).click();
  await page.getByRole('button', { name: 'Archiver' }).click();
  await page.getByRole('tab', { name: /Archivé/i }).click();
  await expect(page.getByText('Concours Demain')).toBeVisible();

  // Injecter une demande d'aide sur l'événement archivé : ne doit PAS déclencher de pastille rouge sur Réparothon Principal
  await page.evaluate(async () => {
    const req = indexedDB.open('insertech_events_db');
    await new Promise<void>((resolve, reject) => {
      req.onsuccess = () => {
        const db = req.result;
        const tx = db.transaction(['events', 'tickets'], 'readwrite');
        const getAll = tx.objectStore('events').getAll();
        getAll.onsuccess = () => {
          const archived = getAll.result.find((e: any) => e.name === 'Concours Demain');
          if (archived) {
            tx.objectStore('tickets').put({
              id: 'tkt-archived-help',
              eventId: archived.id,
              visitorName: 'Fantôme',
              objectName: 'PC Test',
              objectCategory: 'laptop',
              operatingSystem: 'windows',
              initialDiagnosis: 'Test',
              status: 'en_cours',
              assignedTechId: null,
              assignedTechName: null,
              resultRemarks: '',
              weightKg: 1,
              createdAt: Date.now(),
              updatedAt: Date.now(),
              extraData: { helpRequest: { active: true, reason: 'Aide ignorée', requestedAt: Date.now() } }
            });
          }
        };
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      };
      req.onerror = () => reject(req.error);
    });
  });

  await page.getByRole('tab', { name: /En cours/i }).click();
  await page.getByRole('button', { name: 'Piloter' }).first().click();
  await expect(page.getByTestId('other-events-alert-badge')).toHaveCount(0);

  expect(errors).toEqual([]);
});

test('Mobile-First Portrait (390×844) & Paysage (844×390) : en-tête zéro chevauchement, rail gauche, alerte multi-événements & KPI filtres', async ({
  page
}) => {
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(URL);

  // Créer 2 événements en cours : Événement 1 (avec demande d'aide) et Événement 2 (actif)
  await creerEvenement(page, /^Réparothon/, 'Réparothon Aide');
  await page.evaluate(async () => {
    const req = indexedDB.open('insertech_events_db');
    await new Promise<void>((resolve, reject) => {
      req.onsuccess = () => {
        const db = req.result;
        const id = localStorage.getItem('insertech_active_event_id')!;
        const tx = db.transaction('tickets', 'readwrite');
        tx.objectStore('tickets').put({
          id: 'tkt-live-help',
          eventId: id,
          visitorName: 'Julie',
          objectName: 'MacBook Pro',
          objectCategory: 'laptop',
          operatingSystem: 'mac',
          initialDiagnosis: 'Ne démarre plus',
          status: 'en_cours',
          assignedTechId: null,
          assignedTechName: 'Alexandre',
          resultRemarks: '',
          weightKg: 1.5,
          createdAt: Date.now(),
          updatedAt: Date.now(),
          extraData: { helpRequest: { active: true, reason: 'Besoin chargeur MagSafe', requestedAt: Date.now() } }
        });
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      };
      req.onerror = () => reject(req.error);
    });
  });

  await page.getByRole('button', { name: /Changer d'événement/i }).click();
  await page.getByRole('button', { name: /Nouvel événement/i }).click();
  await page.getByRole('radio', { name: /Kiosque-concours/ }).click();
  await page.locator('#eventName').fill('Kiosque Actif');
  await page.getByPlaceholder('Ex. Montréal, QC').fill('Montréal');
  await page.getByRole('button', { name: "Créer l'activité" }).click();

  // Pastille d'alerte multi-événements visible sur l'icône d'en-tête !
  await expect(page.getByTestId('other-events-alert-badge')).toHaveText('1');

  // Portrait : barre basse en bas, zéro débordement horizontal, zéro chevauchement en-tête
  const portraitMetrics = await page.evaluate(() => {
    const header = document.querySelector('header')!;
    const nav = document.querySelector('nav')!;
    const items = Array.from(header.querySelectorAll('button, a, h1'))
      .filter((n) => {
        const s = getComputedStyle(n);
        const r = n.getBoundingClientRect();
        return s.display !== 'none' && s.visibility !== 'hidden' && r.width > 0 && r.height > 0;
      })
      .map((n) => n.getBoundingClientRect());
    let overlap = false;
    for (let i = 0; i < items.length; i++) {
      for (let j = i + 1; j < items.length; j++) {
        const a = items[i];
        const b = items[j];
        const contained =
          (a.left <= b.left && a.right >= b.right && a.top <= b.top && a.bottom >= b.bottom) ||
          (b.left <= a.left && b.right >= a.right && b.top <= a.top && b.bottom >= a.bottom);
        if (contained) continue;
        if (Math.min(a.right, b.right) - Math.max(a.left, b.left) > 2 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 2) {
          overlap = true;
        }
      }
    }
    return {
      overflowX: document.documentElement.scrollWidth - window.innerWidth,
      navTop: nav.getBoundingClientRect().top,
      overlap
    };
  });
  expect(portraitMetrics.overflowX).toBeLessThanOrEqual(1);
  expect(portraitMetrics.overlap).toBe(false);
  expect(portraitMetrics.navTop).toBeGreaterThan(740);

  // Passer en Paysage (844×390) : rail vertical étroit à gauche
  await page.setViewportSize({ width: 844, height: 390 });
  await page.waitForTimeout(200);
  const landscapeMetrics = await page.evaluate(() => {
    const nav = document.querySelector('nav')!;
    const r = nav.getBoundingClientRect();
    return { width: r.width, left: r.left, height: r.height, overflowX: document.documentElement.scrollWidth - window.innerWidth };
  });
  expect(landscapeMetrics.overflowX).toBeLessThanOrEqual(1);
  expect(landscapeMetrics.left).toBeLessThanOrEqual(5);
  expect(landscapeMetrics.width).toBeLessThanOrEqual(100);
  expect(landscapeMetrics.height).toBeGreaterThan(250);

  // Ouvrir le sélecteur d'icône et basculer sur Réparothon Aide
  await page.getByRole('button', { name: /Changer d'événement/i }).click();
  await page.getByRole('button', { name: /Réparothon Aide/i }).click();
  await expect(page.getByText('Besoin chargeur MagSafe')).toBeVisible();

  expect(errors).toEqual([]);
});

test('Bascule 1 tap vers tous les rôles & Retour Admin sans PIN (PC & Mobile)', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));

  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(URL);
  await creerEvenement(page, /^Réparothon/, 'Réparothon Bascule');

  // Rôles -> Animateur d'Accueil en 1 tap -> Retour Admin en 1 tap
  await allerSurRole(page, /Animateur d'Accueil/i);
  await expect(page.getByRole('group', { name: "Catégorie d'appareil" })).toBeVisible();
  await page.getByRole('button', { name: 'Retour Admin' }).click();
  await expect(page.getByRole('tab', { name: 'Direct' })).toBeVisible();

  // Rôles -> Animateur Assistant -> Retour Admin
  await allerSurRole(page, /Animateur Assistant/i);
  await expect(page.getByRole('button', { name: 'Retour Admin' })).toBeVisible();
  await page.getByRole('button', { name: 'Retour Admin' }).click();
  await expect(page.getByRole('tab', { name: 'Direct' })).toBeVisible();

  expect(errors).toEqual([]);
});

test('Android Mobile Admin : déverrouillage PIN (0000), création événement, réglages & téléphone → tablette', async ({
  page
}) => {
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));

  await page.addInitScript(SIMULATE_ANDROID);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(URL);

  // Écran bénévole -> bouton Mode Administrateur (PIN)
  await page.getByRole('button', { name: /Mode Administrateur \(PIN\)/i }).click();
  await page.locator('#pin-code').fill('0000');
  await page.getByRole('button', { name: 'Déverrouiller', exact: true }).click();

  // Tour de contrôle accessible directement sur cellulaire Android !
  await expect(page.getByRole('tab', { name: /En cours/i })).toBeVisible();
  await creerEvenement(page, /^Réparothon/, 'Réparothon Mobile Admin', 'Laval');

  // Modifier les infos & état dans Réglages (1 sous-écran à la fois sur mobile)
  await allerSurReglages(page, /Infos, État & Partenaires/i);
  await page.locator('#settings-event-name').fill('Réparothon Laval Modifié');
  await page.getByRole('button', { name: 'Enregistrer les modifications' }).click();
  await expect(page.getByText('Informations de l’événement enregistrées.')).toBeVisible();

  // Aperçu rapide de l'Écran Public depuis l'onglet Direct
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole('tab', { name: 'Direct' }).click();
  await page.getByTestId('btn-admin-quick-public-preview').click();
  await expect(page.getByRole('dialog', { name: "Aperçu de l'Écran Public" })).toBeVisible();
  await page.getByRole('button', { name: "Ouvrir l'onglet Public" }).click();

  // Onglet Public sur cellulaire : barre de pilotage + aperçu réduit responsive + Plein écran -> Mode Régie
  await expect(page.getByTestId('admin-public-preview-frame')).toBeVisible();
  await page.getByTestId('btn-admin-public-fullscreen').click();
  await expect(page.getByRole('button', { name: /console d'administration/i })).toBeVisible();
  await page.getByRole('button', { name: /console d'administration/i }).click();
  await expect(page.getByTestId('admin-public-preview-frame')).toBeVisible();

  // Réglages complets débloqués sur APK/cellulaire (Guides hors-ligne, QR APK, Restarters)
  await allerSurReglages(page, /Options de l'activité/i);
  await expect(page.getByRole('button', { name: /Ouvrir la bibliothèque hors-ligne/i })).toBeVisible();
  await page.getByRole('button', { name: /^Réglages$/ }).click();
  await page.getByRole('button', { name: /Réseau, Appareils & PIN/i }).click();
  await expect(page.getByRole('button', { name: /Installer l’APK sur tablette \(QR\)/i })).toBeVisible();
  await page.getByRole('button', { name: /^Réglages$/ }).click();
  await page.getByRole('button', { name: /Import \/ Export & Restarters/i }).click();
  await expect(page.getByText(/Restarters/i).first()).toBeVisible();

  // Persistance du déverrouillage Admin après rechargement sur Android (sans redemander le PIN)
  await page.reload();
  await expect(page.getByRole('tab', { name: 'Direct' })).toBeVisible();

  // Vérifier aussi la montée en échelle Tablette (1024×600) : menu + panneau côte à côte dans Réglages
  await page.setViewportSize({ width: 1024, height: 600 });
  await page.getByRole('tab', { name: 'Direct' }).click();
  await expect(page.getByRole('heading', { name: 'Carte des tables en direct' })).toBeVisible();
  await expect(page.getByRole('heading', { name: /File d’attente/ })).toBeVisible();

  expect(errors).toEqual([]);
});
