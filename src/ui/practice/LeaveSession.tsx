// Leaving a running session through a shell link (spec §2.3), a port of OpenMoves' LeaveSession
// (src/practice/Trainer.tsx:314–366): the shell awaits shellSlots.leaveGuard, which this module answers
// with a dialog. The guard's promise is always settled: by a choice, by a newer question, or on unmount.
import type { JSX } from 'preact';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { leaveGuard, type LeaveGuard } from '../components/shellSlots';
import type { Saves } from './session/saves';

interface LeaveRequest {
  href: string;
  resolve(leave: boolean): void;
}

/**
 * Registers the leave guard while `active` (at least one position answered, the session not complete).
 * `request` is the open question; `answer(true)` lets the shell follow the link.
 */
export function useLeaveGuard(active: boolean): { request: LeaveRequest | null; answer(leave: boolean): void } {
  const [request, setRequest] = useState<LeaveRequest | null>(null);
  const pending = useRef<LeaveRequest | null>(null);

  const answer = (leave: boolean): void => {
    const req = pending.current;
    pending.current = null;
    setRequest(null);
    req?.resolve(leave);
  };

  useLayoutEffect(() => {
    if (!active) return;
    const guard: LeaveGuard = href =>
      new Promise<boolean>(resolve => {
        // A newer question replaces an older one, which then stays put.
        pending.current?.resolve(false);
        const req: LeaveRequest = { href, resolve };
        pending.current = req;
        setRequest(req);
      });
    leaveGuard.value = guard;
    return () => {
      if (leaveGuard.peek() === guard) leaveGuard.value = null;
    };
  }, [active]);

  // The page is going away (Back, End session): settle an open question without navigating again.
  useLayoutEffect(
    () => () => {
      pending.current?.resolve(false);
      pending.current = null;
    },
    [],
  );

  return { request, answer };
}

export interface LeaveSessionProps {
  saves: Saves;
  onStay(): void;
  onLeave(): void;
}

export function LeaveSession({ saves, onStay, onLeave }: LeaveSessionProps): JSX.Element {
  const ref = useRef<HTMLDialogElement>(null);
  const [status, setStatus] = useState<'saving' | 'saved' | 'failed'>('saving');
  const [round, setRound] = useState(0);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (!el.open) el.showModal();
    return () => {
      if (el.open) el.close();
    };
  }, []);

  useEffect(() => {
    let current = true;
    setStatus('saving');
    void saves.settled().then(ok => {
      if (current) setStatus(ok ? 'saved' : 'failed');
    });
    return () => {
      current = false;
    };
  }, [round]);

  const message =
    status === 'saving'
      ? 'Saving progress…'
      : status === 'failed'
        ? 'Couldn’t save your progress.'
        : 'Your progress is saved. This session won’t resume.';

  return (
    <dialog
      ref={ref}
      class="dialog ask leave-session"
      aria-labelledby="leave-title"
      aria-describedby="leave-message"
      onCancel={e => {
        e.preventDefault();
        onStay();
      }}
    >
      <div class="dialog-inner">
        <h2 id="leave-title">End this session?</h2>
        <div class="ask-body" id="leave-message" role="status">
          <p>{message}</p>
        </div>
        <footer class="dialog-foot">
          <button type="button" class="btn" autoFocus onClick={onStay}>
            Keep practicing
          </button>
          {status === 'failed' ? (
            <>
              <button type="button" class="btn danger" onClick={onLeave}>
                Leave without saving
              </button>
              <button
                type="button"
                class="btn primary"
                onClick={() => {
                  saves.retry();
                  setRound(r => r + 1);
                }}
              >
                Retry
              </button>
            </>
          ) : (
            <button type="button" class="btn primary" disabled={status === 'saving'} onClick={onLeave}>
              End and leave
            </button>
          )}
        </footer>
      </div>
    </dialog>
  );
}
