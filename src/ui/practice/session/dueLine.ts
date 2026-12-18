// The completion card's fact line (OM:37): how many positions are due, else when the next review is.
// Pure.
import { plural } from '../../components/format';
import { untilText } from '../../components/trainFlow';
import type { PracticeCounts } from '../../../state/store';

/** "4 positions due." or "No reviews due. Next review in 3 hours." */
export function dueLine(c: Pick<PracticeCounts, 'dueReviews' | 'nextDue'>, now: number): string {
  if (c.dueReviews > 0) return `${plural(c.dueReviews, 'position')} due.`;
  return `No reviews due.${c.nextDue !== undefined ? ` Next review ${untilText(c.nextDue, now)}.` : ''}`;
}
