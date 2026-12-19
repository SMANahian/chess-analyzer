// Practice without an own profile: Connect, a start page as OpenMoves' Repertoires. A heading, two short
// lines, and one card: the two usernames and Analyze my games, then the other ways to start (Upload PGN,
// Restore backup…, the example report) and ▸ Analysis settings. The whole card takes a dropped .pgn or backup file.
// Nothing here is labelled "Cancel": the live smoke test presses the first "Cancel" on the page (the job's).
import type { JSX } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { AnalysisSettings } from '../components/AnalysisSettings';
import { friendlyError, type FriendlyError } from '../components/errors';
import { platformName } from '../components/format';
import { useAction } from '../components/hooks';
import { PgnImport, requestPgnImport } from '../components/PgnImport';
import { RestoreBackupButton, RestoreDialog } from '../components/RestoreDialog';
import { pageNote } from '../components/shellSlots';
import { Spinner } from '../components/Spinner';
import { href, navigate, type Route } from '../router';
import * as store from '../../state/store';
import { accountsFrom, dropKind, sameNameOffer } from './practiceView';

const PGN_ID = 'connect-pgn';
export const DELETED_NOTE = 'All Chess Analyzer data was deleted from this browser.';
const MISSING = 'Enter a Lichess or a Chess.com username.';

/** The query without the one-off flags (`settings`, `deleted`), which are stripped once handled. */
function withoutFlags(query: Readonly<Record<string, string>>): Record<string, string> {
  const rest: Record<string, string> = {};
  for (const [k, v] of Object.entries(query)) if (k !== 'settings' && k !== 'deleted') rest[k] = v;
  return rest;
}

const hasFiles = (e: DragEvent): boolean => !!e.dataTransfer?.types.includes('Files');

export function Connect({ route }: { route: Route }): JSX.Element {
  const [lichess, setLichess] = useState(() => route.query.lichess ?? '');
  const [chesscom, setChesscom] = useState(() => route.query.chesscom ?? '');
  const [missing, setMissing] = useState(false);
  const [error, setError] = useState<FriendlyError | null>(null);
  const [pending, setPending] = useState(false);
  const [runDemo, demoPending] = useAction();
  // ▸ Analysis settings opens for ?settings=1; the key remounts it, so a later ?settings=1 opens it again.
  const [settings, setSettings] = useState({ open: route.query.settings === '1', key: 0 });
  const openedAtMount = useRef(route.query.settings === '1');
  const [backup, setBackup] = useState<File | null>(null);
  const [dragging, setDragging] = useState(false);
  const dragDepth = useRef(0);

  // One-off flags: open Analysis settings (?settings=1) or show the deletion note (?deleted=1), then
  // strip them so a reload doesn't repeat them.
  const { settings: settingsFlag, deleted } = route.query;
  useEffect(() => {
    if (settingsFlag !== '1' && deleted !== '1') return;
    if (settingsFlag === '1') {
      if (openedAtMount.current) openedAtMount.current = false;
      else setSettings(s => ({ open: true, key: s.key + 1 }));
      requestAnimationFrame(() => document.querySelector<HTMLElement>('.connect-card details.analysis-settings > summary')?.focus());
    }
    if (deleted === '1') pageNote.value = { text: DELETED_NOTE, path: '/' };
    navigate(href('home', undefined, withoutFlags(route.query)), { replace: true });
  }, [settingsFlag, deleted]);

  // The deletion note belongs to Connect: it goes when the overview takes over (same path).
  useEffect(
    () => () => {
      if (pageNote.peek()?.text === DELETED_NOTE) pageNote.value = null;
    },
    [],
  );

  const accounts = accountsFrom(lichess, chesscom);
  const showMissing = missing && accounts.length === 0;
  // One username typed: offer it for the other site too, then put focus in the field it filled.
  const offer = pending ? null : sameNameOffer(lichess, chesscom);
  const applySameName = (o: NonNullable<typeof offer>): void => {
    if (o.platform === 'chesscom') setChesscom(o.name);
    else setLichess(o.name);
    requestAnimationFrame(() => document.getElementById(`connect-${o.platform}`)?.focus());
  };

  const submit = async (e: Event): Promise<void> => {
    e.preventDefault();
    if (pending) return;
    if (accounts.length === 0) {
      setMissing(true);
      setError(null);
      document.getElementById('connect-lichess')?.focus();
      return;
    }
    setMissing(false);
    setError(null);
    setPending(true);
    try {
      // On success the own profile exists and the page switches to the overview by itself.
      await store.setupSelf(accounts);
    } catch (err) {
      const f = friendlyError(err);
      setError(f);
      setPending(false);
      // The submit button lost focus while disabled: send keyboard users to the field to fix.
      const active = document.activeElement;
      if (!active || active === document.body || (active instanceof HTMLButtonElement && active.type === 'submit')) {
        requestAnimationFrame(() => document.getElementById(f.platform === 'chesscom' ? 'connect-chesscom' : 'connect-lichess')?.focus());
      }
      return;
    }
    setPending(false);
  };

  const invalid = (platform: 'lichess' | 'chesscom'): true | undefined =>
    error?.platform === platform || (platform === 'lichess' && showMissing) ? true : undefined;

  const onDragEnter = (e: DragEvent): void => {
    if (!hasFiles(e)) return;
    dragDepth.current++;
    setDragging(true);
  };
  const onDragOver = (e: DragEvent): void => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
  };
  const onDragLeave = (e: DragEvent): void => {
    if (!hasFiles(e)) return;
    dragDepth.current = Math.max(0, dragDepth.current - 1);
    if (dragDepth.current === 0) setDragging(false);
  };
  // A backup goes to the restore dialog before PgnImport (which takes any file dropped on it) sees it.
  const onDropCapture = (e: DragEvent): void => {
    dragDepth.current = 0;
    setDragging(false);
    const file = e.dataTransfer?.files[0];
    if (!file || dropKind(file) !== 'backup') return;
    e.preventDefault();
    e.stopPropagation();
    document.getElementById(PGN_ID)?.dispatchEvent(new Event('dragleave'));
    setBackup(file);
  };
  // Anything else dropped outside PgnImport's own area starts the PGN flow.
  const onDrop = (e: DragEvent): void => {
    if (e.defaultPrevented) return;
    const file = e.dataTransfer?.files[0];
    if (!file) return;
    e.preventDefault();
    requestPgnImport(PGN_ID, file);
  };

  return (
    <div class="start-page connect-page">
      <section class="hero">
        <h1>Your games</h1>
        <p>Find the opening mistakes you repeat.</p>
        <p class="muted small">Analyzed with Stockfish and saved only in this browser.</p>
      </section>
      <div
        class={`card connect-card${dragging ? ' is-dragging' : ''}`}
        onDragEnter={onDragEnter}
        onDragOver={onDragOver}
        onDragLeave={onDragLeave}
        onDropCapture={onDropCapture}
        onDrop={onDrop}
      >
        <form class="connect-form" noValidate onSubmit={e => void submit(e)}>
          <div class="connect-fields">
            <div class="field">
              <label class="field-label" for="connect-lichess">
                Lichess username
              </label>
              <input
                id="connect-lichess"
                class="input md"
                type="text"
                autoComplete="username"
                autoCapitalize="off"
                autoCorrect="off"
                spellcheck={false}
                value={lichess}
                disabled={pending}
                aria-invalid={invalid('lichess')}
                aria-describedby={showMissing ? 'connect-missing' : undefined}
                onInput={e => setLichess(e.currentTarget.value)}
              />
            </div>
            <div class="field">
              <label class="field-label" for="connect-chesscom">
                Chess.com username
              </label>
              <input
                id="connect-chesscom"
                class="input md"
                type="text"
                autoComplete="username"
                autoCapitalize="off"
                autoCorrect="off"
                spellcheck={false}
                value={chesscom}
                disabled={pending}
                aria-invalid={invalid('chesscom')}
                onInput={e => setChesscom(e.currentTarget.value)}
              />
            </div>
          </div>
          {offer ? (
            <button type="button" class="link connect-same" onClick={() => applySameName(offer)}>
              Use “{offer.name}” on {platformName(offer.platform)}
            </button>
          ) : null}
          {showMissing ? (
            <p class="error connect-missing" id="connect-missing" role="alert">
              {MISSING}
            </p>
          ) : null}
          {error ? <AccountError error={error} /> : null}
          <button type="submit" class="btn filled connect-submit" disabled={pending}>
            {pending ? (
              <>
                <Spinner label="" size={16} />
                Checking account…
              </>
            ) : (
              <>
                Analyze my games<span aria-hidden="true"> →</span>
              </>
            )}
          </button>
        </form>
        <div class="connect-choices">
          <PgnImport id={PGN_ID} />
          <RestoreBackupButton label="Restore backup…" />
        </div>
        {/* On its own row under the two buttons, as OpenMoves' "Try 1.e4". */}
        <button type="button" class="btn connect-example" disabled={demoPending} onClick={() => void runDemo(() => store.loadDemo())}>
          {demoPending ? <Spinner label="" size={14} /> : null}
          See an example report
        </button>
        <AnalysisSettings key={settings.key} compact title="Analysis settings" openRequest={settings.open ? 1 : 0} />
      </div>
      {backup ? <RestoreDialog file={backup} onClose={() => setBackup(null)} /> : null}
    </div>
  );
}

function AccountError({ error }: { error: FriendlyError }): JSX.Element {
  const toPgn = (e: Event): void => {
    // A plain #anchor would be read as a route by the hash router.
    e.preventDefault();
    const button = document.getElementById(`${PGN_ID}-upload`);
    button?.scrollIntoView({ block: 'center' });
    button?.focus({ preventScroll: true });
  };
  return (
    <div class="error connect-error" role="alert">
      <p>
        <strong>{error.title}.</strong>
        {error.text ? ` ${error.text}` : null}
      </p>
      {error.suggestPgn ? (
        <a class="connect-error-link" href={href('home')} onClick={toPgn}>
          Upload PGN instead
        </a>
      ) : null}
    </div>
  );
}
