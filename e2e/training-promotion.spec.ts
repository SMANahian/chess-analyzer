// Training a mistake whose answer is a promotion: the picker appears (no auto-queen), Escape cancels it,
// the habit (=Q) is refuted, the answer is shown (a new position: after one miss), and the
// under-promotion (=N) is accepted and graded.
import { moveLabel } from '../src/ui/components/format';
import { chooseFile, clickMove, dbReviews, dragMove, expect, openApp, test } from './support/app';
import { LASKER_BEST, LASKER_HABIT, promotionBackup } from './support/backup';

test('promotion picker in training (Lasker Trap, 7…fxg1=N+)', async ({ page }) => {
  const { file, leak } = promotionBackup(Date.now());
  await openApp(page);
  await chooseFile(page, page.getByRole('button', { name: 'Restore backup…', exact: true }), {
    name: 'lasker-backup.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(file)),
  });
  await page.getByRole('dialog', { name: 'Restore this backup?' }).getByRole('button', { name: 'Restore backup', exact: true }).click();
  await expect(page.locator('.toast')).toContainText('Backup restored: 1 mistake, 3 games.');

  await page.goto(`/#/train?leak=${leak.shortId}&start=direct`);
  const card = page.locator('section.drill-task');
  const board = page.locator('.practice-page .board-col .board');
  const heading = page.locator('#task-heading');
  await expect(heading).toHaveText('Black to move');

  // Dragging the pawn to the last rank asks which piece; Escape cancels and the move can be made again.
  const picker = page.getByRole('dialog', { name: 'Promote to' });
  await dragMove(page, board, LASKER_BEST);
  await expect(picker).toBeVisible();
  for (const piece of ['Queen', 'Knight', 'Rook', 'Bishop']) await expect(picker.getByRole('button', { name: piece })).toBeVisible();
  await expect(picker.getByRole('button', { name: 'Queen' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(picker).toBeHidden();
  await expect(heading).toHaveText('Black to move');

  // Queen: the habit, refuted on the board; a new position shows the answer after one miss.
  await clickMove(page, board, LASKER_HABIT);
  await picker.getByRole('button', { name: 'Queen' }).click();
  await expect(heading).toContainText('That’s your usual');
  await expect(heading).toContainText('fxg1=Q');
  const best = moveLabel(leak.fen, LASKER_BEST);
  expect(best).toContain('fxg1=N+');
  await expect(heading).toHaveText(`Play ${best}`);

  // Knight: the move shown, played; not "Correct" after a miss.
  await clickMove(page, board, LASKER_BEST);
  await picker.getByRole('button', { name: 'Knight' }).click();
  await expect(heading).toHaveText(best);
  await expect(card).toHaveAttribute('data-phase', 'done');
  await expect(card).toContainText('fxg1=N+');
  await expect.poll(async () => (await dbReviews(page)).map(r => [r.mistakeId, r.lastGrade])).toEqual([[leak.id, 'again']]);
});
