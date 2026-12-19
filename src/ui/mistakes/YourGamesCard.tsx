// Your games in the left column (OM account cards): a card per site with the username and Update
// games (or Load games once a new name is typed), the running job, and Upload PGN. On the example
// report the cards start empty: your own games (a username or a PGN file) replace the example.
import type { JSX } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import * as store from '../../state/store';
import type { OnlinePlatform } from '../../core/types';
import { confirm } from '../components/dialogs';
import { friendlyError, type FriendlyError } from '../components/errors';
import { plural } from '../components/format';
import { useAction } from '../components/hooks';
import { PgnImport } from '../components/PgnImport';
import { ProgressCard } from '../components/ProgressCard';
import { Spinner } from '../components/Spinner';
import { pgnText, removalQuestion } from './yourGames';

/** `?games=1|settings|pgn`: what to bring into view (a new `n` each time the link is followed). */
export interface GamesRequest {
  kind: 'card' | 'settings' | 'pgn';
  n: number;
}

export const YOUR_GAMES_ID = 'your-games';

const SITES: readonly { platform: OnlinePlatform; id: string; name: string }[] = [
  { platform: 'lichess', id: 'games-lichess', name: 'Lichess' },
  { platform: 'chesscom', id: 'games-chesscom', name: 'Chess.com' },
];

const reduceMotion = (): boolean => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Brings what `?games=` asked for into view and gives it focus, once the folds it is in have opened. */
export function useGamesRequest(request: GamesRequest | null): void {
  useEffect(() => {
    if (!request) return;
    const frame = requestAnimationFrame(() => {
      const target =
        request.kind === 'settings'
          ? document.querySelector<HTMLElement>('details.analysis-settings > summary')
          : request.kind === 'pgn'
            ? document.getElementById('games-pgn-upload')
            : document.getElementById(YOUR_GAMES_ID);
      if (!target) return;
      target.scrollIntoView({ block: request.kind === 'card' ? 'start' : 'center', behavior: reduceMotion() ? 'auto' : 'smooth' });
      target.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(frame);
  }, [request?.n]);
}

/** `job`: the running job's card here (Practice shows it beside the board instead). */
export function YourGames({ job = true }: { job?: boolean }): JSX.Element | null {
  const self = store.selfProfile.value;
  if (!self) return null;
  const pgn = self.demo ? '' : pgnText(store.games.value);
  return (
    <div class="your-games" id={YOUR_GAMES_ID} role="group" aria-label="Your games" tabIndex={-1}>
      {self.demo ? <p class="muted small">An example report: load your games to replace it.</p> : null}
      {SITES.map(site => (
        <SiteCard key={`${self.id}:${site.platform}`} {...site} />
      ))}
      {job ? <ProgressCard profileId={self.id} /> : null}
      <PgnImport id="games-pgn" buttonClass="btn block" />
      {pgn ? <p class="muted small">{pgn}</p> : null}
    </div>
  );
}

const sameName = (a: string, b: string): boolean => a.trim().toLowerCase() === b.trim().toLowerCase();

/** One site: its username, and the button for what the field asks (update, load a new name, remove). */
function SiteCard({ platform, id, name }: { platform: OnlinePlatform; id: string; name: string }): JSX.Element {
  const self = store.selfProfile.value!;
  const games = store.games.value;
  // The example's made-up accounts aren't yours to update.
  const saved = self.demo ? '' : (self.accounts.find(a => a.platform === platform)?.username ?? '');
  const [value, setValue] = useState(saved);
  const [error, setError] = useState<FriendlyError | null>(null);
  const [saving, setSaving] = useState(false);
  const [run, updating] = useAction();
  // Saved elsewhere (another tab, a restore): the field follows unless it was being edited.
  const lastSaved = useRef(saved);
  useEffect(() => {
    const before = lastSaved.current;
    lastSaved.current = saved;
    setValue(v => (sameName(v, before) ? saved : v));
  }, [saved]);

  const typed = value.trim();
  const others = self.demo ? [] : self.accounts.filter(a => a.platform !== platform);
  const action = sameName(typed, saved) ? (saved ? 'update' : 'load') : typed ? 'load' : 'remove';
  const busy = store.busy.value || store.otherTabBusy.value;
  const count = games.filter(g => g.platform === platform).length;
  const errorId = `${id}-error`;
  // A profile keeps at least one account (Your data deletes everything).
  const disabled = saving || (action === 'update' ? busy || updating : action === 'load' ? !typed : others.length === 0);

  const save = async (): Promise<void> => {
    const next = typed ? [...others, { platform, username: typed }] : others;
    const question = self.demo ? null : removalQuestion(self.accounts, next, games);
    if (question && !(await confirm({ ...question, ok: 'Remove', danger: true }))) return;
    setSaving(true);
    setError(null);
    try {
      // On the example, your account replaces it (setupSelf deletes the example first).
      await (self.demo ? store.setupSelf(next) : store.updateSelfAccounts(next));
      // The site's spelling of the name, as saved.
      setValue(store.selfProfile.peek()?.accounts.find(a => a.platform === platform)?.username ?? '');
    } catch (err) {
      const f = friendlyError(err);
      if (f.kind !== 'aborted') setError(f);
    } finally {
      setSaving(false);
    }
  };

  return (
    <section class="card site-card" aria-labelledby={`${id}-title`}>
      <div class="card-title-row">
        <h2 id={`${id}-title`}>{name}</h2>
        {saved ? <span class="muted small num">{plural(count, 'game')}</span> : null}
      </div>
      <form
        class="site-row"
        noValidate
        onSubmit={e => {
          e.preventDefault();
          if (disabled) return;
          if (action === 'update') void run(() => store.refresh());
          else void save();
        }}
      >
        <label class="sr-only" for={id}>
          {name} username
        </label>
        <input
          id={id}
          class="input"
          placeholder="Username"
          value={value}
          autoComplete="off"
          autoCapitalize="off"
          spellcheck={false}
          aria-invalid={error ? 'true' : undefined}
          aria-describedby={error ? errorId : undefined}
          onInput={e => {
            setValue(e.currentTarget.value);
            setError(null);
          }}
        />
        <button type="submit" class={action === 'update' ? 'btn sm' : action === 'remove' ? 'btn sm danger' : 'btn sm filled'} disabled={disabled}>
          {saving ? <Spinner label="" size={14} /> : null}
          {action === 'update' ? 'Update games' : action === 'remove' ? 'Remove' : 'Load games'}
        </button>
      </form>
      {error ? (
        <p class="error" id={errorId} role="alert">
          <strong>{error.title}.</strong> {error.text}
        </p>
      ) : null}
    </section>
  );
}
