// Small uppercase word badges: NEW, REVIEW, RETRY, EXTRA PRACTICE, statuses (spec §5.5 `.badge`).
// Badges are words, never color alone.
import type { ComponentChildren, JSX } from 'preact';

export type BadgeTone = 'new' | 'due' | 'neutral' | 'danger' | 'good' | 'outline';

const TONE_CLASS: Readonly<Record<BadgeTone, string>> = {
  new: 'reason-new',
  due: 'reason-due',
  neutral: '',
  danger: 'badge-danger',
  good: 'badge-good',
  outline: 'badge-outline',
};

export interface BadgeProps {
  /** new = blue (NEW), due = amber (REVIEW, RETRY), neutral = grey (WARM-UP, EXTRA PRACTICE, PREP DRILL). */
  tone: BadgeTone;
  children: ComponentChildren;
  title?: string;
  class?: string;
}

export const badgeClass = (tone: BadgeTone, extra?: string): string => ['badge', TONE_CLASS[tone], extra].filter(Boolean).join(' ');

export function Badge({ tone, children, title, class: cls }: BadgeProps): JSX.Element {
  return (
    <span class={badgeClass(tone, cls)} title={title}>
      {children}
    </span>
  );
}
