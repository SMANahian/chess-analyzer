// The frame of the restore and delete dialogs, ported from OpenMoves' DataPage Modal: a native modal
// <dialog class="dialog ask data-dialog"> named by its h2. It opens on mount and closes on unmount;
// focus goes to `focus` when it opens and back to the opener when it closes. Esc closes it unless busy.
import type { ComponentChildren, JSX, RefObject } from 'preact';
import { useId, useLayoutEffect, useRef } from 'preact/hooks';
import '../styles/data.css';

export interface DataDialogProps {
  title: string;
  /** Id of the element that describes the dialog. */
  describedBy?: string;
  /** While busy, Esc does nothing (and a dialog the browser closes anyway is reopened). */
  busy: boolean;
  onClose(): void;
  /** Receives focus when the dialog opens. */
  focus: RefObject<HTMLElement | null>;
  children: ComponentChildren;
}

export function DataDialog({ title, describedBy, busy, onClose, focus, children }: DataDialogProps): JSX.Element {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const latest = useRef({ busy, onClose });
  latest.current = { busy, onClose };
  const unmounting = useRef(false);

  useLayoutEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    if (!dialog.open) dialog.showModal();
    focus.current?.focus();
    // Esc twice in a row can close a dialog without a cancel event (Chrome's close watcher).
    const onNativeClose = (): void => {
      if (unmounting.current) return;
      if (latest.current.busy) dialog.showModal();
      else latest.current.onClose();
    };
    dialog.addEventListener('close', onNativeClose);
    return () => {
      unmounting.current = true;
      dialog.removeEventListener('close', onNativeClose);
      if (dialog.open) dialog.close();
      if (opener?.isConnected) opener.focus();
    };
    // Opens once; later steps move focus themselves.
  }, []);

  return (
    <dialog
      ref={ref}
      class="dialog ask data-dialog"
      aria-labelledby={titleId}
      aria-describedby={describedBy}
      onCancel={e => {
        e.preventDefault();
        if (!latest.current.busy) latest.current.onClose();
      }}
    >
      <div class="dialog-inner">
        <h2 id={titleId}>{title}</h2>
        {children}
      </div>
    </dialog>
  );
}
