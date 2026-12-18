// Practice (#/, spec §4.1–§4.3): Connect without an own profile, else the overview. In the main bundle.
// `?settings=1` opens Connect's Analysis settings; with a profile, Analysis settings live in
// Mistakes › Your games, so it redirects there.
import type { JSX } from 'preact';
import { useEffect } from 'preact/hooks';
import { href, navigate, type PageProps } from '../router';
import * as store from '../../state/store';
import { Connect } from './Connect';
import { Overview } from './Overview';
import '../styles/practice.css';

export default function PracticePage({ route }: PageProps): JSX.Element | null {
  const self = store.selfProfile.value;
  const toSettings = !!self && route.query.settings === '1';
  useEffect(() => {
    if (toSettings) navigate(href('leaks', undefined, { games: 'settings' }), { replace: true });
  }, [toSettings]);
  if (!self) return <Connect route={route} />;
  if (toSettings) return null;
  return <Overview key={self.id} profile={self} />;
}
