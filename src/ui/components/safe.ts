// A stored row that makes a computed view throw must not take the whole page down with it: safeRead
// falls back instead of throwing.

const reported = new WeakSet<object>();

/** read(), or `fallback` when it throws (the error is logged once). */
export function safeRead<T>(read: () => T, fallback: T): T {
  try {
    return read();
  } catch (err) {
    if (typeof err !== 'object' || err === null || !reported.has(err)) {
      if (typeof err === 'object' && err !== null) reported.add(err);
      console.error('A view of the stored data failed; showing a fallback.', err);
    }
    return fallback;
  }
}
