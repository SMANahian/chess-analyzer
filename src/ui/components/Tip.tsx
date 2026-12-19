// A circled "i" that explains something while it is pointed at or focused, or after a tap.
import type { ComponentChildren, JSX } from 'preact';
import { useId, useRef } from 'preact/hooks';

export function Tip({ label, children }: { label: string; children: ComponentChildren }): JSX.Element {
  const id = `tip${useId().replace(/[^\w-]/g, '')}`;
  const tip = useRef<HTMLSpanElement>(null);
  const toggle = (open: boolean): void => {
    try {
      tip.current?.togglePopover(open);
    } catch {
      // Not connected yet, or no popover support: the label still names it.
    }
  };
  const show = (): void => toggle(true);
  const hide = (): void => toggle(false);
  return (
    <>
      <button
        type="button"
        class="tip-button"
        aria-label={label}
        aria-describedby={id}
        style={`anchor-name: --${id}`}
        onClick={show}
        onFocus={show}
        onBlur={hide}
        onMouseEnter={show}
        onMouseLeave={hide}
      >
        i
      </button>
      <span ref={tip} id={id} popover="auto" class="tip-text" style={`position-anchor: --${id}`}>
        {children}
      </span>
    </>
  );
}
