import { describe, expect, it } from 'vitest';
import { canDelete, confirmMatches, deleteReducer, deleteTitle, INITIAL_DELETE, type DeleteEvent, type DeleteState } from './deleteSteps';

const run = (events: DeleteEvent[], from: DeleteState = INITIAL_DELETE): DeleteState => events.reduce(deleteReducer, from);

describe('confirmMatches', () => {
  it('accepts "delete" in any case with spaces around it', () => {
    for (const typed of ['delete', 'DELETE', 'Delete', '  delete ', '\tDeLeTe\n']) expect(confirmMatches(typed)).toBe(true);
  });

  it('rejects anything else', () => {
    for (const typed of ['', 'delet', 'deletee', 'de lete', 'delete all', 'yes']) expect(confirmMatches(typed)).toBe(false);
  });
});

describe('deleteReducer', () => {
  it('goes warn → confirm → deleting once "delete" is typed', () => {
    const confirm = run([{ type: 'continue' }]);
    expect(confirm).toEqual({ step: 'confirm', typed: '' });
    expect(canDelete(confirm)).toBe(false);
    expect(run([{ type: 'submit' }], confirm)).toEqual(confirm);
    const typed = run([{ type: 'type', text: ' Delete ' }], confirm);
    expect(canDelete(typed)).toBe(true);
    expect(run([{ type: 'submit' }], typed)).toEqual({ step: 'deleting', typed: ' Delete ' });
  });

  it('Back returns to the first step and clears what was typed', () => {
    const back = run([{ type: 'continue' }, { type: 'type', text: 'delete' }, { type: 'back' }]);
    expect(back).toEqual(INITIAL_DELETE);
    expect(run([{ type: 'continue' }], back)).toEqual({ step: 'confirm', typed: '' });
  });

  it('a failure offers to try again without typing again', () => {
    const failed = run([{ type: 'continue' }, { type: 'type', text: 'delete' }, { type: 'submit' }, { type: 'failed' }]);
    expect(failed).toEqual({ step: 'failed', typed: 'delete' });
    expect(canDelete(failed)).toBe(true);
    expect(run([{ type: 'submit' }], failed).step).toBe('deleting');
    // Editing the word again goes back to the plain confirmation.
    expect(run([{ type: 'type', text: 'delet' }], failed)).toEqual({ step: 'confirm', typed: 'delet' });
  });

  it('ignores events that do not belong to the step', () => {
    expect(run([{ type: 'type', text: 'delete' }, { type: 'submit' }, { type: 'back' }, { type: 'failed' }])).toEqual(INITIAL_DELETE);
    const deleting: DeleteState = { step: 'deleting', typed: 'delete' };
    expect(run([{ type: 'continue' }, { type: 'back' }, { type: 'type', text: 'x' }, { type: 'submit' }], deleting)).toEqual(deleting);
  });

  it('titles the steps', () => {
    expect(deleteTitle('warn')).toBe('Delete all Chess Analyzer data?');
    expect(deleteTitle('confirm')).toBe('Confirm deletion');
    expect(deleteTitle('deleting')).toBe('Confirm deletion');
    expect(deleteTitle('failed')).toBe('Confirm deletion');
  });
});
