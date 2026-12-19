// Openings (#/openings) on the example report: your openings, the moves table, the board, ‹ › and the
// keys walk the line kept in the URL; the side switch; keyboard focus after a step; a flagged move links
// to its mistake.
import { clickMove, expect, test } from './support/app';
import { linkedMistake, openExample, openingsHash, topMove } from './support/data/example';

/** `#/openings?side=…&moves=…` exactly (the page replaces the address as the line changes). */
const at = (side: 'white' | 'black', path: readonly string[]): RegExp =>
  new RegExp(`${openingsHash(side, path).replace(/[?]/g, '\\?')}$`);

const escape = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

test.describe('openings', () => {
  test('the moves table, the board, ‹ › and the keys walk the line', async ({ page }) => {
    await openExample(page, '#/openings');
    await expect(page.getByRole('heading', { level: 1, name: 'Openings' })).toBeVisible();
    const rows = page.locator('.openings-next tbody tr');
    await expect(rows.first()).toBeVisible({ timeout: 20_000 });
    expect(await rows.count()).toBeGreaterThan(1);
    const title = page.locator('#openings-title');
    await expect(title).toHaveText('Starting position');
    await expect(page.getByRole('columnheader', { name: 'Your move' })).toBeVisible();

    // A row plays its move.
    const first = topMove('white', []);
    await rows.first().locator('td').first().click();
    await expect(page).toHaveURL(at('white', [first]));
    await expect(page.locator('.line-row').getByRole('list', { name: 'Moves' })).toBeVisible();
    await expect(page.getByRole('columnheader', { name: 'Their move' })).toBeVisible();

    // › follows the most played move, ‹ goes back, and › again goes along the line walked so far.
    const reply = topMove('white', [first]);
    const prev = page.getByRole('button', { name: 'Previous move' });
    const next = page.getByRole('button', { name: 'Next move' });
    await next.click();
    await expect(page).toHaveURL(at('white', [first, reply]));
    await prev.click();
    await prev.click();
    await expect(page).toHaveURL(at('white', []));
    await expect(prev).toBeDisabled();
    await next.click();
    await next.click();
    await expect(page).toHaveURL(at('white', [first, reply]));

    // A move played on the board.
    const board = page.locator('.board-col > .board');
    await page.keyboard.press('Home');
    await expect(page).toHaveURL(at('white', []));
    await clickMove(page, board, 'd2d4');
    await expect(page).toHaveURL(at('white', ['d2d4']));

    // ← → step along the line and Home End go to its ends, wherever the focus is but in a field.
    await page.keyboard.press('ArrowLeft');
    await expect(page).toHaveURL(at('white', []));
    await page.keyboard.press('ArrowRight');
    await expect(page).toHaveURL(at('white', ['d2d4']));
    await page.keyboard.press('Home');
    await expect(page).toHaveURL(at('white', []));
    await page.keyboard.press('End');
    await expect(page).toHaveURL(at('white', ['d2d4']));

    // An opening takes the board to its line.
    const openings = page.getByRole('table', { name: 'Your openings as White' });
    const opening = openings.locator('tbody tr').first().locator('th a');
    const name = (await opening.textContent()) ?? '';
    await opening.click();
    await expect(title).toHaveText(new RegExp(`^${escape(name)}`));
    await expect(opening).toHaveAttribute('aria-current', 'true');

    // The side switch starts over as Black.
    await page.locator('.segmented > label').filter({ hasText: /^Black$/ }).click();
    await expect(page.getByRole('radio', { name: 'Black' })).toBeChecked();
    await expect(page).toHaveURL(at('black', []));
    await expect(page.getByRole('table', { name: 'Your openings as Black' })).toBeVisible();
    await expect(page.getByRole('columnheader', { name: 'Their move' })).toBeVisible();
    await expect(page.locator('[role="alert"]')).toHaveCount(0);
  });

  test('keyboard: focus stays in the moves table after a step', async ({ page }) => {
    await openExample(page, '#/openings');
    const moves = page.locator('.openings-next .openings-move');
    await expect(moves.first()).toBeVisible({ timeout: 20_000 });

    // Enter on a move plays it; its link is gone, so focus moves to the new list and the step is announced.
    const first = topMove('white', []);
    await moves.first().focus();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(at('white', [first]));
    await expect(moves.first()).toBeFocused();
    await expect(page.locator('.board-col [aria-live="polite"]')).toContainText(/Position after 1\.\S+\. Black to move\./);

    // ← from the list steps back and keeps the focus in it.
    await page.keyboard.press('ArrowLeft');
    await expect(page).toHaveURL(at('white', []));
    await expect(moves.first()).toBeFocused();
  });

  test('a flagged move links to its mistake', async ({ page }) => {
    const m = linkedMistake();
    await openExample(page, openingsHash(m.color, m.path));
    const review = page.locator(`.openings-next a[href="#/leaks/${m.shortId}"]`);
    await expect(review).toBeVisible({ timeout: 20_000 });
    await expect(review).toHaveText('Review');
    await review.click();
    await expect(page).toHaveURL(new RegExp(`#/leaks/${m.shortId}$`));
  });
});
