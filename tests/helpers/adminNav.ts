import { expect, type Page } from '@playwright/test';

/** Crée un événement depuis la Tour de contrôle via l'assistant 3 étapes. */
export async function creerEvenement(page: Page, type: RegExp, nom: string, lieu = 'Montréal') {
  await page.getByRole('button', { name: /Nouvel événement/i }).click();
  await page.getByRole('radio', { name: type }).click();
  await page.locator('#eventName').fill(nom);
  await page.getByPlaceholder('Ex. Montréal, QC').fill(lieu);
  await page.getByRole('button', { name: "Créer l'activité" }).click();
  await expect(page.getByRole('tab', { name: 'Direct' })).toBeVisible();
}

/** Bascule depuis l'espace Admin vers un rôle terrain en 1 tap. */
export async function allerSurRole(page: Page, role: RegExp) {
  await page.getByRole('tab', { name: 'Rôles' }).click();
  await page.getByRole('button', { name: role }).click();
}

/** Ouvre une section précise dans le hub Réglages de l'Admin. */
export async function allerSurReglages(page: Page, section: RegExp) {
  await page.getByRole('tab', { name: 'Réglages' }).click();
  await page.getByRole('button', { name: section }).click();
}
