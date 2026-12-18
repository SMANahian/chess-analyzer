import { describe, expect, it } from 'vitest';
import { ARROW_COLORS, BRUSHES, animationMs, arrowFromUci, type ArrowColor } from './Board';

describe('arrow brushes', () => {
  it('every ArrowColor has a brush (chessground throws on an unknown brush name)', () => {
    for (const c of ARROW_COLORS) expect(BRUSHES[c], c).toBeDefined();
    expect(new Set(ARROW_COLORS).size).toBe(ARROW_COLORS.length);
  });
  it('gives each brush its own marker key (the dashed arrows are styled by marker id)', () => {
    const keys = ARROW_COLORS.map(c => BRUSHES[c].key);
    expect(new Set(keys).size).toBe(keys.length);
    expect(BRUSHES.habit.key).toBe('habit');
    expect(BRUSHES.theirs.key).toBe('theirs');
  });
  it('uses the literal arrow colors, opacities and width', () => {
    const colors: Record<ArrowColor, string> = {
      best: '#15781b',
      habit: '#2354ad',
      theirs: '#855006',
      green: '#15781B',
      red: '#882020',
      blue: '#003088',
      yellow: '#e68f00',
    };
    for (const c of ARROW_COLORS) expect(BRUSHES[c].color, c).toBe(colors[c]);
    expect(BRUSHES.best.opacity).toBe(0.8);
    expect(BRUSHES.habit.opacity).toBe(0.85);
    expect(BRUSHES.theirs.opacity).toBe(0.85);
    for (const c of ARROW_COLORS) expect(BRUSHES[c].lineWidth).toBe(10);
  });
  it('keeps hand-drawn arrows at chessground’s .6 (board.css shows the shapes layer at full opacity)', () => {
    for (const c of ['green', 'red', 'blue', 'yellow'] as const) expect(BRUSHES[c].opacity, c).toBe(0.6);
  });
  it('builds arrows with these colors from standard UCI', () => {
    expect(arrowFromUci('g8f6', 'best')).toEqual({ from: 'g8', to: 'f6', color: 'best' });
    expect(arrowFromUci('e2e4', 'theirs')?.color).toBe('theirs');
  });
});

describe('animationMs', () => {
  it('animates pieces in 220 ms divided by the playback speed', () => {
    expect(animationMs()).toBe(220);
    expect(animationMs(2)).toBe(110);
    expect(animationMs(0.5)).toBe(440);
    expect(animationMs(1.5)).toBe(147);
  });
  it('falls back to normal speed for nonsense', () => {
    expect(animationMs(0)).toBe(220);
    expect(animationMs(-1)).toBe(220);
    expect(animationMs(Number.NaN)).toBe(220);
  });
});
