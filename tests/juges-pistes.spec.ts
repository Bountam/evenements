import { expect, test } from '@playwright/test';
import { FakeTablette } from './helpers/fakeTablette';
import { preparerPcHote } from './helpers/pcHote';
import { allerSurRole } from './helpers/adminNav';

// Plan v1.9, étape 4 : chaque juge a ses pistes, réservées par le PC hôte. Deux juges qui agissent dans
// la même seconde ne peuvent plus écraser le joueur de l'autre.

const action = (message: unknown) => ({ type: 'CHRONO_ACTION', message });

test('Juges : pistes réservées par le PC, refus clair, aucun joueur écrasé en cas de course', async ({ page }) => {
  test.setTimeout(90_000);
  const tablettes: FakeTablette[] = [];
  const { code, cle, sorties } = await preparerPcHote(page, () => tablettes, 47997);
  const a = new FakeTablette(code, cle, 'Juge A');
  const b = new FakeTablette(code, cle, 'Juge B');
  tablettes.push(a, b);
  await a.demarrer();
  await b.demarrer();
  try {
    await expect(page.getByText('Connectée', { exact: true })).toHaveCount(2, { timeout: 15_000 });
    a.envoyer({ type: 'REQUEST_INITIAL_SYNC', version: '1.9.0' });
    const sync = await a.attendre((m) => m.type === 'INITIAL_SYNC');
    const eventId = sync.payload.event.id;

    // 1. Les deux juges réclament les pistes 1 et 2 dans la même seconde : un seul les obtient
    a.envoyer(action({ type: 'JUDGE_CLAIM', judgeId: 'juge-a', judgeName: 'Juge A', trackIds: [1, 2] }));
    b.envoyer(action({ type: 'JUDGE_CLAIM', judgeId: 'juge-b', judgeName: 'Juge B', trackIds: [1, 2] }));
    const perdant = await Promise.race([
      a.attendre((m) => m.type === 'CHRONO_REJECTED').then(() => 'a'),
      b.attendre((m) => m.type === 'CHRONO_REJECTED').then(() => 'b')
    ]);
    const [gagnant, autre] = perdant === 'a' ? [b, a] : [a, b];
    const idGagnant = perdant === 'a' ? 'juge-b' : 'juge-a';
    const idAutre = perdant === 'a' ? 'juge-a' : 'juge-b';

    // 2. Le perdant réclame 1 à 4 : seules 3 et 4 lui sont accordées
    autre.recus.length = 0;
    autre.envoyer(action({ type: 'JUDGE_CLAIM', judgeId: idAutre, judgeName: 'Autre', trackIds: [1, 2, 3, 4] }));
    const etat = await autre.attendre((m) => m.type === 'CHRONO_ACTION' && m.message.type === 'TRACKS_STATE_SYNC');
    expect(etat.message.tracks[3].ownerJudgeId).toBe(idAutre);
    expect(etat.message.tracks[4].ownerJudgeId).toBe(idAutre);
    expect(etat.message.tracks[1].ownerJudgeId).toBe(idGagnant);

    // 3. Course : le gagnant place son joueur sur la piste 1 pendant que l'autre juge tente la même piste
    autre.recus.length = 0;
    gagnant.envoyer(
      action({ type: 'TRACK_ASSIGN', trackId: 1, participantId: 'p-1', participantName: 'Joueur Un', eventId, judgeId: idGagnant, judgeName: 'G' })
    );
    autre.envoyer(
      action({ type: 'TRACK_ASSIGN', trackId: 1, participantId: 'p-2', participantName: 'Joueur Deux', eventId, judgeId: idAutre, judgeName: 'A' })
    );
    const refus = await autre.attendre((m) => m.type === 'CHRONO_REJECTED' && m.actionType === 'TRACK_ASSIGN');
    expect(refus).toMatchObject({ trackId: 1, reason: 'autre_juge' });

    // 4. Le même juge ne peut pas non plus écraser un joueur déjà assis sur sa piste
    gagnant.recus.length = 0;
    gagnant.envoyer(
      action({ type: 'TRACK_ASSIGN', trackId: 1, participantId: 'p-3', participantName: 'Joueur Trois', eventId, judgeId: idGagnant, judgeName: 'G' })
    );
    expect(await gagnant.attendre((m) => m.type === 'CHRONO_REJECTED')).toMatchObject({ trackId: 1, reason: 'occupee' });

    // 5. État final vu par une nouvelle synchro : Joueur Un est toujours sur la piste 1
    autre.recus.length = 0;
    autre.envoyer({ type: 'REQUEST_INITIAL_SYNC', version: '1.9.0' });
    const fin = await autre.attendre((m) => m.type === 'CHRONO_ACTION' && m.message.type === 'TRACKS_STATE_SYNC');
    expect(fin.message.tracks[1]).toMatchObject({ participantId: 'p-1', participantName: 'Joueur Un', ownerJudgeId: idGagnant });

    // 6. Sur le laptop, « Libérer » rend la piste 2 (réservée, libre) disponible
    await page.keyboard.press('Escape');
    await allerSurRole(page, /Animateur d'Accueil/i);
    await page.getByRole('tab', { name: 'Pistes' }).click();
    autre.recus.length = 0;
    await page.getByRole('button', { name: /Libérer la piste 2 réservée/ }).click();
    const lib = await autre.attendre((m) => m.type === 'CHRONO_ACTION' && m.message.type === 'TRACK_RELEASE');
    expect(lib.message.trackId).toBe(2);
  } finally {
    await a.arreter();
    await b.arreter();
  }
  expect(sorties).toEqual([]);
});

test("Animateur Juge : aucune erreur « Réservation de vos pistes en cours » malgré 10 pistes périmées en mémoire ou aperçu Public", async ({
  page
}) => {
  test.setTimeout(60_000);
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));

  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('http://localhost:4173/');

  // Pré-remplir les 10 pistes avec d'anciennes réservations fantômes avant démarrage
  await page.evaluate(() => {
    const stale: Record<number, any> = {};
    for (let i = 1; i <= 10; i++) {
      stale[i] = {
        trackId: i,
        participantId: null,
        participantName: null,
        isRunning: false,
        startTime: null,
        elapsedBeforeStart: 0,
        ownerJudgeId: `fantome-${i}`,
        ownerJudgeName: `Ancien juge ${i}`
      };
    }
    localStorage.setItem('insertech_tracks_state', JSON.stringify(stale));
  });
  await page.reload();

  // Créer l'événement sur le PC et ouvrir/fermer l'onglet Public (ne doit pas casser subscribeTracksSync)
  await page.getByRole('button', { name: /Nouvel événement/i }).click();
  await page.getByRole('radio', { name: /Kiosque-concours/i }).click();
  await page.locator('#eventName').fill('Concours Réservation Résiliente');
  await page.getByPlaceholder('Ex. Montréal, QC').fill('Montréal');
  await page.getByRole('button', { name: "Créer l'activité" }).click();
  await page.waitForSelector('[role="tab"]', { timeout: 10000 });
  await page.getByRole('tab', { name: 'Public' }).click();
  await page.getByRole('tab', { name: 'Direct' }).click();

  // Basculer en tablette Animateur Juge avec de vieilles réservations encore présentes
  await page.addInitScript(() => {
    (window as any).androidBridge = { postMessage: () => {} };
  });
  await page.reload();
  await page.getByRole('button', { name: /Animateur Juge/i }).click();
  await page.locator('#mob-vol-displayName').fill('Marc Juge');
  await page.getByRole('button', { name: /M'enregistrer comme/i }).click();

  // Inscrire un joueur immédiatement : ne doit JAMAIS afficher « Réservation de vos pistes en cours »
  const inlineCard = page.getByTestId('judge-inline-register-card');
  await inlineCard.getByRole('button', { name: /Inscrire un joueur/i }).click();
  await page.locator('#juge-displayName').fill('Julie Gagné');
  await page.getByRole('button', { name: 'Suivant' }).click();
  await page.locator('#juge-phone').fill('514 555-8899');
  await page.getByRole('button', { name: 'Suivant' }).click();
  await page.locator('#juge-consentActivity').check();
  await page.getByRole('button', { name: 'Suivant' }).click();
  await page.getByRole('button', { name: /Inscrire et placer devant moi/i }).click();

  await expect(page.getByText(/Réservation de vos pistes en cours/i)).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Démarrer le chronomètre de Julie Gagné' })).toBeVisible();

  expect(errors).toEqual([]);
});

test('Juges : attribution dynamique (autoAllocate) résout les collisions et isole les pistes entre événements', async ({
  page
}) => {
  test.setTimeout(90_000);
  const tablettes: FakeTablette[] = [];
  const { code, cle, sorties } = await preparerPcHote(page, () => tablettes, 47998);
  const t1 = new FakeTablette(code, cle, 'Juge 1');
  const t2 = new FakeTablette(code, cle, 'Juge 2');
  tablettes.push(t1, t2);
  await t1.demarrer();
  await t2.demarrer();
  try {
    await expect(page.getByText('Connectée', { exact: true })).toHaveCount(2, { timeout: 15_000 });
    t1.envoyer({ type: 'REQUEST_INITIAL_SYNC', version: '1.10.13' });
    const sync1 = await t1.attendre((m) => m.type === 'INITIAL_SYNC');
    const eventAId = sync1.payload.event.id;
    t2.envoyer({ type: 'REQUEST_INITIAL_SYNC', version: '1.10.13' });
    await t2.attendre((m) => m.type === 'INITIAL_SYNC');

    // 1. Les deux juges demandent tous deux la Piste 1 avec autoAllocate: true -> zéro CHRONO_REJECTED !
    t1.recus.length = 0;
    t2.recus.length = 0;
    t1.envoyer(
      action({
        type: 'TRACK_ASSIGN',
        trackId: 1,
        autoAllocate: true,
        participantId: 'p-auto-1',
        participantName: 'Alice Auto',
        eventId: eventAId,
        judgeId: 'juge-auto-1',
        judgeName: 'Juge 1'
      })
    );
    t2.envoyer(
      action({
        type: 'TRACK_ASSIGN',
        trackId: 1,
        autoAllocate: true,
        participantId: 'p-auto-2',
        participantName: 'Bob Auto',
        eventId: eventAId,
        judgeId: 'juge-auto-2',
        judgeName: 'Juge 2'
      })
    );

    const etatRealloue = await Promise.race([
      t1.attendre((m) => m.type === 'CHRONO_ACTION' && m.message.type === 'TRACKS_STATE_SYNC'),
      t2.attendre((m) => m.type === 'CHRONO_ACTION' && m.message.type === 'TRACKS_STATE_SYNC')
    ]);
    t1.envoyer({ type: 'PING' });
    t2.envoyer({ type: 'PING' });
    await Promise.all([
      t1.attendre((m) => m.type === 'PONG'),
      t2.attendre((m) => m.type === 'PONG')
    ]);
    expect(t1.recus.filter((m) => m.type === 'CHRONO_REJECTED')).toHaveLength(0);
    expect(t2.recus.filter((m) => m.type === 'CHRONO_REJECTED')).toHaveLength(0);

    const piste1 = etatRealloue.message.tracks[1];
    const piste2 = etatRealloue.message.tracks[2];
    expect([piste1.participantName, piste2.participantName].sort()).toEqual(['Alice Auto', 'Bob Auto']);

    // 2. Assigner sur Piste 1 d'un second événement B -> complètement isolé, zéro conflit avec Piste 1 de A
    t1.recus.length = 0;
    t1.envoyer(
      action({
        type: 'TRACK_ASSIGN',
        trackId: 1,
        autoAllocate: true,
        participantId: 'p-evt-b',
        participantName: 'Camille EvtB',
        eventId: 'evt-concours-b',
        judgeId: 'juge-auto-1',
        judgeName: 'Juge 1'
      })
    );
    t1.envoyer({ type: 'PING' });
    await t1.attendre((m) => m.type === 'PONG');
    expect(t1.recus.filter((m) => m.type === 'CHRONO_REJECTED')).toHaveLength(0);

    t2.recus.length = 0;
    t2.envoyer({ type: 'REQUEST_INITIAL_SYNC', version: '1.10.13', eventId: eventAId });
    const checkA = await t2.attendre((m) => m.type === 'CHRONO_ACTION' && m.message.type === 'TRACKS_STATE_SYNC');
    expect([checkA.message.tracks[1].participantName, checkA.message.tracks[2].participantName].sort()).toEqual([
      'Alice Auto',
      'Bob Auto'
    ]);
  } finally {
    await t1.arreter();
    await t2.arreter();
  }
  expect(sorties).toEqual([]);
});
