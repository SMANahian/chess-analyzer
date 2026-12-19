# UI components

Shared pieces for the pages in `src/ui/practice/`, `mistakes/`, `scout/`, `openings/` and `data/`. Pages
import these modules, `state/store.ts` and pure helpers from `src/core/`.

## How pages plug in (`src/ui/app.tsx`)

- Each page file **default-exports** a component taking `{ route }` (`PageProps` from `../router`).
  `app.tsx` finds it with `import.meta.glob`: `practice/PracticePage.tsx` is eager; `practice/SessionPage.tsx`,
  `mistakes/MistakesPage.tsx`, `scout/ScoutPage.tsx`, `openings/OpeningsPage.tsx` and `data/DataPage.tsx`
  are lazy.
- The shell handles boot, the page error boundary, focus and scroll on navigation (`focusesMain` decides),
  `document.title` (`pageTitle.ts`) and `#/settings` (redirected with `replace`: Analysis settings in
  Mistakes, or on Connect without a profile).
- The header: the logo, the four tools as tabs, Your data, and the page’s own controls. On phones it stays
  one row down to 390 px; below that the page controls take a second row.
- Slots in `shellSlots.ts`: `pageControls` (the Board sounds toggle while a board page shows it),
  `leaveGuard` (asked before in-app navigation away; `guardLinks` in `leaveLinks.ts` applies it to links)
  and `pageNote` (one status line at the top of `<main>` on the given path).

## Layout

- `BoardPage({ side, board, panel, below? })` lays out every board page (Practice, Mistakes, Scout,
  Openings) like Lichess’s analysis board: a column on each side of the board from 1000 px, the panel
  beside it and the rest under it from 801 px, one column with the board edge to edge below that. The
  board is the same size in the same place on every page.
- In the side column: `PageHead` (the h1 and the page’s mode switch), `Foldable` (a card with an h2 on
  wide screens, an open `<details>` on phones), `SetupFold` (Mistakes’ Games and filters, folded on
  phones). `LineNav` is the ‹ › pair under a line.
- Start pages (Connect, Your data) are one centred column: `.start-page` with a `.hero`.

## One look per control

- `.btn` in three sizes: `xs` in rows of a list, `sm` in toolbars and cards, the default otherwise. One
  `filled` button per view for the main action; `subtle` for the quiet ones; `danger` for deletes; `block`
  fills its column.
- A card never sits in a card: a card inside a fold loses its own border and padding.
- No tinted callouts, banners, pills or decorative icons. `Badge` marks only the question’s context (New,
  Review, Retry, Warm-up, Prep drill) and Quiz’s Unscored.
- Text: at most one short sentence where a sentence is needed. A status ends with a full stop, work in
  progress with “…”, facts are joined with “ · ”. A `hint` on a form control is its screen-reader
  description only. Shortcuts go in titles and `aria-keyshortcuts`, not in visible lines.
- `friendlyError(err)` words an error once for every surface (Connect’s alert, the job card’s failed box,
  toasts): “Couldn’t reach Lichess. Check your connection or ad-blocker.”, never the source’s “Could not
  reach lichess.org”. `suggestPgn` asks the caller to offer “Upload PGN instead”.
- Store actions may throw or reject: use `runAction(fn, { success? })` or `useAction()` from `hooks.ts`.

## Modules

| Module | Exports |
| --- | --- |
| `AnalysisSettings.tsx` | `AnalysisSettings({ compact?, title?, openRequest? })`, `PRESETS` |
| `Badge.tsx` | `Badge({ tone, children, title?, class? })`, `badgeClass` |
| `Board.tsx` | `Board(props)` (chessground), `BoardController`, `BRUSHES`, `arrowFromUci`, `replayFrames`, `animationMs` |
| `BoardPage.tsx` | `BoardPage`, `PageHead`, `Foldable`, `SetupFold`, `LineNav`, `PHONE_QUERY` |
| `buttons.tsx` | `CopyButton`, `blockKeyRepeat` |
| `Credits.tsx` | `CreditsList` (the footer’s Credits) |
| `DeleteAllData.tsx` | `DeleteAllData` (the two-step typed delete), `reloadAfterDelete` |
| `diagnostics.ts` | `boot`, `bootState`, `bootError`, `collectDiagnostics`, `errorText` |
| `dialogs.tsx` | `ask(question)`, `confirm({ title, body, ok, danger? })`, `DialogHost` |
| `errors.ts` | `friendlyError`, `messageOf`, `errorLine` |
| `EvalChip.tsx` | `EvalChip({ score, sideToMove, viewer, … })`, `evalChipText` |
| `format.ts` | `moveLabel`, `shortLine`, `plural`, `formatCount`, `formatPercent`, dates, `platformName`, … |
| `forms.tsx` | `Field`, `Segmented`, `Toggle`, `RangeField`, `Choice`, `SettingsGroup`, `FileButton` |
| `GameLink.tsx` | `GameLink(props)` |
| `gestures.ts` | `isTypingTarget`, `isShortcut`, `isKeyShortcut`, `CHARACTER_SHORTCUTS` |
| `hooks.ts` | `useNow`, `useMediaQuery`, `prefersReducedMotion`, `toast`, `runAction`, `useAction`, `debounce`, `downloadBlob`, `copyText` |
| `Icon.tsx` | `Icon({ name, size?, label? })` |
| `keyboard.ts` | `shortcutsOn`, `setShortcutsOn`, `usedKeyboardLast`, `focusIfIdle` |
| `leakActions.ts` | `changeStatus(m, action, opts?)`, `statusToastText`, `SNOOZE_DAYS` |
| `leakView.ts` | habit, line, punishment, filter and opening helpers shared by the tools |
| `leaveLinks.ts` | `guardLinks` (in-app links ask `leaveGuard` first) |
| `LineView.tsx` | `LineView(props)`, `useLineCursor` |
| `Modal.tsx` | `Modal(props)` (a native `<dialog>`) |
| `MoreMenu.tsx` | `MoreMenu({ label?, items })` |
| `moves.ts` | `legalMoves`, `parseTypedMove` |
| `MoveInput.tsx` | `MoveInput(props)` (Type a move) |
| `NextButton.tsx` | `NextButton(props)` and the key rules for Next (→ ↓ Enter, Space) |
| `Notice.tsx` | `NoticeHost`, `ToastView`, `UpdatePrompt` |
| `notices.ts` | job surfaces: a notice that a card on screen already shows is dropped |
| `PgnImport.tsx` | `PgnImport({ id, … })` (Upload PGN and “Which of these is you?”), `requestPgnImport`, `isPgnFile` |
| `Progress.tsx` | `ProgressBar`, `LearnBar({ upToDate, due, total })` |
| `ProgressCard.tsx` | `ProgressCard({ profileId?, … })` (the job card), `jobView`, `finishedState`, `syncErrorLine`, `JobAnnouncer` |
| `PromotionPicker.tsx` | `PromotionPicker(props)` (used by `Board`) |
| `RestoreDialog.tsx` | `RestoreBackupButton({ label, class? })`, `RestoreDialog({ file, onClose })` |
| `safe.ts` | `safeRead` |
| `shell.ts` | `focusesMain`, `updatePromptVisible`, `toolTabOf`, `isPlainLeftClick`, `inAppTarget` |
| `shellSlots.ts` | `pageControls`, `leaveGuard`, `pageNote` |
| `shortcuts.ts`, `ShortcutsDialog.tsx` | the keyboard map and its dialog (`?`), `SingleKeyToggle` |
| `siteInfo.ts` | `SOURCE_URL`, `ISSUES_URL`, `OPENMOVES_URL`, `CREDITS`, licences |
| `Skeleton.tsx` | `Skeleton`, `SkeletonRows` |
| `Spinner.tsx` | `Spinner({ label?, size? })` |
| `Tip.tsx` | `Tip` (a native popover next to its button) |
| `trainFlow.ts` | the trainer’s card plan, grading and schedule text |
| `useAutoAdvance.ts` | `useAutoAdvance(delay, cb)` |
| `../sound.ts` | `unlockAudio`, `unlockForSession`, `stopSounds`, `playMove`, `previewSounds`, `useBoardSound` |
