// The trainer's ▸ Practice settings (OM:26): the start options, then the Settings
// card's content (Playback speed and ▸ Advanced settings). Changes apply from the next position.
import type { JSX } from 'preact';
import { SettingsBody } from '../PracticeSettings';
import { StartOptions } from '../StartOptions';

export function LiveSettings(): JSX.Element {
  return (
    <div class="drill-settings">
      <StartOptions />
      <SettingsBody />
    </div>
  );
}
