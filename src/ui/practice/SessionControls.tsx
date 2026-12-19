// The header's Sound switch while a board page shows: set in a layout effect whenever the setting
// changes, cleared on unmount.
import { useLayoutEffect } from 'preact/hooks';
import { pageControls } from '../components/shellSlots';
import { playMove, stopSounds, unlockAudio } from '../sound';
import * as store from '../../state/store';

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

/** Shows Sound in the header while the calling page is mounted. */
export function useSoundControl(): void {
  const sound = store.settings.value.sound;
  useLayoutEffect(() => {
    pageControls.value = { sound, onToggleSound: toggleSound };
  }, [sound]);
  useLayoutEffect(
    () => () => {
      pageControls.value = null;
    },
    [],
  );
}
