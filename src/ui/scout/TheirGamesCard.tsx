// "Their games" (spec §4.7): the first card of the report's filters column — the total, each account's
// games when there are two (one account is named in the page head), Update games, and their running
// job with Cancel (ProgressCard). No analysis settings: those are global, in Your games on Mistakes.
import type { JSX } from 'preact';
import type { Profile, StoredGame } from '../../core/types';
import * as store from '../../state/store';
import { platformName, plural } from '../components/format';
import { useAction } from '../components/hooks';
import { ProgressCard } from '../components/ProgressCard';
import { pgnText } from '../mistakes/yourGames';

export interface TheirGamesCardProps {
  profile: Profile;
  games: readonly StoredGame[];
}

export function TheirGamesCard({ profile, games }: TheirGamesCardProps): JSX.Element {
  const [run, updating] = useAction();
  const busy = store.busy.value || store.otherTabBusy.value;
  const pgn = pgnText(games);
  const several = profile.accounts.length > 1;
  return (
    <section class="card their-games" aria-labelledby="their-games-title">
      <div class="card-title-row">
        <h2 id="their-games-title">Their games</h2>
        <span class="count num">{plural(games.length, 'game')}</span>
      </div>
      {several ? (
        <ul class="their-accounts">
          {profile.accounts.map(a => (
            <li key={`${a.platform}:${a.username}`}>
              <span class="their-account">
                <strong>{a.username}</strong> on {platformName(a.platform)}
              </span>
              <span class="account-status">{plural(games.filter(g => g.platform === a.platform).length, 'game')}</span>
            </li>
          ))}
        </ul>
      ) : null}
      {pgn ? <p class="account-status">{pgn}</p> : null}
      {profile.accounts.length > 0 ? (
        <div class="your-games-actions">
          <button type="button" class="btn positive" disabled={busy || updating} onClick={() => void run(() => store.refresh(profile.id))}>
            Update games
          </button>
        </div>
      ) : null}
      <ProgressCard compact profileId={profile.id} />
    </section>
  );
}
