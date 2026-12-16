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

test('Réglages Écran public : modifier les prix du concours persiste après enregistrement et rechargement', async ({
  page
}) => {
  test.setTimeout(45_000);
  const erreurs: string[] = [];
  page.on('pageerror', (e) => erreurs.push(e.message));

  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('http://localhost:4173/');
  await creerEvenement(page, /Kiosque-concours/, 'Prix Persistance CI');

  await page.getByRole('tab', { name: 'Réglages' }).click();
  await page.getByRole('button', { name: /Configuration de l'écran public/i }).click();
  await page.getByRole('button', { name: 'Modifier Prix du concours' }).click();

  const dialog = page.getByRole('dialog', { name: 'Prix du concours' });
  await expect(dialog).toBeVisible();
  await dialog.locator('#prize-best-title').fill('Clé USB Pro 256 Go');
  await dialog.locator('#prize-best-value').fill('120$');
  await dialog.locator('#prize-raffle-title').fill('Portable ThinkPad T14');
  await dialog.locator('#prize-raffle-short').fill('ThinkPad T14');
  await dialog.getByRole('button', { name: 'Enregistrer' }).click();

  await expect(page.getByText('Prix mis à jour.')).toBeVisible();
  await expect(dialog).toHaveCount(0);

  // Rouvrir immédiatement la modale -> les nouvelles valeurs doivent être conservées
  await page.getByRole('button', { name: 'Modifier Prix du concours' }).click();
  await expect(dialog.locator('#prize-best-title')).toHaveValue('Clé USB Pro 256 Go');
  await expect(dialog.locator('#prize-best-value')).toHaveValue('120$');
  await expect(dialog.locator('#prize-raffle-title')).toHaveValue('Portable ThinkPad T14');
  await dialog.getByRole('button', { name: 'Annuler' }).click();

  // Recharger la page et vérifier l'Écran Public + réouverture de la modale
  await page.reload();
  await page.getByRole('tab', { name: 'Public' }).click();
  const preview = page.getByTestId('admin-public-preview-frame');
  await expect(preview.getByText('Clé USB Pro 256 Go')).toBeVisible();
  await expect(preview.getByText('Portable ThinkPad T14')).toBeVisible();

  await page.getByRole('tab', { name: 'Réglages' }).click();
  await page.getByRole('button', { name: /Configuration de l'écran public/i }).click();
  await page.getByRole('button', { name: 'Modifier Prix du concours' }).click();
  await expect(dialog.locator('#prize-best-title')).toHaveValue('Clé USB Pro 256 Go');
  await expect(dialog.locator('#prize-raffle-short')).toHaveValue('ThinkPad T14');

  expect(erreurs).toEqual([]);
});

test('Écran public vidéo : lecture avec son par défaut, aperçu muet, bascule Admin et repli autoplay', async ({
  page
}) => {
  test.setTimeout(45_000);
  const erreurs: string[] = [];
  page.on('pageerror', (e) => erreurs.push(e.message));

  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('http://localhost:4173/');
  await creerEvenement(page, /Kiosque-concours/, 'Écran public Son CI');

  // Injecter une vidéo locale de test et n'afficher que cette diapositive pour vérifier l'état audio du <video>
  await page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const req = indexedDB.open('insertech_events_db');
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    const tx = db.transaction(['publicMedia', 'events'], 'readwrite');
    tx.objectStore('publicMedia').put({
      id: 'video-1',
      title: 'Clip Noël Test',
      fileName: 'clip-noel.mp4',
      mimeType: 'video/mp4',
      size: 16,
      blob: new Blob([new Uint8Array(16)], { type: 'video/mp4' }),
      updatedAt: Date.now()
    });
    const eventsStore = tx.objectStore('events');
    const allEvents = await new Promise<any[]>((resolve) => {
      const req = eventsStore.getAll();
      req.onsuccess = () => resolve(req.result || []);
    });
    const ev = allEvents.find((e) => e.name === 'Écran public Son CI') || allEvents[0];
    if (ev) {
      eventsStore.put({
        ...ev,
        extraData: {
          ...(ev.extraData || {}),
          publicMediaConfig: {
            enabled: true,
            slideDurationSec: 12,
            slideOrder: ['video-1'],
            showPrizes: false,
            videoMuted: false,
            capsules: {
              capsule_economie_sociale: { enabled: false },
              capsule_economie_circulaire: { enabled: false },
              capsule_insertion: { enabled: false },
              capsule_techno_engage: { enabled: false }
            }
          }
        }
      });
    }
    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  });

  await page.reload();
  await page.getByRole('tab', { name: 'Public' }).click();

  // 1. Dans l'aperçu Admin (isPreview), la vidéo reste muette pour éviter tout double son
  const previewVideo = page.getByTestId('admin-public-preview-frame').locator('video');
  await expect(previewVideo).toBeVisible();
  await expect.poll(async () => previewVideo.evaluate((el: HTMLVideoElement) => el.muted)).toBe(true);

  const soundToggle = page.getByTestId('btn-admin-public-video-sound');
  await expect(soundToggle).toBeVisible();
  await expect(soundToggle).toHaveText(/Son activé/);

  // 2. Sur le vrai Écran Public plein écran, la vidéo démarre avec le son (muted === false) et 0 bouton dans <main>
  await page.getByTestId('btn-admin-public-fullscreen').click();
  const publicVideo = page.locator('main video');
  await expect(publicVideo).toBeVisible();
  await expect
    .poll(async () => publicVideo.evaluate((el: HTMLVideoElement) => ({ muted: el.muted, volume: el.volume })))
    .toEqual({ muted: false, volume: 1 });
  await expect(page.locator('main').locator('button, input, select, textarea, [contenteditable="true"]')).toHaveCount(0);

  // 3. L'administrateur peut couper le son depuis la régie, puis le réactiver
  await page.mouse.move(640, 400);
  await page.getByRole('button', { name: /console d'administration/i }).click();
  await soundToggle.click();
  await expect(soundToggle).toHaveText(/Son coupé/);

  await page.getByTestId('btn-admin-public-fullscreen').click();
  await expect(publicVideo).toBeVisible();
  await expect.poll(async () => publicVideo.evaluate((el: HTMLVideoElement) => el.muted)).toBe(true);

  await page.mouse.move(640, 400);
  await page.getByRole('button', { name: /console d'administration/i }).click();
  await soundToggle.click();
  await expect(soundToggle).toHaveText(/Son activé/);

  // 4. Simulation NotAllowedError dans la fenêtre Projecteur : repli muet sans blocage puis déverrouillage au clic
  const projectorPage = await page.context().newPage();
  projectorPage.on('pageerror', (e) => erreurs.push(e.message));
  await projectorPage.addInitScript(() => {
    let blockedOnce = false;
    HTMLMediaElement.prototype.play = function () {
      if (!this.muted && !blockedOnce) {
        blockedOnce = true;
        return Promise.reject(new DOMException('Autoplay avec son bloqué', 'NotAllowedError'));
      }
      return Promise.resolve();
    };
  });
  await projectorPage.setViewportSize({ width: 1280, height: 720 });
  await projectorPage.goto('http://localhost:4173/?vue=public&publicSlide=video-1');

  const projectorVideo = projectorPage.locator('main video');
  await expect(projectorVideo).toBeVisible({ timeout: 15_000 });
  await projectorVideo.evaluate((el: HTMLVideoElement) => {
    el.dispatchEvent(new Event('loadedmetadata'));
  });

  await expect(projectorPage.getByTestId('public-video-audio-unlock-hint')).toBeVisible();
  await expect.poll(async () => projectorVideo.evaluate((el: HTMLVideoElement) => el.muted)).toBe(true);
  await expect(
    projectorPage.locator('main').locator('button, input, select, textarea, [contenteditable="true"]')
  ).toHaveCount(0);

  await projectorPage.mouse.click(40, 40);
  await expect(projectorPage.getByTestId('public-video-audio-unlock-hint')).toHaveCount(0);
  await expect.poll(async () => projectorVideo.evaluate((el: HTMLVideoElement) => el.muted)).toBe(false);

  await projectorPage.close();
  expect(erreurs).toEqual([]);
});

test('Écran public vidéo : aucune couche backdrop-filter, aucun démontage au départ d’une course et reprise auto après gel', async ({
  page
}) => {
  test.setTimeout(45_000);
  const erreurs: string[] = [];
  page.on('pageerror', (e) => erreurs.push(e.message));

  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('http://localhost:4173/');
  await creerEvenement(page, /Kiosque-concours/, 'Écran public Fluidité CI');

  const eventId = await page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const req = indexedDB.open('insertech_events_db');
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    const tx = db.transaction(['publicMedia', 'events'], 'readwrite');
    tx.objectStore('publicMedia').put({
      id: 'video-1',
      title: 'Clip Fluidité 4K',
      fileName: 'fluidite-4k.mp4',
      mimeType: 'video/mp4',
      size: 16,
      blob: new Blob([new Uint8Array(16)], { type: 'video/mp4' }),
      updatedAt: Date.now()
    });
    const eventsStore = tx.objectStore('events');
    const allEvents = await new Promise<any[]>((resolve) => {
      const req = eventsStore.getAll();
      req.onsuccess = () => resolve(req.result || []);
    });
    const ev = allEvents.find((e) => e.name === 'Écran public Fluidité CI') || allEvents[0];
    if (ev) {
      eventsStore.put({
        ...ev,
        extraData: {
          ...(ev.extraData || {}),
          holidayMode: true,
          publicMediaConfig: {
            enabled: true,
            slideDurationSec: 12,
            slideOrder: ['video-1'],
            showPrizes: false,
            videoMuted: false,
            capsules: {
              capsule_economie_sociale: { enabled: false },
              capsule_economie_circulaire: { enabled: false },
              capsule_insertion: { enabled: false },
              capsule_techno_engage: { enabled: false }
            }
          }
        }
      });
    }
    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
    return ev?.id as string;
  });

  await page.reload();
  await page.getByRole('tab', { name: 'Public' }).click();
  await page.getByTestId('btn-admin-public-fullscreen').click();

  const videoFrame = page.getByTestId('public-video-frame');
  const publicVideo = page.locator('main video');
  await expect(videoFrame).toBeVisible();
  await expect(publicVideo).toBeVisible();

  // 1. Aucun backdrop-filter sur la carte vidéo même en Mode Temps des Fêtes
  const backdrop = await videoFrame.evaluate((el) => getComputedStyle(el).backdropFilter);
  expect(backdrop).toBe('none');

  // 2. Enregistrer la référence DOM exacte de <video> puis démarrer une course (0 -> 1 piste active)
  await page.evaluate(() => {
    (window as any).__trackedVideoEl = document.querySelector('main video');
  });

  const helperPage = await page.context().newPage();
  await helperPage.goto('http://localhost:4173/');
  await helperPage.evaluate((targetEventId) => {
    const bc = new BroadcastChannel('insertech_chrono_sync_channel');
    bc.postMessage({
      type: 'LOCAL_CHRONO_ACTION',
      action: {
        type: 'TRACK_ASSIGN',
        eventId: targetEventId,
        trackId: 1,
        participantId: 'p-fluidite-1',
        participantName: 'Alex Fluidité'
      }
    });
    bc.postMessage({
      type: 'LOCAL_CHRONO_ACTION',
      action: {
        type: 'TIMER_START',
        eventId: targetEventId,
        trackId: 1,
        startTime: Date.now(),
        elapsedBeforeStart: 0
      }
    });
    bc.close();
  }, eventId);

  await expect(page.getByText('Course en direct')).toBeVisible();
  const isSameVideoElement = await page.evaluate(
    () => Boolean((window as any).__trackedVideoEl) && document.querySelector('main video') === (window as any).__trackedVideoEl
  );
  expect(isSameVideoElement).toBe(true);
  await helperPage.close();

  // 3. Simuler un gel en milieu de lecture (?vue=public) et vérifier la relance automatique du décodeur
  const stallPage = await page.context().newPage();
  stallPage.on('pageerror', (e) => erreurs.push(e.message));
  await stallPage.addInitScript(() => {
    let fakeTime = 0;
    (window as any).__nudgedTimes = [];
    Object.defineProperty(HTMLMediaElement.prototype, 'readyState', { configurable: true, get: () => 4 });
    Object.defineProperty(HTMLMediaElement.prototype, 'duration', { configurable: true, get: () => 30 });
    Object.defineProperty(HTMLMediaElement.prototype, 'paused', { configurable: true, get: () => false });
    Object.defineProperty(HTMLMediaElement.prototype, 'currentTime', {
      configurable: true,
      get: () => fakeTime,
      set: (val: number) => {
        fakeTime = val;
        if (val > 0.05) {
          (window as any).__nudgedTimes.push(val);
        }
      }
    });
    HTMLMediaElement.prototype.play = function () {
      return Promise.resolve();
    };
  });
  await stallPage.setViewportSize({ width: 1280, height: 720 });
  await stallPage.goto('http://localhost:4173/?vue=public&publicSlide=video-1');
  await expect(stallPage.locator('main video')).toBeVisible({ timeout: 15_000 });

  await expect
    .poll(async () => stallPage.evaluate(() => ((window as any).__nudgedTimes as number[]).length), { timeout: 9_000 })
    .toBeGreaterThan(0);

  await stallPage.close();
  expect(erreurs).toEqual([]);
});
