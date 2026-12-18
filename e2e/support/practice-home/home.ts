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
