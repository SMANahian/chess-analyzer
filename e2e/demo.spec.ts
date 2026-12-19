// "See an example report": the bundled demo (public/demo/demo.json) loads as the own profile, works
// without any network request, and a username typed in Your games replaces it with your own games.
import { applyFilters } from '../src/core/filters';
import { DEFAULT_FILTERS, type Profile } from '../src/core/types';
import { dbAll, dbMistakes, expect, openApp, test } from './support/app';
import { demo, manifest } from './support/fixtures';

test('the example report loads, can be explored, and is replaced by your own games', async ({ page, net }) => {
  const listed = applyFilters(demo.mistakes, DEFAULT_FILTERS, Date.now());
  expect(listed.length).toBeGreaterThan(5);
  const mastered = demo.mistakes.filter(m => m.status === 'mastered');
  expect(mastered.length).toBeGreaterThan(0);

  await openApp(page);
  // The page runs under its Content-Security-Policy (scripts from the site only). A blocked script, style
  // (a stale hash), fetch or worker would fail this and every other test through the cspViolations fixture.
  const policy = await page.locator('meta[http-equiv="Content-Security-Policy"]').getAttribute('content');
  expect(policy).toMatch(/script-src 'self'(;| 'sha256-)/);
  expect(policy).toContain("connect-src 'self' https://lichess.org https://api.chess.com");
  await page.getByRole('button', { name: 'See an example report', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Practice', exact: true })).toBeVisible();
  // Said once, where the games come from (no banner).
  const games = page.locator('details.practice-games');
  await expect(games).toContainText('An example report: load your games to replace it.');
  // The example never downloads games.
  await expect(page.getByRole('button', { name: 'Update games' })).toHaveCount(0);
  // Its training history: reviews are due by now, and Practice opens on one.
  await expect(page.getByRole('region', { name: 'Progress', exact: true })).toContainText(/\d+ due/);
  await expect(page.locator('section.drill-task .badge')).toHaveText(/^review$/i);

  // Mistakes lists what the default filters show, the most costly one among them; the Mastered bucket the rest.
  await page.goto('/#/leaks');
  await expect(page.locator('.ranking [data-short-id]')).toHaveCount(Math.min(listed.length, 50));
  await expect(page.locator(`.ranking [data-short-id="${listed[0]!.shortId}"]`)).toBeVisible();
  const show = page.getByRole('combobox', { name: 'Show', exact: true });
  await show.selectOption({ label: `Mastered (${mastered.length})` });
  await expect(page.locator('.ranking [data-short-id]')).toHaveCount(mastered.length);
  for (const m of mastered) await expect(page.locator(`.ranking [data-short-id="${m.shortId}"]`)).toBeVisible();
  expect(net.requests).toEqual([]);

  // Your games on Practice: a username replaces the example (its profile, games and mistakes go).
  await page.goto('/#/');
  await expect(games).toHaveAttribute('open', '');
  const lichess = games.locator('.site-card').filter({ hasText: 'Lichess' });
  await lichess.getByLabel('Lichess username').fill(manifest.lichess.hero);
  await lichess.getByRole('button', { name: 'Load games' }).click();
  await expect.poll(async () => (await dbAll<Profile>(page, 'profiles')).map(p => [p.demo === true, p.accounts.map(a => a.username)])).toEqual([
    [false, [manifest.lichess.hero]],
  ]);
  const demoIds = new Set(demo.profiles.map(p => p.id));
  expect((await dbMistakes(page)).filter(m => demoIds.has(m.profileId))).toEqual([]);
  await expect(page.getByRole('heading', { level: 1, name: 'Practice', exact: true })).toBeVisible();
  await expect(games).not.toContainText('An example report');
});
