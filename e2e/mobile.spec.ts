// Phone layouts (touch): 390 × 844, 320 × 640, and 390 × 844 with a 125 % html font (18.75 px). The Tools
// tabs under the brand row and Your data; Mistakes (board, Next mistake, the Games & filters sheet); the
// trainer's board near the top with the task card under it; Your data and Openings; nothing wider than
// the screen anywhere.
import type { Locator, Page } from '@playwright/test';
import { expect, openApp, test } from './support/app';
import { demo } from './support/fixtures';

interface Phone {
  name: string;
  width: number;
  height: number;
  /** The html font size (the browser's font setting at 125 %). */
  font?: string;
  /** The Mistakes board's smallest width (it fills the column). */
  mistakeBoardMin: number;
  /** Where the trainer's board may start at most (about 122 px at 390 × 844). */
  boardTopMax?: number;
}

const PHONES: Phone[] = [
  { name: '390 × 844', width: 390, height: 844, mistakeBoardMin: 300, boardTopMax: 125 },
  { name: '320 × 640', width: 320, height: 640, mistakeBoardMin: 270 },
  { name: '390 × 844 with a 125 % font', width: 390, height: 844, font: '18.75px', mistakeBoardMin: 300 },
];

async function expectNoHorizontalScroll(page: Page, width: number, where: string): Promise<void> {
  expect(await page.evaluate(() => document.documentElement.scrollWidth), `horizontal scroll on ${where}`).toBeLessThanOrEqual(width);
}

async function box(locator: Locator): Promise<{ x: number; y: number; width: number; height: number }> {
  const b = await locator.boundingBox();
  if (!b) throw new Error(`${locator.toString()} has no box`);
  return b;
}

for (const phone of PHONES) {
  test.describe(phone.name, () => {
    test.use({ viewport: { width: phone.width, height: phone.height }, isMobile: true, hasTouch: true });

    test('phone: Tools tabs, Mistakes and its sheet, the trainer board, Your data, Openings', async ({ page }) => {
      const { width, height } = phone;
      if (phone.font) {
        await page.addInitScript(size => {
          const apply = (): void => {
            if (document.documentElement) document.documentElement.style.fontSize = size;
          };
          apply();
          document.addEventListener('DOMContentLoaded', apply);
        }, phone.font);
      }
      await openApp(page);
      const example = page.getByRole('button', { name: 'See an example report', exact: true });
      await expect(example).toBeVisible();
      if (phone.font) expect(await page.evaluate(() => getComputedStyle(document.documentElement).fontSize)).toBe(phone.font);
      await expectNoHorizontalScroll(page, width, 'Connect');

      // Practice: the example's overview.
      await example.tap();
      await expect(page.getByRole('heading', { level: 1, name: demo.profiles.find(p => p.kind === 'self')!.name, exact: true })).toBeVisible();
      await expect(page.locator('.practice-counts')).toBeVisible();
      await expectNoHorizontalScroll(page, width, 'Practice');

      // The header: the brand row, then the Tools tabs (no bottom tab bar); Your data stays in reach.
      const tools = page.getByRole('navigation', { name: 'Tools' });
      await expect(tools).toBeVisible();
      await expect(page.locator('nav.tab-bar')).toHaveCount(0);
      const brand = await box(page.locator('.app-head .brand'));
      for (const name of [/^Practice/, /^Mistakes/, /^Openings/, /^Scout/]) {
        const tab = tools.getByRole('link', { name });
        await expect(tab).toBeVisible();
        expect((await box(tab)).y, `${name} tab under the brand row`).toBeGreaterThanOrEqual(brand.y + brand.height - 1);
      }
      await expect(page.getByRole('link', { name: 'Your data' })).toBeVisible();

      // Mistakes: a square board across the column, Next mistake, and the Games & filters sheet.
      const mistakesTab = tools.getByRole('link', { name: /^Mistakes/ });
      await mistakesTab.tap();
      await expect(mistakesTab).toHaveAttribute('aria-current', 'page');
      const board = page.locator('.mistake-board .board');
      await expect(board.locator('cg-board')).toBeVisible();
      const b = await box(board);
      expect(b.width).toBeGreaterThanOrEqual(phone.mistakeBoardMin);
      expect(b.width).toBeLessThanOrEqual(width);
      expect(Math.abs(b.width - b.height)).toBeLessThan(2);
      expect(b.x).toBeGreaterThanOrEqual(0);
      expect(b.x + b.width).toBeLessThanOrEqual(width);
      const nav = page.getByRole('navigation', { name: 'Mistake navigation' });
      await expect(nav).toContainText(/Mistake 1 of \d+/);
      await expectNoHorizontalScroll(page, width, 'Mistakes');
      await page.getByRole('button', { name: 'Next mistake' }).tap();
      await expect(nav).toContainText(/Mistake 2 of \d+/);
      await page.getByRole('button', { name: 'Games & filters' }).tap();
      const sheet = page.getByRole('dialog', { name: 'Games and filters' });
      await expect(sheet).toBeVisible();
      await expectNoHorizontalScroll(page, width, 'the Games & filters sheet');
      await sheet.getByRole('button', { name: /^Show \d+ mistakes$/ }).tap();
      await expect(sheet).toBeHidden();

      // The trainer, started from Practice: no example banner, the board near the top, the task card under it.
      await tools.getByRole('link', { name: /^Practice/ }).tap();
      await page
        .getByRole('region', { name: 'Progress', exact: true })
        .getByRole('link', { name: /^(Review|Learn) \d+/ })
        .first()
        .tap();
      await expect(page).toHaveURL(/#\/train\?mode=(review|learn)/);
      const task = page.locator('section.drill-task');
      await expect(task).toBeVisible();
      await expect(page.locator('#task-heading')).toBeVisible();
      // The topbar is complete (session chip and End session) before anything is measured.
      await expect(page.getByRole('button', { name: 'End session' })).toBeVisible();
      await expect(page.locator('.drill-board .board cg-board')).toBeVisible();
      await expect(page.locator('.demo-banner')).toHaveCount(0);
      const trainer = await box(page.locator('.drill-board .board'));
      if (phone.boardTopMax !== undefined) expect(trainer.y, 'trainer board top').toBeLessThanOrEqual(phone.boardTopMax);
      expect(trainer.y).toBeGreaterThanOrEqual(0);
      expect(trainer.x).toBeGreaterThanOrEqual(0);
      expect(trainer.x + trainer.width).toBeLessThanOrEqual(width);
      expect(trainer.y + trainer.height, 'trainer board inside the viewport').toBeLessThanOrEqual(height);
      expect((await box(task)).y).toBeGreaterThanOrEqual(trainer.y + trainer.height - 1);
      await expectNoHorizontalScroll(page, width, 'the trainer');

      // Your data (an icon in the trainer's topbar), then Openings.
      await page.getByRole('link', { name: 'Your data' }).tap();
      await expect(page.getByRole('heading', { level: 1, name: 'Your data' })).toBeVisible();
      await expectNoHorizontalScroll(page, width, 'Your data');
      await tools.getByRole('link', { name: /^Openings/ }).tap();
      await expect(page.getByRole('heading', { level: 1, name: 'Openings' })).toBeVisible();
      await expect(page.locator('.next-moves .move-row').first()).toBeVisible();
      await expectNoHorizontalScroll(page, width, 'Openings');
    });
  });
}
