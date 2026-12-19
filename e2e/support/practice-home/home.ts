// Helpers for e2e/practice-home.spec.ts (#/: Connect, the first run, the board page on the example).
import type { Locator, Page } from '@playwright/test';
import type { Profile } from '../../../src/core/types';
import { expect, openApp } from '../app';
import { demo } from '../fixtures';

/** The example report's own profile. */
export function demoSelf(): Profile {
  const self = demo.profiles.find(p => p.kind === 'self');
  if (!self) throw new Error('the example report has no own profile');
  return self;
}

/** The question card beside the board (OpenMoves' drill task). */
export const taskCard = (page: Page): Locator => page.locator('section.drill-task');

/** Connect's "See an example report", then Practice on its first question. */
export async function openExampleReport(page: Page): Promise<void> {
  await openApp(page);
  await page.getByRole('button', { name: 'See an example report', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Practice', exact: true })).toBeVisible();
  await expect(taskCard(page)).toHaveAttribute('data-short-id', /./, { timeout: 30_000 });
}

/** The left column's Progress card. */
export const progressRegion = (page: Page): Locator => page.getByRole('region', { name: 'Progress', exact: true });

/** The question card's headings when there is nothing to ask (each fits only a state without positions). */
const EMPTY_HEADINGS = ['No games yet', 'No positions yet', 'Not analyzed yet', 'No recurring mistakes found', 'Nothing to practice', 'Nothing due right now'];

/** Records, from the next page load on, every empty-state heading the question card ever shows (read with emptyLinesSeen). */
export async function watchEmptyLines(page: Page): Promise<void> {
  await page.addInitScript(lines => {
    const seen: string[] = [];
    (window as unknown as { __emptyLines: string[] }).__emptyLines = seen;
    const check = (): void => {
      const text = document.querySelector('section.drill-task #task-heading')?.textContent ?? '';
      for (const line of lines) if (text === line && !seen.includes(line)) seen.push(line);
    };
    new MutationObserver(check).observe(document, { subtree: true, childList: true, characterData: true });
  }, EMPTY_HEADINGS);
}

/** The empty-state headings shown since this page loaded (see watchEmptyLines). */
export const emptyLinesSeen = (page: Page): Promise<string[]> =>
  page.evaluate(() => (window as unknown as { __emptyLines?: string[] }).__emptyLines ?? []);
