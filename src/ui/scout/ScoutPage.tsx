// Scout (`#/scout`, `#/scout/<id>`): prepare for an opponent. The page opens on a player (the one
// seen last, else the newest) — their mistakes on the Mistakes board page (ScoutReport). Without
// players it shows the board with the Scout a player form beside it. Scout never needs an own profile,
// and scouted players never enter your practice.
import '../styles/mistakes.css';
import '../styles/scout.css';
import type { JSX } from 'preact';
import { useEffect } from 'preact/hooks';
import { START_FEN } from '../../core/chess';
import type { Profile } from '../../core/types';
import * as store from '../../state/store';
import { Board } from '../components/Board';
import { BoardPage, PageHead } from '../components/BoardPage';
import { href, navigate, type PageProps } from '../router';
import { ScoutForm } from './ScoutForm';
import { ScoutReport, lastScoutId } from './ScoutReport';

/** The player `#/scout` opens: the one seen last in this tab, else the newest. */
function playerToOpen(players: readonly Profile[]): Profile | undefined {
  return players.find(p => p.id === lastScoutId.current) ?? players[players.length - 1];
}

export default function ScoutPage({ route }: PageProps): JSX.Element | null {
  const players = store.scoutProfiles.value;
  const shown = route.id !== undefined ? players.find(p => p.id === route.id) : undefined;
  const open = shown ? undefined : playerToOpen(players);
  useEffect(() => {
    if (open) navigate(href('scout', open.id), { replace: true });
    else if (!shown && route.id !== undefined) navigate(href('scout'), { replace: true });
  }, [open?.id, shown?.id, route.id]);
  if (shown) return <ScoutReport route={route} profileId={shown.id} />;
  return open ? null : <NoPlayers />;
}

/** No one scouted yet: the form beside an empty board. */
function NoPlayers(): JSX.Element {
  const s = store.settings.value;
  return (
    <div class="scout-page">
      <BoardPage
        side={
          <>
            <PageHead title="Scout" />
            <ScoutForm onCancel={null} focusRequest={0} />
          </>
        }
        board={<Board fen={START_FEN} coordinates={s.coordinates} label="Chess board, starting position." />}
        panel={null}
      />
    </div>
  );
}
