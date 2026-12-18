// How a position starts (spec §4.3 item 3; OM TrainingControls.tsx:72–100): "Before a new position" and
// "Before a review", saved at once and used from the next position.
import type { JSX } from 'preact';
import { START_MODES, type Settings, type StartMode } from '../../core/types';
import { Choice, type ChoiceOption } from '../components/forms';
import { runAction } from '../components/hooks';
import * as store from '../../state/store';

export const START_LABELS: Readonly<Record<StartMode, string>> = {
  replay1: 'Replay your last move',
  replay3: 'Replay your last 3 moves',
  watch: 'Watch from the start',
  warmup: 'Warm up from the start',
  direct: 'Go straight to the position',
};

export const START_OPTIONS: readonly ChoiceOption<StartMode>[] = START_MODES.map(value => ({ value, label: START_LABELS[value] }));

const save = (patch: Partial<Settings>): void => void runAction(() => store.updateSettings(patch));

export function StartOptions(): JSX.Element {
  const s = store.settings.value;
  return (
    <div class="start-options">
      <Choice<StartMode> label="Before a new position" value={s.newStart} options={START_OPTIONS} onChange={newStart => save({ newStart })} />
      <Choice<StartMode> label="Before a review" value={s.reviewStart} options={START_OPTIONS} onChange={reviewStart => save({ reviewStart })} />
    </div>
  );
}
