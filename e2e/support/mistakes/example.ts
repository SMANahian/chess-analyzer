// Helpers for e2e/mistakes.spec.ts (P3): opening the example report on Mistakes, the board, and the
// selected mistake as stored in the example (public/demo/demo.json).
import type { Locator, Page } from '@playwright/test';
import type { Mistake } from '../../../src/core/types';
import { legalMoves } from '../../../src/ui/components/moves';
import { expect, openApp } from '../app';
import { demo } from '../fixtures';

/**
 * Loads the example report through Connect's "See an example report" (P2a). On the development server,
 * before Connect exists, the store module loads it instead (then the page reloads); otherwise this throws.
 */
export async function openExample(page: Page): Promise<void> {
  await openApp(page);
  // Connect renders in steps: wait for the button itself (a count taken as soon as main has content
  // can miss it), and fall back only when it never comes.
  const button = page.getByRole('button', { name: 'See an example report' });
  const found = await button.waitFor({ state: 'visible', timeout: 15_000 }).then(
    () => true,
    () => false,
  );
  if (found) {
    await button.click();
  } else {
    const loaded = await page.evaluate(async () => {
      try {
        const path = '/src/state/store.ts';
        const store = (await import(/* @vite-ignore */ path)) as { loadDemo(): Promise<void> };
        await store.loadDemo();
        return true;
      } catch {
        return false;
      }
    });
    if (!loaded) throw new Error('No "See an example report" button: Connect (P2a) is missing from this build.');
    // The development server may hand the page a newer copy of the store module (after a hot update):
    // the app reads what was written once it reloads.
    await page.reload();
  }
  // Loaded: Connect gives way to the example (no profile → Connect; the example is the own profile).
  await expect(page.getByRole('button', { name: 'See an example report' })).toHaveCount(0, { timeout: 20_000 });
}

export const mistakeBoard = (page: Page): Locator => page.locator('.review-workspace .board-wrap .board');
export const positionCount = (page: Page): Locator => page.locator('.position-count');
export const infoTitle = (page: Page): Locator => page.locator('#mistake-info-title');

/** The example opened on Mistakes (Learn), with the first mistake selected. */
export async function openMistakes(page: Page, hash = '#/leaks'): Promise<void> {
  await openExample(page);
  await page.goto(`/${hash}`);
  await expect(page.locator('.ranking-row[aria-pressed="true"]')).toBeVisible({ timeout: 20_000 });
  await expect(mistakeBoard(page).locator('cg-board')).toBeVisible();
}

export function demoMistake(shortId: string): Mistake {
  const m = demo.mistakes.find(x => x.shortId === shortId);
  if (!m) throw new Error(`no example mistake ${shortId}`);
  return m;
}

/** The mistake shown in the workspace (Learn or Quiz). */
export async function shownMistake(page: Page): Promise<Mistake> {
  const id = await page.locator('.review-workspace').getAttribute('data-short-id');
  if (!id) throw new Error('no mistake shown');
  return demoMistake(id);
}

/** A legal move in the mistake's position that none of its stored lines starts with. */
export function otherMove(m: Mistake): string {
  const known = new Set([m.move, m.bestMove, ...m.acceptable]);
  const move = legalMoves(m.fen).find(x => !known.has(x.uci) && !/[qrbn]$/.test(x.uci));
  if (!move) throw new Error(`no other legal move in ${m.fen}`);
  return move.uci;
}
