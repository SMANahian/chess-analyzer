// Empty / zero-result state: a short heading, at most one short line, and an optional action (text
// policy). No decorative icon.
import type { ComponentChildren, JSX } from 'preact';
import type { IconName } from './Icon';

export interface EmptyStateProps {
  /** Accepted for compatibility; no icon is drawn (text policy). */
  icon?: IconName;
  title: string;
  /** One short line at most. */
  children?: ComponentChildren;
  /** Buttons / links. */
  actions?: ComponentChildren;
  /** A class hook ('empty-success'); no longer changes anything visible. */
  tone?: 'neutral' | 'success';
  /** 1 when the empty state is the whole page (it then carries the page's h1), default 2. */
  headingLevel?: 1 | 2;
}

export function EmptyState({ title, children, actions, tone = 'neutral', headingLevel = 2 }: EmptyStateProps): JSX.Element {
  const Heading = headingLevel === 1 ? 'h1' : 'h2';
  return (
    <div class={`empty-state empty-${tone}`}>
      <Heading class="empty-title">{title}</Heading>
      {children ? <div class="empty-body">{children}</div> : null}
      {actions ? <div class="empty-actions">{actions}</div> : null}
    </div>
  );
}
