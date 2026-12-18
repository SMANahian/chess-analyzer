// The board's sounds in e2e/mistakes.spec.ts: counts the AudioContexts a page creates and the clips
// it starts (the app plays decoded clips through AudioBufferSourceNode.start, src/ui/sound.ts).
import type { Page } from '@playwright/test';

export interface SoundCounts {
  contexts: number;
  clips: number;
}

type CountedWindow = Window & { __sounds?: SoundCounts };

/** Counts on every document the page loads from now on (call it before the page loads). */
export async function countSounds(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const counts: SoundCounts = { contexts: 0, clips: 0 };
    (window as CountedWindow).__sounds = counts;
    if (typeof AudioContext === 'undefined') return;
    window.AudioContext = new Proxy(AudioContext, {
      construct(target, args) {
        counts.contexts++;
        return Reflect.construct(target, args) as object;
      },
    });
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (this: AudioBufferSourceNode, ...args: Parameters<AudioBufferSourceNode['start']>): void {
      counts.clips++;
      start.apply(this, args);
    };
  });
}

/** What countSounds counted on the current document. */
export function soundCounts(page: Page): Promise<SoundCounts> {
  return page.evaluate(() => (window as CountedWindow).__sounds ?? { contexts: -1, clips: -1 });
}
