// Scout (`#/scout`, `#/scout/<id>`; spec §4.7): prepare for an opponent. The list shows the scouted
// players as cards with "+ Scout a player" in the page head; a player's report reuses the Mistakes
// workspace (ScoutReport). Scout never needs an own profile, and scouted players never enter your
// practice.
import '../styles/mistakes.css';
import '../styles/scout.css';
import type { JSX } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import type { Profile } from '../../core/types';
import * as store from '../../state/store';
import { useNow } from '../components/hooks';
import type { PageProps } from '../router';
import { PlayerCard } from './PlayerCard';
import { SCOUT_FORM_ID, ScoutForm } from './ScoutForm';
import { ScoutReport } from './ScoutReport';

export default function ScoutPage({ route }: PageProps): JSX.Element {
  return route.id ? <ScoutReport key={route.id} route={route} profileId={route.id} /> : <ScoutList />;
}

function ScoutList(): JSX.Element {
  const players = store.scoutProfiles.value;
  const now = useNow(60_000);
  // The form shows by default only while there are no players; + Scout a player opens it.
  const [opened, setOpened] = useState(false);
  const [focusRequest, setFocusRequest] = useState(0);
  const [status, setStatus] = useState('');
  const addButton = useRef<HTMLButtonElement>(null);
  const grid = useRef<HTMLDivElement>(null);
  // The removed card's place in the list: focus moves to the card now there.
  const [removal, setRemoval] = useState<{ index: number; n: number } | null>(null);
  const shown = opened || players.length === 0;

  const openForm = (): void => {
    setOpened(true);
    setStatus('');
    setFocusRequest(n => n + 1);
  };
  const closeForm = (): void => {
    setOpened(false);
    addButton.current?.focus();
  };
  const onRemoved = (p: Profile): void => {
    const index = Math.max(0, players.findIndex(x => x.id === p.id));
    setRemoval(r => ({ index, n: (r?.n ?? 0) + 1 }));
    setStatus(`${p.name} removed.`);
  };
  // After a removal (the list already without the player), focus goes to the Review link of the card
  // now in its place, or to + Scout a player when none is left.
  useEffect(() => {
    if (!removal) return;
    const links = grid.current?.querySelectorAll<HTMLElement>('.scout-review') ?? [];
    const next = links[Math.min(removal.index, links.length - 1)];
    (next ?? addButton.current)?.focus();
  }, [removal?.n]);

  return (
    <div class="scout-page">
      <header class="hero scout-hero">
        <div class="scout-hero-row">
          <h1>Scout</h1>
          <button
            ref={addButton}
            type="button"
            class="btn scout-add"
            aria-expanded={shown}
            aria-controls={SCOUT_FORM_ID}
            onClick={() => (shown ? setFocusRequest(n => n + 1) : openForm())}
          >
            <span aria-hidden="true">+</span> Scout a player
          </button>
        </div>
      </header>
      <p class="inline-status scout-list-status" role="status">
        {status}
      </p>
      <div class="scout-grid" ref={grid}>
        <div id={SCOUT_FORM_ID} class="scout-form-slot" hidden={!shown}>
          {shown ? <ScoutForm onCancel={players.length > 0 ? closeForm : null} focusRequest={focusRequest} /> : null}
        </div>
        {players.map(p => (
          <PlayerCard key={p.id} p={p} now={now} onRemoved={onRemoved} />
        ))}
      </div>
    </div>
  );
}
