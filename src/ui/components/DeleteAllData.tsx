// "Delete all data…" (spec §4.8.4, ported from OpenMoves' DeleteDialog): step 1 lists what is saved
// with Cancel focused, step 2 asks to type "delete". Used by Your data and by the crash-recovery
// screen, so it relies on neither the toast host nor the training views.
import type { JSX } from 'preact';
import { useEffect, useId, useReducer, useRef, useState } from 'preact/hooks';
import * as store from '../../state/store';
import { BackupControl } from '../data/BackupControl';
import { DataDialog } from '../data/DataDialog';
import { canDelete, deleteReducer, deleteTitle, INITIAL_DELETE } from '../data/deleteSteps';
import { deleteContents } from '../data/inventory';
import { blockKeyRepeat } from './buttons';

/** The default after deleting: reload to `#/?deleted=1`, so every in-memory cache starts fresh. */
export function reloadAfterDelete(): void {
  location.hash = '#/?deleted=1';
  location.reload();
}

export interface DeleteAllDataProps {
  /** After the data was deleted (default: reloadAfterDelete). */
  onDeleted?(): void;
  /** Classes of the opening button, default 'btn danger-outline'. */
  class?: string;
}

export function DeleteAllData({ onDeleted = reloadAfterDelete, class: cls = 'btn danger-outline' }: DeleteAllDataProps): JSX.Element {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" class={cls} aria-haspopup="dialog" onClick={() => setOpen(true)} onKeyDown={blockKeyRepeat}>
        Delete all data…
      </button>
      {open ? <DeleteDialog onDeleted={onDeleted} onClose={() => setOpen(false)} /> : null}
    </>
  );
}

function DeleteDialog({ onDeleted, onClose }: { onDeleted(): void; onClose(): void }): JSX.Element {
  const [state, dispatch] = useReducer(deleteReducer, INITIAL_DELETE);
  const [contents, setContents] = useState<readonly string[] | null>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const submit = useRef<HTMLButtonElement>(null);
  const describeId = useId();
  const inputId = useId();
  const formId = useId();
  const { step } = state;
  const busy = step === 'deleting';

  useEffect(() => {
    let live = true;
    store.dataInventory().then(
      inv => live && setContents(deleteContents(inv.profiles)),
      () => live && setContents(deleteContents(null)),
    );
    return () => {
      live = false;
    };
  }, []);

  useEffect(() => {
    if (step === 'warn') cancel.current?.focus();
    else if (step === 'confirm') input.current?.focus();
    else if (step === 'failed') submit.current?.focus();
  }, [step]);

  const remove = async (): Promise<void> => {
    if (!canDelete(state)) return;
    dispatch({ type: 'submit' });
    try {
      await store.clearData();
    } catch (err) {
      console.error('Deleting all data failed', err);
      dispatch({ type: 'failed' });
      return;
    }
    onDeleted();
    // The default reloads the page: keep "Deleting…" up until it goes.
    if (onDeleted !== reloadAfterDelete) onClose();
  };

  if (step === 'warn') {
    return (
      <DataDialog title={deleteTitle(step)} describedBy={describeId} busy={false} onClose={onClose} focus={cancel}>
        <div class="ask-body">
          <p id={describeId}>
            <strong>This can’t be undone.</strong>
          </p>
          {contents ? (
            <ul class="delete-all-list">
              {contents.map(t => (
                <li key={t}>{t}</li>
              ))}
            </ul>
          ) : null}
          {store.otherTabBusy.value ? <p class="warn">Close other Chess Analyzer tabs first.</p> : null}
          <BackupControl label="Back up first" />
        </div>
        <footer class="dialog-foot">
          <button ref={cancel} type="button" class="btn" onClick={onClose}>
            Cancel
          </button>
          <button type="button" class="btn danger-outline" onClick={() => dispatch({ type: 'continue' })} onKeyDown={blockKeyRepeat}>
            Continue
          </button>
        </footer>
      </DataDialog>
    );
  }

  return (
    <DataDialog title={deleteTitle(step)} busy={busy} onClose={onClose} focus={input}>
      <form
        id={formId}
        class="ask-body data-confirm"
        onSubmit={e => {
          e.preventDefault();
          void remove();
        }}
      >
        <label for={inputId}>
          Type <strong>delete</strong> to confirm
        </label>
        <input
          ref={input}
          id={inputId}
          class="input"
          type="text"
          value={state.typed}
          disabled={busy}
          autoComplete="off"
          autoCapitalize="none"
          autoCorrect="off"
          spellcheck={false}
          onInput={e => dispatch({ type: 'type', text: e.currentTarget.value })}
        />
        {busy ? (
          <p class="muted" role="status">
            Deleting…
          </p>
        ) : null}
        {step === 'failed' ? (
          <p class="error" role="alert">
            Couldn’t delete your data.
          </p>
        ) : null}
      </form>
      <footer class="dialog-foot">
        <button type="button" class="btn ghost" disabled={busy} onClick={() => dispatch({ type: 'back' })}>
          Back
        </button>
        <button type="button" class="btn" disabled={busy} onClick={onClose}>
          Cancel
        </button>
        <button ref={submit} type="submit" form={formId} class="btn danger" disabled={!canDelete(state)} onKeyDown={blockKeyRepeat}>
          {step === 'failed' ? 'Try again' : 'Delete all data'}
        </button>
      </footer>
    </DataDialog>
  );
}
