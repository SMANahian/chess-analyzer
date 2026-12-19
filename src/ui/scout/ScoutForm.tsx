// The "Scout a player" card in Scout's left column: an optional name and their usernames.
// Submitting checks the accounts with the sites (store.addScout), which starts their download and
// analysis (their most recent store.SCOUT_GAMES games), then shows that player. Errors read as in
// Connect.
import type { JSX } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import * as store from '../../state/store';
import type { OnlinePlatform } from '../../core/types';
import { friendlyError, type FriendlyError } from '../components/errors';
import { Spinner } from '../components/Spinner';
import { accountsOf, type AccountFields } from '../mistakes/yourGames';
import { href, navigate } from '../router';

export const SCOUT_FORM_ID = 'scout-form';
export const EMPTY_ACCOUNTS = 'Enter their Lichess or Chess.com username.';
const ERROR_ID = 'scout-error';

type FormError = { kind: 'empty' } | { kind: 'site'; error: FriendlyError };

const SITES: readonly { platform: OnlinePlatform; id: string; label: string }[] = [
  { platform: 'lichess', id: 'scout-lichess', label: 'Lichess username' },
  { platform: 'chesscom', id: 'scout-chesscom', label: 'Chess.com username' },
];

export interface ScoutFormProps {
  /** Closes the form; null when it can't be closed (no players yet). */
  onCancel: (() => void) | null;
  /** Each new value moves focus to the first field (Scout a player was pressed). */
  focusRequest: number;
  /** After the player was added and shown. */
  onAdded?(): void;
}

export function ScoutForm({ onCancel, focusRequest, onAdded }: ScoutFormProps): JSX.Element {
  const [name, setName] = useState('');
  const [fields, setFields] = useState<AccountFields>({ lichess: '', chesscom: '' });
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<FormError | null>(null);
  const nameField = useRef<HTMLInputElement>(null);
  const lichessField = useRef<HTMLInputElement>(null);
  // Left while the accounts were checked: the new player is listed, but the user isn't pulled back.
  const mounted = useRef(true);
  useEffect(
    () => () => {
      mounted.current = false;
    },
    [],
  );

  useEffect(() => {
    if (focusRequest > 0) nameField.current?.focus();
  }, [focusRequest]);

  const submit = async (e: Event): Promise<void> => {
    e.preventDefault();
    if (pending) return;
    const accounts = accountsOf(fields);
    if (accounts.length === 0) {
      setError({ kind: 'empty' });
      lichessField.current?.focus();
      return;
    }
    setPending(true);
    setError(null);
    try {
      const profile = await store.addScout({ name: name.trim() || undefined, accounts });
      if (!mounted.current) return;
      navigate(href('scout', profile.id), { replace: true });
      onAdded?.();
    } catch (err) {
      if (!mounted.current) return;
      const f = friendlyError(err);
      if (f.kind !== 'aborted') setError({ kind: 'site', error: f });
      setPending(false);
    }
  };

  const invalid = (platform: OnlinePlatform): boolean =>
    error?.kind === 'empty' || (error?.kind === 'site' && error.error.platform === platform);

  return (
    <section class="card scout-form" id={SCOUT_FORM_ID} aria-labelledby="scout-form-title">
      <div class="card-title-row">
        <h2 id="scout-form-title">Scout a player</h2>
        {onCancel ? (
          <button type="button" class="btn subtle xs" disabled={pending} onClick={onCancel}>
            Close
          </button>
        ) : null}
      </div>
      <form class="scout-form-fields" noValidate onSubmit={e => void submit(e)}>
        <div class="field">
          <label class="field-label" for="scout-name">
            Name (optional)
          </label>
          <input
            ref={nameField}
            id="scout-name"
            class="input"
            value={name}
            autoComplete="off"
            disabled={pending}
            onInput={e => setName(e.currentTarget.value)}
          />
        </div>
        {SITES.map(site => (
          <div class="field" key={site.platform}>
            <label class="field-label" for={site.id}>
              {site.label}
            </label>
            <input
              ref={site.platform === 'lichess' ? lichessField : undefined}
              id={site.id}
              class="input"
              value={fields[site.platform]}
              autoComplete="off"
              autoCapitalize="off"
              spellcheck={false}
              disabled={pending}
              aria-invalid={invalid(site.platform) ? 'true' : undefined}
              aria-describedby={invalid(site.platform) ? ERROR_ID : undefined}
              onInput={e => {
                const value = e.currentTarget.value;
                setFields(f => ({ ...f, [site.platform]: value }));
                if (error?.kind === 'empty') setError(null);
              }}
            />
          </div>
        ))}
        {error ? (
          <p class="error" id={ERROR_ID} role="alert">
            {error.kind === 'empty' ? (
              EMPTY_ACCOUNTS
            ) : (
              <>
                <strong>{error.error.title}.</strong> {error.error.text}
              </>
            )}
          </p>
        ) : null}
        <div>
          <button type="submit" class="btn filled sm" disabled={pending}>
            {pending ? (
              <>
                <Spinner label="" size={16} /> Checking account…
              </>
            ) : (
              'Scout player'
            )}
          </button>
        </div>
      </form>
    </section>
  );
}
