// The card in place of the info card while no mistake is shown (spec §4.5.11, §4.7 states): one short
// line and at most one button.
import type { ComponentChildren, JSX } from 'preact';

export interface StateCardProps {
  /** The state in one short line ("No games yet."). */
  title: string;
  /** One button. */
  actions?: ComponentChildren;
  /** A polite live region (states that come and go while a job runs). */
  live?: boolean;
}

export function StateCard({ title, actions, live = false }: StateCardProps): JSX.Element {
  return (
    <section class="card mistakes-empty" aria-label={title} aria-live={live ? 'polite' : undefined}>
      <p>{title}</p>
      {actions ? <div class="mistakes-empty-actions">{actions}</div> : null}
    </section>
  );
}
