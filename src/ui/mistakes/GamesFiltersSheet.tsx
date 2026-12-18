// Phones (800 px and narrower): one "Games and filters" sheet holds the filters column's cards — Your
// games and Filters, or a scouted player's Their games and Filters (spec §4.5.10, §4.7; OM:70 drawer).
// Its sticky footer closes it, naming what the filters leave.
import type { ComponentChildren, JSX } from 'preact';
import { plural } from '../components/format';
import { Sheet } from '../components/Modal';

export interface GamesFiltersSheetProps {
  open: boolean;
  onClose(): void;
  /** Mistakes the filters show (the footer button: "Show 37 mistakes"). */
  shown: number;
  /** Without games the footer just says Close. */
  hasGames: boolean;
  /** The cards; mounted only while the sheet is open. */
  children: ComponentChildren;
}

export function GamesFiltersSheet({ open, onClose, shown, hasGames, children }: GamesFiltersSheetProps): JSX.Element {
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Games and filters"
      actions={
        <button type="button" class="btn primary block" onClick={onClose}>
          {hasGames ? `Show ${plural(shown, 'mistake')}` : 'Close'}
        </button>
      }
    >
      {open ? <div class="games-filters-sheet">{children}</div> : null}
    </Sheet>
  );
}
