// The workspace's page-head controls, shared by Mistakes and the Scout report (spec §4.5.1, §4.7): the
// Learn / Quiz tray (OM .game-mode), and the filters button — Hide / Show filters beside the column on
// wide screens, "Games & filters" (the sheet, with the number of active filters) on phones.
import type { JSX } from 'preact';
import { useState } from 'preact/hooks';
import { readFiltersHidden, writeFiltersHidden } from './mistakesView';
import type { Mode } from './Workspace';

const MODES: readonly { value: Mode; label: string }[] = [
  { value: 'learn', label: 'Learn' },
  { value: 'quiz', label: 'Quiz' },
];

export function ModeTray({ mode, onChange }: { mode: Mode; onChange(mode: Mode): void }): JSX.Element {
  return (
    <div class="game-mode" role="group" aria-label="Mode">
      {MODES.map(m => (
        <label key={m.value}>
          <input type="radio" name="mistakes-mode" value={m.value} checked={mode === m.value} onChange={() => onChange(m.value)} />
          {m.label}
        </label>
      ))}
    </div>
  );
}

export interface FiltersToggleProps {
  /** Phones: the button opens the Games and filters sheet. */
  narrow: boolean;
  /** Wide screens: whether the filters column is hidden. */
  hidden: boolean;
  onToggle(): void;
  onOpenSheet(): void;
  /** Active filters (the phone button's badge). */
  active: number;
}

export function FiltersToggle({ narrow, hidden, onToggle, onOpenSheet, active }: FiltersToggleProps): JSX.Element {
  if (narrow) {
    return (
      <button
        type="button"
        class="btn filters-toggle"
        aria-haspopup="dialog"
        aria-label={active > 0 ? `Games & filters, ${active} active` : undefined}
        onClick={onOpenSheet}
      >
        Games &amp; filters
        {active > 0 ? (
          <span class="filters-count" aria-hidden="true">
            {active}
          </span>
        ) : null}
      </button>
    );
  }
  return (
    <button type="button" class="btn filters-toggle" aria-expanded={!hidden} aria-controls="review-filters" onClick={onToggle}>
      {hidden ? 'Show filters' : 'Hide filters'}
    </button>
  );
}

/** sessionStorage, or undefined where the browser refuses it (blocked site data). */
function tabStorage(): Storage | undefined {
  try {
    return window.sessionStorage;
  } catch {
    return undefined;
  }
}

export interface FiltersHidden {
  hidden: boolean;
  /** Hide filters / Show filters: remembered for this tab. */
  toggle(): void;
  /** Shows the column without remembering it (`?games=` asks for Your games). */
  reveal(): void;
}

/** Whether the filters column is hidden (wide screens), shared by Mistakes and the Scout report. */
export function useFiltersHidden(): FiltersHidden {
  const [pref, setPref] = useState(() => readFiltersHidden(tabStorage()));
  const [revealed, setRevealed] = useState(false);
  const hidden = pref && !revealed;
  return {
    hidden,
    toggle: () => {
      const next = !hidden;
      setPref(next);
      setRevealed(false);
      writeFiltersHidden(tabStorage(), next);
    },
    reveal: () => setRevealed(true),
  };
}
