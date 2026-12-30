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

  // Modifier les infos & état dans Réglages (1 sous-écran à la fois sur mobile, zéro modale)
  await allerSurReglages(page, /Infos & Logos/i);
  await expect(page.locator('dialog[open]')).toHaveCount(0);
  await page.locator('#settings-event-name').fill('Réparothon Laval Modifié');
  await page.getByRole('button', { name: 'Enregistrer les modifications' }).click();
  await expect(page.getByText('Informations de l’événement enregistrées.')).toBeVisible();

  // Onglet Public sur cellulaire : barre de pilotage + aperçu réduit responsive + Plein écran -> Mode Régie (sans modale)
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole('tab', { name: 'Public' }).click();
  await expect(page.locator('dialog[open]')).toHaveCount(0);
  await expect(page.getByTestId('admin-public-preview-frame')).toBeVisible();
  await page.getByTestId('btn-admin-public-fullscreen').click();
  await expect(page.getByRole('button', { name: /console d'administration/i })).toBeVisible();
  await page.getByRole('button', { name: /console d'administration/i }).click();
  await expect(page.getByTestId('admin-public-preview-frame')).toBeVisible();

  // Réglages complets débloqués inline sur APK/cellulaire (Guides hors-ligne, QR APK, Restarters)
  await page.getByRole('tab', { name: 'Réglages' }).click();
  await page.getByTestId('settings-nav-ressources').click();
  await expect(page.locator('dialog[open]')).toHaveCount(0);
  await expect(page.getByRole('tab', { name: 'Nouvelle fiche' })).toBeVisible();

  await page.getByRole('button', { name: /^Réglages$/ }).click();
  await page.getByTestId('settings-nav-reseau').click();
  await page.getByRole('tab', { name: /App Mobile/i }).click();
  await expect(page.locator('dialog[open]')).toHaveCount(0);
  await expect(page.getByTestId('apk-qr-url')).toBeVisible();

  await page.getByRole('button', { name: /^Réglages$/ }).click();
  await page.getByTestId('settings-nav-donnees').click();
  await page.getByTestId('tab-data-restarters').click();
  await expect(page.locator('dialog[open]')).toHaveCount(0);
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

test('Zéro modale Admin (v1.15.0) : 5 pôles inline, Wifi, création, import, impact, Restarters, guides, MAJ, éditeurs et ConfirmDialog préservé', async ({
  page
}) => {
  test.setTimeout(60_000);
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));

  await page.setViewportSize({ width: 1366, height: 800 });
  await page.goto(URL);

  // 1. Navigation entre les 5 pôles de la Tour de contrôle : 100 % inline, zéro <dialog>
  for (const hub of ['donnees', 'reseau', 'ressources', 'systeme', 'evenements'] as const) {
    await page.getByTestId(`tower-nav-${hub}`).click();
    await expect(page.getByTestId(`tower-nav-${hub}`)).toHaveAttribute('aria-current', 'page');
    await expect(page.locator('dialog[open]')).toHaveCount(0);
  }

  // 2. Clic sur l'icône Wifi (Tour de contrôle) -> navigue inline vers Réseau & Tablettes sans <dialog>
  await page.getByRole('button', { name: /Synchronisation réseau/i }).click();
  await expect(page.getByTestId('tower-nav-reseau')).toHaveAttribute('aria-current', 'page');
  await expect(page.getByRole('tab', { name: 'Session LAN' })).toBeVisible();
  await expect(page.locator('dialog[open]')).toHaveCount(0);

  // 3. Création d'événement (+ Nouvel événement) inline sans <dialog>
  await page.getByRole('button', { name: /Nouvel événement/i }).click();
  await expect(page.locator('dialog[open]')).toHaveCount(0);
  await expect(page.getByRole('radiogroup', { name: /Choisir le type d'activité/i })).toBeVisible();
  await page.getByRole('radio', { name: /Kiosque-concours/ }).click();
  await expect(page.locator('dialog[open]')).toHaveCount(0);
  await page.locator('#eventName').fill('Concours Zéro Modale');
  await page.getByPlaceholder('Ex. Montréal, QC').fill('Montréal');
  await page.getByRole('button', { name: "Créer l'activité" }).click();
  await expect(page.getByRole('tab', { name: 'Direct' })).toBeVisible();
  await expect(page.locator('dialog[open]')).toHaveCount(0);

  // 4. Dans l'événement : icône Wifi navigue inline vers Réglages -> Réseau & Tablettes sans <dialog>
  await page.getByRole('button', { name: /Synchronisation réseau/i }).click();
  await expect(page.getByTestId('settings-nav-reseau')).toHaveAttribute('aria-current', 'page');
  await expect(page.getByRole('tab', { name: 'Session LAN' })).toBeVisible();
  await expect(page.locator('dialog[open]')).toHaveCount(0);

  // 5. Sélecteur d'événement (EventIconSwitcher) : popover léger sans <dialog>
  await page.getByRole('button', { name: /Changer d'événement/i }).click();
  await expect(page.getByRole('region', { name: "Sélecteur d'événement" })).toBeVisible();
  await expect(page.locator('dialog[open]')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('region', { name: "Sélecteur d'événement" })).toHaveCount(0);

  // 6. Édition inline des Prix et d'une Capsule dans Écran public (settings-nav-options), zéro <dialog>
  await page.getByTestId('settings-nav-options').click();
  await page.getByRole('button', { name: 'Modifier Prix du concours' }).click();
  await expect(page.locator('#prize-best-title')).toBeVisible();
  await expect(page.locator('dialog[open]')).toHaveCount(0);
  await page.getByRole('button', { name: 'Retour', exact: true }).click();

  await page.getByRole('button', { name: /Modifier Capsule/i }).first().click();
  await expect(page.locator('#capsule-title')).toBeVisible();
  await expect(page.locator('dialog[open]')).toHaveCount(0);
  await page.getByRole('button', { name: 'Annuler', exact: true }).click();

  // 7. Données & Impact : Aperçu d'importation inline + Rapport d'impact inline, zéro <dialog>
  await page.getByTestId('settings-nav-donnees').click();
  await page.locator('#activeEventImport').setInputFiles({
    name: 'backup-test.json',
    mimeType: 'application/json',
    buffer: Buffer.from(
      JSON.stringify({
        exportVersion: '1.0',
        event: {
          id: 'evt-import-zero-modal',
          name: 'Réparothon Import Inline',
          type: 'reparothon',
          date: '2026-12-25',
          location: 'Montréal',
          createdAt: Date.now()
        },
        tickets: [],
        technicians: [],
        participants: [],
        attendees: []
      })
    )
  });
  await expect(page.getByTestId('import-format-badge')).toBeVisible();
  await expect(page.locator('dialog[open]')).toHaveCount(0);
  await page.getByTestId('btn-confirm-unified-import').click();

  // Après import mono-événement, le Réparothon est ouvert -> tester Impact, Restarters, Ressources et Système inline
  await page.getByRole('tab', { name: 'Réglages' }).click();
  await page.getByTestId('settings-nav-donnees').click();
  await page.getByTestId('tab-data-impact').click();
  await expect(page.getByRole('heading', { name: /Centre de Rapport d'Impact/i })).toBeVisible();
  await expect(page.locator('dialog[open]')).toHaveCount(0);

  await page.getByTestId('tab-data-restarters').click();
  await page.getByTestId('btn-open-restarters-publish').click();
  await expect(page.getByRole('heading', { name: /Publier sur Restarters\.net/i })).toBeVisible();
  await expect(page.locator('dialog[open]')).toHaveCount(0);

  // 8. Ressources (Guides hors-ligne & Fiche bénévole) inline, zéro <dialog>
  await page.getByTestId('settings-nav-ressources').click();
  await expect(page.getByRole('tab', { name: 'Nouvelle fiche' })).toBeVisible();
  await expect(page.locator('dialog[open]')).toHaveCount(0);
  await page.getByRole('tab', { name: 'Fiche bénévole' }).click();
  await expect(page.locator('#vol-inline-displayName')).toBeVisible();
  await expect(page.locator('dialog[open]')).toHaveCount(0);

  // 9. Système (Apparence & Mises à jour) inline, zéro <dialog>
  await page.getByTestId('settings-nav-systeme').click();
  await expect(page.getByRole('button', { name: 'Rechercher une mise à jour' })).toBeVisible();
  await expect(page.locator('dialog[open]')).toHaveCount(0);

  // 10. ConfirmDialog reste bien actif pour les suppressions destructives
  await page.getByTestId('settings-nav-cloture').click();
  await page.getByRole('button', { name: 'Supprimer définitivement' }).click();
  const confirmModal = page.getByRole('alertdialog');
  await expect(confirmModal).toBeVisible();
  await expect(page.locator('dialog[open]')).toHaveCount(1);
  await confirmModal.getByRole('button', { name: 'Annuler' }).click();
  await expect(page.locator('dialog[open]')).toHaveCount(0);

  expect(errors).toEqual([]);
});
