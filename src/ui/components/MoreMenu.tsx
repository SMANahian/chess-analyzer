// The ⋯ menu: a button that opens a short list of actions (generalised from OpenMoves'
// src/ui/RepertoireMenu.tsx). Roving focus with ↓ ↑ Home End; Esc closes and returns focus to the
// button; Tab or a click outside closes.
import { Fragment, type JSX } from 'preact';
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { Icon } from './Icon';

export interface MoreMenuItem {
  label: string;
  /** Runs after the menu closed (for links too, before the browser follows them). */
  onSelect(): void;
  danger?: boolean;
  /** Renders the item as a link. */
  href?: string;
  /** Opens `href` in a new tab ("↗" is added to the label). */
  external?: boolean;
  /** A divider line above this item. */
  separatorBefore?: boolean;
}

export interface MoreMenuProps {
  /** Names the button and the menu (default 'More actions'). */
  label?: string;
  items: readonly MoreMenuItem[];
  class?: string;
}

export function MoreMenu({ label = 'More actions', items, class: cls }: MoreMenuProps): JSX.Element {
  const [open, setOpen] = useState(false);
  const menuId = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const startAtEnd = useRef(false);

  const close = (refocus: boolean): void => {
    setOpen(false);
    if (refocus) trigger.current?.focus();
  };
  const focusItem = (index: number): void => {
    const list = menu.current?.querySelectorAll<HTMLElement>('[role=menuitem]');
    if (list?.length) list[(index + list.length) % list.length]?.focus();
  };
  useLayoutEffect(() => {
    if (open) focusItem(startAtEnd.current ? -1 : 0);
  }, [open]);
  useEffect(() => {
    if (!open) return;
    const outside = (event: Event): void => {
      const target = event.target as Node;
      if (!menu.current?.contains(target) && !trigger.current?.contains(target)) setOpen(false);
    };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('focusin', outside);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('focusin', outside);
    };
  }, [open]);

  const onItemKey = (i: number) => (e: KeyboardEvent): void => {
    if (e.key === 'Escape') close(true);
    else if (e.key === 'ArrowDown') focusItem(i + 1);
    else if (e.key === 'ArrowUp') focusItem(i - 1);
    else if (e.key === 'Home') focusItem(0);
    else if (e.key === 'End') focusItem(-1);
    else if (e.key === 'Tab') return setOpen(false);
    else return;
    e.preventDefault();
    e.stopPropagation();
  };

  return (
    <div class={`more-menu${cls ? ` ${cls}` : ''}`}>
      <button
        type="button"
        class="btn sm more-trigger"
        ref={trigger}
        aria-label={label}
        title={label}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={() => {
          startAtEnd.current = false;
          setOpen(!open);
        }}
        onKeyDown={e => {
          if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
          e.preventDefault();
          startAtEnd.current = e.key === 'ArrowUp';
          setOpen(true);
        }}
      >
        <Icon name="dots" />
      </button>
      {open ? (
        <div ref={menu} id={menuId} role="menu" aria-label={label}>
          {items.map((item, i) => {
            const cls = item.danger ? 'menu-item danger-text' : 'menu-item';
            // Focus goes back to the button for links too: the item is gone once the menu closes, and a
            // new tab or a same-page link would otherwise leave focus on the page body. A link to another
            // page moves focus to <main> after this (the shell's focus on navigation).
            const select = (): void => {
              close(true);
              item.onSelect();
            };
            return (
              <Fragment key={`${i}:${item.label}`}>
                {item.separatorBefore ? <div role="separator" class="menu-separator" /> : null}
                {item.href ? (
                  <a
                    role="menuitem"
                    tabIndex={-1}
                    class={cls}
                    href={item.href}
                    {...(item.external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
                    onClick={select}
                    onKeyDown={onItemKey(i)}
                  >
                    {item.label}
                    {item.external ? <span aria-hidden="true"> ↗</span> : null}
                    {item.external ? <span class="sr-only"> (opens in a new tab)</span> : null}
                  </a>
                ) : (
                  <button type="button" role="menuitem" tabIndex={-1} class={cls} onClick={select} onKeyDown={onItemKey(i)}>
                    {item.label}
                  </button>
                )}
              </Fragment>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}
