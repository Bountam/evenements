import { expect, test, type Page } from '@playwright/test';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { creerEvenement } from './helpers/adminNav';
import QRCode from 'qrcode';

// La tablette rejoint l'événement en scannant le QR affiché par le PC hôte. La caméra est simulée :
// getUserMedia rend un flux dessiné à partir de l'image du QR (window.__imageQr).
const URL = pathToFileURL(path.resolve('dist/index.html')).href;

const TABLETTE_AVEC_CAMERA = () => {
  (window as any).androidBridge = { postMessage: () => {} };
  // Plugin natif ServeurLocal simulé par le pont de Capacitor : il démarre et note les appels
  const appels: Array<{ methode: string; options: any }> = [];
  (window as any).__appelsServeur = appels;
  const methodes = ['demarrer', 'majFiche', 'envoyer', 'fermer', 'arreter', 'infos', 'removeListener'];
  (window as any).Capacitor = {
    PluginHeaders: [
      { name: 'ServeurLocal', methods: [...methodes.map((name) => ({ name, rtype: 'promise' })), { name: 'addListener', rtype: 'callback' }] }
    ],
    nativePromise: async (plugin: string, methode: string, options: any) => {
      appels.push({ methode, options });
      if (methode === 'demarrer') return { port: 47630, ip: '192.168.43.20' };
      if (methode === 'infos') return { modele: 'samsung SM-X200' };
      return undefined;
    },
    nativeCallback: (_plugin: string, _methode: string, options: any) => `ecouteur-${options?.eventName}`
  };
  const md = navigator.mediaDevices as any;
  md.getUserMedia = async () => {
    const canvas = document.createElement('canvas');
    canvas.width = 480;
    canvas.height = 480;
    const ctx = canvas.getContext('2d')!;
    const img = new Image();
    img.src = (window as any).__imageQr;
    await img.decode();
    const dessiner = () => {
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, 480, 480);
      ctx.drawImage(img, 40, 40, 400, 400);
    };
    dessiner();
    setInterval(dessiner, 100);
    return canvas.captureStream(10);
  };
};

async function qrDuPc(page: Page) {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(URL);
  await creerEvenement(page, /Kiosque-concours/, 'Kiosque QR CI');
  await page.getByRole('button', { name: /Synchronisation réseau/ }).click();
  await page.getByRole('button', { name: 'Créer la session hôte' }).click();
  const code = (await page.getByTestId('code-session').innerText()).trim();
  const img = page.getByRole('img', { name: /Code QR pour rejoindre la session/ });
  await expect(img).toHaveAttribute('src', /^data:image\/png/);
  const src = (await img.getAttribute('src'))!;
  return { code, src, cle: (await page.getByTestId('cle-session').innerText()).trim().replace(/-/g, '') };
}

test('Tablette : scanner le QR du PC rejoint la session, un autre QR est refusé, la session est gardée', async ({ browser }) => {
  test.setTimeout(60_000);
  const pc = await browser.newPage();
  const { code, src, cle } = await qrDuPc(pc);

  const tablette = await browser.newPage();
  const erreurs: string[] = [];
  tablette.on('pageerror', (e) => erreurs.push(e.message));
  await tablette.addInitScript(TABLETTE_AVEC_CAMERA);
  await tablette.setViewportSize({ width: 800, height: 1280 });
  await tablette.goto(URL);
  await expect(tablette.getByRole('heading', { name: 'Rejoindre un événement' })).toBeVisible();

  // Un QR qui n'est pas celui du PC : message, le scanner reste ouvert
  await tablette.evaluate((s) => ((window as any).__imageQr = s), await QRCode.toDataURL('https://exemple.org/', { width: 400 }));
  await tablette.getByRole('button', { name: 'Scanner le QR du PC' }).click();
  await expect(tablette.getByText("Ce QR n'est pas un QR Insertech.")).toBeVisible({ timeout: 10_000 });
  await tablette.getByRole('button', { name: 'Annuler' }).click();

  // Le QR du PC : la tablette mémorise code et clé et attend l'appel du PC
  await tablette.evaluate((s) => ((window as any).__imageQr = s), src);
  await tablette.getByRole('button', { name: 'Scanner le QR du PC' }).click();
  await expect(tablette.getByText(`Connectée à la session ${code}`)).toBeVisible({ timeout: 10_000 });
  const memo = await tablette.evaluate(() => ({
    code: localStorage.getItem('insertech_net_session_code'),
    cle: localStorage.getItem('insertech_net_session_key'),
    evenement: localStorage.getItem('insertech_net_event_nom'),
    nom: localStorage.getItem('insertech_net_tablet_name')
  }));
  expect(memo).toEqual({ code, cle, evenement: 'Kiosque QR CI', nom: 'samsung SM-X200' });

  expect(await tablette.evaluate(() => (window as any).__appelsServeur.find((a: any) => a.methode === 'demarrer')?.options)).toEqual({
    port: 47630,
    nom: 'samsung SM-X200',
    session: code
  });

  // Relancer l'appli : la session reprend sans rien demander (serveur redémarré avec la même session)
  await tablette.reload();
  await expect(tablette.getByText(`Connectée à la session ${code}`)).toBeVisible();
  await expect.poll(() => tablette.evaluate(() => (window as any).__appelsServeur.some((a: any) => a.methode === 'demarrer'))).toBe(true);

  // Renommer la tablette : la fiche vue par le PC change sans couper la liaison
  await tablette.getByRole('button', { name: 'Voir la connexion' }).click();
  await expect(tablette.getByTestId('adresse-tablette')).toHaveText('Adresse : 192.168.43.20');
  await tablette.locator('#nom-tablette').fill('Kiosque entrée');
  await tablette.getByRole('button', { name: 'Renommer' }).click();
  await expect
    .poll(() => tablette.evaluate(() => (window as any).__appelsServeur.find((a: any) => a.methode === 'majFiche')?.options))
    .toEqual({ nom: 'Kiosque entrée', session: code });

  // Quitter cet événement : confirmation, puis la tablette oublie tout
  await tablette.getByRole('button', { name: 'Quitter cet événement' }).click();
  await tablette.getByRole('alertdialog').getByRole('button', { name: 'Quitter' }).click();
  await expect(tablette.getByRole('button', { name: 'Scanner le QR du PC' })).toBeVisible();
  expect(await tablette.evaluate(() => localStorage.getItem('insertech_net_session_key'))).toBeNull();
  expect(erreurs).toEqual([]);
});

test('Tablette : scanner un QR déclenche toujours l’identification complète (événement, rôle, nom) et oublie l’ancienne session', async ({
  browser
}) => {
  test.setTimeout(60_000);
  const pc = await browser.newPage();
  const { code, src, cle } = await qrDuPc(pc);

  const tablette = await browser.newPage();
  const erreurs: string[] = [];
  tablette.on('pageerror', (e) => erreurs.push(e.message));
  await tablette.addInitScript(TABLETTE_AVEC_CAMERA);
  // Ajouter un relais bidirectionnel dans ServeurLocal pour simuler le PC hôte en Playwright
  await tablette.addInitScript(() => {
    const callbacks: Record<string, Array<(payload: any) => void>> = {};
    const sentToHost: string[] = [];
    (window as any).__sentToHost = sentToHost;
    (window as any).__emitServerEvent = (eventName: string, payload: any) => {
      for (const cb of callbacks[eventName] || []) cb(payload);
    };
    const orig = (window as any).Capacitor;
    (window as any).Capacitor = {
      ...orig,
      nativePromise: async (plugin: string, methode: string, options: any) => {
        if (methode === 'envoyer' && typeof options?.texte === 'string') {
          sentToHost.push(options.texte);
        }
        return orig.nativePromise(plugin, methode, options);
      },
      nativeCallback: (plugin: string, methode: string, options: any, cb: (payload: any) => void) => {
        if (methode === 'addListener' && options?.eventName && typeof cb === 'function') {
          (callbacks[options.eventName] ||= []).push(cb);
        }
        return orig.nativeCallback(plugin, methode, options);
      }
    };
  });

  await tablette.setViewportSize({ width: 390, height: 844 });
  await tablette.goto(URL);

  // Injecter un état obsolète d'une session précédente (autre événement, rôle admin déjà déverrouillé, ancien nom)
  await tablette.evaluate(async () => {
    localStorage.setItem('insertech_mobile_onboarded', 'true');
    localStorage.setItem('insertech_mobile_onboarded_session', 'OLD-0000-AAAA|OLDKEY123456');
    localStorage.setItem('insertech_admin_unlocked', 'true');
    localStorage.setItem('insertech_work_role', 'admin');
    localStorage.setItem('insertech_mobile_volunteer_name', 'Ancien Bénévole');
    localStorage.setItem('insertech_tablette_evenement', 'evt-hier');
    localStorage.setItem('insertech_active_event_id', 'evt-hier');
    const req = indexedDB.open('insertech_events_db');
    await new Promise<void>((resolve) => {
      req.onsuccess = () => {
        const db = req.result;
        const tx = db.transaction('events', 'readwrite');
        tx.objectStore('events').put({
          id: 'evt-hier',
          name: 'Kiosque Hier',
          type: 'kiosque_concours',
          date: '2026-12-01',
          location: 'Montréal',
          createdAt: Date.now() - 86_400_000
        });
        tx.oncomplete = () => resolve();
      };
      req.onerror = () => resolve();
    });
  });

  // La tablette était précédemment ouverte sur « Kiosque Hier » en Admin -> l'utilisateur ouvre Réseau et scanne le nouveau QR du PC
  await tablette.reload();
  await expect(tablette.getByRole('tab', { name: 'Direct' })).toBeVisible({ timeout: 10_000 });
  await tablette.getByRole('button', { name: /Synchronisation réseau/i }).click();
  await tablette.evaluate((s) => ((window as any).__imageQr = s), src);
  await tablette.getByRole('button', { name: 'Scanner le QR du PC' }).click();

  await expect(tablette.getByText(`Connectée à la session ${code}`)).toBeVisible({ timeout: 10_000 });
  // Aucun ancien événement local ne doit être proposé comme session active du PC
  await expect(tablette.getByText('Kiosque Hier')).toHaveCount(0);

  // L'ancienne identité mobile et l'ancien événement doivent avoir été effacés dès le scan QR
  const wiped = await tablette.evaluate(() => ({
    onboarded: localStorage.getItem('insertech_mobile_onboarded'),
    adminUnlocked: localStorage.getItem('insertech_admin_unlocked'),
    volunteerName: localStorage.getItem('insertech_mobile_volunteer_name'),
    tabletEvent: localStorage.getItem('insertech_tablette_evenement'),
    activeEvent: localStorage.getItem('insertech_active_event_id')
  }));
  expect(wiped).toEqual({
    onboarded: null,
    adminUnlocked: null,
    volunteerName: null,
    tabletEvent: null,
    activeEvent: null
  });

  // Simuler la poignée de main chiffrée + envoi INITIAL_SYNC du PC hôte (2 événements actifs)
  const sentIndexBefore = await tablette.evaluate(() => (window as any).__sentToHost.length);
  await tablette.evaluate(
    async ({ hostCode, hostCle, offset }) => {
      const te = new TextEncoder();
      const b64ToBytes = (b64: string) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
      const bytesToB64 = (bytes: Uint8Array) => {
        let s = '';
        bytes.forEach((b) => (s += String.fromCharCode(b)));
        return btoa(s);
      };
      const hmacProof = async (secret: string, nonce: string, ctx: string) => {
        const key = await crypto.subtle.importKey('raw', te.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
        const sig = await crypto.subtle.sign('HMAC', key, te.encode(`${nonce}|${ctx}`));
        return bytesToB64(new Uint8Array(sig));
      };
      const deriveSessionKey = async (secret: string, nH: string, nT: string) => {
        const base = await crypto.subtle.importKey('raw', te.encode(secret), 'HKDF', false, ['deriveKey']);
        return crypto.subtle.deriveKey(
          { name: 'HKDF', hash: 'SHA-256', salt: te.encode(`${nH}|${nT}`), info: te.encode('insertech-liaison-v1') },
          base,
          { name: 'AES-GCM', length: 256 },
          false,
          ['encrypt', 'decrypt']
        );
      };

      const emit = (window as any).__emitServerEvent;
      emit('connexion', { id: 'conn-host-1', ip: '192.168.43.1' });

      // Attendre le défi DEFI de la tablette
      const startWait = Date.now();
      while ((window as any).__sentToHost.length <= offset && Date.now() - startWait < 3000) {
        await new Promise((r) => setTimeout(r, 20));
      }
      const defi = JSON.parse((window as any).__sentToHost[offset]);
      const nonceH = bytesToB64(crypto.getRandomValues(new Uint8Array(16)));
      const preuv = await hmacProof(hostCle, defi.nonce, `${hostCode}|pc`);
      emit('message', { id: 'conn-host-1', texte: JSON.stringify({ type: 'PREUVE', preuve: preuv, nonce: nonceH }) });

      const aesKey = await deriveSessionKey(hostCle, nonceH, defi.nonce);
      const encryptMsg = async (obj: unknown) => {
        const iv = crypto.getRandomValues(new Uint8Array(12));
        const cipher = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, aesKey, te.encode(JSON.stringify(obj)));
        const out = new Uint8Array(iv.length + cipher.byteLength);
        out.set(iv, 0);
        out.set(new Uint8Array(cipher), iv.length);
        return bytesToB64(out);
      };
      const decryptMsg = async (txt: string) => {
        const raw = b64ToBytes(txt);
        const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: raw.slice(0, 12) }, aesKey, raw.slice(12));
        return JSON.parse(new TextDecoder().decode(plain));
      };

      // Attendre REQUEST_INITIAL_SYNC envoyé par la tablette après la preuve
      let reqInit: any = null;
      const waitReq = Date.now();
      let cursor = offset + 1;
      while (!reqInit && Date.now() - waitReq < 4000) {
        if ((window as any).__sentToHost.length > cursor) {
          const rawTxt = (window as any).__sentToHost[cursor++];
          try {
            const parsed = await decryptMsg(rawTxt);
            if (parsed?.type === 'REQUEST_INITIAL_SYNC') reqInit = parsed;
          } catch {
            // La preuve tablette précède les messages chiffrés
          }
        } else {
          await new Promise((r) => setTimeout(r, 20));
        }
      }
      (window as any).__reqInitialSync = reqInit;

      const evt1 = {
        id: 'evt-noel',
        name: "Marché de Noël Aujourd'hui",
        type: 'kiosque_concours',
        status: 'en_cours',
        date: '2026-12-16',
        location: 'Montréal',
        createdAt: Date.now()
      };
      const evt2 = {
        id: 'evt-repar',
        name: 'Réparothon Parallèle',
        type: 'reparothon',
        status: 'en_cours',
        date: '2026-12-16',
        location: 'Montréal',
        createdAt: Date.now() - 1000
      };
      emit('message', {
        id: 'conn-host-1',
        texte: await encryptMsg({
          type: 'INITIAL_SYNC',
          payload: {
            event: evt1,
            activeEvents: [evt1, evt2],
            tickets: [],
            technicians: [],
            participants: [],
            attendees: []
          }
        })
      });
    },
    { hostCode: code, hostCle: cle, offset: sentIndexBefore }
  );

  // Vérifier que REQUEST_INITIAL_SYNC n'a pas envoyé l'ancien evt-hier
  const reqInit = await tablette.evaluate(() => (window as any).__reqInitialSync);
  expect(reqInit?.eventId).toBeUndefined();

  // L'assistant d'identification s'ouvre automatiquement : 1. Événement -> 2. Rôle -> 3. Nom
  await expect(tablette.getByRole('heading', { name: '1. Quel événement rejoignez-vous ?' })).toBeVisible({ timeout: 10_000 });
  await tablette.getByRole('button', { name: /Marché de Noël Aujourd'hui/i }).click();

  await expect(tablette.getByRole('heading', { name: "Quel est votre rôle aujourd'hui ?" })).toBeVisible();
  await expect(tablette.locator('main').getByText("Marché de Noël Aujourd'hui")).toBeVisible();
  await tablette.getByRole('button', { name: /Animateur Juge/i }).click();

  await expect(tablette.getByRole('heading', { name: 'On vous appelle comment ?' })).toBeVisible();
  await expect(tablette.locator('#mob-vol-displayName')).toHaveValue('');
  await tablette.locator('#mob-vol-displayName').fill('Camille');
  await tablette.getByRole('button', { name: /M'enregistrer comme animateur juge du défi techno/i }).click();

  await expect(tablette.getByText('Les joueurs de Camille')).toBeVisible({ timeout: 10_000 });
  await expect
    .poll(() =>
      tablette.evaluate(() =>
        (window as any).__appelsServeur.some(
          (a: any) => a.methode === 'majFiche' && a.options?.nom === 'Camille · Animateur Juge'
        )
      )
    )
    .toBe(true);

  // Un rechargement sur la MÊME session conserve le rôle, l'événement et le nom
  await tablette.reload();
  await expect(tablette.getByText('Les joueurs de Camille')).toBeVisible({ timeout: 10_000 });

  // Saisir manuellement une nouvelle clé / nouvelle session réinitialise l'identification
  await tablette.getByRole('button', { name: 'Plus', exact: true }).click();
  await tablette.getByRole('button', { name: /Synchronisation réseau/i }).click();
  await tablette.getByRole('button', { name: 'Quitter cet événement' }).click();
  await tablette.getByRole('alertdialog').getByRole('button', { name: 'Quitter' }).click();
  await expect(tablette.getByRole('button', { name: 'Scanner le QR du PC' })).toBeVisible();

  await tablette.evaluate((s) => ((window as any).__imageQr = s), src);
  await tablette.getByRole('button', { name: 'Scanner le QR du PC' }).click();
  await expect(tablette.getByText(`Connectée à la session ${code}`)).toBeVisible({ timeout: 10_000 });

  // Nouvelle connexion hôte avec 1 seul événement actif -> arrivée directe à l'étape Rôle (Étape 1 sur 2)
  const sentIndex2 = await tablette.evaluate(() => (window as any).__sentToHost.length);
  await tablette.evaluate(
    async ({ hostCode, hostCle, offset }) => {
      const te = new TextEncoder();
      const bytesToB64 = (bytes: Uint8Array) => {
        let s = '';
        bytes.forEach((b) => (s += String.fromCharCode(b)));
        return btoa(s);
      };
      const hmacProof = async (secret: string, nonce: string, ctx: string) => {
        const key = await crypto.subtle.importKey('raw', te.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
        const sig = await crypto.subtle.sign('HMAC', key, te.encode(`${nonce}|${ctx}`));
        return bytesToB64(new Uint8Array(sig));
      };
      const deriveSessionKey = async (secret: string, nH: string, nT: string) => {
        const base = await crypto.subtle.importKey('raw', te.encode(secret), 'HKDF', false, ['deriveKey']);
        return crypto.subtle.deriveKey(
          { name: 'HKDF', hash: 'SHA-256', salt: te.encode(`${nH}|${nT}`), info: te.encode('insertech-liaison-v1') },
          base,
          { name: 'AES-GCM', length: 256 },
          false,
          ['encrypt', 'decrypt']
        );
      };
      const emit = (window as any).__emitServerEvent;
      emit('connexion', { id: 'conn-host-2', ip: '192.168.43.1' });
      const startWait = Date.now();
      while ((window as any).__sentToHost.length <= offset && Date.now() - startWait < 3000) {
        await new Promise((r) => setTimeout(r, 20));
      }
      const defi = JSON.parse((window as any).__sentToHost[offset]);
      const nonceH = bytesToB64(crypto.getRandomValues(new Uint8Array(16)));
      const preuv = await hmacProof(hostCle, defi.nonce, `${hostCode}|pc`);
      emit('message', { id: 'conn-host-2', texte: JSON.stringify({ type: 'PREUVE', preuve: preuv, nonce: nonceH }) });
      const aesKey = await deriveSessionKey(hostCle, nonceH, defi.nonce);
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const evtSolo = {
        id: 'evt-noel-2',
        name: 'Marché de Noël Solo',
        type: 'kiosque_concours',
        status: 'en_cours',
        date: '2026-12-16',
        location: 'Montréal',
        createdAt: Date.now()
      };
      const cipher = await crypto.subtle.encrypt(
        { name: 'AES-GCM', iv },
        aesKey,
        te.encode(
          JSON.stringify({
            type: 'INITIAL_SYNC',
            payload: {
              event: evtSolo,
              activeEvents: [evtSolo],
              tickets: [],
              technicians: [],
              participants: [],
              attendees: []
            }
          })
        )
      );
      const out = new Uint8Array(iv.length + cipher.byteLength);
      out.set(iv, 0);
      out.set(new Uint8Array(cipher), iv.length);
      emit('message', { id: 'conn-host-2', texte: bytesToB64(out) });
    },
    { hostCode: code, hostCle: cle, offset: sentIndex2 }
  );

  await expect(tablette.getByRole('heading', { name: "Quel est votre rôle aujourd'hui ?" })).toBeVisible({ timeout: 10_000 });
  await expect(tablette.getByText('Étape 1 sur 2', { exact: true })).toBeVisible();
  await expect(tablette.locator('main').getByText('Marché de Noël Solo')).toBeVisible();
  expect(erreurs).toEqual([]);
});

test('PC hôte : « Nouvelle clé » change la clé et le QR', async ({ page }) => {
  const { cle, src } = await qrDuPc(page);
  await page.getByRole('button', { name: 'Nouvelle clé' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Changer la clé' }).click();
  await expect(page.getByTestId('cle-session')).not.toHaveText(new RegExp(cle.slice(0, 4)));
  const nouvelle = (await page.getByTestId('cle-session').innerText()).trim().replace(/-/g, '');
  expect(nouvelle).toMatch(/^[A-HJ-NP-Z2-9]{12}$/);
  expect(nouvelle).not.toBe(cle);
  expect(await page.evaluate(() => localStorage.getItem('insertech_net_session_key'))).toBe(nouvelle);
  await expect(page.getByRole('img', { name: /Code QR pour rejoindre la session/ })).not.toHaveAttribute('src', src);
});
