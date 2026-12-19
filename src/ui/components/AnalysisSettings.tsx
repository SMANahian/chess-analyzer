// ▸ Advanced settings: how the games are analyzed. Depth and Games kept per account on Connect
// (compact); everything, with Re-analyze now, at the end of the Mistakes page's left column.
// Every control saves at once through store.updateSettings and works without a profile. Hints are
// screen-reader descriptions only (forms.tsx shows none).
import type { JSX } from 'preact';
import { useEffect, useId, useState } from 'preact/hooks';
import * as store from '../../state/store';
import type { AnalysisPreset, Settings } from '../../core/types';
import { errorLine, friendlyError } from './errors';
import { Choice, RangeField, Segmented, Toggle, type ChoiceOption, type SegmentedOption } from './forms';
import { formatCount } from './format';
import { runAction } from './hooks';

export const PRESETS: readonly SegmentedOption<AnalysisPreset>[] = [
  { value: 'quick', label: 'Quick' },
  { value: 'standard', label: 'Standard' },
  { value: 'thorough', label: 'Thorough' },
];
const GAMES_PER_ACCOUNT: readonly ChoiceOption<number>[] = [300, 1000, 3000, 10000].map(n => ({ value: n, label: `${formatCount(n)} games` }));
const CONFIRM_DEPTHS: readonly ChoiceOption<number>[] = [0, 8, 10, 12, 14, 16, 18, 20, 22].map(d => ({
  value: d,
  label: d === 0 ? 'From preset' : `Depth ${d}`,
}));
const maxWorkers = (): number => Math.max(1, (typeof navigator !== 'undefined' && navigator.hardwareConcurrency) || 4);

function save(patch: Partial<Settings>): void {
  void runAction(() => store.updateSettings(patch));
}

export interface AnalysisSettingsProps {
  /** Connect: Depth and Games kept per account only. */
  compact?: boolean;
  /** Each new value opens the fold (`?games=settings`). */
  openRequest?: number;
  title?: string;
}

export function AnalysisSettings({ compact = false, openRequest = 0, title = 'Advanced settings' }: AnalysisSettingsProps): JSX.Element {
  const s = store.settings.value;
  const [open, setOpen] = useState(openRequest > 0);
  useEffect(() => {
    if (openRequest > 0) setOpen(true);
  }, [openRequest]);
  return (
    <details class="settings analysis-settings" open={open} onToggle={e => setOpen(e.currentTarget.open)}>
      <summary>{title}</summary>
      <div class="analysis-settings-body">
        <Segmented<AnalysisPreset> label="Depth" options={PRESETS} value={s.preset} onChange={preset => save({ preset })} />
        <Choice<number>
          label="Games kept per account"
          value={s.gamesPerAccount}
          options={GAMES_PER_ACCOUNT}
          hint="Your most recent standard games."
          onChange={gamesPerAccount => save({ gamesPerAccount })}
        />
        {compact ? null : <FullSettings s={s} />}
      </div>
    </details>
  );
}

function FullSettings({ s }: { s: Settings }): JSX.Element {
  const workers = maxWorkers();
  return (
    <>
      <RangeField
        label="Moves analyzed per game"
        min={10}
        max={40}
        step={2}
        value={s.openingPlies}
        format={v => `first ${Math.round(v / 2)} moves`}
        hint="More moves find later mistakes but take longer."
        onChange={openingPlies => save({ openingPlies })}
      />
      <Choice<number>
        label="Confirm depth"
        value={s.depthOverride}
        options={CONFIRM_DEPTHS}
        hint="The depth that confirms a suspected mistake."
        onChange={depthOverride => save({ depthOverride })}
      />
      <RangeField
        label="Engine workers"
        min={0}
        max={workers}
        value={Math.min(s.engineWorkers, workers)}
        format={v => (v === 0 ? 'Automatic' : `${v} ${v === 1 ? 'worker' : 'workers'}`)}
        hint="Parallel Stockfish copies, about 70 MB of memory each."
        onChange={engineWorkers => save({ engineWorkers })}
      />
      <Toggle
        label="Update games automatically"
        hint="On opening the app, when the last update is over 6 hours old."
        checked={s.autoSync}
        onChange={autoSync => save({ autoSync })}
      />
      <ReanalyzeNow />
    </>
  );
}

/** Re-analyze now, with an inline status instead of a toast. */
function ReanalyzeNow(): JSX.Element | null {
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, setPending] = useState(false);
  const hintId = useId();
  const self = store.selfProfile.value;
  if (!self) return null;
  const busy = store.busy.value || store.otherTabBusy.value;
  // store.analyze() settles when the whole job has finished, so the status is set when it starts; a
  // cancelled run (the progress card's Cancel) says nothing more, and neither does a run another tab
  // held back (the store's other-tab notice and the progress card say so).
  const run = async (): Promise<void> => {
    setPending(true);
    setStatus({ ok: true, text: 'Re-analysis started.' });
    try {
      await store.analyze();
      if (store.otherTabBusy.peek()) setStatus(null);
    } catch (err) {
      const f = friendlyError(err);
      setStatus(f.kind === 'aborted' ? null : { ok: false, text: errorLine(f) });
    } finally {
      setPending(false);
    }
  };
  return (
    <div class="reanalyze">
      <button type="button" class="btn sm" disabled={busy || pending} aria-describedby={hintId} onClick={() => void run()}>
        Re-analyze now
      </button>
      <p class="sr-only" id={hintId}>
        Applies new settings to the games you already have.
      </p>
      <p class="muted small reanalyze-status" role="status">
        {status?.ok ? status.text : null}
      </p>
      {status && !status.ok ? (
        <p class="error" role="alert">
          {status.text}
        </p>
      ) : null}
    </div>
  );
}
