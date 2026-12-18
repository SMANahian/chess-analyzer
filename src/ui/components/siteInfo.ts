// Facts about the site used by the footer, Help and the recovery screens: links, the shipped licence
// files and the privacy promise. Pure (no DOM); `shippedUrl` resolves against Vite's BASE_URL.

export const SOURCE_URL = 'https://github.com/SMANahian/chess-analyzer';
export const ISSUES_URL = `${SOURCE_URL}/issues`;
/** The design, some CSS and the board-sound generator are adapted from OpenMoves, by the same author. */
export const OPENMOVES_URL = 'https://github.com/OpenMoves/openmoves.github.io';

/** Licence texts shipped with the app (next to index.html), so they are available offline and match the build. */
export const SHIPPED_LICENSES = 'THIRD-PARTY-LICENSES.md';
export const ENGINE_LICENSE = 'engine/COPYING.txt';

/** A file shipped with the build, relative to the app's base (works under any sub-path). */
export const shippedUrl = (path: string, base: string = import.meta.env.BASE_URL): string =>
  `${base.endsWith('/') ? base : `${base}/`}${path}`;

export const PRIVACY_TEXT =
  'Your games, mistakes and progress are stored only in this browser. The app downloads your public games from Lichess and Chess.com. No accounts, no analytics.';

/** One credit line, rendered as `${lead} ${name}${after} (${license})`: "Analysis by Stockfish 19 (GPL-3.0)". */
export interface Credit {
  /** Text before the name, e.g. 'Analysis by'. */
  lead: string;
  name: string;
  href?: string;
  /** Text right after the name, e.g. ' by the same author'. */
  after?: string;
  license?: string;
  /** Where the licence text is: a path shipped with the build (resolve it with shippedUrl). */
  licenseHref?: string;
}

/** The footer's Credits list and Help's "Credits and licenses" (spec §3.3), in display order. */
export const CREDITS: readonly Credit[] = [
  { lead: 'Analysis by', name: 'Stockfish 19', href: 'https://stockfishchess.org', license: 'GPL-3.0', licenseHref: ENGINE_LICENSE },
  { lead: 'Board by', name: 'Lichess chessground', href: 'https://github.com/lichess-org/chessground', license: 'GPL-3.0+' },
  { lead: 'Chess logic by', name: 'chessops', href: 'https://github.com/niklasf/chessops', license: 'GPL-3.0+' },
  { lead: 'Pieces:', name: 'cburnett', license: 'GPL-2.0+' },
  { lead: 'Opening names:', name: 'lichess-org/chess-openings', href: 'https://github.com/lichess-org/chess-openings', license: 'CC0' },
  { lead: 'Board sounds: synthesized with a generator adapted from', name: 'OpenMoves', href: OPENMOVES_URL },
  { lead: 'Design and some CSS adapted from', name: 'OpenMoves', href: OPENMOVES_URL, after: ' by the same author' },
];

export const NOT_AFFILIATED = 'Not affiliated with Lichess or Chess.com.';
