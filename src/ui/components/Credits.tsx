// The credits list (footer ▸ Credits, Help › Credits and licenses), rendered from siteInfo.CREDITS.
// Licence files shipped with the build open in a new tab, so a running practice session stays put.
import type { JSX } from 'preact';
import { CREDITS, NOT_AFFILIATED, SHIPPED_LICENSES, shippedUrl, type Credit } from './siteInfo';

function NewTab(): JSX.Element {
  return <span class="sr-only"> (opens in a new tab)</span>;
}

/** "Analysis by Stockfish 19 (GPL-3.0)", with the name and the licence linked where known. */
export function CreditLine({ credit: c }: { credit: Credit }): JSX.Element {
  const licence = c.license ? (
    c.licenseHref ? (
      <a href={shippedUrl(c.licenseHref)} target="_blank" rel="noopener">
        {c.license}
        <NewTab />
      </a>
    ) : (
      c.license
    )
  ) : null;
  return (
    <>
      {c.lead}{' '}
      {c.href ? (
        <a href={c.href} target="_blank" rel="noopener noreferrer">
          {c.name}
          <NewTab />
        </a>
      ) : (
        c.name
      )}
      {c.after ?? ''}
      {licence ? <> ({licence})</> : null}
    </>
  );
}

/** Every credit, then "All licenses" and the not-affiliated line. */
export function CreditsList({ class: cls = 'credits-list' }: { class?: string }): JSX.Element {
  return (
    <ul class={cls}>
      {CREDITS.map(c => (
        <li key={`${c.lead} ${c.name}`}>
          <CreditLine credit={c} />
        </li>
      ))}
      <li>
        <a href={shippedUrl(SHIPPED_LICENSES)} target="_blank" rel="noopener">
          All licenses
          <NewTab />
        </a>
      </li>
      <li>{NOT_AFFILIATED}</li>
    </ul>
  );
}
