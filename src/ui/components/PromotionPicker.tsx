// Promotion choice over the board, OpenMoves style: a scrim with four round buttons (queen, knight,
// rook, bishop) in a row; the queen is focused first, and Esc or a click outside cancels. Pieces reuse
// chessground's piece CSS (cburnett), hence `.cg-wrap`. `.promotion` marks a move in progress:
// NextButton ignores its keys while it is shown.
import { createElement, type JSX } from 'preact';
import { useEffect, useRef } from 'preact/hooks';
import type { Role, SquareName } from 'chessops/types';
import type { Color } from '../../core/types';

const ROLES: readonly Role[] = ['queen', 'knight', 'rook', 'bishop'];
const NAMES: Readonly<Record<string, string>> = { queen: 'Queen', knight: 'Knight', rook: 'Rook', bishop: 'Bishop' };

export interface PromotionPickerProps {
  /** The promotion square (kept for callers; the OpenMoves picker is centred on the board). */
  dest: SquareName;
  color: Color;
  /** The board's orientation (kept for callers). */
  orientation: Color;
  /** null = cancelled. */
  onPick(role: Role | null): void;
}

export function PromotionPicker({ color, onPick }: PromotionPickerProps): JSX.Element {
  const first = useRef<HTMLButtonElement>(null);
  useEffect(() => first.current?.focus(), []);
  const onKeyDown = (e: KeyboardEvent): void => {
    if (e.key === 'Escape') {
      e.preventDefault();
      onPick(null);
    }
  };
  return (
    <div class="promo promotion cg-wrap" role="dialog" aria-label="Promote to" onKeyDown={onKeyDown} onClick={() => onPick(null)}>
      {ROLES.map((role, i) => (
        <button
          key={role}
          ref={i === 0 ? first : undefined}
          type="button"
          class="promo-choice"
          aria-label={NAMES[role]}
          onClick={e => {
            e.stopPropagation();
            onPick(role);
          }}
        >
          {createElement('piece', { class: `${role} ${color}` })}
        </button>
      ))}
    </div>
  );
}
