import { expect, test } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { ECRANS, mesurer, SIMULATE_ANDROID, URL, type Mesure } from './helpers/ecrans';
import { creerEvenement } from './helpers/adminNav';

// Plan v1.9, étape 7 : pour chaque écran et chaque taille, la page ne défile pas, rien ne défile en dehors
// d'une ScrollZone, la zone « page » de l'écran tient sans défiler, et le bouton principal est visible.
// Une capture par écran et par taille alimente la galerie captures/index.html (voir scripts/galerie-captures.js).
const DOSSIER = path.resolve('captures');
const RAPPORT = process.env.RAPPORT === '1';

// Titres des écrans pour la galerie
fs.mkdirSync(DOSSIER, { recursive: true });
fs.writeFileSync(path.join(DOSSIER, 'ecrans.json'), JSON.stringify(ECRANS.map((e) => [e.id, e.titre])));

function problemes(m: Mesure): string[] {
  const p: string[] = [];
  if (m.pageX > 1) p.push(`page plus large que l'écran (+${m.pageX}px)`);
  if (m.pageY > 1) p.push(`page plus haute que l'écran (+${m.pageY}px)`);
  for (const z of m.zonesPage) p.push(`l'écran ne tient pas (+${z.oy}px de haut, +${z.ox}px de large)`);
  for (const z of m.zonesImbriquees) p.push(`ScrollZone imbriquée : <${z.tag} class="${z.cls}"> (+${z.oy}/${z.ox}px)`);
  for (const z of m.horsZone) p.push(`défilement hors ScrollZone : <${z.tag} class="${z.cls}"> (+${z.oy}/${z.ox}px)`);
  for (const d of m.debordementsControles) p.push(d);
  if (m.champActif && !m.champActif.visible) p.push(`champ actif hors écran : « ${m.champActif.label} »`);
  if (m.principal && !m.principal.visible) p.push(`bouton principal hors écran : « ${m.principal.texte} »`);
  return p;
}

for (const ecran of ECRANS) {
  test(`Zéro défilement : ${ecran.titre}`, async ({ page }) => {
    test.setTimeout(120_000);
    await ecran.preparer(page);
    const echecs: string[] = [];
    for (const taille of ecran.tailles) {
      const hauteurs = ecran.clavier ? [taille.height, Math.round(taille.height * 0.55)] : [taille.height];
      for (const height of hauteurs) {
        await page.setViewportSize({ width: taille.width, height });
        if (ecran.clavier && height < taille.height) {
          const textInput = page.locator(
            'input:not([type="hidden"]):not([type="checkbox"]):not([type="radio"]):not([type="file"]), textarea'
          ).first();
          if (await textInput.count()) {
            await textInput.focus();
          }
          await page.waitForTimeout(350);
        } else {
          await page.evaluate(() => {
            if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
            delete document.documentElement.dataset.keyboardOpen;
          });
          await page.waitForTimeout(350);
        }
        const m = await mesurer(page);
        const nom = `${ecran.id}--${taille.width}x${height}`;
        fs.mkdirSync(DOSSIER, { recursive: true });
        await page.screenshot({ path: path.join(DOSSIER, `${nom}.png`) });
        const p = problemes(m);
        // Clavier ouvert : le champ actif, le bouton principal et le cadrage global doivent rester visibles
        const retenus =
          height === taille.height
            ? p
            : p.filter(
                (x) =>
                  x.startsWith('bouton principal') ||
                  x.startsWith('champ actif') ||
                  x.startsWith('page')
              );
        if (retenus.length) echecs.push(`${taille.nom} ${taille.width}x${height} : ${retenus.join(' ; ')}`);
      }
    }
    if (RAPPORT) console.log(`\n### ${ecran.titre}\n${echecs.join('\n') || 'OK'}`);
    else expect(echecs, ecran.titre).toEqual([]);
  });
}

test('Stabilité du défilement en tablette paysage (14 appareils en attente, sans dérive ni imbrication)', async ({ page }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.goto(URL);
  await creerEvenement(page, /^Réparothon/, 'Réparothon Scroll Paysage');

  // Injecter 14 tickets en attente dans IndexedDB pour tester une vraie liste longue
  await page.evaluate(async () => {
    const req = indexedDB.open('insertech_events_db');
    await new Promise<void>((resolve, reject) => {
      req.onerror = () => reject(req.error);
      req.onsuccess = () => {
        const idb = req.result;
        const evTx = idb.transaction('events', 'readonly');
        const getAll = evTx.objectStore('events').getAll();
        getAll.onsuccess = () => {
          const ev = getAll.result[0];
          const tx = idb.transaction('tickets', 'readwrite');
          const store = tx.objectStore('tickets');
          const base = Date.now() - 3_600_000;
          for (let i = 1; i <= 14; i++) {
            store.put({
              id: `t-scroll-${i}`,
              eventId: ev.id,
              visitorName: `Visiteur Test ${i}`,
              objectName: `ThinkPad L${400 + i}`,
              objectCategory: 'laptop',
              operatingSystem: 'windows',
              initialDiagnosis: `Batterie faible ou écran noir #${i}`,
              status: 'en_attente',
              assignedTechId: null,
              assignedTechName: null,
              resultRemarks: '',
              weightKg: 2.1,
              createdAt: base + i * 1000,
              updatedAt: base + i * 1000,
              extraData: { symptoms: ['alimentation'] }
            });
          }
          tx.oncomplete = () => {
            idb.close();
            resolve();
          };
          tx.onerror = () => reject(tx.error);
        };
      };
    });
  });

  await page.addInitScript(SIMULATE_ANDROID);
  await page.reload();
  await page.getByRole('button', { name: /Animateur Réparateur/i }).click();
  await page.getByRole('button', { name: /Alexandre Tremblay/i }).click();
  await expect(page.getByTestId('appareil-en-attente')).toHaveCount(15);

  for (const vp of [
    { width: 1024, height: 600 },
    { width: 1280, height: 800 }
  ]) {
    await page.setViewportSize(vp);
    await page.waitForTimeout(300);

    const m = await mesurer(page);
    expect(m.zonesImbriquees, `Zones imbriquées en ${vp.width}x${vp.height}`).toEqual([]);
    expect(m.zonesPage, `Zone page débordante en ${vp.width}x${vp.height}`).toEqual([]);

    const liste = page.getByLabel('Appareils en attente');
    await expect(liste).toBeVisible();
    const cible = await liste.evaluate((el) => {
      const maxScroll = Math.max(0, el.scrollHeight - el.clientHeight);
      const top = Math.min(180, maxScroll);
      el.scrollTop = top;
      return { top, maxScroll };
    });
    expect(cible.maxScroll).toBeGreaterThan(40);
    await page.waitForTimeout(1500);
    const apres = await liste.evaluate((el) => el.scrollTop);
    expect(Math.abs(apres - cible.top), `Dérive scrollTop en ${vp.width}x${vp.height}`).toBeLessThanOrEqual(2);
  }
});

test('En-tête mobile : réserve l’espace de la barre d’état Android (--safe-area-inset-top) sans chevauchement', async ({
  page
}) => {
  test.setTimeout(60_000);
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.goto(URL);
  await creerEvenement(page, /^Réparothon/, 'Réparothon Safe Area');

  await page.addInitScript(SIMULATE_ANDROID);
  await page.reload();
  await page.getByRole('button', { name: /Animateur Réparateur/i }).click();
  await page.getByRole('button', { name: /Alexandre Tremblay/i }).click();

  await page.setViewportSize({ width: 390, height: 844 });
  await page.evaluate(() => {
    document.documentElement.style.setProperty('--safe-area-inset-top', '36px');
  });
  await page.waitForTimeout(200);

  const metrics = await page.evaluate(() => {
    const header = document.querySelector('header');
    const logoBtn = document.querySelector('header button[aria-label="Menu principal"]');
    const plusBtn = document.querySelector('header button[aria-label="Plus"]');
    const wifiBtn = Array.from(document.querySelectorAll('header button')).find((b) =>
      (b.getAttribute('aria-label') || '').includes('Synchronisation réseau')
    );
    return {
      headerHeight: header ? header.getBoundingClientRect().height : 0,
      logoTop: logoBtn ? logoBtn.getBoundingClientRect().top : 0,
      plusTop: plusBtn ? plusBtn.getBoundingClientRect().top : 0,
      wifiTop: wifiBtn ? wifiBtn.getBoundingClientRect().top : 0
    };
  });

  expect(metrics.headerHeight).toBeGreaterThanOrEqual(92);
  expect(metrics.logoTop).toBeGreaterThanOrEqual(36);
  expect(metrics.plusTop).toBeGreaterThanOrEqual(36);
  expect(metrics.wifiTop).toBeGreaterThanOrEqual(36);

  const m = await mesurer(page);
  expect(m.pageY).toBeLessThanOrEqual(1);
  expect(m.zonesPage).toEqual([]);
  expect(m.horsZone).toEqual([]);
});
