// The Player card at the top of Scout's left column: which scouted player the page shows (a select
// when there are several), their accounts and games, ⋯ (Update games, Remove…), Prep drill and
// Scout a player.
import type { ComponentChildren, JSX } from 'preact';
import type { Profile } from '../../core/types';
import * as store from '../../state/store';
import { confirm } from '../components/dialogs';
import { runAction } from '../components/hooks';
import { MoreMenu, type MoreMenuItem } from '../components/MoreMenu';
import { href, navigate } from '../router';
import { reportSubtitle } from './scoutView';

/** Remove… asks first; resolves true once the player is gone. */
export async function removeScout(p: Pick<Profile, 'id' | 'name'>): Promise<boolean> {
  const ok = await confirm({
    title: `Remove ${p.name}?`,
    body: 'Their games and mistakes will be deleted from this browser.',
    ok: 'Remove',
    danger: true,
  });
  if (!ok) return false;
  return runAction(() => store.removeProfile(p.id), { success: `${p.name} removed.` });
}

/** The ⋯ items of a scouted player. */
export function scoutMenuItems(p: Pick<Profile, 'id' | 'name'>, onRemoved: () => void): MoreMenuItem[] {
  return [
    { label: 'Update games', onSelect: () => void runAction(() => store.refresh(p.id)) },
    {
      label: 'Remove…',
      danger: true,
      separatorBefore: true,
      onSelect: () => {
        void removeScout(p).then(removed => {
          if (removed) onRemoved();
        });
      },
    },
  ];
}

export interface PlayerCardProps {
  profile: Profile;
  games: number;
  now: number;
  /** Shows the Scout a player form. */
  onAdd(): void;
  /** Under the player's line (Prep drill). */
  children?: ComponentChildren;
}

export function PlayerCard({ profile, games, now, onAdd, children }: PlayerCardProps): JSX.Element {
  const players = store.scoutProfiles.value;
  const onRemoved = (): void => navigate(href('scout'), { replace: true });
  return (
    <section class="card player-card" aria-labelledby="player-title">
      <div class="card-title-row">
        <h2 id="player-title">Player</h2>
        <MoreMenu label={`More actions for ${profile.name}`} items={scoutMenuItems(profile, onRemoved)} />
      </div>
      {players.length > 1 ? (
        <select class="player-select" aria-label="Player" value={profile.id} onChange={e => navigate(href('scout', e.currentTarget.value), { replace: true })}>
          {players.map(p => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
      ) : (
        <p class="player-name">{profile.name}</p>
      )}
      <p class="muted small">{reportSubtitle(profile.accounts, games, profile.lastSyncAt, now)}</p>
      {children}
      <button type="button" class="link small player-add" onClick={onAdd}>
        Scout a player
      </button>
    </section>
  );
}
