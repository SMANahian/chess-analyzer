// Board sounds, ported from OpenMoves (src/practice/sound.ts). The clips are synthesized by
// scripts/render-board-sounds.mjs into src/ui/audio/ and imported as hashed same-origin files (never
// inlined: a data: fetch would break the CSP). Web Audio starts in a user gesture (unlockAudio), decodes
// each clip once, and reuses the buffers.
import captureUrl from './audio/capture.wav';
import moveUrl from './audio/move.wav';
import softCaptureUrl from './audio/soft-capture.wav';
import softMoveUrl from './audio/soft-move.wav';
import type { SoundSet } from '../core/types';
import * as store from '../state/store';

export type { SoundSet } from '../core/types';

const CLIPS: Readonly<Record<SoundSet, { move: string; capture: string }>> = {
  standard: { move: moveUrl, capture: captureUrl },
  soft: { move: softMoveUrl, capture: softCaptureUrl },
};
/** Wrong moves use the move clip, slowed down. */
const WRONG_RATE = 0.78;
/** The preview plays the capture clip this long after the move clip (seconds). */
const PREVIEW_GAP_S = 0.45;

let context: AudioContext | undefined;
const samples = new Map<string, Promise<AudioBuffer | null>>();
const active = new Set<AudioBufferSourceNode>();
/** Bumped by stopSounds: clips still loading for an older generation stay silent. */
let generation = 0;

function sample(ctx: AudioContext, url: string): Promise<AudioBuffer | null> {
  const cached = samples.get(url);
  if (cached) return cached;
  const pending = fetch(url)
    .then(response => {
      if (!response.ok) throw new Error('Could not load a board sound');
      return response.arrayBuffer();
    })
    .then(data => ctx.decodeAudioData(data))
    .catch(() => {
      samples.delete(url); // a later gesture may retry
      return null;
    });
  samples.set(url, pending);
  return pending;
}

/** Starts Web Audio inside a user gesture and warms both clips of `set` before the first move. */
export function unlockAudio(set: SoundSet = 'standard'): void {
  try {
    if (typeof AudioContext === 'undefined') return;
    context ??= new AudioContext();
    if (context.state === 'suspended') void context.resume().catch(() => undefined);
    void sample(context, CLIPS[set].move);
    void sample(context, CLIPS[set].capture);
  } catch {
    // Sound is optional; some browsers block audio.
  }
}

/** unlockAudio with the user's settings; every link or button that starts a session calls it in its click handler. */
export function unlockForSession(): void {
  const s = store.settings.value;
  if (s.sound) unlockAudio(s.soundSet);
}

/** Silences everything playing or about to play. */
export function stopSounds(): void {
  generation++;
  for (const source of active) source.stop();
  active.clear();
}

function play(ctx: AudioContext, buffer: AudioBuffer, volume: number, delay = 0, rate = 1): void {
  const source = ctx.createBufferSource();
  const gain = ctx.createGain();
  gain.gain.value = Number.isFinite(volume) ? Math.max(0, Math.min(1, volume / 100)) : 1;
  source.buffer = buffer;
  source.playbackRate.value = rate;
  source.connect(gain).connect(ctx.destination);
  active.add(source);
  source.onended = () => active.delete(source);
  source.start(ctx.currentTime + delay);
}

/** The capture clip when `san` contains "x", otherwise the move clip; a wrong move plays the move clip slower. */
export async function playMove(san: string, set: SoundSet = 'standard', wrong = false, volume = 100): Promise<void> {
  const ctx = context;
  if (!ctx) return;
  const id = generation;
  const clip = !wrong && san.includes('x') ? CLIPS[set].capture : CLIPS[set].move;
  const buffer = await sample(ctx, clip);
  if (!buffer || id !== generation || ctx.state !== 'running') return;
  play(ctx, buffer, volume, 0, wrong ? WRONG_RATE : 1);
}

/** The move clip, then the capture clip 0.45 s later (the sound settings' preview). */
export async function previewSounds(set: SoundSet, volume = 100): Promise<void> {
  stopSounds();
  unlockAudio(set);
  const ctx = context;
  if (!ctx) return;
  const id = generation;
  const [tap, take] = await Promise.all([sample(ctx, CLIPS[set].move), sample(ctx, CLIPS[set].capture)]);
  if (id !== generation || ctx.state !== 'running') return;
  if (tap) play(ctx, tap, volume);
  if (take) play(ctx, take, volume, PREVIEW_GAP_S);
}

export interface BoardSound {
  /** Plays a move with the current settings (nothing when sound is off). */
  play(san: string, wrong?: boolean): void;
  /** unlockForSession, for a gesture inside a board area: a pointerdown, or the move itself (cheap to repeat). */
  unlock(): void;
}

const boardSound: BoardSound = {
  play(san, wrong = false) {
    const s = store.settings.value;
    if (s.sound) void playMove(san, s.soundSet, wrong, s.volume);
  },
  unlock: unlockForSession,
};

/** Sound for a board: reads the settings at each call, so a change applies to the next move. */
export function useBoardSound(): BoardSound {
  return boardSound;
}
