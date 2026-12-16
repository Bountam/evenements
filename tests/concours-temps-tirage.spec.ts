import { expect, test } from '@playwright/test';
import { allerSurRole, creerEvenement } from './helpers/adminNav';

const URL = 'http://localhost:4173/';

const SIMULATE_ANDROID = () => {
  (window as any).androidBridge = { postMessage: () => {} };
};

test('Admin Direct : modifier le temps de chaque participant, pénalités ±10 s et Écran Public sans badge pénalité', async ({
  page
}) => {
  test.setTimeout(60_000);
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));

  await page.setViewportSize({ width: 1366, height: 768 });
  await page.goto(URL);
  await creerEvenement(page, /Kiosque-concours/, 'Concours Admin Temps');

  // Aucun participant démo au démarrage d'un nouvel événement
  const initTabs = page.getByRole('tablist', { name: 'Filtrer la vue en direct' }).getByRole('tab');
  await expect(initTabs.nth(0)).toContainText('0');
  await expect(initTabs.nth(1)).toContainText('0');
  await expect(initTabs.nth(2)).toContainText('0');
  await expect(initTabs.nth(3)).toContainText('0');
  await expect(page.getByText('Aucun joueur en attente')).toBeVisible();
  await expect(page.getByText('Sébastien Lavoie')).toHaveCount(0);
  await expect(page.getByText('Camille Roy')).toHaveCount(0);

  // Inscrire 2 participants via Animateur d'Accueil (restent en attente)
  await allerSurRole(page, /Animateur d'Accueil/i);
  await page.getByRole('tab', { name: 'Participants' }).click();

  for (const [name, phone] of [
    ['Alice Roy', '514 555-1001'],
    ['Bob Leduc', '514 555-1002']
  ]) {
    await page.locator('#participant-displayName').fill(name);
    await page.getByRole('button', { name: 'Suivant' }).click();
    await page.locator('#participant-phone').fill(phone);
    await page.getByRole('button', { name: 'Suivant' }).click();
    await page.locator('#participant-consentActivity').check();
    await page.getByRole('button', { name: 'Suivant' }).click();
    await page.getByRole('button', { name: 'Inscrire le participant' }).click();
    await expect(page.getByText(`${name} inscrit avec succès !`)).toBeVisible();
  }

  // Retour Admin Direct : vérifier les 4 onglets dans l'ordre exact et l'affichage isolé par onglet
  await page.getByRole('button', { name: 'Retour Admin' }).click();
  const kpiTabList = page.getByRole('tablist', { name: 'Filtrer la vue en direct' });
  const kpiTabs = kpiTabList.getByRole('tab');
  await expect(kpiTabs).toHaveCount(4);
  await expect(kpiTabs.nth(0)).toContainText('Joueurs en attente');
  await expect(kpiTabs.nth(1)).toContainText('Joueurs en cours');
  await expect(kpiTabs.nth(2)).toContainText('Joueurs classés');
  await expect(kpiTabs.nth(3)).toContainText('Grand Tirage');
  await expect(kpiTabs.nth(0)).toHaveAttribute('aria-selected', 'true');

  // Onglet 1 : uniquement les joueurs en attente + carte d'inscription (aucun classement ni piste libre)
  await expect(page.getByTestId('admin-register-waiting-card')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Modifier le temps de Alice Roy' })).toBeVisible();
  await expect(page.getByText('Piste libre')).toHaveCount(0);
  await expect(page.getByText('Sébastien Lavoie')).toHaveCount(0);

  // Inscrire un autre joueur en attente directement depuis la carte Admin
  const registerCard = page.getByTestId('admin-register-waiting-card');
  await registerCard.getByRole('button', { name: 'Inscrire un joueur' }).click();
  await registerCard.locator('#admin-waiting-displayName').fill('Chloé Kiosque');
  await registerCard.getByRole('button', { name: 'Suivant' }).click();
  await registerCard.locator('#admin-waiting-phone').fill('514 555-1003');
  await registerCard.getByRole('button', { name: 'Suivant' }).click();
  await registerCard.locator('#admin-waiting-consentActivity').check();
  await registerCard.getByRole('button', { name: 'Suivant' }).click();
  await registerCard.getByRole('button', { name: 'Inscrire en attente' }).click();
  await expect(page.getByText('Chloé Kiosque inscrit en attente !')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Modifier le temps de Chloé Kiosque' })).toBeVisible();

  // Admin peut supprimer un participant en attente (confirmation requise)
  await page.getByRole('button', { name: 'Supprimer Chloé Kiosque' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Supprimer' }).click();
  await expect(page.getByText('Chloé Kiosque supprimé du concours.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Modifier le temps de Chloé Kiosque' })).toHaveCount(0);

  const initialRankedText = await page.getByRole('tab', { name: /Joueurs classés/i }).innerText();
  const initialRanked = parseInt(initialRankedText, 10) || 0;

  // 1. Saisir un temps pour Alice Roy (en attente) + pénalité +10 s -> 00:55.00 (+10 s)
  await page.getByRole('button', { name: 'Modifier le temps de Alice Roy' }).click();
  await page.locator('#participant-time-edit-input').fill('45');
  await page.getByRole('button', { name: 'Ajouter 10 secondes à Alice Roy' }).click();
  await expect(page.locator('#participant-time-edit-input')).toHaveValue('00:55.00');
  await page.getByRole('button', { name: 'Enregistrer' }).click();

  // Basculer sur l'onglet 3 : Joueurs classés (affiche uniquement le classement complet)
  await page.getByRole('tab', { name: /Joueurs classés/i }).click();
  await expect(page.getByTestId('admin-register-waiting-card')).toHaveCount(0);
  await expect(page.getByText('00:55.00').first()).toBeVisible();
  await expect(page.getByText('+10 s').first()).toBeVisible();

  // 2. Modifier le temps d'Alice pour un temps PLUS LENT (01:20.00) + bonus -10 s -> 01:10.00
  await page.getByRole('button', { name: 'Modifier le temps de Alice Roy' }).click();
  await page.locator('#participant-time-edit-input').fill('01:20.00');
  await page.getByRole('button', { name: 'Retirer 10 secondes à Alice Roy' }).click();
  await expect(page.locator('#participant-time-edit-input')).toHaveValue('01:10.00');
  await page.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(page.getByText('01:10.00').first()).toBeVisible();

  // 3. Revenir sur Joueurs en attente, envoyer Bob Leduc sur piste 1, puis ouvrir Joueurs en cours (uniquement les chronos actifs)
  await page.getByRole('tab', { name: /Joueurs en attente/i }).click();
  await page.getByRole('button', { name: /Sur piste/i }).first().click();
  await page.getByRole('tab', { name: /Joueurs en cours/i }).click();
  await expect(page.getByText('Piste libre')).toHaveCount(0);
  await page.getByRole('button', { name: 'Démarrer la piste 1' }).click();
  await page.waitForTimeout(150);
  await page.getByRole('button', { name: 'Ajouter 10 secondes, piste 1' }).click();
  await expect(page.getByText('+10 s').first()).toBeVisible();
  await page.getByRole('button', { name: /Valider le temps de/i }).first().click();

  await expect(page.getByRole('tab', { name: /Joueurs classés/i })).toContainText(String(initialRanked + 2));

  // 4. Vérifier que l'Écran Public affiche les temps nets SANS badge +10 s / -10 s
  await page.getByRole('tab', { name: 'Public' }).click();
  await expect(page.getByText('01:10.00').first()).toBeVisible();
  await expect(page.getByText('+10 s')).toHaveCount(0);
  await expect(page.getByText('-10 s')).toHaveCount(0);

  // 5. Retour Admin Direct -> onglet Joueurs classés -> supprimer un participant classé
  await page.getByRole('tab', { name: 'Direct' }).click();
  await page.getByRole('tab', { name: /Joueurs classés/i }).click();
  await page.getByRole('button', { name: 'Supprimer Alice Roy' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Supprimer' }).click();
  await expect(page.getByText('Alice Roy supprimé du concours.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Modifier le temps de Alice Roy' })).toHaveCount(0);
  await expect(page.getByRole('tab', { name: /Joueurs classés/i })).toContainText(String(initialRanked + 1));

  expect(errors).toEqual([]);
});

test('Animateur Juge : bassin en attente, rejouer record, pause/reprise, enregistrement explicite et résultat lecture seule', async ({
  page
}) => {
  test.setTimeout(60_000);
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));

  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(URL);
  await creerEvenement(page, /Kiosque-concours/, 'Concours Juge Temps');

  // Préparer 1 joueur en attente et 1 joueur classé dans l'événement (aucun seed démo auto)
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
          const tx = idb.transaction('participants', 'readwrite');
          const store = tx.objectStore('participants');
          store.put({
            id: 'p-juge-wait',
            eventId: ev.id,
            name: 'Camille Roy',
            email: 'camille.roy@videotron.ca',
            postalCode: 'H3C 1P8',
            timeMs: null,
            registeredAt: Date.now() - 2000
          });
          store.put({
            id: 'p-juge-ranked',
            eventId: ev.id,
            name: 'Sébastien Lavoie',
            email: 'seb@lavoie.net',
            postalCode: 'H2W 1Y4',
            timeMs: 142350,
            registeredAt: Date.now() - 4000
          });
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
  await page.getByRole('button', { name: /Animateur Juge/i }).click();
  await page.locator('#mob-vol-displayName').fill('Marc Juge');
  await page.getByRole('button', { name: /M'enregistrer comme/i }).click();

  // Onglets attendus côté Juge : Mes pistes + Participants (aucun Tirage ni Écran Public)
  await expect(page.getByRole('tab', { name: /Mes pistes/i })).toBeVisible();
  await expect(page.getByRole('tab', { name: /Participants/i })).toBeVisible();
  await expect(page.getByRole('tab', { name: /Tirage/i })).toHaveCount(0);
  await expect(page.getByRole('tab', { name: /Écran public/i })).toHaveCount(0);

  // Inscrire 1er joueur devant le juge via la carte inline (aucune modale, aucun bouton commun tant que < 2 joueurs)
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByRole('button', { name: /Démarrer le chronomètre commun/i })).toHaveCount(0);
  await expect(page.getByText('Joueur 2 • Piste libre')).toBeVisible();
  const inlineCard = page.getByTestId('judge-inline-register-card');
  await inlineCard.getByRole('button', { name: /Inscrire un joueur/i }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.locator('#juge-displayName').fill('Claire Morin');
  await page.getByRole('button', { name: 'Suivant' }).click();
  await page.locator('#juge-phone').fill('514 555-3001');
  await page.getByRole('button', { name: 'Suivant' }).click();
  await page.locator('#juge-consentActivity').check();
  await page.getByRole('button', { name: 'Suivant' }).click();
  await page.getByRole('button', { name: /Inscrire et placer devant moi/i }).click();

  // Avec 1 seul joueur prêt : Case 1 = Claire Morin, Case 2 = carte d'ajout du 2e joueur ;
  // aucun autre animateur prêt -> le Bassin de départ commun reste masqué
  await expect(page.getByText(/Joueur 1 • Piste/i)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Démarrer le chronomètre de Claire Morin' })).toBeVisible();
  await expect(page.getByRole('button', { name: /Démarrer le chronomètre commun/i })).toHaveCount(0);
  await expect(page.getByTestId('judge-common-pool')).toHaveCount(0);

  // Prêt à jouer affiche les inscrits en attente (Camille Roy) sans les joueurs déjà classés (Sébastien Lavoie)
  await inlineCard.getByRole('button', { name: /Prêt à jouer/i }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(inlineCard.getByText('En attente').first()).toBeVisible();
  await expect(inlineCard.getByRole('button', { name: 'Placer Camille Roy devant vous' })).toBeVisible();
  await expect(inlineCard.getByRole('button', { name: /Rejouer avec Sébastien Lavoie/i })).toHaveCount(0);

  // Rejouer affiche les participants déjà classés (Sébastien Lavoie)
  await inlineCard.getByRole('button', { name: /^Rejouer/i }).click();
  await page.locator('#juge-replay-search').fill('Sébastien');
  await page.getByRole('button', { name: /Rejouer avec Sébastien Lavoie/i }).click();
  await expect(page.getByRole('button', { name: 'Démarrer le chronomètre de Sébastien Lavoie' })).toBeVisible();
  await expect(page.getByRole('button', { name: /Démarrer le chronomètre commun \(2 joueurs\)/i })).toBeVisible();

  // Démarrer via le bouton commun, appliquer +10 s à Claire Morin, puis test Pause accidental -> Reprendre -> Arrêter -> Enregistrer le temps
  await page.getByRole('button', { name: /Démarrer le chronomètre commun \(2 joueurs\)/i }).click();
  await page.waitForTimeout(150);
  await page.getByRole('button', { name: 'Ajouter 10 secondes à Claire Morin' }).click();
  await expect(page.getByText('+10 s').first()).toBeVisible();

  // Pause accidentelle sur Claire -> Reprendre disponible -> Reprise -> Arrêt définitif -> Enregistrer le temps
  await page.getByRole('button', { name: 'Arrêter Claire Morin' }).click();
  await expect(page.getByRole('button', { name: 'Reprendre le chronomètre de Claire Morin' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Enregistrer le temps de Claire Morin' })).toBeVisible();
  await page.getByRole('button', { name: 'Reprendre le chronomètre de Claire Morin' }).click();
  await page.waitForTimeout(100);
  await page.getByRole('button', { name: 'Arrêter Claire Morin' }).click();
  await page.getByRole('button', { name: 'Enregistrer le temps de Claire Morin' }).click();

  await page.waitForTimeout(100);
  await page.getByRole('button', { name: 'Arrêter Sébastien Lavoie' }).click();
  await page.getByRole('button', { name: 'Enregistrer le temps de Sébastien Lavoie' }).click();

  // Carte Résultat du défi : Podium Top 3 + Derniers participants en LECTURE SEULE (aucun bouton de modification)
  const resultCard = page.getByTestId('judge-challenge-result-card');
  await expect(resultCard).toBeVisible();
  await expect(resultCard.getByText(/Podium du concours \(Top 3\)/i)).toBeVisible();
  await expect(resultCard.getByText(/Derniers participants enregistrés/i)).toBeVisible();
  await expect(resultCard.getByText(/Nouveau record personnel !/i)).toBeVisible();
  await expect(resultCard.getByRole('button', { name: /Modifier|Ajouter 10 secondes|Retirer 10 secondes/i })).toHaveCount(0);

  // Basculer sur l'onglet Participants pour modifier n'importe quel participant (sans Effacer le temps ni Supprimer)
  await page.getByRole('tab', { name: /Participants/i }).click();
  await expect(page.getByRole('button', { name: /Supprimer/i })).toHaveCount(0);
  await page.locator('#juge-search-participants').fill('Claire');
  await page.getByRole('button', { name: 'Modifier le temps de Claire Morin' }).click();
  await expect(page.getByRole('button', { name: 'Effacer le temps' })).toHaveCount(0);
  await page.locator('#participant-time-edit-input').fill('01:30.00');
  await page.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(page.getByText('01:30.00').first()).toBeVisible();

  expect(errors).toEqual([]);
});

test('Admin Tirage : animation tambour avec suspense pendant 10 s puis révélation sans spoiler', async ({
  page
}) => {
  test.setTimeout(60_000);
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));

  await page.setViewportSize({ width: 1366, height: 768 });
  await page.goto(URL);
  await creerEvenement(page, /Kiosque-concours/, 'Concours Tirage Suspense');

  // Injecter 2 participants directement dans IndexedDB pour tester le tirage rapidement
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
          const tx = idb.transaction('participants', 'readwrite');
          const store = tx.objectStore('participants');
          store.put({
            id: 'p-raffle-1',
            eventId: ev.id,
            name: 'Eva Tremblay',
            email: 'eva@example.com',
            timeMs: 32000,
            registeredAt: Date.now() - 2000
          });
          store.put({
            id: 'p-raffle-2',
            eventId: ev.id,
            name: 'Félix Bouchard',
            email: 'felix@example.com',
            timeMs: 41000,
            registeredAt: Date.now() - 1000
          });
          tx.oncomplete = () => {
            idb.close();
            resolve();
          };
          tx.onerror = () => reject(tx.error);
        };
      };
    });
  });

  await page.reload();
  await expect(page.getByRole('tab', { name: 'Direct' })).toBeVisible();

  // Ouvrir l'onglet Grand Tirage dans AdminDirectView : carte Prix du tirage + Tirage visibles uniquement
  await page.getByRole('tab', { name: /Grand Tirage/i }).click();
  await expect(page.getByTestId('admin-raffle-prize-card')).toBeVisible();
  await expect(page.getByText('Toshiba Dynabook Portégé X40-G')).toBeVisible();
  await page.getByRole('button', { name: 'Lancer le tirage' }).click();

  // Pendant les 10 s : tambour visible, aucun toast spoiler, aucun gagnant dans l'historique
  await expect(page.getByRole('progressbar', { name: 'Progression du tirage' })).toBeVisible();
  await expect(page.getByText('Tirage au sort lancé !')).toBeVisible();
  await expect(page.getByText(/Gagnant tiré/i)).toHaveCount(0);
  await expect(page.getByText('Gagnants récents')).toHaveCount(0);

  // Après 10 s : révélation du gagnant + boutons Absent / Fermer
  await expect(page.getByText('Félicitations au gagnant !')).toBeVisible({ timeout: 14_000 });
  await expect(page.getByRole('button', { name: /Absent \? Retirer un autre nom/i })).toBeVisible();
  await expect(page.getByRole('button', { name: /Fermer le tirage/i })).toBeVisible();
  await expect(page.getByText('Gagnants récents')).toBeVisible();

  expect(errors).toEqual([]);
});

test('Animateur Juge : 2 cases fixes, assignation 1-tap du bassin et cartes lecture seule autres juges', async ({
  page
}) => {
  test.setTimeout(60_000);
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));

  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(URL);
  await creerEvenement(page, /Kiosque-concours/, 'Concours Cases Fixes');

  await page.evaluate(async () => {
    const req = indexedDB.open('insertech_events_db');
    await new Promise<void>((resolve, reject) => {
      req.onerror = () => reject(req.error);
      req.onsuccess = () => {
        const idb = req.result;
        const evTx = idb.transaction('events', 'readonly');
        const getAll = evTx.objectStore('events').getAll();
        getAll.onsuccess = () => {
          const ev = (getAll.result || []).find((e: any) => e.name === 'Concours Cases Fixes') || getAll.result?.[0];
          const tx = idb.transaction('participants', 'readwrite');
          tx.objectStore('participants').put({
            id: 'p-cases-wait',
            eventId: ev.id,
            name: 'Camille Roy',
            email: 'camille.roy@videotron.ca',
            postalCode: 'H3C 1P8',
            timeMs: null,
            registeredAt: Date.now() - 2000
          });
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
  await page.getByRole('button', { name: /Animateur Juge/i }).click();
  await page.locator('#mob-vol-displayName').fill('Marc Juge');
  await page.getByRole('button', { name: /M'enregistrer comme/i }).click();

  // 1. Case 1 = carte d'inscription, Case 2 = Piste libre
  await expect(page.getByTestId('judge-inline-register-card')).toBeVisible();
  await expect(page.getByText('Joueur 2 • Piste libre')).toBeVisible();

  // Inscrire Claire Morin en Case 1
  await page.getByTestId('judge-inline-register-card').getByRole('button', { name: /Inscrire un joueur/i }).click();
  await page.locator('#juge-displayName').fill('Claire Morin');
  await page.getByRole('button', { name: 'Suivant' }).click();
  await page.locator('#juge-phone').fill('514 555-3111');
  await page.getByRole('button', { name: 'Suivant' }).click();
  await page.locator('#juge-consentActivity').check();
  await page.getByRole('button', { name: 'Suivant' }).click();
  await page.getByRole('button', { name: /Inscrire et placer devant moi/i }).click();

  await expect(page.getByText(/Joueur 1 • Piste/i)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Démarrer le chronomètre de Claire Morin' })).toBeVisible();
  await expect(page.getByTestId('judge-inline-register-card')).toBeVisible();

  // 2. Placer Camille Roy (inscrite en attente au kiosque) depuis « Prêt à jouer » -> Case 2 (Joueur 2)
  await expect(page.getByTestId('judge-common-pool')).toHaveCount(0);
  const inlineCard2 = page.getByTestId('judge-inline-register-card');
  await inlineCard2.getByRole('button', { name: /Prêt à jouer/i }).click();
  await expect(inlineCard2.getByText('En attente').first()).toBeVisible();
  await inlineCard2.getByRole('button', { name: /Placer Camille Roy devant vous/i }).click();
  await expect(page.getByText(/Joueur 2 • Piste/i)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Démarrer le chronomètre de Camille Roy' })).toBeVisible();
  await expect(page.getByRole('button', { name: /Démarrer le chronomètre commun \(2 joueurs\)/i })).toBeVisible();

  // 3. Retirer Joueur 1 (Claire) : Camille Roy RESTE en Case 2 (Joueur 2) et la carte d'inscription revient en Case 1
  await page.getByRole('button', { name: 'Retirer Claire Morin' }).click();
  await expect(page.getByText(/Joueur 2 • Piste/i)).toBeVisible();
  await expect(page.getByText(/Joueur 1 • Piste/i)).toHaveCount(0);
  await expect(page.getByTestId('judge-inline-register-card')).toBeVisible();

  // 4. Autre animateur prêt diffusé sur BroadcastChannel -> le bassin commun s'affiche (100 % dédié aux autres juges)
  await page.evaluate(async () => {
    const idbReq = indexedDB.open('insertech_events_db');
    const eventId = await new Promise<string>((resolve) => {
      idbReq.onsuccess = () => {
        const db = idbReq.result;
        const tx = db.transaction('events', 'readonly');
        const req = tx.objectStore('events').getAll();
        req.onsuccess = () => {
          const ev = (req.result || []).find((e: any) => e.name === 'Concours Cases Fixes') || req.result?.[0];
          db.close();
          resolve(ev.id);
        };
      };
    });
    const bc = new BroadcastChannel('insertech_chrono_sync_channel');
    bc.postMessage({
      type: 'LOCAL_CHRONO_ACTION',
      action: {
        type: 'TRACK_ASSIGN',
        trackId: 6,
        participantId: 'p-other-judge',
        participantName: 'Lucie Autre',
        eventId,
        judgeId: 'judge-autre-1',
        judgeName: 'Samira Juge'
      }
    });
    bc.close();
  });

  await expect(page.getByTestId('judge-common-pool').getByText('Lucie Autre')).toBeVisible();
  await page.getByTestId('judge-common-pool').getByRole('button', { name: /Lucie Autre/i }).click();

  const otherZone = page.getByTestId('other-judges-readonly-tracks');
  await expect(otherZone).toBeVisible();
  await expect(otherZone.getByText('Lucie Autre')).toBeVisible();
  // Lecture seule stricte : aucun bouton démarrer/arrêter/pénalité
  await expect(otherZone.getByRole('button', { name: /Démarrer|Arrêter|10 s|Enregistrer/i })).toHaveCount(0);

  // Le bouton commun inclut désormais Camille Roy + Lucie Autre (2 joueurs)
  await expect(page.getByRole('button', { name: /Démarrer le chronomètre commun \(2 joueurs\)/i })).toBeVisible();

  // Retirer Lucie Autre avant départ via son bouton X dédié
  await otherZone.getByRole('button', { name: /Retirer Lucie Autre de la liste/i }).click();
  await expect(page.getByTestId('other-judges-readonly-tracks')).toHaveCount(0);

  // 5. Démarrer puis mettre en pause Camille Roy -> Case 1 (carte d'ajout) et bassin commun sont masqués tant que le temps n'est pas enregistré
  await page.getByRole('button', { name: 'Démarrer le chronomètre de Camille Roy' }).click();
  await expect(page.getByTestId('judge-inline-register-card')).toHaveCount(0);
  await expect(page.getByTestId('judge-common-pool')).toHaveCount(0);
  await page.waitForTimeout(120);
  await page.getByRole('button', { name: 'Arrêter Camille Roy' }).click();
  await expect(page.getByRole('button', { name: 'Enregistrer le temps de Camille Roy' })).toBeVisible();
  await expect(page.getByTestId('judge-inline-register-card')).toHaveCount(0);
  await expect(page.getByTestId('judge-common-pool')).toHaveCount(0);

  expect(errors).toEqual([]);
});
