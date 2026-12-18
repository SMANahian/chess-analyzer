import { describe, expect, it } from 'vitest';
import type { BackupPreview } from '../../db/backup';
import {
  backupCreatedText,
  backupFileName,
  deleteContents,
  FALLBACK_CONTENTS,
  formatBytes,
  lastBackupLine,
  pgnFileName,
  previewContents,
  profileCounts,
  profileLine,
  profileTitle,
  scoutedLine,
  storageLine,
} from './inventory';

const DAY = 86_400_000;
const NOW = Date.UTC(2026, 11, 17, 12);

type PreviewProfile = BackupPreview['profiles'][number];

const hero: PreviewProfile = {
  name: 'TestHero',
  kind: 'self',
  accounts: [{ platform: 'lichess', username: 'TestHero' }],
  games: 400,
  mistakes: 37,
  reviews: 12,
};
const rival: PreviewProfile = { name: 'Club rival', kind: 'opponent', accounts: [{ platform: 'chesscom', username: 'rival' }], games: 412, mistakes: 9, reviews: 0 };

describe('profile lines', () => {
  it('names where the games come from', () => {
    expect(profileTitle(hero)).toBe('TestHero on Lichess');
    expect(profileTitle({ ...hero, accounts: [...hero.accounts, { platform: 'chesscom', username: 'testhero' }] })).toBe('TestHero on Lichess and Chess.com');
    expect(profileTitle({ ...hero, accounts: [...hero.accounts, { platform: 'chesscom', username: 'Hero2' }] })).toBe(
      'TestHero on Lichess, Hero2 on Chess.com',
    );
    expect(profileTitle({ ...hero, accounts: [] })).toBe('TestHero');
    expect(profileTitle({ ...hero, demo: true })).toBe('Example report');
  });

  it('counts games, mistakes and positions in practice', () => {
    expect(profileCounts(hero)).toBe('400 games · 37 mistakes · 12 in practice');
    expect(profileCounts({ games: 1, mistakes: 1, reviews: 0 })).toBe('1 game · 1 mistake');
    expect(profileCounts({ games: 1200, mistakes: 0, reviews: 1 })).toBe('1,200 games · 0 mistakes · 1 in practice');
    expect(profileLine(hero)).toBe('TestHero on Lichess · 400 games · 37 mistakes · 12 in practice');
  });

  it('lists scouted players, at most four by name', () => {
    expect(scoutedLine([rival])).toBe('Club rival (412 games)');
    const many = ['A', 'B', 'C', 'D', 'E', 'F'].map((name, i) => ({ name, games: i + 1 }));
    expect(scoutedLine(many)).toBe('A (1 game), B (2 games), C (3 games), D (4 games) and 2 more');
    expect(scoutedLine([])).toBe('');
  });
});

describe('storage and backups', () => {
  it('formats sizes', () => {
    expect(formatBytes(0)).toBe('0 bytes');
    expect(formatBytes(1)).toBe('1 byte');
    expect(formatBytes(1536)).toBe('1.5 KB');
    expect(formatBytes(2.4 * 1024 * 1024)).toBe('2.4 MB');
    expect(formatBytes(150 * 1024 * 1024)).toBe('150 MB');
    expect(formatBytes(Number.NaN)).toBe('');
  });

  it('says how much is stored and whether the browser keeps it', () => {
    expect(storageLine({ usage: 1.8 * 1024 * 1024, persisted: true })).toBe('1.8 MB · Persistent');
    expect(storageLine({ usage: 1.8 * 1024 * 1024, persisted: false })).toBe('1.8 MB · May be cleared');
    expect(storageLine({ usage: 2048 })).toBe('2 KB');
    expect(storageLine({ persisted: true })).toBe('Persistent');
    expect(storageLine({})).toBeNull();
  });

  it('says when the last backup was made', () => {
    expect(lastBackupLine(undefined, NOW)).toBe('No backup yet');
    expect(lastBackupLine(0, NOW)).toBe('No backup yet');
    expect(lastBackupLine(NOW - 3 * DAY, NOW)).toBe('Last backup 3 days ago');
    expect(lastBackupLine(NOW - 30_000, NOW)).toBe('Last backup just now');
  });

  it('names the files by date', () => {
    expect(backupFileName(NOW)).toBe('chess-analyzer-backup-2026-12-17.json');
    expect(pgnFileName(NOW)).toBe('chess-analyzer-leaks-2026-12-17.pgn');
    expect(backupCreatedText('chess-analyzer-backup-2026-12-17.json', 2.4 * 1024 * 1024)).toBe(
      'Created chess-analyzer-backup-2026-12-17.json (2.4 MB).',
    );
    expect(backupCreatedText('b.json', Number.NaN)).toBe('Created b.json.');
  });
});

describe('dialog lists', () => {
  it('lists what "Delete all data" removes, or a fixed list when the database cannot be read', () => {
    expect(deleteContents([hero, rival])).toEqual([
      'TestHero on Lichess · 400 games · 37 mistakes · 12 in practice',
      'Scouted: Club rival (412 games)',
      'Settings',
    ]);
    expect(deleteContents([])).toEqual(['Settings']);
    expect(deleteContents(null)).toBe(FALLBACK_CONTENTS);
    expect(FALLBACK_CONTENTS).toEqual(['Your accounts and games', 'Recurring mistakes and practice history', 'Scouted players', 'Settings and preferences']);
  });

  it('lists what a backup holds', () => {
    const v3: BackupPreview = { version: 3, exportedAt: NOW, profiles: [hero, rival], hasSettings: true, merges: false };
    expect(previewContents(v3)).toEqual(['TestHero on Lichess · 400 games · 37 mistakes · 12 in practice', 'Scouted: Club rival (412 games)', 'Settings']);
    const example: BackupPreview = { ...v3, profiles: [{ ...hero, demo: true, name: 'Demo Player', accounts: [] }], hasSettings: false };
    expect(previewContents(example)).toEqual(['Example report · 400 games · 37 mistakes · 12 in practice']);
  });

  it('shows a version 2 file by its counts (it merges into your profile)', () => {
    const v2: BackupPreview = {
      version: 2,
      exportedAt: 0,
      profiles: [{ name: 'Imported', kind: 'self', accounts: [], games: 50, mistakes: 3, reviews: 2 }],
      hasSettings: false,
      merges: true,
    };
    expect(previewContents(v2)).toEqual(['50 games · 3 mistakes · 2 in practice']);
  });
});
