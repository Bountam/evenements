import { expect, test } from '@playwright/test';
import { deflateSync } from 'node:zlib';
import { GUIDES_LOCAUX } from '../src/data/guidesLocaux';
import { BIOS_KEYS_CATALOG, ERROR_CODES_CATALOG, QUICK_COMMANDS_CATALOG } from '../src/data/boiteAOutils';
import { DIAGNOSTIC_DECISION_TREES } from '../src/data/arbresDiagnostic';
import { fuzzySearchOfflineGuides } from '../src/utils/encyclopedieSearch';
import { FakeTablette } from './helpers/fakeTablette';
import { preparerPcHote } from './helpers/pcHote';

const URL = 'http://localhost:4173/';

const SIMULATE_ANDROID = () => {
  (window as any).androidBridge = { postMessage: () => {} };
};

function makeTestPng(width: number, height: number): Buffer {
  const crcTable = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  const crc = (buf: Buffer) => {
    let c = 0xffffffff;
    for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const bloc = (type: string, data: Buffer) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type), data]);
    const c = Buffer.alloc(4);
    c.writeUInt32BE(crc(td));
    return Buffer.concat([len, td, c]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  const rows = Buffer.alloc((width * 3 + 1) * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) rows.set([38, 124, 180], y * (width * 3 + 1) + 1 + x * 3);
  }
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    bloc('IHDR', ihdr),
    bloc('IDAT', deflateSync(rows)),
    bloc('IEND', Buffer.alloc(0))
  ]);
}

test('Recherche floue FR/EN, synonymes BSOD et fautes de frappe sur les 53 fiches', () => {
  expect(GUIDES_LOCAUX.length).toBeGreaterThanOrEqual(50);

  const bySynonym = fuzzySearchOfflineGuides('fan noise overheating', GUIDES_LOCAUX);
  expect(bySynonym.some((g) => g.id === 'local-portable-surchauffe')).toBe(true);

  const byTypo = fuzzySearchOfflineGuides('baterie gonflee', GUIDES_LOCAUX);
  expect(byTypo.some((g) => g.id === 'local-portable-batterie-gonflee')).toBe(true);

  const byBsod = fuzzySearchOfflineGuides('ecran bleu windows 0x7b', GUIDES_LOCAUX);
  expect(byBsod.some((g) => g.id === 'local-win-bsod' || g.id === 'local-win-winre-demarrage')).toBe(true);

  const valid = new Set(GUIDES_LOCAUX.map((g) => g.id));
  const broken: string[] = [];
  for (const item of [...BIOS_KEYS_CATALOG, ...QUICK_COMMANDS_CATALOG, ...ERROR_CODES_CATALOG]) {
    if (item.guideId && !valid.has(item.guideId)) broken.push(item.guideId);
  }
  for (const tree of DIAGNOSTIC_DECISION_TREES) {
    for (const gid of tree.checklistGuideIds || []) if (!valid.has(gid)) broken.push(gid);
    for (const step of tree.checklistSteps || []) {
      if (step.recommendedGuideId && !valid.has(step.recommendedGuideId)) broken.push(step.recommendedGuideId);
    }
    for (const node of Object.values(tree.nodes)) {
      if (node.type === 'leaf') {
        for (const gid of node.recommendedGuideIds || []) if (!valid.has(gid)) broken.push(gid);
      }
    }
  }
  expect(broken).toEqual([]);
});

test('Cockpit Réparateur complet : diagnostic multi-choix, pont, boîte à outils 3s, lecteur hybride, notes et éditeur Markdown', async ({
  page
}) => {
  test.setTimeout(90_000);
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));

  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(URL);

  // 1. Créer un Réparothon + inscrire un ThinkPad T480 (Ne démarre pas)
  await page.getByRole('radio', { name: /^Réparothon/ }).click();
  await page.locator('#eventName').fill('Réparothon Encyclopédie E2E');
  await page.getByPlaceholder('Ex. Montréal, QC').fill('Montréal');
  await page.getByRole('button', { name: "Créer l'activité" }).click();

  await page.getByRole('group', { name: "Catégorie d'appareil" }).getByRole('button', { name: 'Portable' }).click();
  await page.getByRole('group', { name: "Marque de l'appareil" }).getByRole('button', { name: 'Lenovo' }).click();
  await page.getByRole('group', { name: 'Gamme ou modèle' }).getByRole('button', { name: 'ThinkPad' }).click();
  await page.getByRole('group', { name: 'Domaine du problème' }).getByRole('button', { name: /Problème Matériel/i }).click();
  await page.getByRole('group', { name: "Symptômes de l'appareil" }).getByRole('button', { name: /Ne démarre pas \/ Alimentation/i }).click();
  await page.getByRole('button', { name: /^Continuer/i }).click();
  await page.getByRole('button', { name: /^Continuer/i }).click();
  await page.getByRole('button', { name: /Inscrire le participant/i }).click();

  await page.locator('#rp-displayName').fill('Lucie Pelletier');
  await page.getByRole('button', { name: 'Suivant' }).click();
  await page.locator('#rp-phone').fill('514 555-9900');
  await page.getByRole('button', { name: 'Suivant' }).click();
  await page.locator('#rp-consentActivity').check();
  await page.getByRole('button', { name: /Valider et enregistrer 1 appareil/i }).click();
  await expect(page.getByText('Appareil enregistré pour Lucie Pelletier !')).toBeVisible();

  // 2. Basculer en mode tablette Réparateur et prendre l'appareil
  await page.addInitScript(SIMULATE_ANDROID);
  await page.reload();
  await page.getByRole('button', { name: /Animateur Réparateur/i }).click();
  await page.getByRole('button', { name: /Alexandre Tremblay/i }).click();

  await page
    .getByTestId('appareil-en-attente')
    .filter({ hasText: 'Lucie Pelletier' })
    .getByRole('button', { name: /Prendre cet appareil/i })
    .click();

  // 3. Pilule BIOS auto-détectée sur ThinkPad dans le bandeau 2 lignes -> ouvre Boîte à outils 3s filtrée
  const banner = page.getByRole('region', { name: "Fiche technique de l'appareil" });
  await banner.getByRole('button', { name: /BIOS : F1/i }).click();
  await expect(page.getByRole('tab', { name: 'Boîte à outils' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('#panel-ticket-tools').getByText('Lenovo ThinkPad', { exact: true })).toBeVisible();

  // Vérifier onglet Commandes + mode Agrandir 1 mètre + Codes d'erreur -> Ouvrir la fiche
  await page.getByRole('tab', { name: /Commandes/i }).click();
  await page.getByRole('button', { name: /Agrandir la commande/i }).first().click();
  const cmdDialog = page.getByRole('dialog');
  await expect(cmdDialog.locator('code').first()).toBeVisible();
  await cmdDialog.getByRole('button', { name: 'Fermer', exact: true }).click();

  await page.getByRole('tab', { name: /Codes d’erreur/i }).click();
  await page.getByLabel('Rechercher dans la boîte à outils').fill('INACCESSIBLE_BOOT_DEVICE');
  await expect(page.getByText('Disque de démarrage inaccessible')).toBeVisible();
  await page.getByRole('button', { name: /Ouvrir la fiche/i }).first().click();

  // L'ouverture depuis Boîte à outils bascule sur Encyclopédie et ouvre directement la fiche + bascule Vue liste / Mode Focus
  await expect(page.getByRole('tab', { name: 'Encyclopédie' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByText('Fiche Insertech')).toBeVisible();
  await page.getByRole('button', { name: 'Retour aux fiches' }).click();

  // Chercher une fiche avec schéma SVG + tiroir "Voir l’explication / le piège" + Note d'atelier + Vote
  await page.getByLabel("Rechercher dans l'encyclopédie").fill('nvme');
  await page.getByRole('button', { name: /Portable lent : remplacer le disque dur par un SSD/i }).click();
  await page.getByRole('button', { name: /Voir l’explication \/ le piège/i }).first().click();
  await expect(page.getByText(/un emplacement M\.2 d’ancien portable/i)).toBeVisible();
  await page.getByRole('button', { name: /Agrandir le schéma/i }).click();
  await expect(page.getByRole('dialog', { name: /Clés M\.2/i })).toBeVisible();
  await page.getByRole('dialog').getByRole('button', { name: 'Fermer', exact: true }).click();

  // Publier une note d'atelier et voter "À améliorer"
  await page.getByRole('button', { name: 'Ajouter une note' }).click();
  await page.getByPlaceholder(/Attention à la nappe/i).fill('Penser à couper le TPM avant clonage ThinkPad T480');
  await page.getByRole('button', { name: 'Publier pour l’équipe' }).click();
  await expect(page.getByText('Note partagée en direct avec toute l’équipe !')).toBeVisible();

  await page.getByRole('button', { name: 'À améliorer' }).click();
  await page.getByRole('button', { name: 'Manque une étape' }).click();
  await page.getByRole('button', { name: 'Envoyer le retour' }).click();
  await expect(page.getByText(/Merci ! Ton retour a été enregistré/i)).toBeVisible();

  // 4. Retourner sur Diagnostic : tester pont inter-arbres + fil d'Ariane cliquable + "Je ne sais pas" + pré-remplissage bilan
  await page.getByRole('tab', { name: 'Diagnostic' }).click();
  const diag = page.getByRole('region', { name: 'Diagnostic guidé interactif' });
  await diag.getByRole('button', { name: /Ventilateur ou clavier s’allume/i }).click();
  // Pont inter-arbres vers Écran / Affichage + fil d'Ariane cliquable
  await expect(diag.getByTestId('piste-active-badge')).toContainText(/Écran \/ Affichage/i);
  const crumb = diag.getByLabel('Fil du diagnostic').getByRole('button').first();
  await expect(crumb).toBeVisible();
  await crumb.click();
  await expect(diag.getByTestId('piste-active-badge')).toContainText(/Ne démarre pas/i);

  // Chemin vers feuille avec reportPreset ("Bloc d'alimentation / Chargeur")
  await diag.getByRole('button', { name: /Aucun voyant, aucun bruit/i }).click();
  await diag.getByRole('button', { name: /Non : 0 V ou faux contact/i }).click();
  await expect(diag.getByText(/Bloc d’alimentation \/ chargeur du participant défectueux/i)).toBeVisible();

  // Vérifier que Terminer la réparation pré-remplit automatiquement résultat, note et suite
  await page.getByRole('button', { name: /Terminer la réparation/i }).click();
  await expect(page.getByRole('button', { name: /Réparable \(pièce à commander\)/i })).toHaveClass(/bg-primary/);
  await page.getByRole('button', { name: /Réparable \(pièce à commander\)/i }).click();
  await expect(page.getByPlaceholder('Note complémentaire (optionnel)')).toHaveValue(/Bloc d’alimentation/i);
  await page.getByRole('button', { name: /Revenir à la fiche/i }).click();

  // 5. Repasser sur Laptop Admin -> Ouvrir Bibliothèque de guides hors-ligne -> Notes & Retours -> Promouvoir en fiche -> Éditeur Markdown + Aperçu en direct
  await page.evaluate(() => {
    delete (window as any).androidBridge;
  });
  await page.addInitScript(() => {
    delete (window as any).androidBridge;
  });
  await page.reload();
  await page.getByRole('button', { name: 'Plus' }).click();
  await page.getByRole('button', { name: 'Bibliothèque de guides hors-ligne' }).click();

  await page.getByRole('tab', { name: /Notes & Retours/i }).click();
  await expect(page.getByText('Penser à couper le TPM avant clonage ThinkPad T480')).toBeVisible();
  await page.getByRole('button', { name: 'Promouvoir en fiche' }).first().click();

  await expect(page.getByLabel('Contenu Markdown de la fiche')).toBeVisible();
  await page.getByRole('button', { name: 'Aperçu en direct' }).click();
  await expect(page.getByText(/Point clé relevé en atelier/i)).toBeVisible();
  await page.getByRole('button', { name: 'Enregistrer la fiche' }).click();
  await expect(page.getByText(/Astuce atelier : Lenovo ThinkPad/i)).toBeVisible();

  expect(errors).toEqual([]);
});

test('Archives Kiwix (.zim) : relayées par le PC hôte vers tablette (recherche, article HTML et image locale compressée)', async ({
  page
}) => {
  test.setTimeout(90_000);
  const tablettes: FakeTablette[] = [];
  const { code, cle, sorties } = await preparerPcHote(page, () => tablettes, 47997, 'Réparothon Kiwix');

  const PNG_BYTES = makeTestPng(64, 48);
  await page.route('http://127.0.0.1:47997/encyclopedie/**', async (route) => {
    const url = new globalThis.URL(route.request().url());
    const cors = { 'Access-Control-Allow-Origin': '*' };
    if (url.pathname === '/encyclopedie/statut') {
      return route.fulfill({
        headers: cors,
        contentType: 'application/json',
        body: JSON.stringify({
          engineAvailable: true,
          running: true,
          dir: 'C:\\Users\\Test\\AppData\\Local\\InsertechEvenements\\encyclopedie',
          archives: [
            {
              id: 'ifixit_fr_all_maxi',
              fileName: 'ifixit_fr_all_maxi.zim',
              name: 'ifixit fr all maxi',
              category: 'ifixit',
              lang: 'fr',
              sizeBytes: 1200000000
            }
          ]
        })
      });
    }
    if (url.pathname === '/encyclopedie/recherche') {
      return route.fulfill({
        headers: cors,
        contentType: 'application/json',
        body: JSON.stringify({
          hits: [
            {
              zimId: 'ifixit_fr_all_maxi',
              path: 'A/Batterie_ThinkPad',
              title: 'Remplacement batterie ThinkPad (Archive ZIM)',
              snippet: 'Archive locale : ifixit fr all maxi',
              category: 'ifixit',
              lang: 'fr',
              archiveName: 'ifixit fr all maxi'
            }
          ]
        })
      });
    }
    if (url.pathname === '/encyclopedie/article') {
      return route.fulfill({
        headers: cors,
        contentType: 'application/json',
        body: JSON.stringify({
          ok: true,
          zimId: 'ifixit_fr_all_maxi',
          path: 'A/Batterie_ThinkPad',
          category: 'ifixit',
          lang: 'fr',
          archiveName: 'ifixit fr all maxi',
          html: `<!doctype html><html><body>
            <h1>Remplacement batterie ThinkPad</h1>
            <div class="guide-introduction"><p>Guide extrait de l'archive Kiwix.</p></div>
            <div class="step">
              <h2>Retirer les vis</h2>
              <img src="../I/vis.png" />
              <ul class="step-lines"><li class="caution">Couper le secteur.</li></ul>
            </div>
          </body></html>`
        })
      });
    }
    if (url.pathname === '/encyclopedie/media') {
      return route.fulfill({
        status: 200,
        headers: cors,
        contentType: 'image/png',
        body: PNG_BYTES
      });
    }
    return route.fulfill({ status: 404, headers: cors, body: '{"ok":false}' });
  });

  const t = new FakeTablette(code, cle, 'Réparateur');
  tablettes.push(t);
  await t.demarrer();

  try {
    await expect(page.getByText('Connectée', { exact: true })).toHaveCount(1, { timeout: 15_000 });

    t.envoyer({ type: 'ZIM_REQUEST', requestId: 'z1', kind: 'status' });
    const st = await t.attendre((m) => m.type === 'ZIM_RESULT' && m.requestId === 'z1');
    expect(st.ok).toBe(true);
    expect(st.status.running).toBe(true);
    expect(st.status.archives[0].id).toBe('ifixit_fr_all_maxi');

    t.envoyer({ type: 'ZIM_REQUEST', requestId: 'z2', kind: 'search', query: 'ThinkPad', category: 'all' });
    const sr = await t.attendre((m) => m.type === 'ZIM_RESULT' && m.requestId === 'z2');
    expect(sr.ok).toBe(true);
    expect(sr.hits[0].title).toContain('Archive ZIM');

    t.envoyer({
      type: 'ZIM_REQUEST',
      requestId: 'z3',
      kind: 'article',
      zimId: 'ifixit_fr_all_maxi',
      path: 'A/Batterie_ThinkPad'
    });
    const art = await t.attendre((m) => m.type === 'ZIM_RESULT' && m.requestId === 'z3');
    expect(art.ok).toBe(true);
    expect(art.article.title).toBe('Remplacement batterie ThinkPad');
    expect(art.article.steps[0].images[0].path).toBe('I/vis.png');
    expect(JSON.stringify(art)).not.toContain('http://127.0.0.1');

    const img = await t.attendre((m) => m.type === 'ZIM_IMAGE' && m.requestId === 'z3');
    expect(img.stepIndex).toBe(0);
    expect(img.imageIndex).toBe(0);
    expect(img.dataUrl).toMatch(/^data:image\/jpeg;base64,/);

    expect(sorties).toEqual([]);
  } finally {
    await t.arreter();
  }
});
