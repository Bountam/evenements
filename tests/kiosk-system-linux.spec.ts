import { expect, test } from '@playwright/test';
import { creerEvenement } from './helpers/adminNav';

test('Poste Kiosque X40 : Wi-Fi, double écran HDMI, audio PipeWire, alimentation et titre Écran Public', async ({
  page
}) => {
  test.setTimeout(45_000);
  const erreurs: string[] = [];
  page.on('pageerror', (e) => erreurs.push(e.message));

  let wifiConnectPayload: any = null;
  let displayModePayload: any = null;
  let audioPayloads: any[] = [];
  let powerPayload: any = null;

  const statusState = {
    ok: true,
    available: true,
    platform: 'linux',
    hostname: 'X40-Hote-1',
    batteryPct: 87,
    onAcPower: true,
    network: {
      wifiEnabled: true,
      activeSsid: 'Insertech-Event',
      activeWifiDevice: 'wlan0',
      ipAddress: '192.168.1.42'
    },
    audio: {
      volumePct: 65,
      muted: false,
      defaultSink: 'alsa_output.pci-0000_00_1f.3.analog-stereo',
      sinks: [
        {
          name: 'alsa_output.pci-0000_00_1f.3.analog-stereo',
          description: 'Haut-parleurs intégrés',
          isDefault: true
        },
        {
          name: 'alsa_output.pci-0000_00_1f.3.hdmi-stereo',
          description: 'Sortie TV HDMI',
          isDefault: false
        }
      ]
    },
    displays: [
      {
        name: 'eDP-1',
        description: 'Écran portable',
        enabled: true,
        width: 1920,
        height: 1080,
        x: 0,
        y: 0
      },
      {
        name: 'HDMI-A-1',
        description: 'TV Salle',
        enabled: true,
        width: 1920,
        height: 1080,
        x: 1920,
        y: 0
      }
    ]
  };

  await page.route('http://127.0.0.1:47615/**', async (route) => {
    const req = route.request();
    const parsedUrl = new globalThis.URL(req.url());
    const pathname = parsedUrl.pathname;
    const cors = {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, HEAD, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Range',
      'Access-Control-Expose-Headers': 'Content-Range, Accept-Ranges, Content-Length'
    };

    if (req.method() === 'OPTIONS') {
      await route.fulfill({ status: 204, headers: cors, body: '' });
      return;
    }

    if (pathname === '/ping') {
      await route.fulfill({
        status: 200,
        headers: { ...cors, 'Content-Type': 'application/json' },
        body: JSON.stringify({ ok: true, backend: 'sqlite' })
      });
      return;
    }

    if (pathname === '/snapshot') {
      await route.fulfill({
        status: 200,
        headers: { ...cors, 'Content-Type': 'application/json' },
        body: req.method() === 'GET' ? JSON.stringify({ tables: {} }) : JSON.stringify({ ok: true })
      });
      return;
    }

    if (pathname === '/tablettes') {
      await route.fulfill({
        status: 200,
        headers: { ...cors, 'Content-Type': 'application/json' },
        body: JSON.stringify({ tablettes: [] })
      });
      return;
    }

    if (pathname === '/public-media/list') {
      await route.fulfill({
        status: 200,
        headers: { ...cors, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ok: true,
          ffmpegAvailable: true,
          items: { 'video-1': null, 'video-2': null },
          jobs: { 'video-1': null, 'video-2': null }
        })
      });
      return;
    }

    if (pathname === '/system/status') {
      await route.fulfill({
        status: 200,
        headers: { ...cors, 'Content-Type': 'application/json' },
        body: JSON.stringify(statusState)
      });
      return;
    }

    if (pathname === '/system/wifi/scan') {
      await route.fulfill({
        status: 200,
        headers: { ...cors, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ok: true,
          available: true,
          networks: [
            { ssid: 'Insertech-Event', signal: 92, security: 'WPA2', inUse: true },
            { ssid: 'MarcheNoel-Salle', signal: 78, security: 'WPA2', inUse: false }
          ]
        })
      });
      return;
    }

    if (pathname === '/system/wifi/connect') {
      wifiConnectPayload = JSON.parse(req.postData() || '{}');
      statusState.network.activeSsid = wifiConnectPayload.ssid;
      await route.fulfill({
        status: 200,
        headers: { ...cors, 'Content-Type': 'application/json' },
        body: JSON.stringify({ ok: true, ssid: wifiConnectPayload.ssid })
      });
      return;
    }

    if (pathname === '/system/displays/apply') {
      displayModePayload = JSON.parse(req.postData() || '{}');
      await route.fulfill({
        status: 200,
        headers: { ...cors, 'Content-Type': 'application/json' },
        body: JSON.stringify(statusState)
      });
      return;
    }

    if (pathname === '/system/audio/volume') {
      const payload = JSON.parse(req.postData() || '{}');
      audioPayloads.push(payload);
      if (payload.sink) {
        statusState.audio.defaultSink = payload.sink;
        statusState.audio.sinks = statusState.audio.sinks.map((s) => ({
          ...s,
          isDefault: s.name === payload.sink
        }));
      }
      if (typeof payload.volumePct === 'number') {
        statusState.audio.volumePct = payload.volumePct;
      }
      await route.fulfill({
        status: 200,
        headers: { ...cors, 'Content-Type': 'application/json' },
        body: JSON.stringify(statusState)
      });
      return;
    }

    if (pathname === '/system/power') {
      powerPayload = JSON.parse(req.postData() || '{}');
      await route.fulfill({
        status: 200,
        headers: { ...cors, 'Content-Type': 'application/json' },
        body: JSON.stringify({ ok: true, action: powerPayload.action })
      });
      return;
    }

    await route.fulfill({ status: 404, headers: cors, body: JSON.stringify({ ok: false }) });
  });

  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('http://localhost:4173/?stockage=47615&cle=testcle');
  await creerEvenement(page, /Kiosque-concours/, 'Test X40 CI');

  await page.getByRole('tab', { name: 'Réglages' }).click();
  await page.getByRole('button', { name: /Poste Kiosque/i }).click();

  // 1. État du poste X40
  await expect(page.getByText('X40-Hote-1')).toBeVisible();
  await expect(page.getByText('192.168.1.42')).toBeVisible();
  await expect(page.getByText('87% (secteur)')).toBeVisible();
  await expect(page.getByText('eDP-1 (1920×1080)')).toBeVisible();
  await expect(page.getByText('HDMI-A-1 (1920×1080)')).toBeVisible();

  // 2. Scan et connexion Wi-Fi
  await page.getByTestId('btn-kiosk-wifi-scan').click();
  await expect(page.getByText('MarcheNoel-Salle')).toBeVisible();
  await page.getByRole('button', { name: 'Choisir' }).click();
  await page.locator('#kiosk-wifi-password').fill('SecretNoel2026');
  await page.getByRole('button', { name: 'Connecter', exact: true }).click();
  await expect.poll(() => wifiConnectPayload).toEqual({
    ssid: 'MarcheNoel-Salle',
    password: 'SecretNoel2026'
  });

  // 3. Double écran étendu
  await page.getByTestId('btn-kiosk-display-extend').click();
  await expect.poll(() => displayModePayload).toEqual({ mode: 'extend' });

  // 4. Sortie audio HDMI
  await page.getByTestId('select-kiosk-audio-sink').selectOption('alsa_output.pci-0000_00_1f.3.hdmi-stereo');
  await expect
    .poll(() => audioPayloads.some((p) => p.sink === 'alsa_output.pci-0000_00_1f.3.hdmi-stereo'))
    .toBe(true);

  // 5. Extinction confirmée (sauvegarde SQLite + POST /system/power)
  await page.getByRole('button', { name: 'Éteindre le poste' }).click();
  const dialog = page.getByRole('alertdialog', { name: /Éteindre le poste X40/i });
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: 'Éteindre' }).click();
  await expect.poll(() => powerPayload).toEqual({ action: 'poweroff' });

  // 6. Fenêtre ?vue=public définit le titre reconnu par labwc pour le plein écran HDMI
  const publicPage = await page.context().newPage();
  publicPage.on('pageerror', (e) => erreurs.push(e.message));
  await publicPage.goto('http://localhost:4173/?vue=public');
  await expect.poll(async () => publicPage.title()).toBe('Écran Public — Insertech');
  await publicPage.close();

  expect(erreurs).toEqual([]);
});
