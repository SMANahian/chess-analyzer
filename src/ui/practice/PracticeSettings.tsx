// The overview's Settings card (OM:05, OM:06): Playback speed, then everything else under
// ▸ Advanced settings. The trainer's ▸ Practice settings shows the same body (OM:26). Every change is
// saved at once and used from the next position. Hints are screen-reader descriptions only.
import type { JSX } from 'preact';
import {
  ADVANCE_DELAYS,
  NEW_PER_DAY_OPTIONS,
  PLAYBACK_SPEEDS,
  REVEAL_AFTER_OPTIONS,
  SESSION_SIZE_OPTIONS,
  SETTING_RANGES,
  type RevealAfter,
  type Settings,
  type SoundSet,
} from '../../core/types';
import { Choice, RangeField, SettingsGroup, Toggle, type ChoiceOption } from '../components/forms';
import { runAction } from '../components/hooks';
import { SingleKeyToggle } from '../components/ShortcutsDialog';
import { previewSounds, unlockAudio } from '../sound';
import * as store from '../../state/store';

export const SPEED_OPTIONS: readonly ChoiceOption<number>[] = PLAYBACK_SPEEDS.map(value => ({ value, label: `${value}×` }));

const REVEAL_LABELS: Readonly<Record<string, string>> = {
  auto: 'Automatic',
  1: 'After 1 wrong move',
  2: 'After 2 wrong moves',
  0: 'Only when I ask',
};
export const REVEAL_OPTIONS: readonly ChoiceOption<string>[] = REVEAL_AFTER_OPTIONS.map(v => ({
  value: String(v),
  label: REVEAL_LABELS[String(v)] ?? String(v),
}));
const revealOf = (v: string): RevealAfter => (v === 'auto' ? 'auto' : v === '1' ? 1 : v === '2' ? 2 : 0);
const delayLabel = (ms: number): string => (ms === 0 ? 'Automatic' : `${ms / 1000} s`);

const SOUND_OPTIONS: readonly ChoiceOption<SoundSet>[] = [
  { value: 'standard', label: 'Standard' },
  { value: 'soft', label: 'Soft' },
];

/** The listed values plus the current one when it isn't listed (a value restored from a backup). */
export function withCurrent(values: readonly number[], current: number, label: (v: number) => string): ChoiceOption<number>[] {
  const all = values.includes(current) ? [...values] : [...values, current].sort((a, b) => a - b);
  return all.map(value => ({ value, label: label(value) }));
}

const save = (patch: Partial<Settings>): void => void runAction(() => store.updateSettings(patch));

/**
 * Board sounds on or off. Turning them on starts Web Audio here, in the switch's own gesture (as the
 * topbar's toggle does): the trainer unlocks audio on a pointerdown, which lands before the setting changes.
 */
function switchSound(sound: boolean, set: SoundSet): void {
  save({ sound });
  if (sound) unlockAudio(set);
}

export function PracticeSettings(): JSX.Element {
  return (
    <section class="card practice-settings" aria-labelledby="practice-settings-h">
      <h2 id="practice-settings-h">Settings</h2>
      <SettingsBody />
    </section>
  );
}

/** Playback speed, then ▸ Advanced settings: the Settings card's content, and the trainer's. */
export function SettingsBody(): JSX.Element {
  const s = store.settings.value;
  return (
    <>
      <Choice<number> label="Playback speed" value={s.playbackSpeed} options={SPEED_OPTIONS} onChange={playbackSpeed => save({ playbackSpeed })} />
      <details class="practice-advanced">
        <summary>Advanced settings</summary>
        <div class="practice-groups">
          <SettingsGroup title="Sessions" open>
            <Choice<number>
              label="Positions per session"
              value={s.sessionSize}
              options={withCurrent(SESSION_SIZE_OPTIONS, s.sessionSize, String)}
              onChange={sessionSize => save({ sessionSize })}
            />
            <Choice<number>
              label="New positions per day"
              value={s.newPerDay}
              options={withCurrent(NEW_PER_DAY_OPTIONS, s.newPerDay, v => (v === 0 ? 'None (reviews only)' : String(v)))}
              onChange={newPerDay => save({ newPerDay })}
            />
          </SettingsGroup>
          <SettingsGroup title="Hints" open>
            <Toggle
              label="Show new positions first"
              hint="A new position starts with the better move shown, then comes back later in the session without help."
              checked={s.showNewAnswer}
              onChange={showNewAnswer => save({ showNewAnswer })}
            />
            <Choice<string>
              label="Show the answer"
              value={String(s.revealAfter)}
              options={REVEAL_OPTIONS}
              hint="Automatic: after 1 wrong move on a new position, 2 on a review."
              onChange={v => save({ revealAfter: revealOf(v) })}
            />
          </SettingsGroup>
          <SettingsGroup title="Board & sound" open>
            <Toggle label="Coordinates" checked={s.coordinates} onChange={coordinates => save({ coordinates })} />
            <Toggle label="Show legal moves" checked={s.showDests} onChange={showDests => save({ showDests })} />
            <Toggle label="Highlight the last move" checked={s.highlightLastMove} onChange={highlightLastMove => save({ highlightLastMove })} />
            <Toggle label="Board sounds" checked={s.sound} onChange={sound => switchSound(sound, s.soundSet)} />
            {s.sound ? (
              <>
                <div class="sound-line">
                  <Choice<SoundSet> label="Sound" value={s.soundSet} options={SOUND_OPTIONS} onChange={soundSet => save({ soundSet })} />
                  <button
                    type="button"
                    class="link sound-preview"
                    aria-label="Preview board sounds"
                    onClick={() => void previewSounds(s.soundSet, s.volume)}
                  >
                    Preview
                  </button>
                </div>
                <RangeField
                  label="Volume"
                  value={s.volume}
                  min={SETTING_RANGES.volume.min}
                  max={SETTING_RANGES.volume.max}
                  step={SETTING_RANGES.volume.step}
                  format={v => `${v}%`}
                  onChange={volume => save({ volume })}
                />
              </>
            ) : null}
          </SettingsGroup>
          <SettingsGroup title="Timing" open>
            <Toggle
              label="Advance automatically"
              hint="For Next, press →, ↓, Space or Enter."
              checked={s.autoNext}
              onChange={autoNext => save({ autoNext })}
            />
            {s.autoNext ? (
              <Choice<number>
                label="Next position"
                value={s.advanceDelay}
                options={withCurrent(ADVANCE_DELAYS, s.advanceDelay, delayLabel)}
                hint="Automatic moves on 0.8 s after a clean answer and 1.35 s after a miss or a hint."
                onChange={advanceDelay => save({ advanceDelay })}
              />
            ) : null}
          </SettingsGroup>
          <SettingsGroup title="Keyboard" open>
            <SingleKeyToggle />
          </SettingsGroup>
        </div>
      </details>
    </>
  );
}
