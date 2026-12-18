// Helpers for e2e/overview.spec.ts (Practice home: Connect and the overview).
import type { Locator, Page } from '@playwright/test';
import { applyFilters } from '../../../src/core/filters';
import { DEFAULT_FILTERS, type Mistake, type Profile } from '../../../src/core/types';
import { expect, openApp } from '../app';
import { demo } from '../fixtures';

/** The example report's own profile. */
export function demoSelf(): Profile {
  const self = demo.profiles.find(p => p.kind === 'self');
  if (!self) throw new Error('the example report has no own profile');
  return self;
}

/** The example's positions you can practice, in the overview's order (default filters, by impact). */
export function demoTrainable(now = Date.now()): Mistake[] {
  const id = demoSelf().id;
  return applyFilters(
    demo.mistakes.filter(m => m.profileId === id),
    DEFAULT_FILTERS,
    now,
  );
}

/** Connect's "See an example report", then the overview. */
export async function openExampleReport(page: Page): Promise<void> {
  await openApp(page);
  await page.getByRole('button', { name: 'See an example report', exact: true }).click();
  await expect(page.locator('.practice-home h1')).toBeVisible();
}

/** The overview's Progress card. */
export const progressRegion = (page: Page): Locator => page.getByRole('region', { name: 'Progress', exact: true });

/** The Progress card's empty-state lines (each one only fits a state where nothing can be practiced). */
const EMPTY_LINES = ['No games yet.', 'No positions yet.', 'Not analyzed yet.', 'No recurring mistakes found.', 'Nothing to practice.'];

/** Records, from the next page load on, every empty-state line the Progress card ever shows (read with emptyLinesSeen). */
export async function watchEmptyLines(page: Page): Promise<void> {
  await page.addInitScript(lines => {
    const seen: string[] = [];
    (window as unknown as { __emptyLines: string[] }).__emptyLines = seen;
    const check = (): void => {
      const text = document.querySelector('.practice-progress')?.textContent ?? '';
      for (const line of lines) if (text.includes(line) && !seen.includes(line)) seen.push(line);
    };
    new MutationObserver(check).observe(document, { subtree: true, childList: true, characterData: true });
  }, EMPTY_LINES);
}

/** The empty-state lines shown since this page loaded (see watchEmptyLines). */
export const emptyLinesSeen = (page: Page): Promise<string[]> =>
  page.evaluate(() => (window as unknown as { __emptyLines?: string[] }).__emptyLines ?? []);
