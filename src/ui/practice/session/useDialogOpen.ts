// Whether any <dialog> is open on the page (auto-advance pauses while one is, spec §4.4.4 step 6).
import { useEffect, useState } from 'preact/hooks';

const anyOpen = (): boolean => typeof document !== 'undefined' && document.querySelector('dialog[open]') !== null;

export function useDialogOpen(): boolean {
  const [open, setOpen] = useState(anyOpen);
  useEffect(() => {
    if (typeof MutationObserver !== 'function') return;
    const observer = new MutationObserver(() => setOpen(anyOpen()));
    observer.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['open'] });
    setOpen(anyOpen());
    return () => observer.disconnect();
  }, []);
  return open;
}
