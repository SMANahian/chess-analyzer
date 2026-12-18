// "See an example report": the bundled demo (public/demo/demo.json) loads as the own profile,
// works without any network request, and "Analyze my own games" removes it again.
import { applyFilters } from '../src/core/filters';
import { DEFAULT_FILTERS } from '../src/core/types';
import { dbAll, expect, openApp, test } from './support/app';
import { demo } from './support/fixtures';

test('the example report loads, can be explored, and is removed for your own games', async ({ page, net }) => {
  const profile = demo.profiles.find(p => p.kind === 'self')!;
  const listed = applyFilters(demo.mistakes, DEFAULT_FILTERS, Date.now());
  expect(listed.length).toBeGreaterThan(5);
  const mastered = demo.mistakes.filter(m => m.status === 'mastered');
  expect(mastered.length).toBeGreaterThan(0);

  await openApp(page);
  // The page runs under its Content-Security-Policy. A blocked inline script (a stale hash), style, fetch
  // or worker would fail this and every other test through the cspViolations fixture.
  const policy = await page.locator('meta[http-equiv="Content-Security-Policy"]').getAttribute('content');
  expect(policy).toContain("script-src 'self' 'sha256-");
  expect(policy).toContain("connect-src 'self' https://lichess.org https://api.chess.com");
  await page.getByRole('button', { name: 'See an example report', exact: true }).click();
  await expect(page.getByText('You’re looking at an example report')).toBeVisible();
  // A labelled region: landmark navigation reaches the banner and its button.
  await expect(page.getByRole('region', { name: 'Example report', exact: true }).getByRole('button', { name: 'Analyze my own games' })).toBeVisible();
  await expect(page.getByRole('heading', { level: 1, name: profile.name, exact: true })).toBeVisible();
  await expect(page.locator('.page-sub')).toHaveText(`Example report · ${demo.games.length} games`);
  // The example never downloads games.
  await expect(page.getByRole('button', { name: 'Update games' })).toHaveCount(0);
  // Its training history: reviews are due by now, and Progress and the Practice tab say so.
  const progress = page.getByRole('region', { name: 'Progress', exact: true });
  await expect(progress).toContainText(/\d+ due/);
  await expect(progress.getByRole('link', { name: /^Review \d+/ })).toBeVisible();
  // One name, as a sentence ("Practice, 6 due"), not the label and the badge read apart ("Practice , 6 due").
  await expect(page.getByRole('navigation', { name: 'Tools' }).getByRole('link', { name: /^Practice, \d+ due$/ })).toBeVisible();

  // Mistakes lists what the default filters show, the most costly one among them; the Mastered bucket the rest.
  await page.goto('/#/leaks');
  await expect(page.locator('.page-sub')).toContainText(`${listed.length} recurring mistakes in ${demo.games.length} games`);
  await expect(page.locator('.ranking [data-short-id]')).toHaveCount(Math.min(listed.length, 50));
  await expect(page.locator(`.ranking [data-short-id="${listed[0]!.shortId}"]`)).toBeVisible();
  const show = page.getByRole('combobox', { name: 'Show', exact: true });
  await show.selectOption({ label: `Mastered (${mastered.length})` });
  await expect(page.locator('.ranking [data-short-id]')).toHaveCount(mastered.length);
  for (const m of mastered) await expect(page.locator(`.ranking [data-short-id="${m.shortId}"]`)).toBeVisible();
  expect(net.requests).toEqual([]);

  await page.goto('/#/');
  await page.getByRole('button', { name: 'Analyze my own games' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Your repeated opening mistakes' })).toBeVisible();
  expect(await dbAll(page, 'profiles')).toEqual([]);
  expect(await dbAll(page, 'mistakes')).toEqual([]);
});
