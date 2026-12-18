// Ref-based port of OpenMoves' useAutoAdvance (src/practice/useAutoAdvance.ts).
import { useLayoutEffect, useRef } from 'preact/hooks';

/**
 * Calls `cb` once, `delay` ms after `delay` became a number; null means no timer. Each question owns its
 * timer: changing `delay` (or setting it to null, as a manual Next does) retires the pending call in the
 * same commit, including a callback already queued. `cb` may change between renders without restarting
 * the timer; the latest one runs.
 */
export function useAutoAdvance(delay: number | null, cb: () => void): void {
  const latest = useRef(cb);
  latest.current = cb;
  useLayoutEffect(() => {
    if (delay === null) return;
    let active = true;
    const id = setTimeout(() => {
      if (active) latest.current();
    }, delay);
    return () => {
      active = false;
      clearTimeout(id);
    };
  }, [delay]);
}
