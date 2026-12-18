import { describe, expect, it } from 'vitest';
import { START_FEN, playUci } from '../../core/chess';
import { DEFAULT_FILTERS, type Mistake, type Occurrence, type ViewMistake } from '../../core/types';
import {
  ROW_PAGE,
  alsoFine,
  autoNextText,
  betterMoves,
  bucketOption,
  checkedTip,
  costText,
  countsOf,
  gamesLinkText,
  jobState,
  learnHeading,
  learnMove,
  learnWrongText,
  listState,
  mistakesSubtitle,
  moreFiltersText,
  neighbourAfter,
  pageKey,
  presentSpeeds,
  rankRows,
  readFiltersHidden,
  rowContexts,
  rowLine2,
  rowSpeech,
  rowTitle,
  rowsToRender,
  sortLabel,
  statusBanner,
  stepKey,
  stepRow,
  writeFiltersHidden,
  type RankRow,
} from './mistakesView';

const NOW = Date.UTC(2026, 9, 8, 12);
const DAY = 86_400_000;

/** Runs `fn` with the process in time zone `tz` (Node applies a change of TZ at once). */
function inZone(tz: string, fn: () => void): void {
  const before = process.env.TZ;
  process.env.TZ = tz;
  try {
    fn();
  } finally {
    if (before === undefined) delete process.env.TZ;
    else process.env.TZ = before;
  }
}

/** Two Knights: 1.e4 e5 2.Nf3 Nc6 3.Bc4 Nf6 4.Ng5 d5 5.exd5 — Black to move; habit 5…Nxd5?, best 5…Na5. */
const PATH = ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1c4', 'g8f6', 'f3g5', 'd7d5', 'e4d5'];
const FEN = PATH.reduce((fen, uci) => playUci(fen, uci)!, START_FEN);

const occ = (g: string, m: string): Occurrence => ({ g, t: NOW - DAY, s: 'blitz', r: true, o: 'loss', m });

function mistake(p: Partial<Mistake> = {}): Mistake {
  return {
    id: 'p|key|f6d5',
    shortId: 'abc0000001',
    profileId: 'p',
    color: 'black',
    posKey: 'key',
    fen: FEN,
    ply: 9,
    path: PATH,
    move: 'f6d5',
    kind: 'mistake',
    count: 3,
    positionCount: 4,
    occurrences: [occ('g1', 'f6d5'), occ('g2', 'c6a5'), occ('g3', 'f6d5'), occ('g4', 'f6d5')],
    bestMove: 'c6a5',
    acceptable: ['c6a5', 'h7h6'],
    bestLine: ['c6a5', 'c4b5', 'c7c6'],
    playedLine: ['f6d5', 'g5f7', 'e8f7', 'd1f3'],
    scoreBest: { cp: -20 },
    scorePlayed: { cp: -130 },
    winLoss: 10.4,
    severity: 'mistake',
    confidence: 'normal',
    impact: 5,
    lastPlayedAt: new Date(2026, 8, 30, 12).getTime(),
    lastOutcome: 'habit',
    fixedStreak: 0,
    evalDepth: 14,
    engine: 'sf19-lite@1',
    status: 'active',
    createdAt: NOW - 30 * DAY,
    updatedAt: NOW - 30 * DAY,
    openingEco: 'C57',
    openingName: 'Italian Game: Two Knights Defense',
    ...p,
  };
}

const view = (m: Mistake, k: number, n: number): ViewMistake => ({ ...m, viewCount: k, viewPositionCount: n, viewImpact: m.impact, habitScore: 0, positionScore: 0 });
const row = (m: Mistake, extra: Partial<RankRow> = {}): RankRow => ({ m, k: 7, n: 9, depth: 0, ...extra });

describe('paging', () => {
  it('renders a page of 50 rows and always reaches the selected row', () => {
    expect(ROW_PAGE).toBe(50);
    expect(rowsToRender(120, ROW_PAGE, -1)).toBe(50);
    expect(rowsToRender(120, ROW_PAGE, 10)).toBe(50);
    expect(rowsToRender(120, ROW_PAGE, 79)).toBe(80);
    expect(rowsToRender(30, ROW_PAGE, 0)).toBe(30);
    expect(rowsToRender(120, 100, 5)).toBe(100);
  });
});

describe('keys', () => {
  it('steps through the line only while the board is focused', () => {
    expect(stepKey('ArrowLeft', true)).toBe('back');
    expect(stepKey('ArrowRight', true)).toBe('forward');
    expect(stepKey('Home', true)).toBe('start');
    expect(stepKey('End', true)).toBe('end');
    expect(stepKey('ArrowUp', true)).toBeNull();
    expect(stepKey('ArrowLeft', false)).toBeNull();
    expect(stepKey('Home', false)).toBeNull();
  });
  it('goes to the previous mistake with ← where → would press Next', () => {
    expect(pageKey('ArrowLeft', 'other', true)).toBe('previous');
    expect(pageKey('ArrowLeft', 'button', false)).toBe('previous');
    expect(pageKey('ArrowLeft', 'interactive', true)).toBeNull();
    expect(pageKey('ArrowLeft', 'editable', true)).toBeNull();
  });
  it('treats J, K and F as single-key shortcuts that never fire while typing', () => {
    expect(pageKey('j', 'other', true)).toBe('next');
    expect(pageKey('k', 'interactive', true)).toBe('previous');
    expect(pageKey('f', 'button', true)).toBe('flip');
    expect(pageKey('j', 'other', false)).toBeNull();
    expect(pageKey('f', 'editable', true)).toBeNull();
    expect(pageKey('x', 'other', true)).toBeNull();
  });
  it('leaves an open ⋯ menu its keys', () => {
    expect(pageKey('j', 'interactive', true, true)).toBeNull();
    expect(pageKey('f', 'button', true, true)).toBeNull();
    expect(pageKey('ArrowLeft', 'button', true, true)).toBeNull();
  });
});

describe('ranking rows', () => {
  const parent = mistake({ id: 'A', shortId: 'a', impact: 9 });
  const child = mistake({ id: 'B', shortId: 'b', dependsOn: 'A', severity: 'blunder' });
  const other = mistake({ id: 'C', shortId: 'c' });

  it('lists the active bucket under the filters, each row right after the mistake it follows from', () => {
    const rows = rankRows('active', [view(parent, 5, 8), view(other, 3, 4), view(child, 2, 2)], [parent, child, other], NOW);
    expect(rows.map(r => [r.m.id, r.k, r.n, r.depth, r.parent?.id])).toEqual([
      ['A', 5, 8, 0, undefined],
      ['B', 2, 2, 1, 'A'],
      ['C', 3, 4, 0, undefined],
    ]);
  });
  it('lists the other buckets with their full counts', () => {
    const mastered = mistake({ id: 'M', status: 'mastered', count: 6, positionCount: 10 });
    expect(rankRows('mastered', [], [parent, mastered], NOW).map(r => [r.m.id, r.k, r.n])).toEqual([['M', 6, 10]]);
    expect(rankRows('snoozed', [], [parent, mastered], NOW)).toEqual([]);
  });
  it('selects the next row after a status change, or the previous one at the end', () => {
    const rows = [row(parent), row(child), row(other)];
    expect(neighbourAfter(rows, 'b')?.m.id).toBe('C');
    expect(neighbourAfter(rows, 'c')?.m.id).toBe('B');
    expect(neighbourAfter([row(parent)], 'a')).toBeNull();
    expect(neighbourAfter(rows, 'gone')?.m.id).toBe('A');
  });
  it('steps to the previous and next row', () => {
    const rows = [row(parent), row(child), row(other)];
    expect(stepRow(rows, 'a', 1)?.m.id).toBe('B');
    expect(stepRow(rows, 'a', -1)).toBeNull();
    expect(stepRow(rows, 'c', 1)).toBeNull();
    expect(stepRow(rows, undefined, 1)?.m.id).toBe('A');
  });
});

describe('row text', () => {
  it('writes line 2 with the parent, the ISO date and Fixed once fixed', () => {
    // Still played (most rows): no word for it on every row; the row's name says it.
    expect(rowLine2(row(mistake()), 'active')).toEqual([{ text: 'Last played 2026-09-30' }]);
    const parent = mistake({ id: 'A', move: 'g8f6', fen: playUci(START_FEN, 'e2e4')!, severity: 'inaccuracy' });
    const fixed = rowLine2(row(mistake({ lastOutcome: 'fixed', fixedStreak: 2 }), { parent }), 'active');
    expect(fixed.map(p => p.text)).toEqual(['after 1…Nf6?!', 'Last played 2026-09-30', 'Fixed ✓']);
    expect(fixed[2]?.tone).toBe('good');
    expect(rowLine2(row(mistake({ lastOutcome: 'unknown' })), 'active').map(p => p.text)).toEqual(['Last played 2026-09-30']);
  });
  it('ends line 2 with the status in the other buckets', () => {
    expect(rowLine2(row(mistake({ lastOutcome: 'other-bad' })), 'active').map(p => p.text)).toEqual(['Last played 2026-09-30']);
    const snoozed = mistake({ snoozedUntil: new Date(2027, 0, 16, 12).getTime() });
    expect(rowLine2(row(snoozed), 'snoozed').at(-1)?.text).toBe('Until 2027-01-16');
    expect(rowLine2(row(mistake({ status: 'ignored', ignoreReason: 'repertoire' })), 'ignored').at(-1)?.text).toBe('My repertoire');
  });
  it('dates line 2 and the snooze banner by the local day, the day the store counts in', () => {
    // Played, then mastered or snoozed for 30 days, at 20:30 on Dec 18 in New York (Dec 19 in UTC).
    inZone('America/New_York', () => {
      const at = new Date(2026, 11, 18, 20, 30).getTime();
      const mastered = mistake({ status: 'mastered', lastPlayedAt: at, updatedAt: at });
      expect(rowLine2(row(mastered), 'mastered').map(p => p.text)).toEqual(['Last played 2026-12-18', 'Mastered 2026-12-18']);
      const snoozed = mistake({ lastPlayedAt: at, snoozedUntil: at + 30 * DAY });
      expect(rowLine2(row(snoozed), 'snoozed').map(p => p.text)).toEqual(['Last played 2026-12-18', 'Until 2027-01-17']);
      expect(statusBanner(snoozed, at)).toBe('Snoozed until 2027-01-17');
    });
  });
  it('adds severity, color, "games" and the outcome to what a row shows, without repeating it', () => {
    // Still played: neither layout shows it, so both say it after the count / before the date.
    const active = rowSpeech(row(mistake()), 'active');
    expect(active).toEqual({
      severity: ' mistake,',
      color: ' as Black,',
      wideCount: ' games, still playing it',
      stripSeverity: '',
      stripCount: ' games,',
      stripDate: 'still playing it, last played ',
    });
    // No part starts with a comma (a browser puts a space around each one, before the comma).
    expect(Object.values(active).filter(text => /^\s*,/.test(text))).toEqual([]);
    // Fixed: line 2 of the wide list shows "Fixed ✓"; only the strip (no line 2) says it.
    const fixed = rowSpeech(row(mistake({ severity: 'blunder', lastOutcome: 'fixed', fixedStreak: 3 }), { k: 1, n: 1 }), 'active');
    expect(fixed).toMatchObject({ severity: ' blunder,', wideCount: ' game', stripCount: ' game,', stripDate: 'fixed in your last 3 games, last played ' });
    const book = rowSpeech(row(mistake({ kind: 'book', confidence: 'low', lastOutcome: 'unknown' })), 'active');
    expect(book).toMatchObject({ severity: ' book choice (borderline),', wideCount: ' games', stripSeverity: ' (borderline)', stripDate: 'last played ' });
    // The other buckets: their status is on line 2 (ISO date), so again only the strip says it.
    const mastered = rowSpeech(row(mistake({ status: 'mastered', updatedAt: new Date(2026, 11, 3, 12).getTime() })), 'mastered');
    expect(mastered).toMatchObject({ wideCount: ' games', stripDate: 'Mastered 2026-12-03, last played ' });
    expect(rowSpeech(row(mistake({ color: 'white' })), 'active').color).toBe(' as White,');
  });
  it('keeps the whole path in the tooltip and tells look-alike rows apart', () => {
    expect(rowTitle(mistake())).toBe('1.e4 e5 2.Nf3 Nc6 3.Bc4 Nf6 4.Ng5 d5 5.exd5 Nxd5');
    // Same habit label and opening, different positions (3.Bc4 vs 3.Bb5): the paths tell them apart.
    const a = mistake({ id: 'A' });
    const bPath = ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1b5', 'g8f6', 'f3g5', 'd7d5', 'e4d5'];
    const b = mistake({ id: 'B', path: bPath, fen: bPath.reduce((fen, uci) => playUci(fen, uci)!, START_FEN) });
    const c = mistake({ id: 'C', move: 'c6a5', openingName: 'Italian Game' });
    const contexts = rowContexts([row(a), row(b), row(c)]);
    expect(contexts.get('A')).toBe('1.e4 e5 … 3.Bc4 Nf6 4.Ng5 d5 5.exd5');
    expect(contexts.get('B')).toBe('1.e4 e5 … 3.Bb5 Nf6 4.Ng5 d5 5.exd5');
    expect(contexts.get('C')).toBe('Italian Game');
    expect(rowContexts([row(a)]).get('A')).toBe('Italian Game: Two Knights Defense');
  });
});

describe('copy', () => {
  it('labels the sort, the buckets and the page', () => {
    expect(sortLabel('impact')).toBe('Biggest impact first');
    expect(sortLabel('due')).toBe('Due for review first');
    expect(bucketOption('active', 37)).toBe('Active (37)');
    expect(bucketOption('ignored', 1)).toBe('My repertoire (1)');
    expect(mistakesSubtitle(37, 400, 2)).toBe('37 recurring mistakes in 400 games · 2 filters');
    expect(mistakesSubtitle(1, 1, 0)).toBe('1 recurring mistake in 1 game');
    // Before the first analysis the count would be a false 0; without games the info column speaks.
    expect(mistakesSubtitle(0, 3, 0, false)).toBe('3 games');
    expect(mistakesSubtitle(0, 0, 1)).toBe('');
    expect(gamesLinkText(7, 9)).toBe('7 of 9 games ↓');
  });
  it('names the status of a mistake outside the active list in a word or two', () => {
    expect(statusBanner(mistake({ status: 'mastered' }), NOW)).toBe('Mastered');
    expect(statusBanner(mistake({ status: 'ignored', ignoreReason: 'repertoire' }), NOW)).toBe('My repertoire');
    expect(statusBanner(mistake({ status: 'ignored', ignoreReason: 'other' }), NOW)).toBe('Ignored');
    expect(statusBanner(mistake({ snoozedUntil: new Date(2027, 0, 16, 12).getTime() }), NOW)).toBe('Snoozed until 2027-01-16');
    expect(statusBanner(mistake({ snoozedUntil: NOW - DAY }), NOW)).toBeNull();
    expect(statusBanner(mistake({ dormant: true }), NOW)).toBe('No longer flagged');
    expect(statusBanner(mistake(), NOW)).toBeNull();
  });
  it('states the cost and the reason in one facts line, with what it rests on as a tooltip', () => {
    // 5…Nxd5? 6.Nxf7: the knight fork wins material (core/explain), or the resulting standing otherwise.
    const text = costText(mistake());
    expect(text.startsWith('−10% winning chances · ')).toBe(true);
    expect(text).toMatch(/after 6\.Nxf7$/);
    expect(text).not.toMatch(/you are|leak/i);
    expect(costText(mistake({ winLoss: 0.4 })).startsWith('Under 1% winning chances · ')).toBe(true);
    expect(checkedTip(mistake({ updatedAt: NOW - 3 * DAY }), NOW)).toBe('Stockfish depth 14 · checked 3 days ago · sf19-lite@1');
  });
});

describe('Learn board', () => {
  const m = mistake();
  it('classifies a move from the stored mistake alone', () => {
    expect(learnMove(m, 'f6d5')).toBe('habit');
    expect(learnMove(m, 'c6a5')).toBe('best');
    expect(learnMove(m, 'h7h6')).toBe('also-fine');
    expect(learnMove(m, 'a7a6')).toBe('other');
    expect(alsoFine(m)).toEqual(['h7h6']);
  });
  it('words the result of a Learn move', () => {
    expect(learnHeading('habit', FEN, 'f6d5')).toBe('You play · 5…Nxd5');
    expect(learnHeading('best', FEN, 'c6a5')).toBe('Better · 5…Na5');
    expect(learnHeading('also-fine', FEN, 'h7h6')).toBe('Also fine · 5…h6');
    expect(learnHeading('best', FEN, 'c6a5', true)).toBe('Punish · 5…Na5');
    expect(learnHeading('other', FEN, 'a7a6')).toBe('Try again');
    expect(learnWrongText(FEN, 'a7a6')).toBe('5…a6 isn’t one of these lines.');
  });
});

describe('Quiz', () => {
  it('points a wrong answer to the better moves', () => {
    expect(betterMoves(FEN, 'c6a5', ['h7h6'])).toEqual(['5…Na5', '5…h6']);
    expect(betterMoves(FEN, 'c6a5', ['c6a5'])).toEqual(['5…Na5']);
    // At most two: the best and one other.
    expect(betterMoves(FEN, 'c6a5', ['h7h6', 'a7a6'])).toEqual(['5…Na5', '5…h6']);
    expect(autoNextText(3000)).toBe('Next mistake in 3 seconds.');
    expect(autoNextText(1000)).toBe('Next mistake in 1 second.');
  });
});

describe('filters column', () => {
  it('remembers Hide filters for the tab and survives storage errors', () => {
    const data = new Map<string, string>();
    const storage = {
      getItem: (k: string) => data.get(k) ?? null,
      setItem: (k: string, v: string) => void data.set(k, v),
      removeItem: (k: string) => void data.delete(k),
    };
    expect(readFiltersHidden(storage)).toBe(false);
    writeFiltersHidden(storage, true);
    expect(data.get('ca:filtersHidden')).toBe('1');
    expect(readFiltersHidden(storage)).toBe(true);
    writeFiltersHidden(storage, false);
    expect(readFiltersHidden(storage)).toBe(false);
    const broken = {
      getItem: (): string => {
        throw new Error('denied');
      },
      setItem: (): void => {
        throw new Error('denied');
      },
      removeItem: (): void => undefined,
    };
    expect(readFiltersHidden(broken)).toBe(false);
    expect(() => writeFiltersHidden(broken, true)).not.toThrow();
    expect(readFiltersHidden(undefined)).toBe(false);
  });
});

describe('filters column helpers', () => {
  it('lists the speeds present in the games, in the usual order, never none', () => {
    expect(presentSpeeds([{ speed: 'rapid' }, { speed: 'blitz' }, { speed: 'rapid' }])).toEqual(['blitz', 'rapid']);
    expect(presentSpeeds([])).toEqual(['blitz']);
  });

  it('counts the active filters in the More filters summary', () => {
    expect(moreFiltersText(0)).toBe('More filters');
    expect(moreFiltersText(2)).toBe('More filters · 2 active');
  });

  it('counts a mistake outside the ranking under the filters, or all of its games', () => {
    const m = mistake({ occurrences: [occ('g1', 'f6d5'), occ('g2', 'c6a5'), { ...occ('g3', 'f6d5'), s: 'rapid' }, occ('g4', 'f6d5')] });
    expect(countsOf(m, DEFAULT_FILTERS, NOW)).toEqual({ k: 3, n: 4 });
    expect(countsOf(m, { ...DEFAULT_FILTERS, speeds: ['blitz'] }, NOW)).toEqual({ k: 2, n: 3 });
    // Filters that leave no game: the stored counts.
    expect(countsOf(m, { ...DEFAULT_FILTERS, speeds: ['classical'] }, NOW)).toEqual({ k: 3, n: 4 });
  });
});

describe('list states', () => {
  const base = { tab: 'active' as const, rows: 0, games: 10, analyzed: true, working: false, filtered: false };
  it('says why the ranking is empty', () => {
    expect(listState({ ...base, rows: 3 })).toBe('rows');
    expect(listState({ ...base, tab: 'mastered' })).toBe('empty-bucket');
    expect(listState({ ...base, working: true })).toBe('working');
    expect(listState({ ...base, games: 0 })).toBe('no-games');
    expect(listState({ ...base, analyzed: false })).toBe('not-analyzed');
    expect(listState({ ...base, filtered: true })).toBe('filtered-out');
    expect(listState(base)).toBe('none-found');
  });

  it('describes the running job of the profile', () => {
    const analysis = { profileId: 'p', phase: 'evaluating' as const, weightDone: 46, weightTotal: 50 };
    expect(jobState(null, analysis, 'p', 'your')).toEqual({ working: true, analyzing: true, text: 'Looking for your recurring mistakes… 92% done' });
    expect(jobState(null, { ...analysis, phase: 'preparing' }, 'p', 'their').text).toBe('Looking for their recurring mistakes…');
    expect(jobState({ profileId: 'p', phase: 'running' }, null, 'p', 'your')).toEqual({ working: true, analyzing: false, text: 'Downloading your games…' });
    // Another profile's job, or a finished one, is not this profile's.
    expect(jobState({ profileId: 'q', phase: 'running' }, analysis, 'q2', 'your')).toEqual({ working: false, analyzing: false, text: null });
    expect(jobState(null, { ...analysis, phase: 'done' }, 'p', 'your').working).toBe(false);
  });
});
