// Mistakes on the example report: Learn's arrows and lines on the board, the keys,
// Quiz (unscored: it never writes reviews), the board's sounds, the filters, the status buckets,
// the left column and `?games=settings` on wide screens and in the phone's Games and filters fold.
import { moveLabel } from '../src/ui/components/format';
import { boardArrows, clickMove, dbReviews, expect, test } from './support/app';
import { infoTitle, mistakeBoard, openMistakes, otherMove, positionCount, shownMistake } from './support/mistakes/example';
import { countSounds, soundCounts } from './support/mistakes/sound';

const arrowOf = (uci: string, brush: string): { from: string; to: string; brush: string } => ({ from: uci.slice(0, 2), to: uci.slice(2, 4), brush });
const toMove = (color: 'white' | 'black'): string => `${color === 'white' ? 'White' : 'Black'} to move`;
const escape = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

test.describe('mistakes', () => {
  test('Learn: the arrows, your usual move, another move', async ({ page }) => {
    await openMistakes(page);
    const m = await shownMistake(page);
    const board = mistakeBoard(page);
    await expect.poll(() => boardArrows(board)).toEqual(expect.arrayContaining([arrowOf(m.move, 'habit'), arrowOf(m.bestMove, 'best')]));
    const arrows = await boardArrows(board);
    await expect(infoTitle(page)).toHaveText(toMove(m.color));
    const info = page.locator('.info-card');
    await expect(info).toContainText(moveLabel(m.fen, m.move));

    // Your usual move plays its line on the board; the arrows go until you are back at the position.
    await clickMove(page, board, m.move);
    await expect(infoTitle(page)).toHaveText(`You play · ${moveLabel(m.fen, m.move)}`);
    await expect.poll(() => boardArrows(board)).toEqual([]);
    await page.getByRole('button', { name: 'Previous move' }).click();
    await expect(infoTitle(page)).toHaveText(toMove(m.color));
    await expect.poll(() => boardArrows(board)).toEqual(arrows);

    // Better shows its line; pressing it again goes back to the position.
    const better = info.getByRole('button', { name: new RegExp(`^${escape(moveLabel(m.fen, m.bestMove))}`) });
    await better.click();
    await expect(better).toHaveAttribute('aria-pressed', 'true');
    await expect.poll(() => boardArrows(board)).toEqual([]);
    await better.click();
    await expect(better).toHaveAttribute('aria-pressed', 'false');
    await expect.poll(() => boardArrows(board)).toEqual(arrows);

    // A move none of the lines starts with.
    const other = otherMove(m);
    await clickMove(page, board, other);
    await expect(page.locator('.info-title')).toContainText(`${moveLabel(m.fen, other)} isn’t one of these lines.`);

    // The answer belongs to that visit: after a round of Quiz, Learn asks again.
    await page.getByRole('radio', { name: 'Quiz' }).check();
    await page.getByRole('radio', { name: 'Learn' }).check();
    await expect(page.locator('.review-workspace')).toHaveAttribute('data-short-id', m.shortId);
    await expect(infoTitle(page)).toHaveText(toMove(m.color));
    await expect(page.locator('.info-title')).not.toContainText('isn’t one of these lines');
  });

  test('a move on the board plays its sound on a fresh page, in Learn and in Quiz', async ({ page }) => {
    await countSounds(page);
    await openMistakes(page);
    const board = mistakeBoard(page);
    // A new page: nothing has started Web Audio (no practice session, no sound settings).
    await page.reload();
    await expect(board.locator('cg-board')).toBeVisible();
    expect(await soundCounts(page)).toEqual({ contexts: 0, clips: 0 });
    const m = await shownMistake(page);
    await clickMove(page, board, m.move);
    await expect(infoTitle(page)).toHaveText(`You play · ${moveLabel(m.fen, m.move)}`);
    await expect.poll(async () => (await soundCounts(page)).clips).toBeGreaterThan(0);

    await page.reload();
    await page.getByRole('radio', { name: 'Quiz' }).check();
    await expect(board.locator('cg-board')).toBeVisible();
    expect(await soundCounts(page)).toEqual({ contexts: 0, clips: 0 });
    const q = await shownMistake(page);
    await clickMove(page, board, q.bestMove);
    await expect(page.locator('#quiz-title')).toHaveText(`Correct · ${moveLabel(q.fen, q.bestMove)}`);
    await expect.poll(async () => (await soundCounts(page)).clips).toBeGreaterThan(0);
    expect((await soundCounts(page)).contexts).toBe(1);
  });

  test('keys: → ← and J K step through the mistakes, F flips the board', async ({ page }) => {
    await openMistakes(page);
    await expect(page.getByRole('navigation', { name: 'Mistake navigation' })).toContainText(/Mistake 1 of \d+/);
    await page.locator('h1').click();
    await page.keyboard.press('ArrowRight');
    await expect(positionCount(page)).toHaveText(/^Mistake 2 of \d+$/);
    await page.keyboard.press('ArrowLeft');
    await expect(positionCount(page)).toHaveText(/^Mistake 1 of \d+$/);
    await page.keyboard.press('j');
    await expect(positionCount(page)).toHaveText(/^Mistake 2 of \d+$/);
    await page.keyboard.press('k');
    await expect(positionCount(page)).toHaveText(/^Mistake 1 of \d+$/);

    const wrap = mistakeBoard(page).locator('.cg-wrap');
    const black = /orientation-black/.test((await wrap.getAttribute('class')) ?? '');
    await page.keyboard.press('f');
    if (black) await expect(wrap).not.toHaveClass(/orientation-black/);
    else await expect(wrap).toHaveClass(/orientation-black/);
    await page.keyboard.press('f');
    if (black) await expect(wrap).toHaveClass(/orientation-black/);
    else await expect(wrap).not.toHaveClass(/orientation-black/);
  });

  test('Quiz is unscored: the best move, Next, your usual move and Try again', async ({ page }) => {
    await openMistakes(page);
    const reviews = await dbReviews(page);
    const board = mistakeBoard(page);
    await page.getByRole('radio', { name: 'Quiz' }).check();
    const quiz = page.locator('.quiz-card');
    await expect(quiz.locator('.badge')).toHaveText(/^unscored$/i);
    await expect.poll(() => boardArrows(board)).toEqual([]);

    const first = await shownMistake(page);
    await clickMove(page, board, first.bestMove);
    await expect(page.locator('#quiz-title')).toHaveText(`Correct · ${moveLabel(first.fen, first.bestMove)}`);
    await page.getByRole('button', { name: 'Next mistake' }).click();
    await expect(positionCount(page)).toHaveText(/^Mistake 2 of \d+$/);

    const second = await shownMistake(page);
    expect(second.id).not.toBe(first.id);
    await clickMove(page, board, second.move);
    await expect(page.locator('#quiz-title')).toHaveText(`Incorrect · ${moveLabel(second.fen, second.move)}`);
    await expect(quiz).toContainText('Your usual move.');
    // The better move first, in bold, as OpenMoves writes its quiz answers.
    await expect(quiz.locator('.quiz-text strong').first()).toHaveText(moveLabel(second.fen, second.bestMove));
    await page.getByRole('button', { name: 'Try again' }).click();
    await expect(page.locator('#quiz-title')).toHaveText(toMove(second.color));

    expect(await dbReviews(page)).toEqual(reviews);
  });

  test('filters: the color, More filters and Clear', async ({ page }) => {
    await openMistakes(page);
    const filters = page.locator('.filters-card');
    const clear = filters.getByRole('button', { name: 'Clear', exact: true });
    await expect(clear).toHaveCount(0);
    const total = Number(/of (\d+)/.exec((await positionCount(page).textContent()) ?? '')?.[1]);

    await filters.locator('.segmented label').filter({ hasText: /^White$/ }).click();
    await expect(positionCount(page)).not.toHaveText(new RegExp(`of ${total}$`));
    await clear.click();
    await expect(clear).toHaveCount(0);
    await expect(positionCount(page)).toHaveText(new RegExp(`of ${total}$`));

    await filters.locator('.segmented label').filter({ hasText: /^Black$/ }).click();
    await filters.locator('summary').filter({ hasText: 'More filters' }).click();
    await filters.getByRole('switch', { name: 'Rated games only' }).check();
    await expect(filters.locator('summary')).toHaveText('More filters · 1 active');
    await clear.click();
    await expect(filters.locator('summary')).toHaveText('More filters');
    await expect(positionCount(page)).toHaveText(new RegExp(`of ${total}$`));
  });

  test('Mark mastered moves a mistake to Mastered; Restore brings it back', async ({ page }) => {
    await openMistakes(page);
    const m = await shownMistake(page);
    const show = page.getByRole('combobox', { name: 'Show', exact: true });
    await expect(show.locator('option:checked')).toHaveText(/^Active \(\d+\)$/);
    const mastered = async (): Promise<number> => Number(/\((\d+)\)/.exec((await show.locator('option', { hasText: /^Mastered/ }).textContent()) ?? '')?.[1]);
    const before = await mastered();

    await page.locator('.info-card').getByRole('button', { name: 'More actions' }).click();
    await page.getByRole('menuitem', { name: 'Mark mastered' }).click();
    await expect(page.locator('.toast')).toContainText(/marked as mastered\./i);
    await expect(page.locator('.review-workspace')).not.toHaveAttribute('data-short-id', m.shortId);
    await expect.poll(mastered).toBe(before + 1);

    await show.selectOption({ label: `Mastered (${before + 1})` });
    await page.locator(`.ranking-row[data-short-id="${m.shortId}"]`).click();
    await expect(page.locator('.review-workspace')).toHaveAttribute('data-short-id', m.shortId);
    await expect(page.locator('.info-card .info-status')).toContainText('Mastered');
    await page.locator('.info-card').getByRole('button', { name: 'Restore', exact: true }).click();
    await expect(page.locator('.toast')).toContainText(/active again\./i);
    await expect.poll(mastered).toBe(before);
  });
});

test.describe('mistakes at 1440 × 900', () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test('the board is at least 540 px between the left column and the list', async ({ page }) => {
    await openMistakes(page);
    const side = page.locator('.board-side');
    await expect(side.locator('.filters-card')).toBeVisible();
    await expect(page.locator('.setup-fold')).toHaveCount(0);
    const box = await mistakeBoard(page).boundingBox();
    expect(box?.width ?? 0).toBeGreaterThanOrEqual(540);
    const sideBox = await side.boundingBox();
    const list = await page.locator('.ranking').boundingBox();
    expect((sideBox?.x ?? 0) + (sideBox?.width ?? 0)).toBeLessThanOrEqual(box?.x ?? 0);
    expect(list?.x ?? 0).toBeGreaterThanOrEqual((box?.x ?? 0) + (box?.width ?? 0));
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(1440);
  });

  test('?games=settings opens Advanced settings in the left column', async ({ page }) => {
    await openMistakes(page);
    await page.goto('/#/leaks?games=settings');
    const settings = page.locator('.board-side details.analysis-settings');
    await expect(settings).toHaveAttribute('open', '');
    await expect(settings).toBeInViewport();
  });
});

test.describe('mistakes on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

  test('the board first; Games and filters folds under the list', async ({ page }) => {
    await openMistakes(page);
    const board = await mistakeBoard(page).boundingBox();
    expect(board?.width ?? 0).toBeGreaterThanOrEqual(300);
    expect(Math.abs((board?.width ?? 0) - (board?.height ?? 0))).toBeLessThan(2);
    expect(board?.y ?? 999).toBeLessThan(120);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);

    const fold = page.locator('details.setup-fold');
    await expect(fold).not.toHaveAttribute('open', '');
    await expect(page.locator('.filters-card')).toBeHidden();
    await fold.locator('summary').filter({ hasText: 'Games and filters' }).tap();
    await expect(fold).toHaveAttribute('open', '');
    await expect(page.locator('.filters-card')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  });

  test('?games=settings opens the fold at Advanced settings', async ({ page }) => {
    await openMistakes(page);
    await page.goto('/#/leaks?games=settings');
    const fold = page.locator('details.setup-fold');
    await expect(fold).toHaveAttribute('open', '');
    await expect(fold.locator('details.analysis-settings')).toHaveAttribute('open', '');
    await expect(fold.locator('details.analysis-settings')).toBeInViewport();
  });
});
