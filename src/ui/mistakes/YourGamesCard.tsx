// The Your games card (spec §4.5.3; OM:40, OM:43 account cards): the first card of the filters column
// (and of the phone sheet). The only place for accounts, Update games, PGN upload and the analysis
// settings. The example profile shows no fields (the example banner offers the way out).
import type { JSX } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import * as store from '../../state/store';
import type { OnlinePlatform } from '../../core/types';
import { AnalysisSettings } from '../components/AnalysisSettings';
import { confirm } from '../components/dialogs';
import { friendlyError, type FriendlyError } from '../components/errors';
import { plural } from '../components/format';
import { useAction, useNow } from '../components/hooks';
import { PgnImport } from '../components/PgnImport';
import { ProgressCard } from '../components/ProgressCard';
import { Spinner } from '../components/Spinner';
import { accountStatusText, accountsOf, fieldsChanged, fieldsOf, pgnText, removalQuestion, type AccountFields } from './yourGames';

/** `?games=1|settings|pgn`: what to bring into view (a new `n` each time the link is followed). */
export interface GamesRequest {
  kind: 'card' | 'settings' | 'pgn';
  n: number;
}

export const YOUR_GAMES_ID = 'your-games';
const TITLE_ID = 'your-games-title';

const SITES: readonly { platform: OnlinePlatform; id: string; label: string }[] = [
  { platform: 'lichess', id: 'games-lichess', label: 'Lichess username' },
  { platform: 'chesscom', id: 'games-chesscom', label: 'Chess.com username' },
];

const reduceMotion = (): boolean => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Brings what `?games=` asked for into view and gives it focus, after the shell and any sheet are done. */
function useGamesRequest(root: { current: HTMLElement | null }, request: GamesRequest | null): void {
  useEffect(() => {
    if (!request) return;
    const frame = requestAnimationFrame(() => {
      const card = root.current;
      if (!card) return;
      let target: HTMLElement | null = card;
      if (request.kind === 'settings') {
        const details = card.querySelector<HTMLDetailsElement>('details.analysis-settings');
        if (details) details.open = true;
        target = details?.querySelector<HTMLElement>('summary') ?? card;
      } else if (request.kind === 'pgn') {
        target = card.querySelector<HTMLElement>('#games-pgn-upload') ?? card;
      }
      target.scrollIntoView({ block: request.kind === 'card' ? 'start' : 'center', behavior: reduceMotion() ? 'auto' : 'smooth' });
      target.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(frame);
  }, [request?.n]);
}

export function YourGamesCard({ request }: { request: GamesRequest | null }): JSX.Element | null {
  const self = store.selfProfile.value;
  const root = useRef<HTMLElement>(null);
  useGamesRequest(root, request);
  if (!self) return null;
  // Under the upload button, where it belongs (under the Chess.com field it read as that site's count).
  const pgn = self.demo ? '' : pgnText(store.games.value);
  return (
    <section class="card your-games" id={YOUR_GAMES_ID} aria-labelledby={TITLE_ID} tabIndex={-1} ref={root}>
      <div class="card-title-row">
        <h2 id={TITLE_ID}>Your games</h2>
        <span class="count num">{plural(store.games.value.length, 'game')}</span>
      </div>
      {self.demo ? null : <Accounts />}
      <ProgressCard compact profileId={self.id} />
      {self.demo ? null : <PgnImport id="games-pgn" title="Add games from a PGN file" headingLevel={3} />}
      {pgn ? <p class="account-status pgn-status">{pgn}</p> : null}
      <AnalysisSettings open={request?.kind === 'settings'} />
    </section>
  );
}

/** One field per site, prefilled from the saved accounts; Update games, or Save accounts once edited. */
function Accounts(): JSX.Element {
  const self = store.selfProfile.value!;
  const games = store.games.value;
  const now = useNow(60_000);
  const saved = fieldsOf(self.accounts);
  const [fields, setFields] = useState<AccountFields>(saved);
  const [error, setError] = useState<FriendlyError | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [run, updating] = useAction();
  // Saved elsewhere (another tab, a restore): the fields follow unless they were being edited.
  const lastSaved = useRef(saved);
  useEffect(() => {
    const before = lastSaved.current;
    lastSaved.current = saved;
    setFields(f => (fieldsChanged(f, before) ? f : saved));
  }, [saved.lichess, saved.chesscom]);

  const next = accountsOf(fields);
  const changed = fieldsChanged(fields, saved);
  const busy = store.busy.value || store.otherTabBusy.value;
  const failing = error?.platform;

  const save = async (): Promise<void> => {
    if (!changed || next.length === 0 || saving) return;
    const question = removalQuestion(self.accounts, next, games);
    if (question && !(await confirm({ ...question, ok: 'Remove', danger: true }))) return;
    setSaving(true);
    setError(null);
    setStatus(null);
    try {
      await store.updateSelfAccounts(next);
      // The sites' spelling of the names, as saved.
      setFields(fieldsOf(store.selfProfile.peek()?.accounts ?? next));
      setStatus('Saved');
    } catch (err) {
      const f = friendlyError(err);
      if (f.kind !== 'aborted') setError(f);
    } finally {
      setSaving(false);
    }
  };

  return (
    <form
      class="your-games-accounts"
      noValidate
      onSubmit={e => {
        e.preventDefault();
        if (changed) void save();
        else if (!busy && self.accounts.length > 0) void run(() => store.refresh());
      }}
    >
      {SITES.map(site => {
        const statusId = `${site.id}-status`;
        const invalid = failing === site.platform;
        const siteStatus = accountStatusText(site.platform, self.accounts, games, self.lastSyncAt, now);
        const describedBy = [siteStatus ? statusId : '', invalid ? 'your-games-error' : ''].filter(Boolean).join(' ');
        return (
          <div class="account-field" key={site.platform}>
            <label class="field-label" for={site.id}>
              {site.label}
            </label>
            <input
              id={site.id}
              class="input"
              value={fields[site.platform]}
              autoComplete="off"
              autoCapitalize="off"
              spellcheck={false}
              aria-invalid={invalid ? 'true' : undefined}
              aria-describedby={describedBy || undefined}
              onInput={e => {
                const value = e.currentTarget.value;
                setFields(f => ({ ...f, [site.platform]: value }));
                setStatus(null);
              }}
            />
            {siteStatus ? (
              <p class="account-status" id={statusId}>
                {siteStatus}
              </p>
            ) : null}
          </div>
        );
      })}
      {error ? (
        <p class="error-box" id="your-games-error" role="alert">
          <strong>{error.title}.</strong> {error.text}
        </p>
      ) : null}
      {changed && next.length === 0 && self.accounts.length > 0 ? <p class="field-hint">Keep at least one account.</p> : null}
      <div class="your-games-actions">
        {changed ? (
          <button type="submit" class="btn primary small" disabled={saving || next.length === 0}>
            {saving ? <Spinner label="" size={16} /> : null}
            Save accounts
          </button>
        ) : self.accounts.length > 0 ? (
          <button type="submit" class="btn positive" disabled={busy || updating}>
            Update games
          </button>
        ) : null}
        {changed ? (
          <button
            type="button"
            class="btn ghost small"
            onClick={() => {
              setFields(saved);
              setError(null);
            }}
          >
            Reset
          </button>
        ) : null}
      </div>
      <p class="inline-status" role="status">
        {status}
      </p>
    </form>
  );
}
