// Openings (#/openings, spec §4.6) on the example report: the moves list, its rows, the board, its
// buttons and keys walk the line kept in the URL; the side switch; a flagged move links to its mistake.
import { clickMove, expect, test } from './support/app';
import { linkedMistake, openExample, openingsHash, topMove } from './support/data/example';

/** `#/openings?side=…&moves=…` exactly (the page replaces the address as the line changes). */
const at = (side: 'white' | 'black', path: readonly string[]): RegExp =>
  new RegExp(`${openingsHash(side, path).replace(/[?]/g, '\\?')}$`);

test.describe('openings', () => {
  test('the moves list, the board and its buttons walk the line', async ({ page }) => {
    await openExample(page, '#/openings');
    await expect(page.getByRole('heading', { level: 1, name: 'Openings' })).toBeVisible();
    const rows = page.locator('.next-moves .move-row');
    await expect(rows.first()).toBeVisible({ timeout: 20_000 });
    expect(await rows.count()).toBeGreaterThan(1);
    await expect(page.getByRole('heading', { level: 2, name: 'Starting position' })).toBeVisible();

    // A row plays its move.
    const first = topMove('white', []);
    await rows.first().locator('.move-btn').click();
    await expect(page).toHaveURL(at('white', [first]));
    await expect(page.locator('.explorer-path')).toBeVisible();

    // Next → follows the most played move; ← Back and Start go back.
    const reply = topMove('white', [first]);
    await page.getByRole('button', { name: 'Next', exact: true }).click();
    await expect(page).toHaveURL(at('white', [first, reply]));
    await page.getByRole('button', { name: 'Back', exact: true }).click();
    await expect(page).toHaveURL(at('white', [first]));
    await page.getByRole('button', { name: 'Start', exact: true }).click();
    await expect(page).toHaveURL(at('white', []));
    await expect(page.getByRole('button', { name: 'Start', exact: true })).toBeDisabled();

    // A move played on the board.
    const board = page.locator('.openings-board .board');
    await clickMove(page, board, 'd2d4');
    await expect(page).toHaveURL(at('white', ['d2d4']));

    // With the board focused: ← steps back, → along the most played line.
    await board.focus();
    await page.keyboard.press('ArrowLeft');
    await expect(page).toHaveURL(at('white', []));
    await page.keyboard.press('ArrowRight');
    await expect(page).toHaveURL(at('white', [first]));

    // The side switch starts over as Black.
    await page.locator('label.segmented-option').filter({ hasText: /^As Black/ }).click();
    await expect(page.getByRole('radio', { name: /^As Black/ })).toBeChecked();
    await expect(page).toHaveURL(at('black', []));
    await expect(page.getByRole('heading', { level: 3, name: 'Their moves from here' })).toBeVisible();
    await expect(page.locator('[role="alert"]')).toHaveCount(0);
  });

  test('a flagged move links to its mistake', async ({ page }) => {
    const m = linkedMistake();
    await openExample(page, openingsHash(m.color, m.path));
    const review = page.locator(`.move-row a.move-review[href="#/leaks/${m.shortId}"]`);
    await expect(review).toBeVisible({ timeout: 20_000 });
    await expect(review).toHaveText('Review →');
    await review.click();
    await expect(page).toHaveURL(new RegExp(`#/leaks/${m.shortId}$`));
  });
});
