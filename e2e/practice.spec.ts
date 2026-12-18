// The trainer (#/train) on the example report: guided first looks and retries, the warm-up, skipping a
// replay, the overview's session buttons, Next by keyboard, the completion card, the sound toggle and
// sounds switched on mid-session, a resized board with reduced motion, the leave guard and End session.
import { sanOf } from '../src/core/chess';
import { boardArrows, clickMove, expect, test } from './support/app';
import {
  audioCounts,
  currentMistake,
  moveText,
  openExample,
  piecesOffBoard,
  spyOnAudio,
  taskCard,
  trainerBoard,
  waitForPhase,
  warmupMistake,
} from './support/practice/practice';

test.describe('practice', () => {
  test.beforeEach(async ({ page }) => {
    await openExample(page);
  });

  test('Learn: a guided first look comes back as a retry', async ({ page }) => {
    await page.goto('/#/train?mode=learn&start=direct');
    await waitForPhase(page, 'ask');
    const first = await currentMistake(page);
    await expect(taskCard(page).locator('.badge')).toHaveText(/^new$/i);
    await expect(page.locator('#task-heading')).toHaveText(/^Play /);
    await expect.poll(() => boardArrows(trainerBoard(page))).toContainEqual({ from: first.bestMove.slice(0, 2), to: first.bestMove.slice(2, 4), brush: 'best' });

    await clickMove(page, trainerBoard(page), first.bestMove);
    await waitForPhase(page, 'done');
    // Green, without "Correct ·": the move was shown.
    await expect(page.locator('#task-heading')).toHaveText(moveText(first.fen, first.bestMove));
    // A first look isn't scored: no schedule line; the stats count the retry to come.
    await expect(taskCard(page).locator('.schedule')).toHaveCount(0);
    await expect(page.locator('.drill-stats')).toContainText('1 retry left');
    const tally = page.locator('.session-tally > span');
    await expect(tally.nth(1)).toHaveText(/^1\s*Shown$/);
    await expect(tally.nth(0)).toHaveText(/^0\s*Recalled$/);

    // Within the next 4 positions the first one returns with the RETRY badge.
    let retried = false;
    for (let i = 0; i < 4 && !retried; i++) {
      await page.locator('.drill-next button').click();
      await waitForPhase(page, 'ask');
      const m = await currentMistake(page);
      if (m.id === first.id) {
        await expect(taskCard(page).locator('.badge')).toHaveText(/^retry$/i);
        await expect(taskCard(page)).toHaveAttribute('data-retry', 'full');
        retried = true;
        break;
      }
      // Another new position: its first look shows the move to play.
      await clickMove(page, trainerBoard(page), m.bestMove);
      await waitForPhase(page, 'done');
    }
    expect(retried, 'the first position came back within 4 positions').toBe(true);
    await expect(tally.nth(1)).toHaveText(/^\d+\s*Shown$/);
  });

  test('Warm-up: your moves, the replies, a miss and the question', async ({ page }) => {
    const pick = warmupMistake(2);
    await page.goto(`/#/train?leak=${pick.mistake.shortId}&start=warmup`);
    await waitForPhase(page, 'turn');
    await expect(taskCard(page).locator('.badge')).toHaveText(/^warm-up$/i);
    await expect(taskCard(page)).toContainText(`Move 1 of ${pick.turns.length}`);
    await expect(page.locator('#task-heading')).toHaveText(/^(White|Black) to move$/);
    // The move field shows on every turn, before any miss: the board takes no keys.
    const field = taskCard(page).getByLabel('Type a move');
    await expect(field).toBeVisible();

    // A move that isn't the game's: a red flash, then the same turn again.
    await clickMove(page, trainerBoard(page), pick.wrong);
    await expect(page.locator('#task-heading')).toHaveText('Try again');
    await expect(taskCard(page).locator('.error')).toHaveText(/ (isn’t in this line|is one of your mistakes)\.$/);
    await waitForPhase(page, 'turn');

    const path = page.locator('.drill-path span');
    const plies = async (): Promise<number> => {
      const text = ((await path.textContent()) ?? '').trim();
      return text === 'Starting position' ? 0 : text.split(/\s+/).length;
    };
    // The moves before your first turn are on the board (the 2× prelude, or the opponent's first move).
    expect(await plies()).toBe(pick.turns[0]!.ply);
    for (const [i, turn] of pick.turns.entries()) {
      await waitForPhase(page, 'turn');
      const before = await plies();
      expect(before).toBe(turn.ply);
      if (i === 0) {
        // The first turn is typed.
        await field.fill(sanOf(turn.fen, turn.uci));
        await field.press('Enter');
      } else {
        await clickMove(page, trainerBoard(page), turn.uci);
      }
      // Your move, then the opponent's reply, auto-played: two more moves under the board.
      await expect.poll(plies).toBe(before + 2);
    }
    await waitForPhase(page, 'ask');
    await expect(page.locator('#task-heading')).toHaveText(/^(White|Black) to move$/);
    await expect(page.locator('.drill-stats')).toContainText('1 warm-up miss');
  });

  test('Space 500 ms into a replay skips to the question', async ({ page }) => {
    const pick = warmupMistake(2);
    await page.goto(`/#/train?leak=${pick.mistake.shortId}&start=watch`);
    await waitForPhase(page, 'auto');
    await expect(page.locator('#task-heading')).toHaveText('Replay');
    await page.waitForTimeout(500);
    await page.keyboard.press(' ');
    await waitForPhase(page, 'ask', 2_000);
    await expect(page.locator('#task-heading')).toHaveText(/ to move$/);
    // The hint button is named by its words; its key is a shortcut, not part of the name.
    await expect(taskCard(page).getByRole('button', { name: 'Hint', exact: true })).toHaveAttribute('aria-keyshortcuts', 'H');
    // One live region, with the task only: the hints and the move field stay out of it.
    const live = taskCard(page).locator('[aria-live]');
    await expect(live).toHaveCount(1);
    await expect(live).toContainText(/ to move$/);
    await expect(live.getByRole('button')).toHaveCount(0);
    await expect(live.getByLabel('Type a move')).toHaveCount(0);
  });

  test('the overview’s Review and Learn buttons start those sessions', async ({ page }) => {
    const progress = page.getByRole('region', { name: 'Progress', exact: true });
    await progress.getByRole('link', { name: /^Review \d+/ }).click();
    await expect(page).toHaveURL(/#\/train\?mode=review$/);
    await expect(taskCard(page)).toBeVisible();
    await expect(taskCard(page).locator('.badge')).toHaveText(/^review$/i);
    // The kind first, so a narrow topbar's ellipsis cuts the qualifier.
    await expect(page.getByRole('banner').locator('.session-chip')).toHaveText('Review · Example');
    await page.goBack();
    await progress.getByRole('link', { name: /^Learn \d+/ }).click();
    await expect(page).toHaveURL(/#\/train\?mode=learn(&more=1)?$/);
    await expect(taskCard(page)).toBeVisible();
  });

  test('→ and Enter press Next; the completion card shows Finish and the tally', async ({ page }) => {
    await page.goto('/#/train?mode=review&start=direct');
    const keys = ['ArrowRight', 'Enter'];
    for (let i = 0; ; i++) {
      await waitForPhase(page, 'ask');
      const m = await currentMistake(page);
      await clickMove(page, trainerBoard(page), m.bestMove);
      await waitForPhase(page, 'done');
      const next = page.locator('.drill-next button');
      const last = /See results/.test((await next.textContent()) ?? '');
      const id = await taskCard(page).getAttribute('data-short-id');
      await page.keyboard.press(keys[i % 2]!);
      if (last) break;
      // The next position is on the task card.
      await expect(taskCard(page)).not.toHaveAttribute('data-short-id', id ?? '');
      expect(i, 'a review session ends').toBeLessThan(30);
    }
    const complete = page.locator('.session-complete');
    await expect(complete.locator('#task-heading')).toHaveText('Review complete');
    await expect(complete.getByRole('button', { name: 'Finish' })).toBeVisible();
    await expect(page.locator('.drill-stats')).toContainText('Recalled');
  });

  test('the sound toggle flips without console errors', async ({ page }) => {
    const errors: string[] = [];
    page.on('console', msg => {
      if (msg.type() === 'error') errors.push(msg.text());
    });
    await page.goto('/#/train?mode=review&start=direct');
    await waitForPhase(page, 'ask');
    // Named by its visible word; aria-pressed and the icon carry the state.
    const toggle = page.getByRole('banner').getByRole('button', { name: 'Sound', exact: true });
    const before = await toggle.getAttribute('aria-pressed');
    expect(before === 'true' || before === 'false').toBe(true);
    const flipped = before === 'true' ? 'false' : 'true';
    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-pressed', flipped);
    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-pressed', before!);
    expect(errors).toEqual([]);
  });

  test('Board sounds switched on in Practice settings play from the next move', async ({ page }) => {
    await spyOnAudio(page);
    await page.reload();
    // Sounds off on the overview.
    const settings = page.getByRole('region', { name: 'Settings', exact: true });
    await settings.getByText('Advanced settings', { exact: true }).click();
    const off = settings.getByRole('switch', { name: 'Board sounds' });
    if (await off.isChecked()) await off.click();
    await expect(off).not.toBeChecked();

    await page.goto('/#/train?mode=review&start=direct');
    await waitForPhase(page, 'ask');
    // The first pointerdown in the trainer, while sounds are off, starts nothing.
    await page.locator('#task-heading').click();
    expect((await audioCounts(page)).contexts).toBe(0);
    const live = page.locator('details.live-settings');
    await live.locator(':scope > summary').click();
    await live.getByText('Advanced settings', { exact: true }).click();
    const on = live.getByRole('switch', { name: 'Board sounds' });
    await on.click();
    await expect(on).toBeChecked();
    await live.locator(':scope > summary').click();

    const m = await currentMistake(page);
    await clickMove(page, trainerBoard(page), m.bestMove);
    await waitForPhase(page, 'done');
    await expect.poll(async () => (await audioCounts(page)).starts).toBeGreaterThan(0);
    expect((await audioCounts(page)).contexts).toBe(1);
  });

  test('with reduced motion, a resized board keeps its pieces on the board and takes clicks', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/#/train?mode=review&start=direct');
    await waitForPhase(page, 'ask');
    const board = trainerBoard(page);
    const width = async (): Promise<number> => (await board.locator('cg-board').boundingBox())?.width ?? 0;
    const before = await width();
    // The board follows the window height.
    await page.setViewportSize({ width: 1280, height: 700 });
    await expect.poll(width).toBeLessThan(before - 100);
    await expect.poll(() => piecesOffBoard(board)).toBe(0);
    const m = await currentMistake(page);
    await clickMove(page, board, m.bestMove);
    await waitForPhase(page, 'done');
  });

  test('leaving after an answer asks first; Esc keeps practicing', async ({ page }) => {
    await page.goto('/#/train?mode=review&start=direct');
    await waitForPhase(page, 'ask');
    const m = await currentMistake(page);
    await clickMove(page, trainerBoard(page), m.bestMove);
    await waitForPhase(page, 'done');
    await page.getByRole('navigation', { name: 'Tools' }).getByRole('link', { name: /^Mistakes/ }).click();
    const dialog = page.getByRole('dialog', { name: 'End this session?' });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole('button', { name: 'Keep practicing' })).toBeFocused();
    await expect(dialog).toContainText('Your progress is saved. This session won’t resume.');
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await expect(page).toHaveURL(/#\/train\?mode=review/);
    await expect(taskCard(page)).toHaveAttribute('data-phase', 'done');
  });

  test('End session goes to Practice with a page note', async ({ page }) => {
    await page.goto('/#/train?mode=review&start=direct');
    await waitForPhase(page, 'ask');
    await page.getByRole('button', { name: 'End session' }).click();
    await expect(page).toHaveURL(/#\/$/);
    await expect(page.locator('.page-note[role=status]')).toHaveText('Session ended.');
  });
});
