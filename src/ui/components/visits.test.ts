import { describe, expect, it } from 'vitest';
import { SESSION_GAP_MS, nextVisitState } from './visits';

const H = 3_600_000;

describe('nextVisitState', () => {
  it('starts with no previous visit', () => {
    expect(nextVisitState(undefined, 1000)).toEqual({ previous: 0, current: 1000 });
  });

  it('keeps the comparison point within a session', () => {
    const s = { previous: 100 * H, current: 120 * H };
    expect(nextVisitState(s, 122 * H)).toBe(s);
    expect(nextVisitState(s, 120 * H + SESSION_GAP_MS - 1)).toBe(s);
  });

  it('moves on at a new visit', () => {
    expect(nextVisitState({ previous: 0, current: 100 * H }, 120 * H)).toEqual({ previous: 100 * H, current: 120 * H });
    expect(nextVisitState({ previous: 50 * H, current: 100 * H }, 100 * H + SESSION_GAP_MS)).toEqual({
      previous: 100 * H,
      current: 100 * H + SESSION_GAP_MS,
    });
  });

  it('takes a custom gap', () => {
    expect(nextVisitState({ previous: 0, current: 0 }, 2 * H, 2 * H)).toEqual({ previous: 0, current: 2 * H });
  });
});
