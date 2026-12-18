// Fills the shell's session topbar (spec §3.2) with data, never JSX: the session kind, the example flag
// and the sound switch, plus End session while the session runs (OpenMoves hides it on the summary).
// Set in a layout effect whenever they change, cleared on unmount.
import { useLayoutEffect, useRef } from 'preact/hooks';
import { sessionBar } from '../components/shellSlots';
import { playMove, stopSounds, unlockAudio } from '../sound';
import * as store from '../../state/store';

export interface SessionControlsProps {
  /** The session kind only: "Review", "Learn", "Extra practice", "One position", "Prep drill vs Club rival". */
  label: string;
  /** The example profile: the shell shows "Example · Review". */
  example: boolean;
  /** End session; leave it out on the completion card, which has its own Finish. */
  onEnd?(): void;
}

/** Turning sound on plays an "e4" sample; turning it off silences what is playing. */
export function toggleSound(): void {
  const s = store.settings.value;
  const on = !s.sound;
  void store.updateSettings({ sound: on });
  if (on) {
    unlockAudio(s.soundSet);
    void playMove('e4', s.soundSet, false, s.volume);
  } else {
    stopSounds();
  }
}

export function SessionControls({ label, example, onEnd }: SessionControlsProps): null {
  const sound = store.settings.value.sound;
  const end = useRef(onEnd);
  end.current = onEnd;
  const canEnd = onEnd !== undefined;
  useLayoutEffect(() => {
    sessionBar.value = { label, example, sound, onToggleSound: toggleSound, ...(canEnd ? { onEnd: () => end.current?.() } : {}) };
  }, [label, example, sound, canEnd]);
  useLayoutEffect(
    () => () => {
      sessionBar.value = null;
    },
    [],
  );
  return null;
}
