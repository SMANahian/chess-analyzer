// document.title per view, so each route identifies itself (browser tabs, history, screen readers).
import type { Route, RouteName } from './router';

export const APP_NAME = 'Chess Analyzer';
/** The title of the landing page (same as index.html). */
export const HOME_TITLE = `${APP_NAME} — find and fix your opening mistakes`;

/** The name of each route's page; settings and about show only during their redirects. */
export const PAGE_NAMES: Readonly<Record<RouteName, string>> = {
  home: 'Practice',
  train: 'Practice',
  leaks: 'Mistakes',
  openings: 'Openings',
  scout: 'Scout',
  data: 'Your data',
  settings: 'Settings',
  about: 'Practice',
  'not-found': 'Page not found',
};

export interface TitleContext {
  /** An own profile exists (otherwise home is the landing page, Connect). */
  hasProfile: boolean;
  /** The mistake selected at #/leaks/<id>, as written in a sentence ('2…c4??'). */
  leak?: string;
  /** The scouted player shown at #/scout/<id>. */
  scout?: string;
}

/**
 * '2…c4?? · Mistakes — Chess Analyzer', 'Practice — Chess Analyzer' (the trainer never names the habit),
 * and the landing title on Connect.
 */
export function pageTitle(r: Route, ctx: TitleContext): string {
  if (r.name === 'home' && !ctx.hasProfile) return HOME_TITLE;
  const page = PAGE_NAMES[r.name];
  const detail = r.name === 'leaks' ? ctx.leak : r.name === 'scout' ? ctx.scout : undefined;
  return detail ? `${detail} · ${page} — ${APP_NAME}` : `${page} — ${APP_NAME}`;
}
