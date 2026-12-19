import { describe, expect, it } from 'vitest';
import { ARROW_COLORS, BRUSHES, animationMs, arrowFromUci, type ArrowColor } from './Board';

describe('arrow brushes', () => {
  it('every ArrowColor has a brush (chessground throws on an unknown brush name)', () => {
    for (const c of ARROW_COLORS) expect(BRUSHES[c], c).toBeDefined();
    expect(new Set(ARROW_COLORS).size).toBe(ARROW_COLORS.length);
  });
  it('gives each brush its own key', () => {
    const keys = ARROW_COLORS.map(c => BRUSHES[c].key);
    expect(new Set(keys).size).toBe(keys.length);
  });
  it('draws chessground’s arrows: the better move green, a mistake red', () => {
    const colors: Record<ArrowColor, string> = {
      best: '#15781B',
      habit: '#882020',
      theirs: '#882020',
      green: '#15781B',
      red: '#882020',
      blue: '#003088',
      yellow: '#e68f00',
    };
    for (const c of ARROW_COLORS) expect(BRUSHES[c].color, c).toBe(colors[c]);
    for (const c of ARROW_COLORS) expect(BRUSHES[c]).toMatchObject({ opacity: 1, lineWidth: 10 });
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
