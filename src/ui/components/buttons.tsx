// CopyButton, and blockKeyRepeat for buttons that must not fire again while a key is held.
import type { ComponentChildren, JSX } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { copyText, toast } from './hooks';
import { messageOf } from './errors';

export interface CopyButtonProps {
  /** Text to copy, or a (possibly async) producer called on click. */
  text: string | (() => string | Promise<string>);
  label?: ComponentChildren;
  /** Button classes, default 'btn sm'. */
  class?: string;
}

/** Copies text to the clipboard and confirms with "Copied" for 2 s. */
export function CopyButton({ text, label = 'Copy', class: cls = 'btn sm' }: CopyButtonProps): JSX.Element {
  const [state, setState] = useState<'idle' | 'busy' | 'done'>('idle');
  const timer = useRef<ReturnType<typeof setTimeout>>();
  useEffect(() => () => clearTimeout(timer.current), []);
  const onClick = async (): Promise<void> => {
    setState('busy');
    try {
      await copyText(typeof text === 'string' ? text : await text());
      setState('done');
      clearTimeout(timer.current);
      timer.current = setTimeout(() => setState('idle'), 2000);
    } catch (err) {
      setState('idle');
      toast('error', `Couldn’t copy: ${messageOf(err)}`);
    }
  };
  return (
    <button type="button" class={cls} onClick={onClick} disabled={state === 'busy'} aria-live="polite">
      {state === 'done' ? 'Copied' : label}
    </button>
  );
}

/** keydown handler for buttons that must not be activated by key auto-repeat (holding Enter or Space). */
export function blockKeyRepeat(e: KeyboardEvent): void {
  if (e.repeat && (e.key === 'Enter' || e.key === ' ')) e.preventDefault();
}
