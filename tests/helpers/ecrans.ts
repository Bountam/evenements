import { expect, type Page } from '@playwright/test';
import { allerSurRole, choisirOuCreerReparateur, creerEvenement } from './adminNav';

// Écrans du plan v1.9 (§ 6.5) et façon d'y arriver, pour le test « zéro défilement » et la galerie de captures.
export const URL = 'http://localhost:4173/';

export const SIMULATE_ANDROID = () => {
  (window as any).androidBridge = { postMessage: () => {} };
};

export interface Taille {
  nom: string;
  width: number;
  height: number;
}

// Tableau 6.1 du plan
export const TAILLES_MOBILES: Taille[] = [
  { nom: 'petit cellulaire portrait', width: 360, height: 640 },
  { nom: 'petit cellulaire paysage', width: 640, height: 360 },
  { nom: 'cellulaire portrait', width: 390, height: 844 },
  { nom: 'cellulaire paysage', width: 844, height: 390 },
  { nom: 'tablette portrait', width: 800, height: 1280 },
  { nom: 'tablette paysage', width: 1280, height: 800 }
];
export const TAILLES_LAPTOP: Taille[] = [{ nom: 'laptop', width: 1366, height: 768 }];
export const TAILLES_TV: Taille[] = [
  { nom: 'TV 1080p', width: 1920, height: 1080 },
  { nom: 'TV 720p', width: 1280, height: 720 }
];

export interface Ecran {
  id: string;
  titre: string;
  tailles: Taille[];
  // Formulaire : aussi vérifié avec 40 % de hauteur en moins (clavier ouvert)
  clavier?: boolean;
  preparer: (page: Page) => Promise<void>;
}

async function creerActivite(page: Page, type: RegExp, nom: string) {
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.goto(URL);
  await creerEvenement(page, type, nom);
}

async function versTablette(page: Page) {
  await page.addInitScript(SIMULATE_ANDROID);
  await page.reload();
}

async function concoursSurTablette(page: Page) {
  await creerActivite(page, /Kiosque-concours/, 'Kiosque captures');
  await expect(page.getByRole('tab', { name: 'Direct' })).toBeVisible();
  await versTablette(page);
  await expect(page.getByRole('heading', { name: "Quel est votre rôle aujourd'hui ?" })).toBeVisible();
}

async function inscrireAppareil(page: Page, nom: string) {
  await page.getByRole('group', { name: "Catégorie d'appareil" }).getByRole('button', { name: 'Portable' }).click();
  await page.getByRole('group', { name: "Marque de l'appareil" }).getByRole('button', { name: 'Lenovo' }).click();
  await page.getByRole('group', { name: 'Gamme ou modèle' }).getByRole('button', { name: 'ThinkPad' }).click();
  await page.getByRole('group', { name: 'Domaine du problème' }).getByRole('button', { name: /Problème Matériel/i }).click();
  await page.getByRole('group', { name: "Symptômes de l'appareil" }).getByRole('button', { name: /Ne démarre pas \/ Alimentation/i }).click();
  await page.getByRole('button', { name: /^Continuer/i }).click();
  await page.getByRole('button', { name: /^Continuer/i }).click();
  await page.getByRole('button', { name: /Inscrire le participant/i }).click();
  await page.locator('#rp-displayName').fill(nom);
  await page.getByRole('button', { name: 'Suivant' }).click();
  await page.locator('#rp-phone').fill('514 555-7788');
  await page.getByRole('button', { name: 'Suivant' }).click();
  await page.locator('#rp-consentActivity').check();
  await page.getByRole('button', { name: /Valider et enregistrer 1 appareil/i }).click();
  await expect(page.getByText(`Appareil enregistré pour ${nom} !`)).toBeVisible();
}

async function reparateurSurTablette(page: Page) {
  await creerActivite(page, /^Réparothon/, 'Réparothon captures');
  await allerSurRole(page, /Animateur d'Accueil/i);
  await inscrireAppareil(page, 'Marc Tremblay');
  await page.route('https://*.ifixit.com/**', (route) => route.abort());
  await versTablette(page);
  await page.getByRole('button', { name: /Animateur Réparateur/i }).click();
  await choisirOuCreerReparateur(page, 'Alexandre Tremblay');
}

export const ECRANS: Ecran[] = [
  {
    id: 'rejoindre',
    titre: 'Rejoindre un événement (tablette)',
    tailles: TAILLES_MOBILES,
    preparer: async (page) => {
      await page.addInitScript(SIMULATE_ANDROID);
      await page.goto(URL);
      await expect(page.getByRole('heading', { name: 'Rejoindre un événement' })).toBeVisible();
    }
  },
  {
    id: 'onboarding-role',
    titre: 'Onboarding : choix du rôle',
    tailles: TAILLES_MOBILES,
    preparer: concoursSurTablette
  },
  {
    id: 'onboarding-identification',
    titre: 'Onboarding : identification',
    tailles: TAILLES_MOBILES,
    clavier: true,
    preparer: async (page) => {
      await concoursSurTablette(page);
      await page.getByRole('button', { name: /Animateur Juge/i }).click();
      await expect(page.locator('#mob-vol-displayName')).toBeVisible();
    }
  },
  {
    id: 'kiosque-formulaire',
    titre: "Kiosque d'inscription : question 1",
    tailles: TAILLES_MOBILES,
    clavier: true,
    preparer: async (page) => {
      await concoursSurTablette(page);
      await page.getByRole('button', { name: /Kiosque d'inscription/ }).click();
      await expect(page.locator('#participant-displayName')).toBeVisible();
    }
  },
  {
    id: 'kiosque-recapitulatif',
    titre: "Kiosque d'inscription : récapitulatif",
    tailles: TAILLES_MOBILES,
    preparer: async (page) => {
      await concoursSurTablette(page);
      await page.getByRole('button', { name: /Kiosque d'inscription/ }).click();
      await page.locator('#participant-displayName').fill('Léa Tremblay');
      await page.getByRole('button', { name: 'Suivant' }).click();
      await page.locator('#participant-email').fill('lea@example.com');
      await page.getByRole('button', { name: 'Suivant' }).click();
      await page.locator('#participant-consentActivity').check();
      await page.getByRole('button', { name: 'Suivant' }).click();
      await expect(page.getByRole('button', { name: 'Inscrire le participant' })).toBeVisible();
    }
  },
  {
    id: 'juge',
    titre: 'Cockpit juge',
    tailles: TAILLES_MOBILES,
    preparer: async (page) => {
      await concoursSurTablette(page);
      await page.getByRole('button', { name: /Animateur Juge/i }).click();
      await page.locator('#mob-vol-displayName').fill('Marc Juge');
      await page.getByRole('button', { name: /M'enregistrer comme/i }).click();
      await expect(page.getByTestId('judge-inline-register-card')).toBeVisible();
    }
  },
  {
    id: 'juge-participants',
    titre: 'Cockpit juge : participants',
    tailles: TAILLES_MOBILES,
    preparer: async (page) => {
      await concoursSurTablette(page);
      await page.getByRole('button', { name: /Animateur Juge/i }).click();
      await page.locator('#mob-vol-displayName').fill('Marc Juge');
      await page.getByRole('button', { name: /M'enregistrer comme/i }).click();
      await page.getByRole('tab', { name: /Participants/i }).click();
      await expect(page.locator('#juge-search-participants')).toBeVisible();
    }
  },
  {
    id: 'reparateur-file',
    titre: "Réparateur : file d'attente",
    tailles: TAILLES_MOBILES,
    preparer: async (page) => {
      await reparateurSurTablette(page);
      await expect(page.getByRole('button', { name: /Prendre cet appareil/i }).first()).toBeVisible();
    }
  },
  {
    id: 'reparateur-ticket',
    titre: 'Réparateur : appareil en cours',
    tailles: TAILLES_MOBILES,
    preparer: async (page) => {
      await reparateurSurTablette(page);
      await page.getByRole('button', { name: /Prendre cet appareil/i }).first().click();
      await expect(page.getByRole('region', { name: "Fiche technique de l'appareil" })).toBeVisible();
    }
  },
  {
    id: 'ecran-public',
    titre: 'Écran public (TV 16:9)',
    tailles: TAILLES_TV,
    preparer: async (page) => {
      await creerActivite(page, /Kiosque-concours/, 'Kiosque écran public');
      await page.getByRole('tab', { name: 'Public' }).click();
      await page.getByTestId('btn-admin-public-fullscreen').click();
    }
  },
  {
    id: 'pc-pistes',
    titre: 'Admin Direct : Kiosque-concours',
    tailles: TAILLES_LAPTOP,
    preparer: async (page) => {
      await creerActivite(page, /Kiosque-concours/, 'Kiosque laptop');
      await expect(page.getByRole('tab', { name: 'Direct' })).toBeVisible();
    }
  },
  {
    id: 'admin-tour-controle',
    titre: 'Admin : Tour de contrôle',
    tailles: [...TAILLES_MOBILES, ...TAILLES_LAPTOP],
    preparer: async (page) => {
      await page.setViewportSize({ width: 1366, height: 768 });
      await page.goto(URL);
      await expect(page.getByRole('heading', { name: 'Tour de contrôle' })).toBeVisible();
    }
  },
  {
    id: 'admin-tour-donnees',
    titre: 'Admin : Tour de contrôle (Données & Impact)',
    tailles: [...TAILLES_MOBILES, ...TAILLES_LAPTOP],
    preparer: async (page) => {
      await page.setViewportSize({ width: 1366, height: 768 });
      await page.goto(URL);
      await page.getByTestId('tower-nav-donnees').click();
      await expect(page.getByTestId('tab-data-import-export')).toBeVisible();
    }
  },
  {
    id: 'admin-tour-reseau',
    titre: 'Admin : Tour de contrôle (Réseau & Tablettes)',
    tailles: [...TAILLES_MOBILES, ...TAILLES_LAPTOP],
    preparer: async (page) => {
      await page.setViewportSize({ width: 1366, height: 768 });
      await page.goto(URL);
      await page.getByTestId('tower-nav-reseau').click();
      await expect(page.getByRole('tab', { name: 'Session LAN' })).toBeVisible();
    }
  },
  {
    id: 'admin-tour-ressources',
    titre: 'Admin : Tour de contrôle (Ressources)',
    tailles: [...TAILLES_MOBILES, ...TAILLES_LAPTOP],
    preparer: async (page) => {
      await page.setViewportSize({ width: 1366, height: 768 });
      await page.goto(URL);
      await page.getByTestId('tower-nav-ressources').click();
      await expect(page.getByRole('tab', { name: 'Guides hors-ligne' })).toBeVisible();
    }
  },
  {
    id: 'admin-tour-systeme',
    titre: 'Admin : Tour de contrôle (Système)',
    tailles: [...TAILLES_MOBILES, ...TAILLES_LAPTOP],
    preparer: async (page) => {
      await page.setViewportSize({ width: 1366, height: 768 });
      await page.goto(URL);
      await page.getByTestId('tower-nav-systeme').click();
      await expect(page.getByRole('button', { name: 'Rechercher une mise à jour' })).toBeVisible();
    }
  },
  {
    id: 'admin-direct-mobile',
    titre: 'Admin : Vue Direct (Réparothon)',
    tailles: [...TAILLES_MOBILES, ...TAILLES_LAPTOP],
    preparer: async (page) => {
      await creerActivite(page, /^Réparothon/, 'Réparothon Direct');
      await expect(page.getByRole('tab', { name: 'Direct' })).toBeVisible();
    }
  },
  {
    id: 'admin-roles',
    titre: 'Admin : Bascule de rôles',
    tailles: [...TAILLES_MOBILES, ...TAILLES_LAPTOP],
    preparer: async (page) => {
      await creerActivite(page, /^Réparothon/, 'Réparothon Rôles');
      await page.getByRole('tab', { name: 'Rôles' }).click();
      await expect(page.getByRole('heading', { name: /Basculer vers un poste terrain/i })).toBeVisible();
    }
  },
  {
    id: 'admin-reglages',
    titre: 'Admin : Hub Réglages',
    tailles: [...TAILLES_MOBILES, ...TAILLES_LAPTOP],
    preparer: async (page) => {
      await creerActivite(page, /^Réparothon/, 'Réparothon Réglages');
      await page.getByRole('tab', { name: 'Réglages' }).click();
    }
  },
  {
    id: 'accueil-inscription',
    titre: 'Accueil : Inscription Réparothon',
    tailles: [...TAILLES_MOBILES, ...TAILLES_LAPTOP],
    preparer: async (page) => {
      await creerActivite(page, /^Réparothon/, 'Réparothon Accueil');
      await allerSurRole(page, /Animateur d'Accueil/i);
      await expect(page.getByRole('group', { name: "Catégorie d'appareil" })).toBeVisible();
    }
  },
  {
    id: 'accueil-participant',
    titre: 'Accueil : Inscription Réparothon (Participant)',
    tailles: TAILLES_MOBILES,
    clavier: true,
    preparer: async (page) => {
      await creerActivite(page, /^Réparothon/, 'Réparothon Participant');
      await allerSurRole(page, /Animateur d'Accueil/i);
      await page.getByRole('group', { name: "Catégorie d'appareil" }).getByRole('button', { name: 'Portable' }).click();
      await page.getByRole('group', { name: "Marque de l'appareil" }).getByRole('button', { name: 'Lenovo' }).click();
      await page.getByRole('group', { name: 'Gamme ou modèle' }).getByRole('button', { name: 'ThinkPad' }).click();
      await page.getByRole('group', { name: 'Domaine du problème' }).getByRole('button', { name: /Problème Matériel/i }).click();
      await page.getByRole('group', { name: "Symptômes de l'appareil" }).getByRole('button', { name: /Ne démarre pas \/ Alimentation/i }).click();
      await page.getByRole('button', { name: /^Continuer/i }).click();
      await page.getByRole('button', { name: /^Continuer/i }).click();
      await page.getByRole('button', { name: /Inscrire le participant/i }).click();
      await expect(page.locator('#rp-displayName')).toBeVisible();
    }
  },
  {
    id: 'accueil-file',
    titre: "Accueil : File d'attente & Tables",
    tailles: [...TAILLES_MOBILES, ...TAILLES_LAPTOP],
    preparer: async (page) => {
      await creerActivite(page, /^Réparothon/, 'Réparothon File');
      await allerSurRole(page, /Animateur d'Accueil/i);
      await inscrireAppareil(page, 'Luc Tremblay');
      await page.getByRole('tab', { name: "File d'attente & Tables" }).click();
      await expect(page.getByText('Luc Tremblay').first()).toBeVisible();
    }
  },
  {
    id: 'assistant-cockpit',
    titre: 'Assistant : Cockpit prioritaire',
    tailles: [...TAILLES_MOBILES, ...TAILLES_LAPTOP],
    preparer: async (page) => {
      await creerActivite(page, /^Réparothon/, 'Réparothon Assistant');
      await allerSurRole(page, /Animateur Assistant/i);
      await expect(page.getByRole('region', { name: "Action prioritaire de l'assistant" })).toBeVisible();
    }
  },
  {
    id: 'formateur-eval',
    titre: 'Formateur : Évaluation guidée',
    tailles: [...TAILLES_MOBILES, ...TAILLES_LAPTOP],
    preparer: async (page) => {
      await creerActivite(page, /Formation Réparothon/i, 'Formation Eval');
      await allerSurRole(page, /Formateur/i);
      await page.getByRole('tab', { name: 'Bilan & Évaluation' }).click();
      await expect(page.getByText(/Évaluation Formateur/i)).toBeVisible();
    }
  },
  {
    id: 'installfest-accueil',
    titre: 'Install Fest : Inscription',
    tailles: [...TAILLES_MOBILES, ...TAILLES_LAPTOP],
    preparer: async (page) => {
      await creerActivite(page, /Install Fest/i, 'InstallFest Accueil');
      await allerSurRole(page, /Animateur d'Accueil/i);
      await expect(page.getByRole('heading', { name: 'Nouvelle inscription' })).toBeVisible();
    }
  }
];

export interface Mesure {
  pageX: number;
  pageY: number;
  zonesPage: { cls: string; oy: number; ox: number }[];
  zonesImbriquees: { tag: string; cls: string; oy: number; ox: number }[];
  horsZone: { tag: string; cls: string; oy: number; ox: number }[];
  debordementsControles: string[];
  champActif: { visible: boolean; label: string } | null;
  principal: { visible: boolean; texte: string } | null;
}

// Ce qui déborde : la page, la zone « page » d'un écran, un élément défilant hors ScrollZone, ou un texte/grille qui déborde
export async function mesurer(page: Page): Promise<Mesure> {
  return page.evaluate(() => {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const de = document.documentElement;
    const res: any = {
      pageX: de.scrollWidth - vw,
      pageY: de.scrollHeight - vh,
      zonesPage: [],
      zonesImbriquees: [],
      horsZone: [],
      debordementsControles: [],
      champActif: null,
      principal: null
    };
    // Page coupée sans défiler (html et body en overflow: hidden) : l'écran dépasse quand même
    const racines = [document.body, document.getElementById('root'), ...Array.from(document.getElementById('root')?.children ?? [])];
    for (const el of racines) {
      if (!el) continue;
      res.pageY = Math.max(res.pageY, el.scrollHeight - Math.min(el.clientHeight, vh), el.getBoundingClientRect().bottom - vh);
      res.pageX = Math.max(res.pageX, el.scrollWidth - Math.min(el.clientWidth, vw));
    }
    const zonesDebordantes = new Set<HTMLElement>();
    for (const el of Array.from(document.querySelectorAll<HTMLElement>('body *'))) {
      const cs = getComputedStyle(el);
      const sy = /(auto|scroll)/.test(cs.overflowY);
      const sx = /(auto|scroll)/.test(cs.overflowX);
      if (!sy && !sx) continue;
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      const oy = sy ? el.scrollHeight - el.clientHeight : 0;
      const ox = sx ? el.scrollWidth - el.clientWidth : 0;
      if (oy <= 1 && ox <= 1) continue;
      const kind = el.getAttribute('data-scroll-zone');
      const d = { tag: el.tagName.toLowerCase(), cls: String(el.className).slice(0, 90), oy, ox };
      if (kind === 'page') res.zonesPage.push(d);
      else if (!kind) res.horsZone.push(d);
      if (kind) zonesDebordantes.add(el);
    }
    for (const el of zonesDebordantes) {
      let p = el.parentElement;
      while (p) {
        if (zonesDebordantes.has(p)) {
          res.zonesImbriquees.push({
            tag: el.tagName.toLowerCase(),
            cls: String(el.className).slice(0, 90),
            oy: el.scrollHeight - el.clientHeight,
            ox: el.scrollWidth - el.clientWidth
          });
          break;
        }
        p = p.parentElement;
      }
    }
    const p = document.querySelector<HTMLElement>('[data-primary-action]');
    if (p && p.getBoundingClientRect().width > 0) {
      const r = p.getBoundingClientRect();
      res.principal = {
        visible: r.top >= -0.5 && r.bottom <= vh + 0.5 && r.left >= -0.5 && r.right <= vw + 0.5,
        texte: (p.innerText || p.getAttribute('aria-label') || '').trim().slice(0, 60)
      };
    }

    // Détecte les textes/boutons qui débordent de leur boîte ou les tuiles qui se percutent dans une grille
    for (const btn of Array.from(document.querySelectorAll<HTMLElement>('#root button, #root [role="tab"]'))) {
      const r = btn.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      if (btn.classList.contains('truncate')) continue;
      const cs = getComputedStyle(btn);
      if (cs.overflowX !== 'hidden' && btn.scrollWidth > btn.clientWidth + 3) {
        const label = (btn.innerText || btn.getAttribute('aria-label') || '').trim().slice(0, 40);
        res.debordementsControles.push(`texte déborde de « ${label} » (+${btn.scrollWidth - btn.clientWidth}px)`);
      }
    }

    for (const grid of Array.from(document.querySelectorAll<HTMLElement>('#root [class*="grid"]'))) {
      const cs = getComputedStyle(grid);
      if (!cs.display.includes('grid')) continue;
      const children = Array.from(grid.children).filter((c): c is HTMLElement => c instanceof HTMLElement);
      const rects = children
        .map((c) => ({ el: c, r: c.getBoundingClientRect() }))
        .filter((x) => x.r.width > 0 && x.r.height > 0);
      for (let i = 0; i < rects.length; i++) {
        for (let j = i + 1; j < rects.length; j++) {
          const a = rects[i].r;
          const b = rects[j].r;
          const ox = Math.min(a.right, b.right) - Math.max(a.left, b.left);
          const oy = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
          if (ox > 2 && oy > 2) {
            const ta = (rects[i].el.innerText || '').trim().slice(0, 20);
            const tb = (rects[j].el.innerText || '').trim().slice(0, 20);
            res.debordementsControles.push(`collision grille entre « ${ta} » et « ${tb} »`);
          }
        }
      }
    }

    const active = document.activeElement;
    if (
      active instanceof HTMLElement &&
      (active.tagName === 'TEXTAREA' ||
        (active.tagName === 'INPUT' && !['checkbox', 'radio', 'hidden', 'file'].includes((active as HTMLInputElement).type)))
    ) {
      const ar = active.getBoundingClientRect();
      if (ar.width > 0 && ar.height > 0) {
        res.champActif = {
          visible: ar.top >= -0.5 && ar.bottom <= vh + 0.5,
          label: active.getAttribute('aria-label') || active.getAttribute('placeholder') || active.id || 'champ'
        };
      }
    }
    return res;
  });
}
