// Helpers for e2e/data.spec.ts and e2e/openings.spec.ts (P4): the example report opened through
// Connect, what Your data and the restore dialog list for it, files to pick, and the moves and the
// mistake that Openings shows for it (worked out from public/demo/demo.json with the app's own code).
import type { Page } from '@playwright/test';
import { movesAfter } from '../../../src/core/openingTree';
import type { Color, Mistake, StoredGame } from '../../../src/core/types';
import { profileLine } from '../../../src/ui/data/inventory';
import { expect, openApp } from '../app';
import { demo } from '../fixtures';

/** A file for chooseFile(). */
export interface PickedFile {
  name: string;
  mimeType: string;
  buffer: Buffer;
}

/** Connect's "See an example report", then `hash`. */
export async function openExample(page: Page, hash: string): Promise<void> {
  await openApp(page);
  await page.getByRole('button', { name: 'See an example report', exact: true }).click();
  await expect(page.locator('.demo-banner')).toContainText('You’re looking at an example report', { timeout: 20_000 });
  await page.goto(`/${hash}`);
}

function exampleSelf(): (typeof demo.profiles)[number] {
  const self = demo.profiles.find(p => p.kind === 'self');
  if (!self) throw new Error('the example report has no own profile');
  return self;
}

const own = <T extends { profileId: string }>(rows: readonly T[]): T[] => rows.filter(r => r.profileId === exampleSelf().id);

/** "Example report · 500 games · 47 mistakes · 6 in practice", as Your data and the dialogs list it. */
export function exampleLine(): string {
  const self = exampleSelf();
  return profileLine({
    ...self,
    games: own(demo.games).length,
    mistakes: own(demo.mistakes).length,
    reviews: own(demo.reviews).length,
  });
}

/** What "Restore this backup?" lists for the example report's own file. */
export const exampleBackupItems = (): string[] => [exampleLine(), ...(demo.settings ? ['Settings'] : [])];

export const jsonFile = (data: unknown, name = 'chess-analyzer-backup.json'): PickedFile => ({
  name,
  mimeType: 'application/json',
  buffer: Buffer.from(JSON.stringify(data)),
});

/** The example report as a backup file (v3). */
export const exampleBackup = (): PickedFile => jsonFile(demo);

/** An empty backup of the old app (v2): it merges, adding nothing. */
export const legacyBackup = (): PickedFile =>
  jsonFile({ backup_version: 2, created_at: '2024-05-01T10:00:00Z', sync_configs: [], pgn_files: [], mistakes: [] }, 'old-backup.json');

export const textFile = (): PickedFile => ({ name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('Not a backup') });

const exampleGames = (): StoredGame[] => own(demo.games);

/** The most played move as `color` after `path` (what Next → and the first row play). */
export function topMove(color: Color, path: readonly string[]): string {
  const first = movesAfter(exampleGames(), color, path)[0];
  if (!first) throw new Error(`no move after ${path.join(' ') || 'the start'}`);
  return first.uci;
}

/** The most repeated active mistake whose line the explorer can walk, so its row links to it. */
export function linkedMistake(now = Date.now()): Mistake {
  const candidates = own(demo.mistakes)
    .filter(m => m.status === 'active' && m.kind !== 'book' && !m.dormant && !(m.snoozedUntil !== undefined && m.snoozedUntil > now))
    .sort((a, b) => b.count - a.count);
  const m = candidates.find(c => movesAfter(exampleGames(), c.color, c.path).some(x => x.uci === c.move));
  if (!m) throw new Error('no example mistake on a line of the explorer');
  return m;
}

/** The address of Openings at `path` as `side`. */
export const openingsHash = (side: Color, path: readonly string[]): string =>
  `#/openings?side=${side}${path.length > 0 ? `&moves=${path.join(',')}` : ''}`;
