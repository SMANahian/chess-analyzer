// A scouted player's card on the Scout list (spec §4.7; OM:09 library card): the name, their accounts
// and last sync, one status line (their job, queued, not analyzed, or their counts), then Review →,
// Prep drill → (when something can be drilled) and ⋯ (Update games, Remove…).
import type { JSX } from 'preact';
import type { Profile } from '../../core/types';
import * as store from '../../state/store';
import { confirm } from '../components/dialogs';
import { runAction } from '../components/hooks';
import { MoreMenu, type MoreMenuItem } from '../components/MoreMenu';
import { Skeleton } from '../components/Skeleton';
import { Spinner } from '../components/Spinner';
import { href } from '../router';
import { unlockForSession } from '../sound';
import { cardAccountLine, cardJobText, idleStatus, summaryText } from './scoutView';
import { useScoutSummary, useWorking } from './useScout';

/** Remove… asks first (spec §4.7); resolves true once the player is gone. */
export async function removeScout(p: Pick<Profile, 'id' | 'name'>): Promise<boolean> {
  const ok = await confirm({
    title: `Remove ${p.name}?`,
    body: 'Their games and mistakes will be deleted from this browser.',
    ok: 'Remove',
    danger: true,
  });
  if (!ok) return false;
  return runAction(() => store.removeProfile(p.id));
}

/** The ⋯ items of a scouted player (the card and the report head). */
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
  p: Profile;
  now: number;
  onRemoved(p: Profile): void;
}

export function PlayerCard({ p, now, onRemoved }: PlayerCardProps): JSX.Element {
  const working = useWorking(p.id);
  const summary = useScoutSummary(p, working);
  const jobText = cardJobText(store.syncProgress.value, store.analysisProgress.value, p.id);
  const idle = idleStatus(p.lastAnalysisAt !== undefined, store.busy.value || store.otherTabBusy.value);
  const titleId = `scout-card-${p.id}`;
  return (
    <article class="card scout-card" aria-labelledby={titleId} data-profile-id={p.id}>
      <header class="scout-card-head">
        <h2 id={titleId}>{p.name}</h2>
        <p class="scout-accounts">{cardAccountLine(p.accounts, p.lastSyncAt, now, working)}</p>
      </header>
      <p class={`scout-status${jobText ? ' is-busy' : ''}`}>
        {jobText ? (
          <>
            <Spinner label="" size={14} />
            {jobText}
          </>
        ) : idle ? (
          idle
        ) : summary ? (
          summaryText(summary)
        ) : (
          <Skeleton width="60%" height={14} />
        )}
      </p>
      <div class="scout-card-actions">
        <a class="btn primary small scout-review" href={href('scout', p.id)} aria-label={`Review ${p.name}`}>
          Review <span aria-hidden="true">→</span>
        </a>
        {summary && summary.drills > 0 ? (
          <a
            class="btn small"
            href={href('train', undefined, { scout: p.id, from: 'scout' })}
            aria-label={`Prep drill: ${p.name}`}
            onClick={unlockForSession}
          >
            Prep drill <span aria-hidden="true">→</span>
          </a>
        ) : null}
        <MoreMenu class="scout-card-more" label={`More actions for ${p.name}`} items={scoutMenuItems(p, () => onRemoved(p))} />
      </div>
    </article>
  );
}
