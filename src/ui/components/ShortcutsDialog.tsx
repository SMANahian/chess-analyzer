// The keyboard shortcuts dialog: "?" anywhere opens it (a single-key shortcut, so it follows the
// setting); it lists shortcuts.ts and holds the "Single-key shortcuts" switch. Mounted once by the shell.
import { signal } from '@preact/signals';
import { Fragment, type JSX } from 'preact';
import { useEffect } from 'preact/hooks';
import { Toggle } from './forms';
import { isKeyShortcut } from './gestures';
import { setShortcutsOn, shortcutsOn } from './keyboard';
import { Modal } from './Modal';
import { keyParts, shortcutGroups, type Shortcut } from './shortcuts';

const open = signal(false);

/** Opens the dialog (Help and the footer may offer a button for it). */
export function openShortcutsDialog(): void {
  open.value = true;
}

/** The keys of one row, each key name in a <kbd>. */
export function ShortcutKeys({ keys }: { keys: string }): JSX.Element {
  return (
    <span class="shortcut-keys">
      {keyParts(keys).map((p, i) => (
        <Fragment key={i}>
          {i > 0 ? ' ' : null}
          {p.key ? <kbd>{p.text}</kbd> : <span class="muted">{p.text}</span>}
        </Fragment>
      ))}
    </span>
  );
}

/** The shortcut table grouped by place (also used by Help → Keyboard shortcuts). */
export function ShortcutTable({ headingLevel = 3 }: { headingLevel?: 2 | 3 }): JSX.Element {
  const on = shortcutsOn.value;
  const Heading = headingLevel === 2 ? 'h2' : 'h3';
  return (
    <div class="shortcut-table">
      {shortcutGroups().map(g => (
        <section key={g.where} class="shortcut-group">
          <Heading>{g.where}</Heading>
          <dl>
            {g.rows.map((row: Shortcut) => (
              <div key={`${row.keys}:${row.action}`} class={`shortcut-row${row.single && !on ? ' is-off' : ''}`}>
                <dt>
                  <ShortcutKeys keys={row.keys} />
                </dt>
                <dd>
                  {row.action}
                  {row.single && !on ? <span class="muted"> (turned off)</span> : null}
                </dd>
              </div>
            ))}
          </dl>
        </section>
      ))}
    </div>
  );
}

/** The "Single-key shortcuts" switch (also in Help and Practice › Advanced settings › Keyboard). */
export function SingleKeyToggle(): JSX.Element {
  return (
    <Toggle
      label="Single-key shortcuts"
      hint="Letter keys, ? and Space. Turn them off if they get in the way of a screen reader or voice control."
      checked={shortcutsOn.value}
      onChange={setShortcutsOn}
    />
  );
}

export function ShortcutsDialog(): JSX.Element {
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key !== '?' || e.repeat || !isKeyShortcut(e, shortcutsOn.value)) return;
      e.preventDefault();
      open.value = true;
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  return (
    <Modal open={open.value} onClose={() => (open.value = false)} title="Keyboard shortcuts">
      <div class="shortcuts-dialog">
        <SingleKeyToggle />
        <ShortcutTable />
      </div>
    </Modal>
  );
}
