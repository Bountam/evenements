import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';

const GITHUB_RELEASE_API = 'https://api.github.com/repos/Bountam/evenements/releases/latest';
const CURRENT_VER: string = JSON.parse(readFileSync('package.json', 'utf8')).version;
const [CUR_MAJOR, CUR_MINOR] = CURRENT_VER.split('.').map(Number);
const NEXT_VER = `${CUR_MAJOR}.${CUR_MINOR + 1}.0`;
const NEXT_PATCH_VER = `${CUR_MAJOR}.${CUR_MINOR + 1}.1`;
const PRERELEASE_VER = `${CUR_MAJOR + 8}.9.9`;
const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

async function clickCheckUpdates(page: import('@playwright/test').Page) {
  await page.getByTestId('tower-nav-systeme').click();
  await page.getByRole('button', { name: 'Rechercher une mise à jour' }).click();
}

function makeReleasePayload(overrides: Record<string, any> = {}) {
  const tag = overrides.tag_name ?? `v${NEXT_VER}`;
  const ver = String(tag).replace(/^[vV]/, '');
  return {
    tag_name: tag,
    name: `Release ${tag}`,
    draft: false,
    prerelease: false,
    html_url: `https://github.com/Bountam/evenements/releases/tag/${tag}`,
    published_at: '2026-10-16T12:00:00Z',
    body: '- Ajout de la détection de mises à jour (#35)\n- Vérification SHA-256 des paquets',
    assets: [
      {
        name: `InsertechEvenements-Setup-${ver}.exe`,
        browser_download_url: `https://github.com/Bountam/evenements/releases/download/${tag}/InsertechEvenements-Setup-${ver}.exe`
      },
      {
        name: 'InsertechEvenements-Android.apk',
        browser_download_url: `https://github.com/Bountam/evenements/releases/download/${tag}/InsertechEvenements-Android.apk`
      },
      {
        name: 'SHA256SUMS.txt',
        browser_download_url: `https://github.com/Bountam/evenements/releases/download/${tag}/SHA256SUMS.txt`
      }
    ],
    ...overrides
  };
}

test('Mise à jour — nouvelle version détectée, pastille, Plus tard et Ignorer cette version', async ({ page }) => {
  let currentTag = `V${NEXT_VER}`; // Casse majuscule V aussi supportée
  await page.route(GITHUB_RELEASE_API, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(makeReleasePayload({ tag_name: currentTag }))
    });
  });

  let apiCalls = 0;
  page.on('request', (req) => {
    if (req.url().startsWith(GITHUB_RELEASE_API)) apiCalls++;
  });
  await page.goto('http://localhost:4173/');

  // Aucun appel à internet au lancement : la vérification se fait seulement à la demande, 100 % inline (zéro modale)
  const releaseHeading = page.getByText(`Version ${NEXT_VER} disponible`);
  const systemNav = page.getByTestId('tower-nav-systeme');
  await expect(page.getByRole('heading', { name: 'Tour de contrôle' })).toBeVisible();
  await page.waitForTimeout(500);
  expect(apiCalls).toBe(0);
  await expect(releaseHeading).toBeHidden();
  await expect(page.locator('dialog[open]')).toHaveCount(0);

  // Panneau inline ouvert dans Système par le bouton, avec les notes et le lien vers la release (sans <dialog>)
  await clickCheckUpdates(page);
  await expect(page.locator('dialog[open]')).toHaveCount(0);
  await expect(releaseHeading).toBeVisible();
  await expect(page.getByText('Ajout de la détection de mises à jour (#35)')).toBeVisible();
  const releaseLink = page.getByRole('link', { name: 'Voir la release sur GitHub' });
  await expect(releaseLink).toHaveAttribute('href', `https://github.com/Bountam/evenements/releases/tag/V${NEXT_VER}`);
  await expect(page.getByRole('button', { name: 'Mettre à jour' })).toBeEnabled();

  // Naviguer sur un autre pôle : la pastille reste dans le rail Système et ramène au panneau inline
  await page.getByTestId('tower-nav-evenements').click();
  await expect(systemNav).toContainText(`v${NEXT_VER}`);
  await systemNav.click();
  await expect(releaseHeading).toBeVisible();

  // « Plus tard » masque cette version pendant 24 h (pastille et bloc inline absents immédiatement et au rechargement)
  await page.getByRole('button', { name: 'Plus tard' }).click();
  await expect(releaseHeading).toBeHidden();
  await expect(systemNav).not.toContainText(`v${NEXT_VER}`);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Tour de contrôle' })).toBeVisible();
  await expect(systemNav).not.toContainText(`v${NEXT_VER}`);
  await expect(releaseHeading).toBeHidden();

  // Le bouton « Rechercher une mise à jour » réaffiche le bloc inline même après « Plus tard »
  await clickCheckUpdates(page);
  await expect(releaseHeading).toBeVisible();

  // « Ignorer cette version » masque NEXT_VER jusqu'à la version suivante
  await page.getByRole('button', { name: 'Ignorer cette version' }).click();
  await expect(releaseHeading).toBeHidden();
  await expect(systemNav).not.toContainText(`v${NEXT_VER}`);
  await page.reload();
  await expect(releaseHeading).toBeHidden();

  // Une version suivante (NEXT_PATCH_VER) n'est pas ignorée et s'affiche inline sans modale
  currentTag = `v${NEXT_PATCH_VER}`;
  await page.reload();
  await clickCheckUpdates(page);
  await expect(page.locator('dialog[open]')).toHaveCount(0);
  await expect(page.getByText(`Version ${NEXT_PATCH_VER} disponible`)).toBeVisible();
});

test('Mise à jour — version identique, pré-version, hors ligne et limite atteinte', async ({ page }) => {
  let mode: 'same' | 'prerelease' | 'rate_limit' | 'offline' = 'same';

  await page.route(GITHUB_RELEASE_API, async (route) => {
    if (mode === 'offline') {
      await route.abort('failed');
      return;
    }
    if (mode === 'rate_limit') {
      await route.fulfill({ status: 403, contentType: 'application/json', body: JSON.stringify({ message: 'API rate limit exceeded' }) });
      return;
    }
    if (mode === 'prerelease') {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(makeReleasePayload({ tag_name: `v${PRERELEASE_VER}`, prerelease: true }))
      });
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(makeReleasePayload({ tag_name: `v${CURRENT_VER}` }))
    });
  });

  // 1. Version identique : rien ne s'affiche au lancement ; recherche manuelle informe l'utilisateur
  await page.goto('http://localhost:4173/');
  await expect(page.getByRole('heading', { name: 'Tour de contrôle' })).toBeVisible();
  await expect(page.getByTestId('tower-nav-systeme')).not.toContainText(new RegExp(`v${escapeRegex(CURRENT_VER)}`));

  await clickCheckUpdates(page);
  await expect(page.locator('dialog[open]')).toHaveCount(0);
  await expect(page.getByText(/Vous utilisez déjà la dernière version/)).toBeVisible();

  // 2. Pré-version ignorée
  mode = 'prerelease';
  await clickCheckUpdates(page);
  await expect(page.getByText(new RegExp(`Version ${escapeRegex(PRERELEASE_VER)} disponible`))).toBeHidden();

  // 3. Limite GitHub atteinte : silence au lancement, message clair en recherche manuelle
  mode = 'rate_limit';
  await page.reload();
  await expect(page.getByText(/Version .* disponible/)).toHaveCount(0);
  await clickCheckUpdates(page);
  await expect(page.getByText(/Limite de vérifications GitHub atteinte/)).toBeVisible();

  // 4. Hors ligne : silence au lancement, message clair en recherche manuelle
  mode = 'offline';
  await page.reload();
  await expect(page.getByText(/Version .* disponible/)).toHaveCount(0);
  await clickCheckUpdates(page);
  await expect(page.getByText(/Impossible de vérifier les mises à jour hors ligne/)).toBeVisible();
});

test('Mise à jour — bloquée pendant un chrono en cours ou une session active', async ({ page }) => {
  await page.route(GITHUB_RELEASE_API, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(makeReleasePayload({ tag_name: `v${NEXT_VER}` }))
    });
  });

  // Simuler un chrono en cours dans localStorage
  await page.addInitScript(() => {
    localStorage.setItem(
      'insertech_tracks_state',
      JSON.stringify({
        1: { trackId: 1, participantId: 'p-1', participantName: 'Alex', isRunning: true, startTime: Date.now() - 5000, elapsedBeforeStart: 0 }
      })
    );
  });

  await page.goto('http://localhost:4173/');
  await clickCheckUpdates(page);
  await expect(page.locator('dialog[open]')).toHaveCount(0);
  await expect(page.getByText(`Version ${NEXT_VER} disponible`)).toBeVisible();
  await expect(page.getByText('Termine la session pour mettre à jour')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Mettre à jour' })).toBeDisabled();
});
