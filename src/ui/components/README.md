# UI components

Shared building blocks for the feature pages (`src/ui/practice/`, `mistakes/`, `scout/`, `openings/`,
`data/`, `help/`). Pages import these modules, `state/store.ts` and pure helpers from `src/core/`.
Run `npm run dev` and open `#/dev` for the dev-only gallery (`Gallery.dev.tsx`, never in a production build).

## How pages plug in (`src/ui/app.tsx`)

- Each page file **default-exports** a component taking `{ route }` (`PageProps` from `../router`).
  `app.tsx` finds it with `import.meta.glob`: `practice/PracticePage.tsx` is eager; `practice/SessionPage.tsx`,
  `mistakes/MistakesPage.tsx`, `scout/ScoutPage.tsx`, `openings/OpeningsPage.tsx`, `data/DataPage.tsx` and
  `help/HelpPage.tsx` are lazy. A missing file shows “Coming soon” in development and “Not available yet”
  in production, so no edit to `app.tsx` is needed when a page lands.
- The shell already handles: boot (“Opening your data…”), “Connect your games first” for `leaks`, `openings`
  and own-profile `train`, the page error boundary, focus and scroll on navigation (`focusesMain` decides;
  `replace` navigations included, so a page that only rewrites its query keeps focus and scroll),
  `document.title`, and `#/settings` (redirected with `replace`).
- Header layout (layout.css) changes shape by measured container thresholds in rem (recorded there): one
  row, a compact job pill (spinner and percentage), then two rows; the tool tray goes 2×2 and one column
  instead of scrolling. Pages don’t style `.app-head`.
- `main#main.start-main` carries `data-page` (the route name) and `data-id`. Page width comes from
  `--page-max` (920 px; `leaks` and `scout[data-id]` 1380; `openings` 1140; `data` and `about` 760);
  set it in page CSS to override. As in OpenMoves it is the column with its 1.25rem gutters, so a page
  root is at most `--page-max` minus 2.5rem wide (882.5 px of content at 920).
- Slots in `shellSlots.ts`: set `sessionBar` while a practice session runs (the header renders the session
  chip, the sound toggle and, when `onEnd` is set, End session; the completion card leaves it out),
  `leaveGuard` to confirm in-app navigation away, and `pageNote` for a one-line status shown at the top
  of `<main>` on the given path.
- Page frame classes (layout.css): `.hero` (big h1), `.setup-head` + `.setup-title` (tool h1), `.page-sub`,
  `.loading-card`. Primitives (base.css): `.btn` + `primary | ghost | danger | danger-outline | positive`,
  sizes `big | small | tiny | icon | block`; `.link`; `.chip` / `.chip.on`; `.card`; `.warn`, `.error`,
  `.error-box`, `.data-notice`, `.note`, `.hint`, `.context`; `.field*`, `.input`, `.check`; utilities
  `.muted .faint .small .num .nowrap .move .move-best .move-habit .move-theirs .row .row-between .stack*`.
- A package never styles another package’s classes; page CSS files are imported by their page modules.
- Store actions may throw or reject: use `runAction(fn, { success? })` or `useAction()` from `hooks.ts`.
- Text policy in the shared components: a `hint` (`Field`, `Segmented` options, `Toggle`, `RangeField`,
  `Choice`, `DropZone`) is never shown; it is the control’s screen-reader description only. `Banner`,
  `EmptyState` and `ToastView` draw no icon (`icon` and `tone` are accepted and ignored). `ProgressCard`
  shows a title, one data line (“120 of 300 games · about 6 s left”), the bar and Cancel; `firstRun` is
  accepted but adds nothing. A rate-limit pause (`jobView(…).paused`) has no spinner, bar or Cancel: it
  counts down, then offers Try again (`retry`). `statusToastText` is one sentence (“2…c4?? marked as mastered.”).
  Text buttons carry no icons (`CopyButton` included).
- `friendlyError(err).text` never suggests the PGN upload: `suggestPgn` tells a caller that has one to
  offer it as a link (“Upload a PGN file instead”). `errorLine(e)` gives “Title. Text” (or “Title.”).
  ProgressCard’s failed-download box words its error the same way (`syncErrorLine`: “Couldn’t reach
  Lichess. Check your connection or ad-blocker.”, never the source’s “Could not reach lichess.org”).

## Modules

“Frozen” means the export names, props and types are final: change the body, not the API.

| Module | Exports | Owner | API |
| --- | --- | --- | --- |
| `AnalysisSettings.tsx` | `AnalysisSettings({ compact?, open? })`, `PRESETS` | P1 | frozen |
| `Badge.tsx` | `Badge({ tone, children, title?, class? })`, `badgeClass`, `BadgeTone` | P1 | frozen |
| `Board.tsx` | `Board(props)`, `BoardController`, `ArrowColor`, `BRUSHES`, `arrowFromUci`, `replayFrames`, `animationMs` | P1 | frozen |
| `buttons.tsx` | `CopyButton`, `ConfirmButton`, `blockKeyRepeat`, `isDeliberateClick`, `confirmStep` | P1 | frozen |
| `Credits.tsx` | `CreditsList({ class? })`, `CreditLine({ credit })` | P1 | frozen |
| `DeleteAllData.tsx` | `DeleteAllData({ onDeleted?, class? })`, `reloadAfterDelete` | P4 | frozen |
| `diagnostics.ts` | `boot`, `bootState`, `bootError`, `collectDiagnostics`, `errorText` | P1 | frozen |
| `dialogs.tsx` | `ask(question)`, `confirm({ title, body, ok, danger? })`, `DialogHost` | P1 | frozen |
| `EmptyState.tsx` | `EmptyState(props)` | P1 | frozen |
| `errors.ts` | `friendlyError`, `messageOf`, `errorLine`, `FriendlyError` | P1 | frozen |
| `EvalChip.tsx` | `EvalChip({ score, sideToMove, viewer, grade?, pending?, title? })`, `evalChipText` | P1 | frozen |
| `EvalText.tsx` | `EvalText(props)` (root `.eval-text`) | P1 | frozen |
| `format.ts` | `moveLabel`, `shortLine(startFen, ucis, keepLast = 4)`, `evalWords`, `plural`, `formatPercent`, dates | P1 | frozen |
| `forms.tsx` | `Field`, `Segmented`, `Toggle`, `RangeField`, `FileButton`, `DropZone`, `Choice`, `SettingsGroup` | P1 | frozen |
| `GameLink.tsx` | `GameLink(props)` | P1 | frozen |
| `gestures.ts` | `CHARACTER_SHORTCUTS` (`j k f ? h r` and Space), `isKeyShortcut`, `isTypingTarget`, `useSwipe` | P1 | frozen |
| `hooks.ts` | `runAction`, `useAction`, `useNow`, `useMediaQuery`, `downloadBlob`, `copyText`, `debounce` | P1 | frozen |
| `Icon.tsx` | `Icon({ name, size?, label?, class?, strokeWidth? })`, `IconName` | P1 | frozen |
| `keyboard.ts` | `shortcutsOn`, `setShortcutsOn`, `usedKeyboardLast`, `focusIfIdle` | P1 | frozen |
| `leakActions.ts` | `changeStatus(m, action, opts?)`, `statusToastText(action, moved, next?)`, `SNOOZE_DAYS` | P1 | frozen |
| `leakView.ts` | habit and line helpers used by every tool | P3 | frozen names |
| `LineView.tsx` | `LineView(props)`, `useLineCursor` | P1 | frozen |
| `memo.ts` | `memo`, `shallowEqual` | P1 | frozen |
| `Modal.tsx` | `Modal(props)`, `Sheet(props)` | P1 | frozen |
| `MoreMenu.tsx` | `MoreMenu({ label?, items, class? })`, `MoreMenuItem` | P1 | frozen |
| `moves.ts` | `legalMoves`, `parseTypedMove` | P1 | frozen |
| `MoveInput.tsx` | `MoveInput({ …, compact? })` (Play stays enabled; empty submit focuses the field) | P1 | frozen |
| `NextButton.tsx` | `NextButton(props)`, `nextKeyDecision(d)`, `nextTargetKind`, `keyAllowedFor`, `guardHeldKey` | P1 | frozen |
| `Notice.tsx` | `NoticeHost({ children? })`, `Banner(props)`, `ToastView(props)`, `UpdatePrompt()` (the shell renders it inside `NoticeHost`) | P1 | frozen |
| `notices.ts` | `jobSurfaces`, `registerJobSurface`, `useJobSurface`, `noticeCoveredBy`, `JobSurfaceShown` (false under a mounted but hidden part of the page: its cards register nothing) | P1 | frozen |
| `PgnImport.tsx` | `PgnImport({ id, title?, headingLevel?, class?, onImported? })`, `requestPgnImport`, `PGN_ACCEPT`, `isPgnFile` (drops accept only what the picker offers) | P1 | frozen |
| `Progress.tsx` | `ProgressBar({ value, max, label, class? })`, `LearnBar({ upToDate, due, total })` | P1 | frozen |
| `ProgressCard.tsx` | `ProgressCard({ showFinished?, profileId?, compact?, firstRun? })`, `JobStatusPill`, `JobAnnouncer`, `jobView` (`JobView` gained optional `paused`, `retry`), `otherTabJobShown` (a card shows another tab’s job only for that job’s profile) | P1 | frozen |
| `PromotionPicker.tsx` | `PromotionPicker(props)` (used by `Board`) | P1 | frozen |
| `RestoreDialog.tsx` | `RestoreBackupButton({ label, class? })`, `RestoreDialog({ file, onClose })` (day-0 stub) | P4 | frozen |
| `safe.ts` | `safeRead`, `trainingCountsSafe` | P1 | frozen |
| `ScoreBar.tsx` | `ScoreBar(props)`, `scoreTone` | P1 | frozen |
| `SeverityPill.tsx` | `SeverityBadge({ mistake, compact? })` (alias `SeverityPill`) | P1 | frozen |
| `shell.ts` | `focusesMain`, `updatePromptVisible`, `toolTabOf`, `tabCountText`, `isPlainLeftClick`, `inAppTarget` | P1 | shell-internal |
| `shellSlots.ts` | `sessionBar` (`SessionBar.onEnd` optional), `leaveGuard`, `pageNote` signals | P1 | frozen |
| `shortcuts.ts` | `SHORTCUTS`, `shortcutGroups`, `keyParts` | P1 | frozen |
| `ShortcutsDialog.tsx` | `ShortcutsDialog`, `openShortcutsDialog`, `ShortcutTable`, `SingleKeyToggle`, `ShortcutKeys` | P1 | frozen |
| `siteInfo.ts` | `SOURCE_URL`, `ISSUES_URL`, `OPENMOVES_URL`, `shippedUrl`, `SHIPPED_LICENSES`, `ENGINE_LICENSE`, `PRIVACY_TEXT`, `CREDITS` | P1 | frozen |
| `Skeleton.tsx` | `Skeleton`, `SkeletonRows`, `SkeletonBoard` | P1 | frozen |
| `Spinner.tsx` | `Spinner({ label?, size? })` | P1 | frozen |
| `trainFlow.ts` | trainer card planning | P2 | P2-internal |
| `useAutoAdvance.ts` | `useAutoAdvance(delay, cb)` | P1 | frozen |
| `visits.ts` | `recordVisit` and “since your last visit” state | P2 | P2-internal |
| `Gallery.dev.tsx` | the `#/dev` gallery (development builds only) | P1 | — |
| `../sound.ts` | `unlockAudio`, `unlockForSession`, `stopSounds`, `playMove`, `previewSounds`, `useBoardSound` | P1 | frozen |
