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

test('Admin Écran public : 1 seule fenêtre Projecteur et miroir léger sans double vidéo', async ({ page, context }) => {
  test.setTimeout(45_000);
  const erreurs: string[] = [];
  page.on('pageerror', (e) => erreurs.push(e.message));

  const PREVIEW_URL = 'http://localhost:4173/';
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(PREVIEW_URL);
  await creerEvenement(page, /Kiosque-concours/, 'Écran public Sync');

  await page.getByRole('tab', { name: 'Public' }).click();
  await expect(page.getByTestId('admin-public-preview-frame')).toBeVisible();

  // 1er clic sur Projecteur : ouvre la fenêtre maître (?vue=public)
  const [popup] = await Promise.all([
    page.waitForEvent('popup'),
    page.getByRole('button', { name: /Projecteur/i }).click()
  ]);
  await popup.waitForLoadState('domcontentloaded');
  await expect(popup.getByText('Tableau des Champions')).toBeVisible({ timeout: 15_000 });

  // 2e clic sur Projecteur : réutilise la fenêtre existante (pas de 2e fenêtre ouverte)
  await page.getByRole('button', { name: /Projecteur/i }).click();
  await page.waitForTimeout(300);
  expect(context.pages().length).toBe(2);

  // Vérifier que l'aperçu Admin suit l'état diffusé par le maître (capsule puis miroir vidéo sans <video>)
  await popup.evaluate(async () => {
    const idbReq = indexedDB.open('insertech_events_db');
    const eventId = await new Promise<string>((resolve) => {
      idbReq.onsuccess = () => {
        const db = idbReq.result;
        const tx = db.transaction('events', 'readonly');
        const req = tx.objectStore('events').getAll();
        req.onsuccess = () => {
          const ev = (req.result || []).find((e: any) => e.name === 'Écran public Sync') || req.result?.[0];
          db.close();
          resolve(ev.id);
        };
      };
    });
    const bc = new BroadcastChannel('insertech_public_showcase_sync');
    bc.postMessage({
      type: 'SHOWCASE_STATE',
      relayToLan: false,
      state: {
        eventId,
        masterId: 'test-projector-master',
        masterRole: 'projector',
        activeSlideId: 'capsule_insertion',
        slideIndex: 2,
        slideCount: 5,
        updatedAt: Date.now()
      }
    });
    (window as any).__testShowcaseChannel = bc;
    (window as any).__testShowcaseEventId = eventId;
  });

  const previewFrame = page.getByTestId('admin-public-preview-frame');
  await expect(previewFrame.locator('[data-active-slide="capsule_insertion"]')).toBeVisible();

  // Simuler une diapositive vidéo active côté maître -> l'aperçu affiche le miroir léger avec 0 balise <video>
  await popup.evaluate(() => {
    const bc: BroadcastChannel = (window as any).__testShowcaseChannel;
    const eventId: string = (window as any).__testShowcaseEventId;
    bc.postMessage({
      type: 'SHOWCASE_STATE',
      relayToLan: false,
      state: {
        eventId,
        masterId: 'test-projector-master',
        masterRole: 'projector',
        activeSlideId: 'video-1',
        slideIndex: 1,
        slideCount: 5,
        updatedAt: Date.now(),
        video: {
          slotId: 'video-1',
          fileName: 'marche-noel-4k.mp4',
          currentTime: 14,
          duration: 60,
          isPlaying: true
        }
      }
    });
    bc.close();
  });

  const videoMirror = previewFrame.getByTestId('public-video-mirror');
  await expect(videoMirror).toBeVisible();
  await expect(videoMirror.getByText("Lecture en cours sur l'Écran Public")).toBeVisible();
  await expect(videoMirror.getByText('marche-noel-4k.mp4')).toBeVisible();
  await expect(videoMirror.getByText('0:14 / 1:00')).toBeVisible();
  await expect(previewFrame.locator('video')).toHaveCount(0);

  await popup.close();
  expect(erreurs).toEqual([]);
});
