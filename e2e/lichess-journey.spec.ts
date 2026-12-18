// The main journey with a Lichess account: onboarding → sync → real-engine analysis → Mistakes (the
// planted habits of the fixture player), a mistake in detail, training, backup round trip, and a
// re-analysis from an empty eval cache that must reproduce the same mistakes.
import { test, expect } from '@playwright/test';
import { sanOf } from '../src/core/chess';
import type { Mistake } from '../src/core/types';
import { moveLabel } from '../src/ui/components/format';
import { habitLabel } from '../src/ui/components/leakView';
import {
  boardArrows,
  chooseFile,
  clearEvalCache,
  clickMove,
  dbAll,
  dbMistakes,
  dbReviews,
  firstCancelOutsideJobCard,
  savedSettings,
  seenElements,
  selfProfile,
  waitForAnalysis,
  watchElements,
} from './support/app';
import { manifest, plantedBlunders, plantedShortId, type Planted } from './support/fixtures';
import { sharedSession, type SharedSession } from './support/session';

test.describe.configure({ mode: 'serial' });

let s: SharedSession;
/** Planted piece-hanging habits that the analysis found, with their stored mistake. */
let found: { p: Planted; m: Mistake }[] = [];

const ALERT = '[role="alert"]';
const CONNECT_HEADING = 'Your repeated opening mistakes';

/** What a re-analysis or a restore must reproduce: the mistakes and their verdicts. */
function verdicts(ms: readonly Mistake[]): string[] {
  return ms.map(m => `${m.id} ${m.severity} ${m.kind} ${m.confidence} ${m.winLoss.toFixed(2)} ${m.bestMove} ${m.count}/${m.positionCount}`).sort();
}

const sideToMove = (color: 'white' | 'black'): string => `${color === 'white' ? 'White' : 'Black'} to move`;

test.beforeAll(async ({ browser }, info) => {
  s = await sharedSession(browser, info, { holdLichessExport: true });
  // Nothing but a real error may use role=alert: the live smoke test stops at the first one it sees.
  await watchElements(s.page, ALERT);
});
test.afterAll(async () => {
  await s?.close();
});

test('onboarding with a Lichess username: sync, analysis, mistakes', async () => {
  const { page, net } = s;
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1, name: CONNECT_HEADING })).toBeVisible();
  await page.getByLabel('Lichess username', { exact: true }).fill(manifest.lichess.hero);
  await page.getByRole('button', { name: 'Analyze my games' }).click();

  // The overview replaces Connect at once and shows the download while the export is held. The job's
  // Cancel is the first "Cancel" on the page (the live smoke test presses it to stop a backfill).
  await expect(page.getByRole('heading', { level: 1, name: manifest.lichess.hero, exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Downloading your Lichess games' })).toBeVisible();
  await expect(page.locator('.progress-card').getByRole('button', { name: 'Cancel' })).toBeVisible();
  expect(await firstCancelOutsideJobCard(page), 'the first Cancel on the page is the job’s').toBeNull();
  await expect(page.locator(ALERT)).toHaveCount(0);
  net.release();
  await expect(page.getByRole('heading', { name: 'Checking with Stockfish' })).toBeVisible();
  await expect(page.locator('.progress-card').getByRole('button', { name: 'Cancel' })).toBeVisible();
  expect(await firstCancelOutsideJobCard(page), 'the first Cancel on the page is the job’s').toBeNull();

  // Until the whole run (300 games, analysis, the other 100, analysis) is over: no alert, and any
  // Cancel shown first is the job card's.
  const titles: string[] = [];
  const t0 = Date.now();
  const self = await waitForAnalysis(page, {
    each: async () => {
      expect(await page.locator(ALERT).count(), 'role=alert during the first run').toBe(0);
      expect(await firstCancelOutsideJobCard(page), 'the first Cancel on the page is the job’s').toBeNull();
      for (const t of await page.locator('.progress-card .progress-title').allTextContents()) if (titles.at(-1) !== t) titles.push(t);
    },
  });
  console.log(`first run (sync + analysis + backfill + analysis): ${((Date.now() - t0) / 1000).toFixed(1)} s after the export; seen: ${titles.join(' → ')}`);
  expect(await seenElements(page, ALERT), 'role=alert elements shown during the first run').toEqual([]);
  expect(self.accounts).toEqual([{ platform: 'lichess', username: manifest.lichess.hero }]);
  expect(await dbAll(page, 'games')).toHaveLength(manifest.lichess.count);
  // First run: the newest 300 (dateDesc, max=300), the forward pass, then the backfill of the rest.
  expect(net.requests.filter(r => r.includes('/api/games/user/'))).toHaveLength(3);
  expect(net.requests.filter(r => r.includes('/api/games/user/'))[0]).toContain('max=300');

  const mistakes = await dbMistakes(page);
  const byKey = new Map(mistakes.map(m => [m.shortId, m]));
  const blunders = plantedBlunders(manifest.lichess);
  found = blunders.flatMap(p => {
    const m = byKey.get(plantedShortId(p));
    return m ? [{ p, m }] : [];
  });
  console.log(`${mistakes.length} mistakes; planted: ${blunders.map(p => `${p.move_san} ${byKey.get(plantedShortId(p))?.severity ?? 'MISSING'}`).join(', ')}`);
  // Every planted habit that hangs a piece (and was played in 3+ games) is found, as a blunder.
  expect(blunders.length).toBeGreaterThanOrEqual(2);
  expect(
    found.map(f => f.p.move_san),
    'planted piece-hanging habits found',
  ).toEqual(blunders.map(p => p.move_san));
  for (const { p, m } of found) {
    expect(m, p.move_san).toMatchObject({ move: p.move_uci, color: p.color, severity: 'blunder', kind: 'mistake', status: 'active' });
    expect(m.count, p.move_san).toBe(p.times_played);
    expect(m.positionCount, p.move_san).toBe(p.times_reached);
  }

  // The UI shows them: the overview's fact line and session links, and the list in Mistakes.
  await page.reload();
  await expect(page.locator('.page-sub')).toContainText(`${manifest.lichess.count} games`);
  await expect(
    page
      .getByRole('region', { name: 'Progress', exact: true })
      .getByRole('link', { name: /^(Review|Learn) \d+/ })
      .first(),
  ).toBeVisible();
  await page.goto('/#/leaks');
  for (const { p } of found) await expect(page.locator(`.ranking [data-short-id="${plantedShortId(p)}"]`)).toContainText(p.move_san);
});

test('mistake detail: arrows, lines, master → Mastered bucket → restore', async () => {
  const { page } = s;
  const { p, m } = found[0]!;
  const id = plantedShortId(p);
  await page.goto(`/#/leaks/${id}`);
  const info = page.locator('.mistake-info');
  await expect(info).toContainText(moveLabel(m.fen, m.move));
  await expect(info).toContainText(p.move_san);
  await expect(info).toContainText(`${m.count} of ${m.positionCount} games`);

  // Blue dashed = the habit, green = the best move.
  const board = page.locator('.mistake-board .board');
  await expect
    .poll(() => boardArrows(board))
    .toEqual(
      expect.arrayContaining([
        { from: m.move.slice(0, 2), to: m.move.slice(2, 4), brush: 'habit' },
        { from: m.bestMove.slice(0, 2), to: m.bestMove.slice(2, 4), brush: 'best' },
      ]),
    );
  // The lines: the best line, and what happens after the habit.
  const after = info.getByRole('list', { name: 'After your move' });
  await expect(info.getByRole('list', { name: 'Better line' })).toBeVisible();
  await expect(after).toBeVisible();
  // Stepping into the refutation shows that position (no arrows away from the mistake's position).
  await after.getByRole('button').nth(1).click();
  await expect.poll(() => boardArrows(board)).toEqual([]);
  await page.getByRole('button', { name: 'Back to the position' }).click();
  await expect.poll(async () => (await boardArrows(board)).length).toBe(2);

  // Master it: it leaves the active list and shows in the Mastered bucket, from where it can be restored.
  await info.getByRole('button', { name: 'More actions' }).click();
  await page.getByRole('menuitem', { name: 'Mark mastered' }).click();
  await expect(page.locator('.toast')).toContainText(`${habitLabel(m)} marked as mastered.`);
  await expect(page.locator(`.ranking [data-short-id="${id}"]`)).toHaveCount(0);
  const show = page.getByRole('combobox', { name: 'Show', exact: true });
  await show.selectOption({ label: 'Mastered (1)' });
  const row = page.locator(`.ranking-row[data-short-id="${id}"]`);
  await expect(row).toBeVisible();
  expect((await dbMistakes(page)).find(x => x.id === m.id)?.status).toBe('mastered');
  await row.click();
  await expect(info.locator('.status-banner')).toContainText('Mastered');
  await info.getByRole('button', { name: 'Restore', exact: true }).click();
  await expect(page.locator('.toast')).toContainText(`${habitLabel(m)} is active again.`);
  await show.selectOption('active');
  await expect(page.locator(`.ranking [data-short-id="${id}"]`)).toBeVisible();
  expect((await dbMistakes(page)).find(x => x.id === m.id)?.status).toBe('active');
});

test('training: the habit is refuted and the answer shown, a typed SAN is graded; a correct board move is graded', async () => {
  const { page } = s;
  const { p, m } = found[0]!;
  // A new position: the answer is shown after one miss.
  await page.goto(`/#/train?leak=${plantedShortId(p)}&start=direct`);
  const card = page.locator('section.drill-task');
  const heading = page.locator('#task-heading');
  const board = page.locator('.drill-board .board');
  await expect(heading).toHaveText(sideToMove(p.color));

  // The habit: recognised, refuted on the board, then the move to play.
  await clickMove(page, board, m.move);
  await expect(heading).toContainText('That’s your usual');
  await expect(heading).toContainText(p.move_san);
  const best = moveLabel(m.fen, m.bestMove);
  await expect(heading).toHaveText(`Play ${best}`);
  // Typed SAN input: the best move; after a miss it is just the move, not "Correct".
  const field = card.getByLabel('Type a move');
  await field.fill(sanOf(m.fen, m.bestMove));
  await field.press('Enter');
  await expect(heading).toHaveText(best);
  await expect(card.locator('.schedule')).toContainText('You’ll see this again in');
  await expect.poll(async () => (await dbReviews(page)).find(r => r.mistakeId === m.id)?.lastGrade).toBe('again');

  // Another mistake, solved first try on the board: graded "good".
  const other = found[1]!;
  await page.goto(`/#/train?leak=${plantedShortId(other.p)}&start=direct`);
  await expect(card).toHaveAttribute('data-short-id', plantedShortId(other.p));
  await expect(heading).toHaveText(sideToMove(other.p.color));
  await clickMove(page, board, other.m.bestMove);
  await expect(heading).toHaveText(`Correct · ${moveLabel(other.m.fen, other.m.bestMove)}`);
  await expect(card.locator('.schedule')).toContainText('Next review in');
  await expect.poll(async () => (await dbReviews(page)).find(r => r.mistakeId === other.m.id)?.lastGrade).toBe('good');
});

test('Your data: create a backup, delete all data, restore it', async ({}, info) => {
  const { page } = s;
  const before = { mistakes: await dbMistakes(page), reviews: await dbReviews(page), games: (await dbAll(page, 'games')).length };
  expect(before.reviews.length).toBeGreaterThan(0);

  await page.goto('/#/data');
  await expect(page.getByRole('heading', { level: 1, name: 'Your data' })).toBeVisible();
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Create backup', exact: true }).click();
  const file = info.outputPath('backup.json');
  await (await download).saveAs(file);
  // Said in place, with the file's name and size (no toast).
  await expect(page.getByRole('region', { name: 'Back up' }).getByRole('status')).toHaveText(
    /^Created chess-analyzer-backup-\d{4}-\d{2}-\d{2}\.json \(\d+(\.\d)? [KM]B\)\.$/,
  );
  await expect(page.locator('.toast')).toHaveCount(0);

  // Two steps: what goes (Cancel focused), then type "delete".
  await page.getByRole('button', { name: 'Delete all data…', exact: true }).click();
  const warn = page.getByRole('dialog', { name: 'Delete all Chess Analyzer data?' });
  await expect(warn.getByRole('button', { name: 'Cancel' })).toBeFocused();
  await warn.getByRole('button', { name: 'Continue' }).click();
  const confirm = page.getByRole('dialog', { name: 'Confirm deletion' });
  await confirm.getByLabel('Type delete to confirm').fill('delete');
  await confirm.getByRole('button', { name: 'Delete all data', exact: true }).click();
  // The page reloads to Connect, which says so.
  await expect(page.getByRole('heading', { level: 1, name: CONNECT_HEADING })).toBeVisible({ timeout: 20_000 });
  await expect(page.getByRole('status').filter({ hasText: 'All Chess Analyzer data was deleted from this browser.' })).toBeVisible();
  expect(await dbAll(page, 'games')).toEqual([]);
  expect(await dbMistakes(page)).toEqual([]);
  expect(await dbAll(page, 'evals')).toEqual([]);

  await chooseFile(page, page.getByRole('button', { name: 'Restore a backup', exact: true }), file);
  await page.getByRole('dialog', { name: 'Restore this backup?' }).getByRole('button', { name: 'Restore backup', exact: true }).click();
  await expect(page.locator('.toast')).toContainText(`Backup restored: ${before.mistakes.length} mistakes, ${before.games} games.`);
  await expect(page.getByRole('heading', { level: 1, name: manifest.lichess.hero, exact: true })).toBeVisible();
  expect(verdicts(await dbMistakes(page))).toEqual(verdicts(before.mistakes));
  expect((await dbMistakes(page)).map(m => m.status).sort()).toEqual(before.mistakes.map(m => m.status).sort());
  expect(await dbReviews(page)).toEqual(expect.arrayContaining(before.reviews));
  await page.goto('/#/leaks');
  await expect(page.locator(`.ranking [data-short-id="${plantedShortId(found[0]!.p)}"]`)).toBeVisible();
});

test('re-analysis from an empty eval cache reproduces every verdict, with any number of engines', async () => {
  const { page } = s;
  const first = verdicts(await dbMistakes(page));

  /** Empties the eval cache, re-analyses with `workers` engines, returns the verdicts. */
  const reanalyse = async (workers: string): Promise<string[]> => {
    // The old Settings address opens Analysis settings in Mistakes › Your games.
    await page.goto('/#/settings');
    const settings = page.locator('.your-games details.analysis-settings');
    await expect(settings).toHaveAttribute('open', '');
    const advanced = settings.locator('details.settings-advanced');
    if ((await advanced.getAttribute('open')) === null) await advanced.locator('summary').click();
    await settings.getByLabel('Engine workers').fill(workers);
    await expect.poll(async () => (await savedSettings(page)).engineWorkers ?? 0).toBe(Number(workers));
    await clearEvalCache(page);
    expect(await dbAll(page, 'evals')).toEqual([]);
    const since = (await selfProfile(page))!.lastAnalysisAt!;
    const t0 = Date.now();
    await settings.getByRole('button', { name: 'Re-analyze now' }).click();
    await waitForAnalysis(page, { after: since });
    console.log(`re-analysis with ${workers === '0' ? 'automatic' : workers} worker(s): ${((Date.now() - t0) / 1000).toFixed(1)} s`);
    expect((await dbAll(page, 'evals')).length).toBeGreaterThan(0);
    return verdicts(await dbMistakes(page));
  };

  const a = await reanalyse('0');
  const b = await reanalyse('1');
  expect(b).toEqual(a);
  // The first run analysed the newest 300 games, then all 400 reusing those evals: same verdicts.
  expect(a).toEqual(first);
});
