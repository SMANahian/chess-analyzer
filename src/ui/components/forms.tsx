// Form building blocks: Field, Segmented (radio group), Toggle (switch), RangeField, Choice (select),
// SettingsGroup (a disclosure of related settings) and FileButton. Their look is in styles/controls.css.
// A `hint` is never shown: it is the control's accessible description (screen readers read it after
// the label). What a sighted user needs to know goes in a Tip next to the label.
import type { ComponentChildren, JSX, Ref } from 'preact';
import { useId, useRef, useState } from 'preact/hooks';

export interface FieldProps {
  label: ComponentChildren;
  /** Id of the control inside (for the <label for>). */
  htmlFor: string;
  /** Screen-reader description (not shown). */
  hint?: ComponentChildren;
  error?: ComponentChildren;
  children: ComponentChildren;
}

/** Label + control + error. Give the control aria-describedby={`${htmlFor}-hint`} when there is a (screen-reader only) hint. */
export function Field({ label, htmlFor, hint, error, children }: FieldProps): JSX.Element {
  return (
    <div class="field">
      <label class="field-label" for={htmlFor}>
        {label}
      </label>
      {children}
      {error ? (
        <p class="error field-error" id={`${htmlFor}-error`} role="alert">
          {error}
        </p>
      ) : hint ? (
        <p class="sr-only" id={`${htmlFor}-hint`}>
          {hint}
        </p>
      ) : null}
    </div>
  );
}

export interface SegmentedOption<T extends string> {
  value: T;
  label: ComponentChildren;
  /** Screen-reader description of the option (not shown): the radio's accessible description. */
  hint?: ComponentChildren;
}

export interface SegmentedProps<T extends string> {
  /** Group label (the legend). */
  label: ComponentChildren;
  options: readonly SegmentedOption<T>[];
  value: T;
  onChange(value: T): void;
  /** Visually hide the legend. */
  hideLabel?: boolean;
  disabled?: boolean;
  /** Options share the full width. */
  full?: boolean;
}

/** One choice of 2–5, as native radios (arrow keys move between them) in a tray. */
export function Segmented<T extends string>({ label, options, value, onChange, hideLabel, disabled, full }: SegmentedProps<T>): JSX.Element {
  const name = useId();
  return (
    <fieldset class="segmented-field" disabled={disabled}>
      <legend class={hideLabel ? 'sr-only' : 'field-label'}>{label}</legend>
      <div class={full ? 'segmented full' : 'segmented'}>
        {options.map((o, i) => {
          const hintId = o.hint ? `${name}-hint-${i}` : undefined;
          return (
            <label key={o.value}>
              <input type="radio" name={name} value={o.value} checked={o.value === value} aria-describedby={hintId} onChange={() => onChange(o.value)} />
              {o.label}
              {o.hint ? (
                <span class="sr-only" id={hintId} aria-hidden="true">
                  {o.hint}
                </span>
              ) : null}
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}

export interface ToggleProps {
  checked: boolean;
  onChange(checked: boolean): void;
  label: ComponentChildren;
  /** Screen-reader description (not shown). */
  hint?: ComponentChildren;
  disabled?: boolean;
}

/** On/off switch (a checkbox with role="switch"), its label on the right. */
export function Toggle({ checked, onChange, label, hint, disabled }: ToggleProps): JSX.Element {
  const id = useId();
  return (
    <label class="check">
      <input
        type="checkbox"
        role="switch"
        class="switch"
        checked={checked}
        disabled={disabled}
        aria-describedby={hint ? `${id}-hint` : undefined}
        onChange={e => onChange(e.currentTarget.checked)}
      />
      <span>{label}</span>
      {hint ? (
        <span class="sr-only" id={`${id}-hint`}>
          {hint}
        </span>
      ) : null}
    </label>
  );
}

export interface RangeFieldProps {
  label: ComponentChildren;
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange(value: number): void;
  /** Formats the value shown next to the label, e.g. v => v === 0 ? 'Auto' : `${v} workers`. */
  format?(value: number): string;
  /** Screen-reader description (not shown). */
  hint?: ComponentChildren;
  disabled?: boolean;
}

/** Slider with its value shown; commits on release (onChange) and previews while dragging. */
export function RangeField({ label, value, min, max, step = 1, onChange, format = String, hint, disabled }: RangeFieldProps): JSX.Element {
  const id = useId();
  const [draft, setDraft] = useState<number | null>(null);
  const shown = draft ?? value;
  const pct = max > min ? ((shown - min) / (max - min)) * 100 : 0;
  return (
    <div class="range-field">
      <div>
        <label for={id}>{label}</label>
        <output for={id}>{format(shown)}</output>
      </div>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={shown}
        disabled={disabled}
        style={`--pct: ${pct}%`}
        aria-valuetext={format(shown)}
        aria-describedby={hint ? `${id}-hint` : undefined}
        onInput={e => setDraft(Number(e.currentTarget.value))}
        onChange={e => {
          setDraft(null);
          onChange(Number(e.currentTarget.value));
        }}
      />
      {hint ? (
        <p class="sr-only" id={`${id}-hint`}>
          {hint}
        </p>
      ) : null}
    </div>
  );
}

export interface ChoiceOption<T extends string | number> {
  value: T;
  label: string;
}

export interface ChoiceProps<T extends string | number> {
  label: ComponentChildren;
  value: T;
  options: readonly ChoiceOption<T>[];
  onChange(value: T): void;
  /** Screen-reader description (not shown). */
  hint?: ComponentChildren;
  disabled?: boolean;
}

/** A setting with a list: the label left, the native <select> right. */
export function Choice<T extends string | number>({ label, value, options, onChange, hint, disabled }: ChoiceProps<T>): JSX.Element {
  const id = useId();
  return (
    <div class="choice">
      <label for={id}>{label}</label>
      <select
        id={id}
        value={String(value)}
        disabled={disabled}
        aria-describedby={hint ? `${id}-hint` : undefined}
        onChange={e => {
          const option = options[e.currentTarget.selectedIndex];
          if (option) onChange(option.value);
        }}
      >
        {options.map(o => (
          <option key={String(o.value)} value={String(o.value)}>
            {o.label}
          </option>
        ))}
      </select>
      {hint ? (
        <span class="sr-only" id={`${id}-hint`}>
          {hint}
        </span>
      ) : null}
    </div>
  );
}

export interface SettingsGroupProps {
  title: ComponentChildren;
  children: ComponentChildren;
  /** Starts open. */
  open?: boolean;
}

/** Related settings behind a native disclosure, inside Advanced settings ("Playback", "Board"). */
export function SettingsGroup({ title, children, open }: SettingsGroupProps): JSX.Element {
  return (
    <details open={open}>
      <summary>{title}</summary>
      <div>{children}</div>
    </details>
  );
}

export interface FileButtonProps {
  onFile(file: File): void;
  accept?: string;
  children: ComponentChildren;
  /** Button classes, default 'btn'. */
  class?: string;
  disabled?: boolean;
  /** Id of the button (a page can focus it, e.g. `?games=pgn`). */
  id?: string;
  buttonRef?: Ref<HTMLButtonElement>;
  'aria-describedby'?: string;
}

/** A button that opens the file picker. */
export function FileButton({
  onFile,
  accept,
  children,
  class: cls = 'btn',
  disabled,
  id,
  buttonRef,
  'aria-describedby': describedBy,
}: FileButtonProps): JSX.Element {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <button
        type="button"
        id={id}
        ref={buttonRef}
        class={cls}
        disabled={disabled}
        aria-describedby={describedBy}
        onClick={() => input.current?.click()}
      >
        {children}
      </button>
      <input
        ref={input}
        type="file"
        accept={accept}
        hidden
        onChange={e => {
          const file = e.currentTarget.files?.[0];
          e.currentTarget.value = ''; // picking the same file again still fires
          if (file) onFile(file);
        }}
      />
    </>
  );
}
