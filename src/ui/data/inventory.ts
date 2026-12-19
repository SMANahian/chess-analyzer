// Your data's copy as numbers: what a profile holds, storage, the last backup, and the lists of the
// restore and delete dialogs. Pure (no store, no DOM).
import type { Account } from '../../core/types';
import type { BackupPreview } from '../../db/backup';
import { formatCount, platformName, plural, relativeTime } from '../components/format';

export interface CountedProfile {
  name: string;
  kind: 'self' | 'opponent';
  accounts: readonly Account[];
  demo?: boolean;
  games: number;
  mistakes: number;
  reviews: number;
}

export interface StorageState {
  usage?: number;
  quota?: number;
  persisted?: boolean;
}

/** The delete dialog's list when the database can't be read. */
export const FALLBACK_CONTENTS: readonly string[] = [
  'Your accounts and games',
  'Recurring mistakes and practice history',
  'Scouted players',
  'Settings and preferences',
];

/** "TestHero on Lichess", "TestHero on Lichess and Chess.com", "A on Lichess, B on Chess.com", "Example report", or the name (PGN files only). */
export function profileTitle(p: Pick<CountedProfile, 'name' | 'accounts' | 'demo'>): string {
  if (p.demo) return 'Example report';
  if (p.accounts.length === 0) return p.name;
  const same = p.accounts.every(a => a.username.toLowerCase() === p.name.toLowerCase());
  if (same) return `${p.name} on ${p.accounts.map(a => platformName(a.platform)).join(' and ')}`;
  return p.accounts.map(a => `${a.username} on ${platformName(a.platform)}`).join(', ');
}

/** "400 games · 37 mistakes · 12 in practice" (practice left out when there is none). */
export function profileCounts(p: Pick<CountedProfile, 'games' | 'mistakes' | 'reviews'>): string {
  const parts = [plural(p.games, 'game'), plural(p.mistakes, 'mistake')];
  if (p.reviews > 0) parts.push(`${formatCount(p.reviews)} in practice`);
  return parts.join(' · ');
}

/** "TestHero on Lichess · 400 games · 37 mistakes · 12 in practice". */
export const profileLine = (p: CountedProfile): string => `${profileTitle(p)} · ${profileCounts(p)}`;

/** "Club rival (412 games), Coach (80 games)": the first `max` players, then "and N more". */
export function scoutedLine(players: readonly Pick<CountedProfile, 'name' | 'games'>[], max = 4): string {
  const shown = players.slice(0, max).map(p => `${p.name} (${plural(p.games, 'game')})`);
  const rest = players.length - shown.length;
  return rest > 0 ? `${shown.join(', ')} and ${formatCount(rest)} more` : shown.join(', ');
}

/** 900 → "900 bytes", 2_400_000 → "2.3 MB". */
export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '';
  if (bytes < 1024) return plural(Math.round(bytes), 'byte');
  const units = ['KB', 'MB', 'GB', 'TB'];
  let n = bytes / 1024;
  let unit = 0;
  while (n >= 1024 && unit < units.length - 1) {
    n /= 1024;
    unit++;
  }
  return `${n.toLocaleString('en-US', { maximumFractionDigits: n < 10 ? 1 : 0 })} ${units[unit]}`;
}

/** "1.8 MB · Persistent", "1.8 MB · May be cleared", "1.8 MB"; null when the browser tells nothing. */
export function storageLine(s: StorageState): string | null {
  const parts: string[] = [];
  if (s.usage !== undefined) parts.push(formatBytes(s.usage));
  if (s.persisted === true) parts.push('Persistent');
  else if (s.persisted === false) parts.push('May be cleared');
  const text = parts.filter(Boolean).join(' · ');
  return text || null;
}

/** "Last backup 3 days ago" or "No backup yet". */
export const lastBackupLine = (at: number | undefined, now: number): string => (at ? `Last backup ${relativeTime(at, now)}` : 'No backup yet');

/** `chess-analyzer-backup-YYYY-MM-DD.json` (UTC date). */
export const backupFileName = (now: number): string => `chess-analyzer-backup-${new Date(now).toISOString().slice(0, 10)}.json`;

/** The backup's status line, as OpenMoves': "Created chess-analyzer-backup-2026-12-17.json (2.4 MB)." */
export function backupCreatedText(name: string, bytes: number): string {
  const size = formatBytes(bytes);
  return size ? `Created ${name} (${size}).` : `Created ${name}.`;
}

/** `chess-analyzer-leaks-YYYY-MM-DD.pgn` (the old name is kept). */
export const pgnFileName = (now: number): string => `chess-analyzer-leaks-${new Date(now).toISOString().slice(0, 10)}.pgn`;

/** The delete dialog's list: your profile, the scouted players, settings. */
export function deleteContents(profiles: readonly CountedProfile[] | null): readonly string[] {
  if (!profiles) return FALLBACK_CONTENTS;
  const self = profiles.find(p => p.kind === 'self');
  const scouted = profiles.filter(p => p.kind === 'opponent');
  const items: string[] = [];
  if (self) items.push(profileLine(self));
  if (scouted.length > 0) items.push(`Scouted: ${scoutedLine(scouted)}`);
  items.push('Settings');
  return items;
}

/** The restore dialog's list. A version 2 file has no profile of its own (it merges into yours): counts only. */
export function previewContents(preview: BackupPreview): string[] {
  const items: string[] = [];
  if (preview.merges) {
    for (const p of preview.profiles) items.push(profileCounts(p));
  } else {
    const self = preview.profiles.find(p => p.kind === 'self');
    const scouted = preview.profiles.filter(p => p.kind === 'opponent');
    if (self) items.push(profileLine(self));
    if (scouted.length > 0) items.push(`Scouted: ${scoutedLine(scouted)}`);
  }
  if (preview.hasSettings) items.push('Settings');
  return items;
}
