// The trainer's ▸ Practice settings (OM:26): the start options, Playback speed and ▸ Advanced settings,
// with the Practice page's option lists. Every change is saved at once and used from the next position.
// Hints are screen-reader descriptions only.
import type { JSX } from 'preact';
import { ADVANCE_DELAYS, NEW_PER_DAY_OPTIONS, SESSION_SIZE_OPTIONS, SETTING_RANGES, type RevealAfter, type Settings, type SoundSet } from '../../../core/types';
import { Choice, RangeField, SettingsGroup, Toggle, type ChoiceOption } from '../../components/forms';
import { runAction } from '../../components/hooks';
import { SingleKeyToggle } from '../../components/ShortcutsDialog';
import { previewSounds } from '../../sound';
import * as store from '../../../state/store';
import { REVEAL_OPTIONS, SPEED_OPTIONS, withCurrent } from '../PracticeSettings';
import { StartOptions } from '../StartOptions';

const revealOf = (v: string): RevealAfter => (v === 'auto' ? 'auto' : v === '1' ? 1 : v === '2' ? 2 : 0);
const delayLabel = (ms: number): string => (ms === 0 ? 'Automatic' : `${ms / 1000} s`);
const SOUND_OPTIONS: readonly ChoiceOption<SoundSet>[] = [
  { value: 'standard', label: 'Standard' },
  { value: 'soft', label: 'Soft' },
];

const save = (patch: Partial<Settings>): void => void runAction(() => store.updateSettings(patch));

export function LiveSettings(): JSX.Element {
  const s = store.settings.value;
  return (
    <div class="drill-settings">
      <StartOptions />
      <Choice<number> label="Playback speed" value={s.playbackSpeed} options={SPEED_OPTIONS} onChange={playbackSpeed => save({ playbackSpeed })} />
      <details class="settings-advanced">
        <summary>Advanced settings</summary>
        <div class="settings-advanced-body">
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
            <Toggle label="Board sounds" checked={s.sound} onChange={sound => save({ sound })} />
            {s.sound ? (
              <>
                <div class="sound-choice">
                  <Choice<SoundSet> label="Sound" value={s.soundSet} options={SOUND_OPTIONS} onChange={soundSet => save({ soundSet })} />
                  <button type="button" class="link small" aria-label="Preview board sounds" onClick={() => void previewSounds(s.soundSet, s.volume)}>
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
    </div>
  );
}
