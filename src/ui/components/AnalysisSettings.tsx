// ▸ Analysis settings (moved from the old Settings page): Depth and Games kept per account on Connect
// (compact); everything, including Advanced and Re-analyze now, in Mistakes › Your games (spec §4.5.3).
// Every control saves at once through store.updateSettings and works without a profile.
import type { JSX } from 'preact';
import { useId, useState } from 'preact/hooks';
import * as store from '../../state/store';
import type { AnalysisPreset, Settings } from '../../core/types';
import { friendlyError } from './errors';
import { Choice, RangeField, Segmented, Toggle, type ChoiceOption, type SegmentedOption } from './forms';
import { formatCount } from './format';
import { runAction } from './hooks';
import { Icon } from './Icon';

export const PRESETS: readonly SegmentedOption<AnalysisPreset>[] = [
  { value: 'quick', label: 'Quick', hint: 'Fastest. Fine on phones; may miss subtle slips.' },
  { value: 'standard', label: 'Standard', hint: 'Recommended. Reliable verdicts in a few minutes.' },
  { value: 'thorough', label: 'Thorough', hint: 'Deeper checks. Best on a laptop; takes longer.' },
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
  /** The disclosure starts open (`?settings=1`, `?games=settings`). */
  open?: boolean;
}

export function AnalysisSettings({ compact = false, open = false }: AnalysisSettingsProps): JSX.Element {
  const s = store.settings.value;
  return (
    <details class="analysis-settings" open={open}>
      <summary>Analysis settings</summary>
      <div class="analysis-settings-body">
        <Segmented<AnalysisPreset> label="Depth" options={PRESETS} value={s.preset} onChange={preset => save({ preset })} />
        <Choice<number>
          label="Games kept per account"
          value={s.gamesPerAccount}
          options={GAMES_PER_ACCOUNT}
          hint="Your most recent standard games. The first update starts with the newest 300 so results come quickly."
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
      <Toggle
        label="Update games automatically"
        hint="When you open the app and the last update is older than 6 hours."
        checked={s.autoSync}
        onChange={autoSync => save({ autoSync })}
      />
      <details class="settings-advanced">
        <summary>Advanced</summary>
        <div class="settings-advanced-body">
          <RangeField
            label="Moves analyzed per game"
            min={10}
            max={40}
            step={2}
            value={s.openingPlies}
            format={v => `first ${Math.round(v / 2)} moves`}
            hint="Each side’s first moves. More moves find later mistakes but take longer."
            onChange={openingPlies => save({ openingPlies })}
          />
          <Choice<number>
            label="Confirm depth"
            value={s.depthOverride}
            options={CONFIRM_DEPTHS}
            hint="The depth used to confirm a suspected mistake (Standard uses 14). Each extra level takes about 1.5 times as long."
            onChange={depthOverride => save({ depthOverride })}
          />
          <RangeField
            label="Engine workers"
            min={0}
            max={workers}
            value={Math.min(s.engineWorkers, workers)}
            format={v => (v === 0 ? 'Automatic' : `${v} ${v === 1 ? 'worker' : 'workers'}`)}
            hint="Parallel Stockfish copies (about 70 MB of memory each). Automatic uses fewer on phones."
            onChange={engineWorkers => save({ engineWorkers })}
          />
        </div>
      </details>
      <ReanalyzeNow />
    </>
  );
}

/** ↻ Re-analyze now, with an inline status instead of a toast. */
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
      setStatus(f.kind === 'aborted' ? null : { ok: false, text: `${f.title}. ${f.text}` });
    } finally {
      setPending(false);
    }
  };
  return (
    <div class="reanalyze">
      <button type="button" class="btn positive" disabled={busy || pending} aria-describedby={hintId} onClick={() => void run()}>
        <Icon name="refresh" size={18} /> Re-analyze now
      </button>
      <p class="note" id={hintId}>
        Applies new settings to the games you already have.
      </p>
      <p class="note reanalyze-status" role="status">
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
