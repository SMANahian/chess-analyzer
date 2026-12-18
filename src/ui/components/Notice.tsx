// Toasts (spec §3.5). <NoticeHost/> (mounted once by the app) shows store.notice; pages raise one with
// toast(kind, text, action?) from hooks.ts, e.g. toast('success', 'Snoozed for 30 days.', { label: 'Undo', run: undo }).
// A job notice that a mounted ProgressCard of the same profile already shows is dropped. <UpdatePrompt/>
// is the extra "new version" toast the shell puts in the host. <Banner/> is the inline (in-page) variant
// for persistent messages.
import type { ComponentChildren, JSX, Ref } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import * as store from '../../state/store';
import { toastFocusOf } from './hooks';
import { Icon, type IconName } from './Icon';
import { jobSurfaces, noticeCoveredBy } from './notices';
import { updatePromptVisible } from './shell';
import { sessionBar } from './shellSlots';

const ICONS: Readonly<Record<store.Notice['kind'], IconName>> = { info: 'about', success: 'check', error: 'alert' };
/** Errors stay until dismissed; others fade after a while (longer when there is an action to take). */
const AUTO_HIDE_MS = { plain: 6000, withAction: 10000 } as const;

export interface ToastViewProps {
  kind: store.Notice['kind'];
  children: ComponentChildren;
  action?: { label: string; run(): void };
  onClose?(): void;
}

/** Presentational toast (also used for the "update available" prompt). */
export function ToastView({ kind, children, action, onClose, actionRef }: ToastViewProps & { actionRef?: Ref<HTMLButtonElement> }): JSX.Element {
  return (
    <div class={`toast toast-${kind}`} role={kind === 'error' ? 'alert' : 'status'}>
      <Icon name={ICONS[kind]} class="toast-icon" />
      <div class="toast-text">{children}</div>
      {action ? (
        <button type="button" class="btn small toast-action" ref={actionRef} onClick={() => action.run()}>
          {action.label}
        </button>
      ) : null}
      {onClose ? (
        <button type="button" class="btn ghost icon small toast-close" onClick={onClose} aria-label="Dismiss">
          <Icon name="close" size={18} />
        </button>
      ) : null}
    </div>
  );
}

/**
 * Toast area; `children` are extra toasts shown above the store notice (e.g. the update prompt).
 * Auto-hide pauses while the pointer is over a toast or focus is in one. A toast raised from the
 * keyboard can take focus (toast(…, { focusAction: true })); closing it hands focus back.
 */
export function NoticeHost({ children }: { children?: ComponentChildren }): JSX.Element {
  const raised = store.notice.value;
  // A duplicate of what a mounted ProgressCard shows: cleared (in an effect, never during render).
  const covered = noticeCoveredBy(raised, jobSurfaces.value);
  const n = covered ? null : raised;
  useEffect(() => {
    if (covered && store.notice.peek() === raised) store.notice.value = null;
  }, [covered, raised]);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const region = useRef<HTMLDivElement>(null);
  const actionButton = useRef<HTMLButtonElement>(null);
  const paused = hovered || focused;
  useEffect(() => {
    if (!n || n.kind === 'error' || paused) return;
    const id = setTimeout(() => {
      if (store.notice.value === n) close(false);
    }, n.action ? AUTO_HIDE_MS.withAction : AUTO_HIDE_MS.plain);
    return () => clearTimeout(id);
  }, [n, paused]);
  useEffect(() => {
    if (n && toastFocusOf(n)?.focusAction) actionButton.current?.focus();
  }, [n]);
  /** Closes the store notice; when it held focus, focus goes back to the page instead of <body>. */
  const close = (byUser = true): void => {
    const current = store.notice.value;
    const hadFocus = !!region.current?.contains(document.activeElement);
    store.notice.value = null;
    setFocused(false);
    if (!hadFocus || !current) return;
    const target = toastFocusOf(current)?.returnFocus?.() ?? document.getElementById('main');
    if (target?.isConnected) target.focus({ preventScroll: !byUser });
  };
  return (
    <div
      class="toast-region"
      aria-live="polite"
      ref={region}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onFocusIn={() => setFocused(true)}
      onFocusOut={e => setFocused(!!e.relatedTarget && !!region.current?.contains(e.relatedTarget as Node))}
    >
      {children}
      {n ? (
        <ToastView
          kind={n.kind}
          onClose={() => close()}
          actionRef={actionButton}
          action={
            n.action
              ? {
                  label: n.action.label,
                  run: () => {
                    close();
                    n.action?.run();
                  },
                }
              : undefined
          }
        >
          {n.text}
        </ToastView>
      ) : null}
    </div>
  );
}

/**
 * "A new version of Chess Analyzer is available." with [Reload], once a new service worker waits
 * (main.tsx sets store.updateAvailable). Hidden while a job runs here or in another tab, and during a
 * practice session: reloading would drop what is held in memory. Closing it hides it until the next load.
 */
export function UpdatePrompt(): JSX.Element | null {
  const [dismissed, setDismissed] = useState(false);
  const apply = store.updateAvailable.value;
  const visible = updatePromptVisible({
    available: apply !== null,
    dismissed,
    busy: store.busy.value,
    otherTabBusy: store.otherTabBusy.value,
    sessionActive: sessionBar.value !== null,
  });
  if (!visible || !apply) return null;
  return (
    <ToastView kind="info" action={{ label: 'Reload', run: () => apply() }} onClose={() => setDismissed(true)}>
      A new version of Chess Analyzer is available.
    </ToastView>
  );
}

const BANNER_CLASS: Readonly<Record<NonNullable<BannerProps['tone']>, string>> = {
  info: 'data-notice',
  good: 'data-notice',
  warn: 'warn',
  danger: 'error-box',
};

export interface BannerProps {
  tone?: 'info' | 'warn' | 'danger' | 'good';
  icon?: IconName;
  title?: ComponentChildren;
  children?: ComponentChildren;
  actions?: ComponentChildren;
  onDismiss?(): void;
}

/** In-page message box (backup reminder, errors with a retry, explanations). */
export function Banner({ tone = 'info', icon, title, children, actions, onDismiss }: BannerProps): JSX.Element {
  const defaultIcon: IconName = tone === 'good' ? 'check' : tone === 'info' ? 'about' : 'alert';
  return (
    <div class={`banner banner-${tone} ${BANNER_CLASS[tone]}`} role={tone === 'danger' ? 'alert' : undefined}>
      <Icon name={icon ?? defaultIcon} class="banner-icon" size={22} />
      <div class="banner-main">
        {title ? <p class="banner-title">{title}</p> : null}
        {children ? <div class="banner-text">{children}</div> : null}
        {actions ? <div class="banner-actions">{actions}</div> : null}
      </div>
      {onDismiss ? (
        <button type="button" class="btn ghost icon small banner-close" onClick={onDismiss} aria-label="Dismiss">
          <Icon name="close" size={18} />
        </button>
      ) : null}
    </div>
  );
}
