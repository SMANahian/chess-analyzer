# Contributing

Bug reports are most useful with the diagnostics attached: **Your data › Report a problem › Copy diagnostics**.
They hold your settings and the app’s state, but no games.

## Setup

Node.js 22.12 or newer.

```sh
npm install        # also builds public/data/openings.json
npm run dev        # http://localhost:5173
```

## Checks

CI (`.github/workflows/ci.yml`) runs these on every push and pull request. Run them before you open one:

```sh
npm run typecheck                 # src and e2e
npm test                          # Vitest
npm run build                     # type-checks, builds, then checks dist/ (scripts/check-dist.mjs)
npx playwright install chromium   # once
npm run test:e2e                  # Playwright against the production build
```

- **Unit tests** sit next to the code as `src/**/<name>.test.ts`. Database code runs on
  `fake-indexeddb`; the engine tests run the vendored WASM in Node (`src/engine/nodeWorker.ts`). Test
  behavior and edge cases, not implementation details.
- **End-to-end tests** are in `e2e/` ([e2e/README.md](e2e/README.md)): the production build in Chromium
  with the real engine, Lichess and Chess.com mocked from `e2e/fixtures/`. No test in CI may reach the
  real sites, and every test fails on an uncaught page error or a Content-Security-Policy violation.
- **Live smoke test** (`e2e/live/`, `npm run test:live`): the app against the real APIs, run by GitHub
  Actions, never by CI. `LIVE_MOCK=1` rehearses it offline.

## Code layout

Dependencies point one way: `core` ← `sources` / `engine` / `db` ← `services` ← `state` ← `ui`.

| Directory | Contents | Rules |
| --- | --- | --- |
| `src/core/` | chess helpers, aggregation, classification, win %, filters, SRS, PGN, opening tree | pure: no DOM, IndexedDB, `fetch`, timers or `Date.now()`; take `now` as a parameter |
| `src/sources/` | Lichess, Chess.com and PGN file readers | network functions take `fetchImpl?: typeof fetch` for tests |
| `src/engine/` | UCI parser, Stockfish worker wrapper, engine pool | |
| `src/db/` | Dexie schema, repository, backup and restore | |
| `src/services/` | sync, scheduler, analysis, training, cross-tab jobs | |
| `src/state/store.ts` | signals and actions | the only module the UI calls besides pure `core` helpers |
| `src/ui/` | the Preact shell, pages and components | see below |

`src/core/types.ts` holds the shared types, and [docs/CONTRACTS.md](docs/CONTRACTS.md) summarizes the
module signatures (the code is authoritative). If you change a signature, update that file and every
caller. The algorithms are in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

### The UI

- **Shell:** `src/ui/app.tsx` renders the header (brand, tool tabs, Your data, and the page’s Sound
  button), the footer, toasts, dialogs, the boot and error screens, and the page for the route.
  `src/ui/router.ts` parses the hash (`#/leaks/<id>?…`).
- **Pages:** one folder per page in `src/ui/`: `practice/`, `mistakes/`, `openings/`, `scout/`, `data/`.
  The page module default-exports a component taking `PageProps` and imports its stylesheet,
  `src/ui/styles/<page>.css` (Scout reuses `mistakes.css`). A page never styles another page’s classes.
  Practice, Mistakes, Scout and Openings share one board layout (`components/BoardPage.tsx`): settings
  on the left, the board in the middle, the panel on the right. Logic goes into small pure helpers with
  unit tests (`practiceView.ts`, `mistakesView.ts`, …).
- **Shared:** components and helpers in `src/ui/components/` (its [README.md](src/ui/components/README.md)
  lists every module, the shell slots and the rules for controls and text). The global styles
  (`tokens.css`, `base.css`, `controls.css`, `layout.css`, `components.css`, `board.css`) are imported
  once by `src/main.tsx`; colors and sizes come from the tokens, which follow the system’s light or dark
  setting.
- Pages read the store’s signals and call its actions. Actions may reject: call them through
  `runAction` or `useAction` (`components/hooks.ts`).

**A new page:** create `src/ui/<page>/<Name>Page.tsx` and `src/ui/styles/<page>.css`; add the route to
`RouteName` and `NAMES` (`router.ts`) and to `PAGE_NAMES` (`pageTitle.ts`); add the module to
`PAGE_FILE` and the lazy `import.meta.glob` list in `app.tsx`. A new tool tab goes in `TABS`
(`app.tsx`) and `toolTabOf` (`components/shell.ts`). The page width is `--page-max` (`layout.css`).

## Conventions

- **Standard UCI everywhere** (`e1g1`, `e7e8q`). Internally, chessops encodes castling as king takes
  rook (`e1h1`). It also treats *any* king move onto an own piece as castling, so
  `pos.isLegal(parseUci('e1e2'))` is true whenever O-O is legal. Always convert with
  `parseStandardUci` / `toStandardUci` from `src/core/chess.ts`, and never trust raw `isLegal` on
  external input.
- **Use deep chessops imports** (`chessops/chess`, `/fen`, `/san`, `/util`, `/compat`, `/types`). The
  root barrel lacks several functions.
- **Position key** = `makeFen(pos.toSetup(), { epd: true })`. It includes the en-passant square only
  when a legal capture exists, so transpositions merge.
- **Scores** are from the point of view of the side to move at the analyzed root. The UI shows them
  from the user’s side.
- **Cancellation:** long operations accept an `AbortSignal` and reject with a `DOMException` named
  `AbortError`.
- **Cross-origin requests:** never set conditional headers (`If-None-Match`, …). They trigger CORS
  preflights, which the APIs do not answer.
- **Stockfish:** never send `go` before the previous `bestmove`. Check that a `searchmoves` result’s PV
  starts with the requested move: Stockfish silently searches *all* moves when given an invalid one.
  Bump the suffix of `ENGINE_ID` in `src/engine/engine.ts` whenever evaluations change meaning, which
  invalidates cached evals.
- **IndexedDB:** `bulkPut` is not atomic outside a transaction, so wrap multi-row writes in
  `db.transaction('rw', …)`. Booleans are not valid index keys. Change the schema by adding a new
  Dexie `version()` with an upgrade, never by editing a released one.
- **TypeScript** is strict. Avoid `any`; where it is unavoidable, add a comment explaining why. Prefer
  small, focused functions, and comment only the non-obvious reasons.
- **UI text:** short and plain: a heading, the controls and the data. At most one short sentence under a
  heading; a fact someone may want goes in a `Tip` (ⓘ). One name per thing, the same on every page.
  US English, sentence case, curly apostrophes, no exclamation marks; say “mistake” and “position”.
- **Board UI:** `@lichess-org/chessground` 10.x (the unscoped `chessground` package is deprecated).
- **Content-Security-Policy:** the build adds a CSP `<meta>` to `index.html` (`scripts/vite-plugins.ts`).
  Inline `<script>`s in `index.html` are allowed by a hash computed at build time, so edit them freely;
  inline event handlers (`onclick=…`) and `javascript:` URLs in it fail the build. The app may only
  fetch from its own origin, `https://lichess.org` and `https://api.chess.com`: a new host needs
  `connectSrc` in `vite.config.ts`. Set styles through the CSSOM (`el.style.x`, Preact’s `style` prop),
  not with `setAttribute('style', …)` or `innerHTML` markup that carries `style` attributes.

## Maintenance tasks

- **Engine update:** `node scripts/update-engine.mjs <version>`, then update the checksums in
  `public/engine/README.md` and `ENGINE_FILE` in `src/engine/engine.ts` if the file name changed.
- **Opening names:** edit the TSVs in `data/openings/` (from lichess-org/chess-openings, CC0).
  `public/data/openings.json` is generated at install and build time.
- **Example report:** `npm run build:demo` rebuilds `public/demo/demo.json` (synthetic games through the
  real pipeline). `npm run gen:fixtures` regenerates the synthetic e2e fixtures.
- **Board sounds:** `node scripts/render-board-sounds.mjs` writes the WAV files in `src/ui/audio/`;
  commit them.
- **Icons:** edit `public/icon.svg`, then run `npm run icons`, which renders the PNGs with Playwright’s
  Chromium.
- **Workflows:** job-level `env:` may only use the `github`, `inputs`, `vars`, `secrets`, `needs`,
  `strategy` and `matrix` contexts. Anything else (`runner.temp`, `steps.*`) makes GitHub reject the
  whole file. Pages deploys only from `master`, and only after the CI workflow (whose name, `CI`,
  `pages.yml` refers to) has passed for that commit.

## License

Contributions are accepted under the MIT license of this repository. The app as distributed also
bundles GPL-3.0 components (see [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)), so do not add
dependencies whose license is incompatible with GPL-3.0. The build ships the license texts of every
bundled package in `THIRD-PARTY-LICENSES.md` automatically (and fails if one is missing); when you add a
runtime dependency, also add a row to `THIRD_PARTY_NOTICES.md`.
