// A hand-made v3 backup with one scouted player and no own profile: "Club rival" (ForkStorm433 on
// Lichess) answers 1.e4 e5 2.Nf3 with 2…f6?, the Damiano Defense, in 4 of the 5 games that reached
// the position. The stored punishment is 3.Nxe5!, so the report and the prep drill need no engine.
import { START_FEN, lineToSan, playUci, posFromFen, posKey } from '../../../src/core/chess';
import { shortId } from '../../../src/core/hash';
import { DEFAULT_SETTINGS, type Mistake, type Occurrence, type Profile, type StoredGame } from '../../../src/core/types';
import { severityOf, winLoss } from '../../../src/core/winrate';
import type { BackupFile } from '../../../src/db/backup';

const DAY = 86_400_000;
export const SCOUT_ID = 'scout-club-rival';
export const SCOUT_NAME = 'Club rival';
export const DAMIANO_PATH = ['e2e4', 'e7e5', 'g1f3'];
export const DAMIANO_HABIT = 'f7f6';
export const DAMIANO_BEST = 'b8c6';
export const PUNISHMENT = 'f3e5';

function fenAfter(ucis: readonly string[]): string {
  let fen = START_FEN;
  for (const uci of ucis) {
    const next = playUci(fen, uci);
    if (!next) throw new Error(`illegal ${uci} in ${fen}`);
    fen = next;
  }
  return fen;
}

function legalLine(fen: string, line: string[]): string[] {
  if (lineToSan(fen, line).length !== line.length) throw new Error(`illegal line ${line.join(' ')}`);
  return line;
}

const keyOf = (fen: string): string => posKey(posFromFen(fen)!);

export function scoutBackup(now: number): { file: BackupFile; profile: Profile; mistake: Mistake } {
  const profile: Profile = {
    id: SCOUT_ID,
    name: SCOUT_NAME,
    kind: 'opponent',
    accounts: [{ platform: 'lichess', username: 'ForkStorm433' }],
    aliases: [],
    createdAt: now - 10 * DAY,
    lastSyncAt: now - 2 * 3_600_000,
    lastAnalysisAt: now - 2 * 3_600_000,
  };
  const black: { moves: string[]; outcome: StoredGame['outcome'] }[] = [
    { moves: [...DAMIANO_PATH, DAMIANO_HABIT, PUNISHMENT, 'f6e5', 'd1h5', 'e8e7'], outcome: 'loss' },
    { moves: [...DAMIANO_PATH, DAMIANO_HABIT, 'f1c4', 'b8c6'], outcome: 'win' },
    { moves: [...DAMIANO_PATH, DAMIANO_HABIT, PUNISHMENT, 'd8e7'], outcome: 'loss' },
    { moves: [...DAMIANO_PATH, DAMIANO_HABIT, 'd2d4', 'd7d6'], outcome: 'draw' },
    { moves: [...DAMIANO_PATH, DAMIANO_BEST, 'f1b5', 'a7a6'], outcome: 'win' },
  ];
  const white: { moves: string[]; outcome: StoredGame['outcome'] }[] = [
    { moves: ['d2d4', 'd7d5', 'c2c4', 'e7e6', 'b1c3'], outcome: 'win' },
    { moves: ['d2d4', 'g8f6', 'c2c4', 'e7e6', 'g1f3'], outcome: 'loss' },
  ];
  const games: StoredGame[] = [...black.map(g => ({ ...g, color: 'black' as const })), ...white.map(g => ({ ...g, color: 'white' as const }))].map(
    (g, i) => {
      const sourceId = `rival00${i}`;
      const opponent = `Opponent ${i + 1}`;
      return {
        key: `${profile.id}|lichess:${sourceId}`,
        profileId: profile.id,
        platform: 'lichess',
        sourceId,
        contentKey: `${g.color === 'white' ? 'forkstorm433' : opponent.toLowerCase()}|${g.color === 'white' ? opponent.toLowerCase() : 'forkstorm433'}|?|${g.moves.join(' ')}`,
        playedAt: now - (i + 1) * 3 * DAY,
        color: g.color,
        opponent,
        speed: 'blitz',
        rated: true,
        outcome: g.outcome,
        moves: g.moves.join(' '),
      };
    },
  );

  const fen = fenAfter(DAMIANO_PATH);
  const key = keyOf(fen);
  const after = fenAfter([...DAMIANO_PATH, DAMIANO_HABIT]);
  const reached = games.filter(g => g.color === 'black');
  const occurrences: Occurrence[] = reached.map(g => ({ g: g.key, t: g.playedAt, s: g.speed, r: g.rated, o: g.outcome, m: g.moves.split(' ')[3]! }));
  const scoreBest = { cp: -30 };
  const scorePlayed = { cp: -140 };
  const loss = winLoss(scoreBest, scorePlayed);
  const mistake: Mistake = {
    id: `${profile.id}|${key}|${DAMIANO_HABIT}`,
    shortId: shortId(key, DAMIANO_HABIT),
    profileId: profile.id,
    color: 'black',
    posKey: key,
    fen,
    ply: DAMIANO_PATH.length,
    path: DAMIANO_PATH,
    move: DAMIANO_HABIT,
    kind: 'mistake',
    count: occurrences.filter(o => o.m === DAMIANO_HABIT).length,
    positionCount: occurrences.length,
    occurrences,
    bestMove: DAMIANO_BEST,
    acceptable: [DAMIANO_BEST, 'd7d6'],
    bestLine: legalLine(fen, [DAMIANO_BEST, 'f1b5', 'a7a6']),
    playedLine: legalLine(fen, [DAMIANO_HABIT, PUNISHMENT, 'f6e5', 'd1h5', 'e8e7', 'h5e5', 'e7f7']),
    scoreBest,
    scorePlayed,
    winLoss: loss,
    severity: severityOf(loss, scoreBest, scorePlayed) ?? 'mistake',
    confidence: 'normal',
    impact: 12,
    lastPlayedAt: Math.max(...occurrences.filter(o => o.m === DAMIANO_HABIT).map(o => o.t)),
    lastOutcome: 'habit',
    fixedStreak: 0,
    openingEco: 'C40',
    openingName: "King's Pawn Game: Damiano Defense",
    evalDepth: 16,
    engine: 'sf19-lite@1',
    status: 'active',
    createdAt: now - 2 * DAY,
    updatedAt: now - 2 * DAY,
    refutation: {
      fen: after,
      posKey: keyOf(after),
      bestMove: PUNISHMENT,
      bestLine: legalLine(after, [PUNISHMENT, 'f6e5', 'd1h5', 'e8e7', 'h5e5', 'e7f7', 'f1c4']),
      score: { cp: 140 },
      acceptable: [PUNISHMENT, 'f1c4'],
      depth: 16,
    },
  };
  const file: BackupFile = {
    app: 'chess-analyzer',
    version: 3,
    exportedAt: now,
    profiles: [profile],
    games,
    syncState: [],
    mistakes: [mistake],
    reviews: [],
    attempts: [],
    settings: DEFAULT_SETTINGS,
  };
  return { file, profile, mistake };
}
