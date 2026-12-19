// Type a move instead of dragging: SAN ('Nf3', '0-0', 'e8=N') or UCI, with the legal moves as suggestions.
// Enter submits standard UCI. The keyboard / screen-reader way to play on the Board.
import type { JSX, Ref } from 'preact';
import { useId, useMemo, useState } from 'preact/hooks';
import { legalMoves, parseTypedMove } from './moves';

export interface MoveInputProps {
  /** Position the move is played in. */
  fen: string;
  onSubmit(uci: string): void;
  disabled?: boolean;
  /**
   * Not accepting a move right now (e.g. while the last one is checked), but keeps focus: the field
   * becomes read-only instead of disabled, so keyboard users don't lose their place.
   */
  readOnly?: boolean;
  /** A move is being checked (aria-busy). */
  busy?: boolean;
  /** Label, default 'Type a move'. */
  label?: string;
  /** Default 'Type a move'. */
  placeholder?: string;
  /** Hide the label visually (default true: the placeholder says the same; screen readers still hear it). */
  hideLabel?: boolean;
  /** OpenMoves' compact entry: the Play button shows only while the field has text. */
  compact?: boolean;
  inputRef?: Ref<HTMLInputElement>;
}

export function MoveInput({
  fen,
  onSubmit,
  disabled,
  readOnly,
  busy,
  label = 'Type a move',
  placeholder = 'Type a move',
  hideLabel = true,
  compact = false,
  inputRef,
}: MoveInputProps): JSX.Element {
  const id = useId();
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const moves = useMemo(() => legalMoves(fen), [fen]);
  const inactive = disabled || readOnly;

  const submit = (e: Event): void => {
    e.preventDefault();
    if (inactive) return;
    const value = text.trim();
    if (!value) {
      // Play stays enabled, as in OpenMoves: with nothing typed it just goes to the field.
      (e.currentTarget as HTMLFormElement | null)?.querySelector('input')?.focus();
      return;
    }
    const uci = parseTypedMove(fen, value);
    if (!uci) {
      setError(`“${value}” isn’t a legal move here.`);
      return;
    }
    setError(null);
    setText('');
    onSubmit(uci);
  };

  return (
    <form class={`move-input${compact ? ' compact' : ''}`} noValidate onSubmit={submit}>
      <label for={id} class={hideLabel ? 'sr-only' : 'field-label'}>
        {label}
      </label>
      <div class="move-input-row">
        <input
          id={id}
          ref={inputRef}
          class="input"
          type="text"
          inputMode="text"
          autoComplete="off"
          autoCapitalize="off"
          autoCorrect="off"
          spellcheck={false}
          list={`${id}-moves`}
          placeholder={placeholder}
          value={text}
          disabled={disabled}
          readOnly={readOnly}
          aria-busy={busy ? 'true' : undefined}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-error` : undefined}
          onInput={e => {
            setText(e.currentTarget.value);
            if (error) setError(null);
          }}
        />
        {compact && !text.trim() ? null : (
          <button type="submit" class="btn" disabled={inactive}>
            Play
          </button>
        )}
      </div>
      <datalist id={`${id}-moves`}>
        {moves.map(m => (
          <option key={m.uci} value={m.san} />
        ))}
      </datalist>
      {error ? (
        <p class="error" id={`${id}-error`} role="alert">
          {error}
        </p>
      ) : null}
    </form>
  );
}
