// "Delete all data…" as a small state machine (spec §4.8.4, ported from OpenMoves' DeleteDialog):
// warn → confirm (type "delete") → deleting → done, or failed → try again. Back returns to warn and
// clears what was typed.

export type DeleteStep = 'warn' | 'confirm' | 'deleting' | 'failed';

export interface DeleteState {
  step: DeleteStep;
  typed: string;
}

export type DeleteEvent =
  | { type: 'continue' }
  | { type: 'back' }
  | { type: 'type'; text: string }
  | { type: 'submit' }
  | { type: 'failed' };

export const CONFIRM_WORD = 'delete';

export const INITIAL_DELETE: DeleteState = { step: 'warn', typed: '' };

/** The confirmation word, ignoring case and surrounding spaces. */
export const confirmMatches = (typed: string): boolean => typed.trim().toLowerCase() === CONFIRM_WORD;

/** Whether "Delete all data" (or "Try again") may run now. */
export const canDelete = (s: DeleteState): boolean => (s.step === 'confirm' || s.step === 'failed') && confirmMatches(s.typed);

export function deleteReducer(s: DeleteState, e: DeleteEvent): DeleteState {
  switch (e.type) {
    case 'continue':
      return s.step === 'warn' ? { step: 'confirm', typed: '' } : s;
    case 'back':
      return s.step === 'confirm' || s.step === 'failed' ? INITIAL_DELETE : s;
    case 'type':
      return s.step === 'confirm' || s.step === 'failed' ? { step: 'confirm', typed: e.text } : s;
    case 'submit':
      return canDelete(s) ? { ...s, step: 'deleting' } : s;
    case 'failed':
      return s.step === 'deleting' ? { ...s, step: 'failed' } : s;
  }
}

/** The dialog's title for a step. */
export const deleteTitle = (step: DeleteStep): string => (step === 'warn' ? 'Delete all Chess Analyzer data?' : 'Confirm deletion');
