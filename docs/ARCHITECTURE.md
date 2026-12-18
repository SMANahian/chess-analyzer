# Architecture

Chess Analyzer is a static web app (PWA) with no server. Games come from the Lichess and Chess.com
public APIs straight into the browser, or from a PGN file. Stockfish, compiled to WebAssembly, analyzes
them in Web Workers, and everything is stored in IndexedDB. Version 3 replaced a local Python app; the
measurements behind that are in [legacy-v2-profile.md](legacy-v2-profile.md). Module signatures are in
[CONTRACTS.md](CONTRACTS.md).

## Pipeline

```
 Lichess NDJSON stream ─┐
 Chess.com archives  ───┼─► RawGame ─► StoredGame (IndexedDB, first 40 plies as UCI)
 PGN files (any size) ──┘                    │
                                             ▼
                          Aggregator (2 passes, distinct-game counts)
                                             │ candidate positions (a move seen in ≥ 2 games)
                                             ▼
                 Scheduler (priority by weight) ─► EnginePool (N × Stockfish 19 lite WASM)
                     triage depth 10 ─► confirm depth 14 only if some move loses ≥ 2.5 %
                                             │ PositionEval (cached per engine build)
                                             ▼
                      classify: win-% loss, severity, confidence, book, impact, dependsOn
                                             ▼
               Mistake records ─► live view filters ─► Mistakes · Practice (SRS) · Openings · Scout
```

## Engine

Decision (benchmark in [ENGINE.md](ENGINE.md)): **Stockfish 19 lite NNUE, single-threaded WASM (1.8 MB)**,
in a pool of `N` Web Workers, one position per worker.

- Lite matches the full 99 MB build on severity classification (p = 0.87 at depth 14) while being 1.7×
  faster and loading 6.6× quicker. It agrees with a native Stockfish depth-22 reference on 89.6 % of
  severity classes at depth 14; the reference agrees with itself at depth 18 only 92.2 % of the time.
- Multi-threaded WASM needs `SharedArrayBuffer`, i.e. COOP/COEP headers that GitHub Pages cannot send.
  Positions are independent, so a pool of single-threaded engines scales instead: 1/2/3/4 engines →
  1.00/1.99/2.86/3.86× throughput on a 4-core machine.
- **MultiPV 1 + `searchmoves`**: one search for the best move, then one `go depth D searchmoves <m>`
  per other candidate move from the same root. Same accuracy as MultiPV 3 (p = 0.86), 1.7–3× cheaper.
- **Two-stage triage**: every candidate position is first searched at the triage depth (10 ≈ 43 ms);
  only when a candidate move loses ≥ 2.5 win-% is it searched again at the confirm depth (14 ≈ 350 ms).
  In the benchmark this dropped none of the reference mistakes.
- **Determinism**: `ucinewgame` + `isready` before each position, so results never depend on worker
  count or order (without it, 31/450 severity classes changed between two run orders).
- Pool size: `min(hardwareConcurrency − 1, 4)`, at most 2 on touch devices or `deviceMemory ≤ 4` and 1
  on `deviceMemory ≤ 2` (each worker ≈ 60–70 MB); Analysis settings › Advanced can set it. Hash 16 MB.
  Idle workers stop after 60 s, except the last one, kept warm for practice. Practice searches jump the
  queue.
- Robustness: 10 s init timeout (a wasm served with the wrong MIME type fails silently), a per-search
  watchdog with one respawn and retry, `stop` → `bestmove` → `isready` sequencing, and a check that a
  `searchmoves` result’s PV starts with the requested move (Stockfish silently searches *all* moves
  when given an invalid one, such as king-takes-rook castling `e1h1`).

Presets (`services/analysis.ts`): Quick (triage 8 → confirm 10), **Standard (10 → 14)**, Thorough
(12 → 18). A confirm-depth override replaces the preset’s confirm depth.

Lichess cloud evaluations are **not used**: local triage makes the common positions cheap, the cloud
database rarely holds the actual bad move (91 % of flagged moves are outside its top-5 lines), and
Lichess asks that the endpoint be used for “a few positions here and there”.

## Aggregation (core/aggregate.ts)

Input: the profile’s stored games and `openingPlies` (default 20). For each game, replay its UCI moves;
at each ply where the profile is to move, record (posKey, move). Counting is by **distinct games**: only
the first visit of a position in a game counts, its move included (a repetition inside one game counts
once), so a move’s game count never exceeds the position’s.

Pass 1 counts `(posKey|move)` and `posKey` distinct-game totals only (low memory). Candidate positions
are those with at least one move seen in ≥ `ANALYSIS_MIN_GAMES` (2) games. Pass 2 builds details only for
candidate positions: FEN, ply, the path of the most recent visit, and every visit as an `Occurrence`
(`{g, t, s, r, o, m}`), newest first.

`weight(position)` = number of distinct games that reached it. Candidate moves to evaluate = **every**
move the profile ever played there (count ≥ 1), so “fixed in real games” and new deviations are known.

Position key = the first four FEN fields from chessops `makeFen(pos.toSetup())`, which writes the
en-passant square only when a legal capture exists, so transpositions merge.

## Classification (core/classify.ts)

For each candidate position with its eval and each move `m` with count ≥ 2:

- `winPercent(cp) = 50 + 50 · (2 / (1 + e^(−0.00368208 · cp)) − 1)` with cp clamped to ±1000 (Lichess).
  Mate for the side to move = 100, mated = 0.
- `best` = the highest-scoring evaluated move (not blindly the MultiPV line, which a `searchmoves` result
  occasionally beats). `loss(m) = max(0, win(best) − win(m))`.
- Mate rule (Lichess `Advice.scala`): if best is a mate and `m` is not, severity is by the remaining cp:
  `> 999` inaccuracy, `> 700` mistake, else blunder.
- Severity: blunder ≥ 15, mistake ≥ 10, inaccuracy ≥ 5. Stored if loss ≥ 5. `confidence = 'low'`
  (shown as Borderline) when `loss < 7.5` (measured: 33–43 % of lite-depth-14 flags in 5–7.5 are noise;
  3 % in 7.5–10; 0 % ≥ 10).
- **Book awareness**: if the position *after* `m` is a named position in the lichess openings dataset
  and `loss < 10`, `kind = 'book'` (a book choice: King’s Gambit, Bird, Budapest…). Book items are
  hidden from the default list and from practice, and listed under Openings › Book choices.
- `acceptable` = evaluated moves with loss < 5, never including the habit move.
- **Impact** = `Σ over games where m was played of 0.5^(ageDays / 180)` × `max(0, loss − 2.5)`.
  Recency-weighted; the 2.5 offset (≈ 2× the measured mean eval error) stops borderline noise in very
  frequent early positions from dominating.
- **lastOutcome / fixedStreak** from the occurrences: the most recent visit played the habit (`habit`),
  an acceptable move (`fixed`), or another evaluated non-acceptable move (`other-bad`).
- **dependsOn**: if another recorded mistake’s (posKey, move) lies on this mistake’s path, this position
  only arises after that error. Mistakes lists it right after its parent (“after 2…c4??”), and practice
  takes the parent first.
- Opening name: the deepest named position along the path (lichess-org/chess-openings, 3,865 positions).

Re-analysis never deletes a mistake that has a review history; it is marked `dormant`. A reviewed
mistake is only dropped when its loss falls below 3 (hysteresis).

## View filters (core/filters.ts)

Analysis always uses all standard games with `ANALYSIS_MIN_GAMES = 2` and `ANALYSIS_MIN_LOSS = 5`.
Color, time control, rated, date range, minimum games, severity, borderline, book, opening and text
filters apply live to the stored occurrences: counts, `k of n` and impact are recomputed from the
filtered occurrences, so a filter change is instant and never touches the engine or the practice data.

## Sync (services/sync.ts)

- **Lichess**: `GET /api/games/user/{u}` NDJSON, `perfType` = all standard speeds, `moves=true`,
  streamed. Each account keeps a contiguous covered interval `[oldestCreatedAt, newestCreatedAt]`.
  - Forward pass: `sort=dateAsc&since=newestCreatedAt − 3 days` (duplicates are skipped), so an
    interrupted run never leaves a gap. It is not capped by the run’s game limit: it keeps paging while
    pages come back full (at most 50 requests), so after a long break every new game is stored.
  - Backfill pass: `sort=dateDesc&until=oldestCreatedAt − 1&max=remaining` until `gamesPerAccount` is
    reached or the stream ends (`reachedStart`), if the forward pass left some of the run’s budget.
  - The cursor advances per stored chunk **in the same IndexedDB transaction** as the games.
  - Lichess throttles anonymous exports to 20 games/s; the job card shows an ETA. A stream that sends
    nothing for 45 s fails with a network error, and the next run resumes from the cursor. HTTP 429 →
    a pause of at least 60 s, shared across tabs (localStorage).
- **Chess.com**: `GET /pub/player/{u}/games/archives`, then monthly archives newest first, one request
  at a time, with `cache: 'no-cache'` (no hand-set conditional headers: they would trigger a CORS
  preflight). Months strictly before the previous UTC month that were fully consumed are marked done and
  never fetched again. Only `rules === 'chess'` and standard starts are kept.
- **PGN files**: streamed through `Blob.stream()`. A header scan lists the most frequent player names
  (“Which of these is you?”), and the names you pick are saved as aliases; or you choose “I played
  every game as” White or Black.
- Duplicates: the same `platform:sourceId` gives the same key, and a cross-source `contentKey` check
  stores a PGN exported from Chess.com and the same games from the API once.
- The first run fetches the newest 300 games per account, analyzes them, then backfills to
  `gamesPerAccount` (default 1,000) and analyzes again (cheap: evals are cached). Scouted players keep
  500 games per account.

## Training (services/training.ts, ui/practice/)

The UI goes through the store: `startSession`, `submitMove`, `gradeCard`. The card loop is a pure
reducer (`ui/practice/session/cardMachine.ts`) over pure planning and grading helpers
(`ui/components/trainFlow.ts`) and the session queue (`ui/practice/sessionQueue.ts`); `Trainer.tsx`
runs the board, timers, sounds and engine calls each phase asks for.

**Sessions.** Every kind takes at most `sessionSize` positions (default 10), parents (`dependsOn`)
before children, under the default filters (no book choices, no borderline mistakes).

| Kind | Route | Positions | Start mode | Graded |
| --- | --- | --- | --- | --- |
| Review | `#/train?mode=review` | due reviews, oldest due first | `reviewStart` | yes |
| Learn | `?mode=learn` | new positions by impact, within today’s allowance (`newPerDay`, default 5, minus those started today) | `newStart` | yes |
| Learn more | `?mode=learn&more=1` | as Learn, ignoring those started today | `newStart` | yes |
| Mixed | `#/train` | due reviews, then today’s new positions | per position | yes |
| Extra practice | `?mode=extra` | listed positions, soonest due first | `reviewStart` | no |
| One position | `?leak=<shortId>` | that position | `newStart` if new, else `reviewStart` | if new or due |
| Prep drill | `?scout=<profileId>` | their mistakes that have a punishment, no daily limit | `reviewStart` | yes |
| One prep position | `?scout=<profileId>&leak=<shortId>` | that position | `reviewStart` | if new or due |

`&start=<mode>` overrides the first position’s start mode; `&from=home|leaks|scout` says where Finish
and End session go. Prep drills grade the scouted player’s own review states, so they never touch your
schedule.

**Start modes** (`routePlan`, frozen per position; both default to `replay3`):

- `replay1` / `replay3`: the last 2 / 6 plies auto-play (your last move and the reply, or your last 3).
- `watch`: the whole line auto-plays from the start.
- `warmup`: you play your own moves from the start. Moves up to your last recorded mistake on the path
  auto-play at 2× speed, so a warm-up never asks for a known mistake; then each of your moves is a turn
  (any move that reaches the same position counts) and each reply auto-plays. Warm-up turns are never
  graded. Without turns, and in prep drills, it is `replay3`.
- `direct`: the position at once. An illegal path also starts here.

Replays follow `playbackSpeed`; with reduced motion they show the final position at once.

**A position.** You answer on the board or by typing SAN. `submitMove` judges the move: the habit,
the best or a known acceptable move, a move the cached eval covers (loss < 5 correct, < 7.5 playable),
or else Stockfish checks it live at the confirm depth, with priority. For your own positions, live
results go to the eval cache and acceptable moves to the mistake, so the same move always gets the same
verdict. The habit is refuted on the board (the habit and three more plies), then the position resets.
A hint (H) marks the piece; a second H or Show move draws the arrow. By default the answer also shows
by itself after 1 wrong move on a position never graded before and 2 otherwise (`revealAfter`, display
only).

**Guided first looks.** With “Show new positions first” (`showNewAnswer`, on by default), a new
position in Learn, Learn more and mixed sessions starts with the answer shown and why your usual move
fails. It is never graded and uses none of today’s allowance; it comes back after 3 other positions,
and that retry is its first grade.

**Grading** (`gradeAttempt`, first match wins; the reveal setting, start mode and speed are never inputs):

| Attempt | Grade |
| --- | --- |
| a guided first look | none |
| the habit was played, two wrong moves, or the move shown on request | again |
| a playable move (loss 5–7.5), one wrong move, or a hint | hard |
| anything else | good; easy after a good or easy review with an interval of 3 days or more |

`core/srs.ts` (SM-2 style): again → due in 10 minutes; hard → max(1 day, interval × 1.2); good → 1 day,
then 3 days, then interval × ease; easy → the good interval × 1.3. Ease starts at 2.5 (minimum 1.3).

**Retries** (`retryFor`): only new positions in Learn, Learn more and mixed sessions, at most once each
per session. Near the end of the queue the gap shrinks.

| First attempt | Comes back after | The retry saves |
| --- | --- | --- |
| a guided first look | 3 positions | its grade |
| again | 2 positions if missed, 3 if shown | only a success; a failed retry keeps the first again |
| hard after a hint or one wrong move | 2 positions if missed, 3 if shown | nothing |
| good, easy, or hard only for a playable move | — | — |

Each position counts once in the session’s tally, by its first attempt: Missed (any wrong move),
Shown (guided, a hint or the answer shown) or Recalled. When a round runs out, a completion card offers
Finish and the next sessions; one-position sessions end with Finish. Progress is saved per position, so
End session leaves at once; a header or footer link asks “End this session?” first.

The Practice overview’s counts (due, new, up to date) and the Practice tab’s due badge come from one
filter pass, `store.practiceCounts` (`computePracticeCounts`).

## Scout

Scouted players (500 games per account) never enter your practice queue. For each of their recurring
mistakes the analysis also evaluates the position *after* their habit move from your side and stores
the punishing reply (`refutation`). A report is the Mistakes workspace seen from your side: their habit
is the last move on the board and the green arrow is the punishment, with their games, filters and
openings (engine-free). The prep drill asks you to find the punishment.

## Storage (IndexedDB via Dexie, database `chess-analyzer`)

| Table | Primary key | Indexes |
| --- | --- | --- |
| profiles | id | kind |
| games | key | profileId, [profileId+playedAt], [profileId+contentKey] |
| syncState | key | profileId |
| evals | key (`engine\|posKey`) | posKey, updatedAt |
| mistakes | id | profileId, shortId, [profileId+status] |
| reviews | mistakeId | profileId, due |
| attempts | ++id | mistakeId, profileId, at |
| meta | key | — (settings, jobs, flags) |

`navigator.storage.persist()` is requested after the first analysis. When storage is not persistent
and there is no backup from the last 14 days, the Practice overview offers one (Safari deletes site
data after 7 days without a visit unless the app is installed).

Backups (`db/backup.ts`) are JSON files of every table except the eval cache: the analysis trusts cached
evals, so a file must not be able to plant them, and they are cheap to recompute. Every nested field is
validated before anything is written (a damaged file changes nothing), and settings are clamped to what
the UI can produce. A restore shows a preview first, then replaces all profiles, games, progress and
settings; this browser’s eval cache and its persistent-storage state stay. Version 2 backups merge into
the own profile. The bundled example is loaded next to your data instead.

## Concurrency between tabs

A Web Lock (`chess-analyzer:jobs`) ensures only one tab runs sync or analysis; other tabs show
“Analyzing in another tab” (on that job’s profile, which the tab’s `job-started` message names) and
refresh when a `BroadcastChannel` message says the job finished. A tab that is closed or crashes
mid-job never sends that message, but the browser releases its lock, so a waiting tab also re-checks
the lock every 5 s and whenever it becomes visible again. A Screen Wake Lock
is held during analysis. An interrupted analysis resumes when the page is visible again, or at the next
start (cheap thanks to the eval cache). PWA updates use a prompt and are never applied while a job runs.

## Build and deployment

GitHub Pages cannot send HTTP headers, so:

- `index.html` carries a **Content-Security-Policy** `<meta>` added at build time
  (`scripts/vite-plugins.ts`): scripts only from the site plus its inline scripts by SHA-256 hash
  (computed from the final HTML, so it cannot go stale); workers from the site; network requests only to
  the site, `lichess.org` and `api.chess.com`; images from the site and `data:` URIs; styles from the
  site (Preact and chessground set styles through the CSSOM, which the policy does not restrict) plus the
  `<noscript>` message’s inline styles by hash; no plugins, `<base>` or form submissions. It is
  build-only: Vite’s dev server injects inline styles and scripts. The board sounds are never inlined,
  since fetching a `data:` URL would break `connect-src`.
- `THIRD-PARTY-LICENSES.md` ships next to `index.html` with the license text (and NOTICE file) of every
  package in the bundle and the service worker; the engine’s GPL text ships as `engine/COPYING.txt`.
- `scripts/check-dist.mjs` runs after every `npm run build` and fails it when the CSP does not allow an
  inline script, a bundled package (read from the source maps) has no license section, or the manifest’s
  maskable icon is a regular icon.
- `.github/workflows/pages.yml` deploys only after CI (unit tests, build, e2e on the production build)
  has passed for the commit on `master`.

## Testing

- Unit tests (Vitest) sit next to the code, `fake-indexeddb` stands in for IndexedDB, and a real-engine
  test runs the vendored WASM in Node. UI logic is tested through pure helpers (for example
  `trainFlow.ts`, `sessionQueue.ts`, `cardMachine.ts`, the `*View.ts` files).
- Playwright e2e ([e2e/README.md](../e2e/README.md)) runs the production build in Chromium with the
  real WASM engine, Lichess and Chess.com mocked from recorded fixtures, under the build’s CSP: every
  test fails on a CSP violation or an uncaught page error.
- The `live-smoke` workflow runs the built app against the real APIs for real accounts and publishes a
  summary.
