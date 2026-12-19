// #/train: the session the query asks for (PracticeSession). A new query builds a new session.
// Without an own profile, an own kind of session shows Connect (a prep drill needs none).
import type { JSX } from 'preact';
import type { PageProps } from '../router';
import * as store from '../../state/store';
import { Connect } from './Connect';
import { PracticeSession } from './PracticeSession';
import { sessionKindOf } from './sessionQueue';

export default function SessionPage({ route: r }: PageProps): JSX.Element {
  const self = store.selfProfile.value;
  const kind = sessionKindOf(r.query);
  if (!self && kind !== 'prep' && kind !== 'one-prep') return <Connect route={r} />;
  // A new query (a session button) or another profile is a new session: Trainer state never carries over.
  const key = `${self?.id ?? ''}?${new URLSearchParams(r.query).toString()}`;
  return <PracticeSession key={key} query={r.query} />;
}
