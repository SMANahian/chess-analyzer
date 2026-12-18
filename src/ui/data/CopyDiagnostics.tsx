// "Copy diagnostics" with its outcome in place (Your data, Help › I found a bug).
import type { JSX } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { collectDiagnostics } from '../components/diagnostics';
import { copyText } from '../components/hooks';
import '../styles/data.css';

export function CopyDiagnostics({ class: cls = 'btn small' }: { class?: string }): JSX.Element {
  const [status, setStatus] = useState<{ text: string; error?: boolean } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>();
  useEffect(() => () => clearTimeout(timer.current), []);
  const copy = async (): Promise<void> => {
    clearTimeout(timer.current);
    try {
      await copyText(await collectDiagnostics());
      setStatus({ text: 'Copied' });
      timer.current = setTimeout(() => setStatus(null), 4000);
    } catch {
      setStatus({ text: 'Couldn’t copy. Try again.', error: true });
    }
  };
  return (
    <div class="backup-control copy-diagnostics">
      <button type="button" class={cls} onClick={() => void copy()}>
        Copy diagnostics
      </button>
      <p class={status?.error ? 'error small' : 'muted small'} role="status">
        {status?.text ?? ''}
      </p>
    </div>
  );
}
