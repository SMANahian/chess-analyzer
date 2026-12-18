// Helpers for e2e/practice.spec.ts: opening the example report, reading the trainer's current position,
// and picking a demo mistake whose warm-up asks for at least two of your moves.
import type { Locator, Page } from '@playwright/test';
import type { Mistake } from '../../../src/core/types';
import { moveLabel } from '../../../src/ui/components/format';
import { legalMoves } from '../../../src/ui/components/moves';
import { cardSpec, flaggedKeysOf, routePlan, warmupAccepts, type TurnStep } from '../../../src/ui/components/trainFlow';
import { expect, openApp } from '../app';
import { demo } from '../fixtures';

const selfId = (): string => {
  const self = demo.profiles.find(p => p.kind === 'self');
  if (!self) throw new Error('the example report has no own profile');
  return self.id;
};

/** The example report's own mistakes (every status: one-position links reach them all). */
export const demoMistakes = (): Mistake[] => demo.mistakes.filter(m => m.profileId === selfId());

export function demoMistake(shortId: string): Mistake {
  const m = demoMistakes().find(x => x.shortId === shortId);
  if (!m) throw new Error(`no example mistake ${shortId}`);
  return m;
}

/**
 * Opens the example report: Connect's "See an example report". Connect goes away once the report is
 * stored, while its positions are still loading into the page; a reload then opens it complete (pages
 * render only once the data is loaded). Without Connect (the development server before the Practice
 * page existed) it loads the example through the store module instead.
 */
export async function openExample(page: Page): Promise<void> {
  await openApp(page);
  await expect(page.locator('main#main')).not.toBeEmpty();
  const button = page.getByRole('button', { name: 'See an example report' });
  if ((await button.count()) > 0) {
    await button.click();
    await expect(button).toBeHidden({ timeout: 30_000 });
    await page.reload();
    await expect(page.locator('main#main')).not.toBeEmpty();
  } else {
    const loaded = await page.evaluate(async () => {
      try {
        const path = '/src/state/store.ts';
        const store = (await import(/* @vite-ignore */ path)) as { loadDemo(): Promise<void> };
        await store.loadDemo();
        return true;
      } catch {
        return false;
      }
    });
    if (!loaded) throw new Error('No "See an example report" button: the Practice page (Connect) is missing.');
  }
}

/** Whether the Practice overview (P2a's PracticePage) exists in this build. */
export async function hasPracticeOverview(page: Page): Promise<boolean> {
  await page.goto('/#/');
  await expect(page.locator('main#main')).not.toBeEmpty();
  const text = (await page.locator('main#main').textContent()) ?? '';
  return !/This page isn’t available yet|Coming soon/.test(text);
}

/** A move as the trainer writes it ('6…e5'). */
export const moveText = (fen: string, uci: string): string => moveLabel(fen, uci);

export const taskCard = (page: Page): Locator => page.locator('section.drill-task');
export const trainerBoard = (page: Page): Locator => page.locator('.drill-board .board');

/** Waits for the task card to reach a phase of the card loop (data-phase: ask, turn, auto, done…). */
export async function waitForPhase(page: Page, phase: string, timeout = 20_000): Promise<void> {
  await expect(taskCard(page)).toHaveAttribute('data-phase', phase, { timeout });
}

/** The mistake on the task card. */
export async function currentMistake(page: Page): Promise<Mistake> {
  const id = await taskCard(page).getAttribute('data-short-id');
  if (!id) throw new Error('no position on the task card');
  return demoMistake(id);
}

export interface WarmupPick {
  mistake: Mistake;
  /** Your moves the warm-up asks for, in order. */
  turns: TurnStep[];
  /** Plies auto-played (at 2×) before the first turn: everything up to your last recorded mistake. */
  prelude: number;
  /** A legal move at the first turn that isn't the game's (and doesn't transpose to it). */
  wrong: string;
}

/**
 * A demo mistake whose warm-up asks for ≥ `minTurns` of your moves after the last ply that is one of
 * your recorded mistakes. Prefers one with such a ply (so the warm-up starts with the 2× prelude), then
 * the shortest warm-up.
 */
export function warmupMistake(minTurns = 2): WarmupPick {
  const ms = demoMistakes();
  const picks: WarmupPick[] = [];
  for (const m of ms) {
    const plan = routePlan(cardSpec(m), 'warmup', { flaggedKeys: flaggedKeysOf(ms, selfId(), m.id) });
    const turns = plan.steps.filter((s): s is TurnStep => s.kind === 'turn');
    const first = turns[0];
    if (plan.mode !== 'warmup' || turns.length < minTurns || !first) continue;
    const step0 = plan.steps[0];
    const prelude = step0?.kind === 'auto' && step0.fast ? step0.ucis.length : 0;
    const wrong = legalMoves(first.fen)
      .map(x => x.uci)
      .find(u => !warmupAccepts(first.fen, u, first.nextKey));
    if (wrong) picks.push({ mistake: m, turns, prelude, wrong });
  }
  picks.sort((a, b) => Number(b.prelude > 0) - Number(a.prelude > 0) || a.turns.length - b.turns.length);
  const pick = picks[0];
  if (!pick) throw new Error(`no example mistake with a warm-up of ${minTurns}+ moves`);
  return pick;
}
