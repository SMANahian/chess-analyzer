# End-to-end tests

`npm run test:e2e` builds the app (`npm run build`), serves it with `vite preview` on port 4173 and runs
the specs below in Chromium with the **real** Stockfish 19 lite WASM engine. Lichess and Chess.com are
replaced by fakes that serve the files in `e2e/fixtures/`; every other external request is blocked, and
each test fails if one was attempted, if the page threw an uncaught error, or if the page reported a
Content-Security-Policy violation (the build’s CSP `<meta>` is enforced). A preview server already
running on port 4173 is reused. With `CI` set, the suite does not build: it serves the existing `dist/`
(CI’s Build step has just built and checked it), so run `npm run build` first if you set `CI` locally.
`E2E_WEBKIT=1` adds a WebKit project (its browser must be installed). Specs under `e2e/live/` (real
APIs) are not part of this suite.

The whole suite takes about four minutes (the real-engine analyses dominate).

| Spec | What it covers |
| --- | --- |
| `lichess-journey.spec.ts` | Lichess onboarding → download → analysis → backfill (no `role=alert`; the job’s Cancel comes first); planted blunders found and listed; a mistake’s arrows, lines, Mastered → Restore; training (habit refuted, answer shown, typed SAN; a clean first try); backup → delete all → restore; re-analysis from an empty eval cache with automatic and 1 engine reproduces every verdict |
| `chesscom.spec.ts` | Chess.com onboarding: monthly archives newest first, variant games skipped, planted blunders found and listed |
| `pgn-upload.spec.ts` | Quick preset in Analysis settings, PGN upload with “Which of these is you?”, import summary, analysis |
| `training-promotion.spec.ts` | a restored backup with the Lasker Trap (7…fxg1=N+): promotion picker, Escape, habit (=Q) refuted, answer shown, =N graded |
| `network-error.spec.ts` | Lichess unreachable: Connect’s alert with “Upload PGN instead”, nothing stored. Only the export failing: one failed-job box (no duplicate toast), “No games yet”, no backfill retry, PGN upload in Mistakes › Your games. With a working Chess.com account, the Lichess error still toasts. The export rate-limited: the job card’s pause and countdown, once (no toast, no `role=alert`) |
| `offline.spec.ts` | after a first visit, offline: app shell, engine (JS + WASM) and example report from the service worker cache; a new move checked by the engine in the trainer |
| `mobile.spec.ts` | 390 × 844, 320 × 640, and 390 × 844 at a 125 % font: Practice’s board near the top with the question under it, the Tools tabs, Mistakes and its fold, Your data, Openings; no horizontal scroll |
| `demo.spec.ts` | the page’s CSP; “See an example report” (no request): Practice opens on a due review, Your games says it is an example, Mistakes and its Mastered bucket; a username in Your games replaces it |
| `practice-home.spec.ts` | Practice home: Connect (labels, errors, `?settings=1`, `?deleted=1`, dropped files); the first run (the job card and an empty question until positions exist, then practice starts; “No games yet” and Add your games after a cancel); the board page on the example (a question at once, Progress, Practice settings saved at once, Your games, the other session during a review, no empty-state flash) |
| `practice.spec.ts` | the trainer: guided first look and retry; warm-up with the move field on every turn and a typed first turn; skipping a replay, with one live region for the task only; Next by keyboard and Session finished; sound toggle, board sounds switched on mid-session; a resized board under reduced motion; leave guard; one position’s Finish and page note |
| `mistakes.spec.ts` | Mistakes: Learn arrows and moves, a board move’s sound on a fresh page, keys, unscored Quiz, the filters, Mastered → Restore, the left column at 1440 px, `?games=settings` on desktop and phone, the Games and filters fold |
| `scout.spec.ts` | Scout: the form without players; an unknown player’s report; a restored scouted player’s report and prep drill |
| `openings.spec.ts` | Openings: the moves list, board, buttons and keys walk the line; the side switch; a flagged move links to its mistake |
| `data.spec.ts` | Your data: inventory, Create backup, the two-step typed delete, restore previews (v3, v2, invalid), another tab’s job, the `#/settings` redirect |

`support/` holds the shared pieces: `network.ts` (the fakes), `csp.ts` (collects the page’s
`securitypolicyviolation` events), `app.ts` (test fixtures, IndexedDB peeks used to wait for background
jobs, chessground board helpers, `watchElements` / `seenElements` for “never shows, not even for a
moment” checks, `firstCancelOutsideJobCard`), `session.ts` (one browser context for a serial journey),
`fixtures.ts` (fixture loading and the planted mistakes’ URL ids) and `backup.ts` (the hand-made
promotion backup). The folders `practice/`, `practice-home/`, `mistakes/`, `scout/` and `data/` hold
helpers for the spec of the same feature.

Specs find things by role and accessible name first, then `data-short-id` and `data-phase`, then these
class and id hooks: `.job` / `.job-title` (the job card), `.page-note`, `.toast`, `.practice-page .board-col .board`,
`section.drill-task`, `#task-heading`, `.practice-settings`, `details.practice-games`, `#your-games`,
`.site-card`, `.review-workspace .board-wrap .board`, `.info-card`, `.ranking`, `#games-pgn`,
`details.analysis-settings`, `details.setup-fold`, `.segmented label`. Changing one of these, or a visible
string a spec names, means changing the spec too.

The live smoke test (`e2e/live/`, real Lichess and Chess.com) runs with `npm run test:live` after a
build; `LIVE_MOCK=1` rehearses it offline against recorded fixtures.

A note on CORS: a response fulfilled by Playwright skips the browser’s CORS check, so a request blocked
by CORS (or an ad-blocker, or being offline) is simulated the way the page experiences it — `fetch()`
rejects with a `TypeError` — by aborting the request.

## Fixtures

Everything in `e2e/fixtures/` is generated by **`scripts/gen-fixtures.mjs`** (`npm run gen:fixtures`)
and committed. It is a Node port of the engine benchmark’s Python generator (`gen_games.py`): the same
model of a player with a fixed repertoire, planted habitual mistakes and repeated habits elsewhere, built
on chessops (the app’s chess library) and the vendored opening TSVs in `data/openings/`. A Node port
was chosen over committing the Python script so contributors need nothing beyond `npm install`
(no Python, no python-chess), and the generator shares the app’s notion of a position key. It uses its
own seeded PRNG (sfc32), so its games differ from the Python generator’s, but the output is
byte-identical for a given seed: `scripts/gen-fixtures.test.mjs` regenerates everything and compares it
with the committed files, and recounts the manifest’s ground truth from the games.

| File | Content |
| --- | --- |
| `lichess-games.ndjson` | `GET /api/games/user/TestHero` — 400 games, newest first (Lichess NDJSON) |
| `lichess-user.json` | `GET /api/user/TestHero` |
| `chesscom/player.json`, `archives.json`, `YYYY-MM.json` | Chess.com PubAPI for `TestHero`: 150 games over four monthly archives, plus three games the app must skip (Chess960, bughouse, knight odds; taken from `src/sources/__fixtures__`) |
| `upload.pgn` | 120 over-the-board games of “Hero, Test” (no site links, so stored as PGN games) plus a Chess960 game |
| `manifest.json` | seeds, the repertoire, and per set the planted deviations: position (FEN / EPD), move, kind (`hangs_material` with the piece, or `offbook`), and `times_reached` / `times_played` — distinct games in which the hero reached the position / played the move there (first visit per game, any game mode), the same counting the app uses |

The e2e tests assert against the manifest: every planted deviation that hangs a piece and was played in
at least three games must be found as a blunder with exactly those counts.

## Demo dataset

`public/demo/demo.json` (the example report) is built by `npm run build:demo` (`scripts/build-demo.mjs`
runs `scripts/build-demo.ts` through Vite’s module runner): 500 games of “Demo Player” from the same
generator, imported as PGN and analyzed by the real pipeline in Node (fake-indexeddb, the vendored
engine through `src/engine/nodeWorker.ts`, standard preset), plus a short training history; exported
as a v3 backup without evals (about 450 KB). The output is reproducible, whatever the number of engines
(`-- --workers N`). Rebuild it after changing the engine, the analysis or the classification.
