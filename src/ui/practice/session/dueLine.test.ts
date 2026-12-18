import { describe, expect, it } from 'vitest';
import { dueLine } from './dueLine';

const NOW = 1_800_000_000_000;
const HOUR = 3_600_000;

describe('dueLine', () => {
  it('counts due positions', () => {
    expect(dueLine({ dueReviews: 1 }, NOW)).toBe('1 position due.');
    expect(dueLine({ dueReviews: 4, nextDue: NOW + HOUR }, NOW)).toBe('4 positions due.');
  });

  it('else says when the next review is', () => {
    expect(dueLine({ dueReviews: 0, nextDue: NOW + 4 * HOUR }, NOW)).toBe('No reviews due. Next review in 4 hours.');
    expect(dueLine({ dueReviews: 0 }, NOW)).toBe('No reviews due.');
  });
});
