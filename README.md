# Chess Analyzer

Finds the opening moves you keep repeating that Stockfish says lose winning chances, and drills the
better moves with spaced repetition.

### [Open the app →](https://smanahian.github.io/chess-analyzer/)

[![CI](https://github.com/SMANahian/chess-analyzer/actions/workflows/ci.yml/badge.svg)](https://github.com/SMANahian/chess-analyzer/actions/workflows/ci.yml)
[![Deploy](https://github.com/SMANahian/chess-analyzer/actions/workflows/pages.yml/badge.svg)](https://github.com/SMANahian/chess-analyzer/actions/workflows/pages.yml)

![Practice: a new position with its answer shown as a green arrow, beside Progress and Practice settings](docs/images/trainer.png)

![Mistakes: a recurring mistake with your move and the better move as arrows, the filters and the ranking](docs/images/mistakes.png)

## How it works

1. Load your Lichess or Chess.com games (or both), upload a PGN, or open the example report.
2. Stockfish, running in your browser, checks every position in your first 10 moves where you played
   the same move in at least two games.
3. Practice the better moves. Spaced repetition brings each position back at growing intervals.

- **Practice**: due reviews and new positions, one at a time on the board, graded automatically.
- **Mistakes**: each recurring mistake with the better move, what your move allows, your games and filters.
- **Openings**: your moves from any position with games and score, and your openings by name.
- **Scout**: another player’s recurring mistakes from your side, with the punishing reply and a prep drill.
- **Your data**: backup, restore, PGN export and delete.

## Privacy

Your games, mistakes and progress stay in your browser: no account, no server, no analytics. The
usernames you enter are sent to Lichess and Chess.com, which serve the public games. The app is static
files on GitHub Pages, which sees your IP address like any web host.

## FAQ

**Why is this move flagged?**
You played it in the same position in at least two games, and Stockfish finds a move that keeps at
least 5% more winning chances, measured as on Lichess. “7 of 9 games” means you reached the position
in 9 games and played this move in 7. A move that reaches a named opening and costs less than 10% is a
book choice, listed under Openings instead. Mark a move you play on purpose “It’s my repertoire”.

**Why is the first analysis slow?**
Stockfish runs on your device, with up to four engines on a computer and two on a phone. Keep the tab
open: progress is saved, and an interrupted analysis resumes. Later updates only check new positions.
The Quick depth in Analysis settings is faster.

**Where is my data, and how do I back it up?**
In this browser only. **Your data › Create backup** saves a file that **Restore backup…** loads in any
browser. Safari deletes a site’s data after 7 days without a visit unless the app is on your Home Screen.

**Does it work offline?**
Yes, after the first visit: the app and the engine are cached, and it can be installed. Downloading new
games needs a connection.

## Development

```sh
git clone https://github.com/SMANahian/chess-analyzer.git
cd chess-analyzer
npm install                       # Node.js 22.12+; also builds public/data/openings.json
npm run dev                       # http://localhost:5173
npm test                          # unit tests (Vitest), including the real engine in Node
npm run typecheck
npm run build                     # static site in dist/, checked by scripts/check-dist.mjs
npx playwright install chromium   # once
npm run test:e2e                  # the production build in Chromium: real engine, mocked APIs
```

[CONTRIBUTING.md](CONTRIBUTING.md) has the code layout, conventions and maintenance scripts,
[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) the algorithms and [docs/ENGINE.md](docs/ENGINE.md) the
engine benchmark.

## Deployment

`.github/workflows/pages.yml` builds `dist/` and deploys it to GitHub Pages once CI has passed for a push
to `master` (or when run by hand), then checks that the site serves `index.html` and the engine’s
`.wasm` as `application/wasm`. One-time setting: **Settings → Pages → Build and deployment → Source:
GitHub Actions**.

The build uses relative URLs, so `dist/` works on any static host or sub-path. GitHub Pages can’t send
headers, so the Content-Security-Policy is a `<meta>` tag: scripts only from the site, network requests
only to the site, Lichess and the Chess.com API.

## Live smoke test

CI never calls the real sites; the **Live smoke** workflow does. It onboards real accounts through the
UI, waits for the analysis and attaches a summary (`live-summary.json`). It runs weekly, on pushes that
touch the code it drives, and on demand (**Actions → Live smoke → Run workflow**, with the usernames and
games per account). It fails only on errors (CORS or network failures, an unknown account, a crash, an
unfinished analysis), never because an account has few games.

```sh
npm run build
LIVE_LICHESS_USER=YourName LIVE_CHESSCOM_USER=YourName LIVE_GAMES=300 npm run test:live
LIVE_MOCK=1 npm run test:live     # offline rehearsal against recorded responses
```

## Project structure

```text
src/
  core/          pure chess and domain logic: replay, aggregation, classification, win %, filters, SRS, PGN
  sources/       Lichess and Chess.com clients, PGN file reader
  engine/        UCI parser, Stockfish worker wrapper, engine pool
  db/            IndexedDB schema (Dexie), repository, backup and restore
  services/      sync, analysis scheduler, analysis, training, cross-tab jobs
  state/         store.ts: signals and actions, the only API the UI uses
  ui/
    app.tsx      the shell: header and tool tabs, footer, routing, boot and error screens
    practice/    Connect and the Practice page (the trainer)
    mistakes/    the Mistakes workspace (also used by Scout reports)
    openings/    the Openings explorer
    scout/       scouted players and their reports
    data/        Your data
    components/  shared components (listed in its README.md)
    styles/      design tokens, shared styles and the page stylesheets
    audio/       board sounds, generated by scripts/render-board-sounds.mjs
public/          vendored Stockfish 19 lite WASM (engine/), the example report (demo/), icons
data/openings/   lichess-org/chess-openings TSVs (CC0), built into public/data/openings.json
scripts/         build plugins (CSP, licenses), dist check, generators (openings, demo, fixtures,
                 icons, sounds), engine update, benchmark
e2e/             Playwright tests with mocked APIs (see e2e/README.md); e2e/live/ is the live smoke test
docs/            ARCHITECTURE.md, CONTRACTS.md, ENGINE.md, legacy-v2-profile.md, README images
```

## Credits and licenses

- This repository’s source code is MIT-licensed ([LICENSE](LICENSE)).
- The app as distributed bundles Stockfish (GPL-3.0), chessops and chessground (GPL-3.0-or-later), so
  the **distributed app is subject to GPL-3.0**. MIT is GPL-compatible, and this repository is the
  complete corresponding source.
- Opening names: [lichess-org/chess-openings](https://github.com/lichess-org/chess-openings) (CC0).
- The interface design, some CSS and the board-sound generator are adapted from
  [OpenMoves](https://github.com/OpenMoves/openmoves.github.io) by the same author.
- Every component and its license: [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md). The published app
  ships the license texts in `THIRD-PARTY-LICENSES.md`, next to `index.html`.

Thanks to the Stockfish developers, [stockfish.js](https://github.com/nmrugg/stockfish.js), and the
Lichess team for chessops, chessground, the openings dataset, the win-% model and an open API. Chess
Analyzer is independent and not affiliated with Lichess or Chess.com.

## Legacy v2 (Python)

Up to version 2.1.0 this was a local Python/FastAPI app with a native Stockfish. Version 3 replaced it;
the measurements behind that are in [docs/legacy-v2-profile.md](docs/legacy-v2-profile.md). The last v2
code is at commit
[`0511590`](https://github.com/SMANahian/chess-analyzer/tree/05115905d758c5d9d6bac6061089e115313d9fd5).
Version 3 restores v2 backup files (**Your data › Restore backup…**).
