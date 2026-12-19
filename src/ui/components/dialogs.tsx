// Questions that need an answer before something is replaced or removed, ported from OpenMoves
// (src/ui/dialogs.tsx). ask() and confirm() can be called from anywhere; the one <DialogHost/> in the
// shell shows the questions, one at a time.
import type { ComponentChildren, JSX } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';

export interface AskChoice {
  id: string;
  label: string;
  /** filled: the answer; danger: a filled red button; subtle: Cancel. */
  kind?: 'filled' | 'danger' | 'subtle';
}

export interface Question {
  title: string;
  body: ComponentChildren;
  /** Shown left to right; the last one is the default and takes focus. Esc answers null. */
  choices: AskChoice[];
}

interface Pending {
  q: Question;
  resolve(id: string | null): void;
}

let show: ((p: Pending) => void) | null = null;

/** Resolves with the id of the chosen answer, or null for Esc (and when no DialogHost is mounted). */
export function ask(q: Question): Promise<string | null> {
  return new Promise(resolve => (show ? show({ q, resolve }) : resolve(null)));
}

/** A two-choice question: Cancel, then `ok` (the default; red with `danger`). */
export async function confirm(opts: { title: string; body: ComponentChildren; ok: string; danger?: boolean }): Promise<boolean> {
  const id = await ask({
    title: opts.title,
    body: opts.body,
    choices: [
      { id: 'cancel', label: 'Cancel', kind: 'subtle' },
      { id: 'ok', label: opts.ok, kind: opts.danger ? 'danger' : 'filled' },
    ],
  });
  return id === 'ok';
}

export function DialogHost(): JSX.Element | null {
  const [queue, setQueue] = useState<Pending[]>([]);
  const ref = useRef<HTMLDialogElement>(null);
  /** Where focus was before the first question opened; it goes back there afterwards. */
  const opener = useRef<HTMLElement | null>(null);
  const current = queue[0] ?? null;

  useEffect(() => {
    show = p => setQueue(q => [...q, p]);
    return () => {
      show = null;
    };
  }, []);

  useEffect(() => {
    const d = ref.current;
    if (!current || !d || d.open) return;
    if (!opener.current && document.activeElement instanceof HTMLElement) opener.current = document.activeElement;
    d.showModal();
  }, [current]);

  const answer = (id: string | null): void => {
    if (!current) return;
    current.resolve(id);
    // Closing and reopening for the next question lets its default answer take focus.
    ref.current?.close();
    if (queue.length === 1) {
      const back = opener.current;
      opener.current = null;
      if (back?.isConnected && (document.activeElement === document.body || document.activeElement === null)) back.focus();
    }
    setQueue(q => q.slice(1));
  };

  if (!current) return null;
  const last = current.q.choices.length - 1;
  return (
    <dialog
      ref={ref}
      class="dialog ask"
      aria-labelledby="ask-title"
      aria-describedby="ask-body"
      onCancel={e => {
        e.preventDefault();
        answer(null);
      }}
    >
      <div class="dialog-inner">
        <h2 id="ask-title">{current.q.title}</h2>
        <div id="ask-body" class="ask-body">
          {current.q.body}
        </div>
        <footer class="dialog-foot">
          {current.q.choices.map((c, i) => (
            <button key={c.id} type="button" class={`btn${c.kind === 'danger' ? ' danger filled' : c.kind ? ` ${c.kind}` : ''}`} autoFocus={i === last} onClick={() => answer(c.id)}>
              {c.label}
            </button>
          ))}
        </footer>
      </div>
    </dialog>
  );
}
