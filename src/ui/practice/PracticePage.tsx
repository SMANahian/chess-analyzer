// Practice (#/), in the main bundle: Connect without an own profile, else practice starts on load
// (PracticeSession). `?settings=1` opens Connect's Analysis settings; with a profile, Analysis settings
// live in Mistakes › Your games, so it redirects there.
import type { JSX } from 'preact';
import { useEffect } from 'preact/hooks';
import { href, navigate, type PageProps } from '../router';
import * as store from '../../state/store';
import { Connect } from './Connect';
import { PracticeSession } from './PracticeSession';
import '../styles/practice.css';

const MIXED: Readonly<Record<string, string>> = {};

export default function PracticePage({ route }: PageProps): JSX.Element | null {
  const self = store.selfProfile.value;
  const toSettings = !!self && route.query.settings === '1';
  useEffect(() => {
    if (toSettings) navigate(href('leaks', undefined, { games: 'settings' }), { replace: true });
  }, [toSettings]);
  if (!self) return <Connect route={route} />;
  if (toSettings) return null;
  return <PracticeSession key={self.id} query={MIXED} />;
}
