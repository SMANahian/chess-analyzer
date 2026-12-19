// The openings book (opening names), loaded once and retryable after a failure.
import { useEffect, useState } from 'preact/hooks';
import { loadOpeningBook, type OpeningBook } from '../../core/openings';

export type BookState = { book: OpeningBook } | { error: string } | null;

export function useOpeningBook(): [BookState, () => void] {
  const [state, setState] = useState<BookState>(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let live = true;
    setState(null);
    loadOpeningBook().then(
      book => live && setState({ book }),
      (err: unknown) => {
        console.error('The openings book failed to load', err);
        if (live) setState({ error: 'Couldn’t load opening names.' });
      },
    );
    return () => {
      live = false;
    };
  }, [attempt]);
  return [state, () => setAttempt(n => n + 1)];
}
