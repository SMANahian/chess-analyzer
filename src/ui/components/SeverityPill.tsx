// Severity badge: glyph + word (never color alone). Book choices and borderline verdicts are labelled too.
import type { JSX } from 'preact';
import type { Mistake, Severity } from '../../core/types';
import { badgeClass, type BadgeTone } from './Badge';

export const SEVERITY_GLYPH: Readonly<Record<Severity, string>> = { inaccuracy: '?!', mistake: '?', blunder: '??' };
export const SEVERITY_WORD: Readonly<Record<Severity, string>> = { inaccuracy: 'Inaccuracy', mistake: 'Mistake', blunder: 'Blunder' };

const SEVERITY_TONE: Readonly<Record<Severity, BadgeTone>> = { blunder: 'danger', mistake: 'due', inaccuracy: 'neutral' };

const BORDERLINE_TITLE = 'Borderline: the difference is within engine noise';

export interface SeverityBadgeProps {
  mistake: Pick<Mistake, 'severity' | 'kind' | 'confidence'>;
  /** Glyph only, for dense rows; screen readers still hear the word. A borderline verdict gets a dashed edge. */
  compact?: boolean;
}

/**
 * "?? Blunder" (danger), "? Mistake" (amber), "?! Inaccuracy" (neutral), "Book choice" (neutral), and a separate
 * neutral outline "Borderline" badge next to the severity for low-confidence verdicts (spec §4.5.5).
 */
export function SeverityBadge({ mistake, compact = false }: SeverityBadgeProps): JSX.Element {
  if (mistake.kind === 'book') {
    return (
      <span class={badgeClass('neutral', 'sev-book')} title="A named opening move that the engine dislikes">
        {compact ? 'Book' : 'Book choice'}
      </span>
    );
  }
  const { severity } = mistake;
  const word = SEVERITY_WORD[severity];
  const borderline = mistake.confidence === 'low';
  const severityBadge = (
    <span
      class={badgeClass(SEVERITY_TONE[severity], `sev-${severity}${borderline && compact ? ' is-borderline' : ''}`)}
      title={borderline && compact ? `${word}. ${BORDERLINE_TITLE}` : word}
    >
      <span class="badge-glyph" aria-hidden="true">
        {SEVERITY_GLYPH[severity]}
      </span>
      <span class={compact ? 'sr-only' : undefined}>
        {` ${word}`}
        {borderline && compact ? ', borderline' : null}
      </span>
    </span>
  );
  if (!borderline || compact) return severityBadge;
  return (
    <span class="badge-group">
      {severityBadge}
      <span class="sr-only">, </span>
      <span class={badgeClass('outline', 'sev-borderline')} title={BORDERLINE_TITLE}>
        Borderline
      </span>
    </span>
  );
}

/** The old name, kept as an alias (spec §6.1). */
export const SeverityPill = SeverityBadge;
