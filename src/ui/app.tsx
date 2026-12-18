// App shell (spec §3): the header with the four tools (the session topbar on train routes), banners,
// routing to the feature pages, the footer, toasts, dialogs, the update prompt, boot and crash states.
// Pages live in feature folders and default-export a component taking PageProps (spec §6.4); a page
// whose file doesn't exist yet shows a placeholder, so the shell ships before the pages.
import { useSignalEffect } from '@preact/signals';
import { Component, type ComponentChildren, type ComponentType, type JSX, type RefObject } from 'preact';
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'preact/hooks';
import type { Profile } from '../core/types';
import * as store from '../state/store';
import { CopyButton } from './components/buttons';
import { CreditsList } from './components/Credits';
import { DeleteAllData } from './components/DeleteAllData';
import { bootError, bootState, collectDiagnostics, errorText } from './components/diagnostics';
import { DialogHost } from './components/dialogs';
import { friendlyError } from './components/errors';
import { isoDate } from './components/format';
import { downloadBlob, runAction, useAction } from './components/hooks';
import { Icon } from './components/Icon';
import { habitLabel } from './components/leakView';
import { NoticeHost, UpdatePrompt } from './components/Notice';
import { JobAnnouncer, JobStatusPill } from './components/ProgressCard';
import { safeRead, trainingCountsSafe } from './components/safe';
import { focusesMain, inAppTarget, isPlainLeftClick, tabCountSize, tabCountText, toolTabOf, type ToolTab } from './components/shell';
import { leaveGuard, pageNote, sessionBar, type LeaveGuard, type SessionBar } from './components/shellSlots';
import { ShortcutsDialog } from './components/ShortcutsDialog';
import { ISSUES_URL, SOURCE_URL } from './components/siteInfo';
import { Spinner } from './components/Spinner';
import { pageTitle } from './pageTitle';
import { href, navigate, route, type PageProps, type Route, type RouteName } from './router';
import { applyTheme, isThemePref, storedThemePref, type ThemePref } from './theme';

// ── Pages (spec §6.4) ───────────────────────────────────────────────────
interface PageModule {
  default: ComponentType<PageProps>;
}
type PageLoader = () => Promise<PageModule>;

/** Practice home is in the main bundle; every other page is a lazy chunk. */
const EAGER = import.meta.glob<PageModule>('./practice/PracticePage.tsx', { eager: true });
const LAZY: Record<string, PageLoader> = import.meta.glob<PageModule>([
  './practice/SessionPage.tsx',
  './mistakes/MistakesPage.tsx',
  './scout/ScoutPage.tsx',
  './openings/OpeningsPage.tsx',
  './data/DataPage.tsx',
  './help/HelpPage.tsx',
]);
const GALLERY_FILE = './components/Gallery.dev.tsx';
if (import.meta.env.DEV) {
  // Component gallery at #/dev (development server only; removed from production builds).
  LAZY[GALLERY_FILE] = () => import('./components/Gallery.dev');
}

const PAGE_FILE: Readonly<Partial<Record<RouteName, string>>> = {
  home: './practice/PracticePage.tsx',
  train: './practice/SessionPage.tsx',
  leaks: './mistakes/MistakesPage.tsx',
  scout: './scout/ScoutPage.tsx',
  openings: './openings/OpeningsPage.tsx',
  data: './data/DataPage.tsx',
  about: './help/HelpPage.tsx',
};

const loadedPages = new Map<string, ComponentType<PageProps>>();

function RoutePage({ file, route: r }: { file: string; route: Route }): JSX.Element {
  const Eager = EAGER[file]?.default;
  return Eager ? <Eager route={r} /> : <LazyPage file={file} route={r} />;
}

function LazyPage({ file, route: r }: { file: string; route: Route }): JSX.Element {
  const [Page, setPage] = useState<ComponentType<PageProps> | undefined>(() => loadedPages.get(file));
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const cached = loadedPages.get(file);
    if (cached) {
      setPage(() => cached);
      return;
    }
    const load = LAZY[file];
    if (!load) return;
    let live = true;
    load()
      .then(mod => {
        loadedPages.set(file, mod.default);
        if (live) setPage(() => mod.default);
      })
      .catch((err: unknown) => {
        console.error('Page failed to load', err);
        if (live) setFailed(true);
      });
    return () => {
      live = false;
    };
  }, [file]);
  if (!LAZY[file]) return <MissingPage file={file} />;
  if (failed) {
    return (
      <SystemCard title="This page didn’t load" actions={<ReloadButton />}>
        You may be offline, or a new version was published. Reload to try again.
      </SystemCard>
    );
  }
  return Page ? <Page route={r} /> : <PageLoading />;
}

/** A page whose module isn't built yet: "Coming soon" in development, a calm notice in production. */
function MissingPage({ file }: { file: string }): JSX.Element {
  const practice = file === PAGE_FILE.home;
  if (import.meta.env.DEV) {
    return (
      <SystemCard title="Coming soon">
        <code>src/ui/{file.replace(/^\.\//, '')}</code> doesn’t exist yet.
      </SystemCard>
    );
  }
  return (
    <SystemCard title="This page isn’t available yet" actions={practice ? null : <GoToPractice />}>
      This part of Chess Analyzer is still being built.
    </SystemCard>
  );
}

function PageLoading(): JSX.Element {
  // Only show a spinner when loading is noticeably slow.
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const id = setTimeout(() => setVisible(true), 250);
    return () => clearTimeout(id);
  }, []);
  return <div class="page-loading">{visible ? <Spinner label="Loading page" size={28} /> : null}</div>;
}

/** Routes that show your own data (spec §2.2); a prep drill (#/train?scout=) never needs an own profile. */
function needsOwnProfile(r: Route): boolean {
  return r.name === 'leaks' || r.name === 'openings' || (r.name === 'train' && !r.query.scout);
}

function PageFor({ r }: { r: Route }): JSX.Element | null {
  const self = store.selfProfile.value;
  const loading = bootState.value === 'loading';
  if (r.name === 'not-found') {
    if (import.meta.env.DEV && r.path === '/dev') return <RoutePage file={GALLERY_FILE} route={r} />;
    return <NotFound />;
  }
  if (r.name === 'settings') return <SettingsRedirect />;
  if (r.name === 'about') return <RoutePage file={PAGE_FILE.about ?? ''} route={r} />;
  if (loading && !(r.name === 'home' && self)) return <BootSplash />;
  if (!self && needsOwnProfile(r)) return <NeedsProfile />;
  const file = PAGE_FILE[r.name];
  return file ? <RoutePage file={file} route={r} /> : <NotFound />;
}

/**
 * #/settings is an old address: Analysis settings live in Mistakes › Your games (or on Connect).
 * Redirects with replace once the data is open; renders nothing and never navigates during render.
 */
function SettingsRedirect(): null {
  const ready = bootState.value !== 'loading';
  const hasSelf = !!store.selfProfile.value;
  useEffect(() => {
    if (!ready) return;
    navigate(hasSelf ? href('leaks', undefined, { games: 'settings' }) : href('home', undefined, { settings: '1' }), { replace: true });
  }, [ready, hasSelf]);
  return null;
}

// ── System screens (spec §4.10) ─────────────────────────────────────────
function SystemCard({
  title,
  level = 1,
  children,
  actions,
}: {
  title: string;
  level?: 1 | 2;
  children?: ComponentChildren;
  actions?: ComponentChildren;
}): JSX.Element {
  const Heading = level === 1 ? 'h1' : 'h2';
  return (
    <section class="card loading-card system-card">
      <Heading>{title}</Heading>
      {children ? <p class="muted">{children}</p> : null}
      {actions ? <div class="system-actions">{actions}</div> : null}
    </section>
  );
}

function GoToPractice({ primary = true }: { primary?: boolean }): JSX.Element {
  return (
    <a class={primary ? 'btn primary' : 'btn'} href={href('home')}>
      Go to Practice
    </a>
  );
}

function NeedsProfile(): JSX.Element {
  return (
    <SystemCard
      title="Connect your games first"
      actions={
        <a class="btn primary" href={href('home')}>
          Get started
        </a>
      }
    >
      Enter a Lichess or Chess.com username, or upload a PGN, and this page fills in.
    </SystemCard>
  );
}

function NotFound(): JSX.Element {
  return (
    <SystemCard title="Page not found" actions={<GoToPractice />}>
      This link doesn’t lead anywhere in Chess Analyzer.
    </SystemCard>
  );
}

function BootSplash(): JSX.Element {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const id = setTimeout(() => setSlow(true), 10_000);
    return () => clearTimeout(id);
  }, []);
  return (
    <section class="card loading-card system-card">
      <p class="loading-line" role="status">
        <Spinner label="" size={18} /> Opening your data…
      </p>
      {slow ? (
        <p class="muted">This is taking longer than usual. If Chess Analyzer is open in another tab, close it and reload this one.</p>
      ) : null}
    </section>
  );
}

function ReloadButton(): JSX.Element {
  return (
    <button type="button" class="btn" onClick={() => location.reload()}>
      <Icon name="refresh" size={18} /> Reload
    </button>
  );
}

/** The storage-failure banner (spec §3.4), full width under the header; dismissible. */
function FatalPanel(): JSX.Element | null {
  const [hidden, setHidden] = useState(false);
  if (bootState.value !== 'failed' || hidden) return null;
  const err = bootError.value;
  return (
    <div class="temporary-banner fatal" role="alert">
      <div class="fatal-body">
        <p>
          <strong>Chess Analyzer couldn’t open its storage.</strong> Your browser may be blocking site storage (private browsing,
          strict privacy settings) or be too old. You can look around, but nothing will be saved. Try a normal window or another
          browser. If that doesn’t help, copy the diagnostics into a GitHub issue.
        </p>
        <div class="fatal-actions">
          <ReloadButton />
          <CopyButton text={() => collectDiagnostics(err)} label="Copy diagnostics" class="btn" />
        </div>
        <details class="small">
          <summary>Technical details</summary>
          <pre>{errorText(err)}</pre>
        </details>
      </div>
      <button type="button" class="btn ghost icon small fatal-close" aria-label="Dismiss" onClick={() => setHidden(true)}>
        <Icon name="close" size={18} />
      </button>
    </div>
  );
}

interface BoundaryState {
  error: unknown;
}

/**
 * Catches render errors of one page so the shell and navigation keep working. Keyed by route name, so a
 * page stays mounted while only its id changes (Mistakes keeps its scroll position); a crash is cleared
 * when the path changes.
 */
class PageBoundary extends Component<{ children: ComponentChildren; resetKey: string }, BoundaryState> {
  override state: BoundaryState = { error: null };
  static override getDerivedStateFromError(error: unknown): BoundaryState {
    return { error };
  }
  override componentDidCatch(error: unknown): void {
    console.error('Page crashed', error);
  }
  override componentDidUpdate(prev: { resetKey: string }): void {
    if (prev.resetKey !== this.props.resetKey && this.state.error) this.setState({ error: null });
  }
  override render(): ComponentChildren {
    const { error } = this.state;
    if (!error) return this.props.children;
    return (
      <SystemCard
        title="Something broke on this page"
        actions={
          <>
            <GoToPractice />
            <ReloadButton />
            <CopyButton text={() => collectDiagnostics(error)} label="Copy diagnostics" class="btn" />
          </>
        }
      >
        Your data is safe. Reloading usually fixes it; if not, please report it with the diagnostics. If it keeps happening,{' '}
        <a href={href('data')}>Your data</a> lets you download a backup or start again.
      </SystemCard>
    );
  }
}

// ── Header and session topbar (spec §3.1, §3.2) ─────────────────────────
const TABS: readonly { tab: ToolTab; label: string; to: string }[] = [
  { tab: 'practice', label: 'Practice', to: href('home') },
  { tab: 'mistakes', label: 'Mistakes', to: href('leaks') },
  { tab: 'openings', label: 'Openings', to: href('openings') },
  { tab: 'scout', label: 'Scout', to: href('scout') },
];

/** The leave guard that is asking right now, so a second click on a shell link doesn't ask twice. */
let guarding: LeaveGuard | null = null;

/**
 * Shell links (brand, tabs, job pill, Your data, footer) ask shellSlots.leaveGuard before leaving a
 * running session (spec §2.3). Plain left clicks only: modifier clicks keep their native behaviour, and
 * links that open a new tab or leave the app are never held back.
 */
function guardShellLinks(e: JSX.TargetedMouseEvent<HTMLElement>): void {
  const guard = leaveGuard.peek();
  if (!guard || !isPlainLeftClick(e) || !(e.target instanceof Element)) return;
  const link = e.target.closest('a[href]');
  const to = link ? inAppTarget({ href: link.getAttribute('href'), target: link.getAttribute('target') }) : null;
  if (!to) return;
  e.preventDefault();
  // Only the same guard blocks: a question left unanswered by an earlier session never holds back the next.
  if (guarding === guard) return;
  guarding = guard;
  new Promise<boolean>(resolve => resolve(guard(to)))
    .catch((err: unknown) => {
      // A broken guard (a rejection, or a throw before it returned) must not trap the user on the page.
      console.error('Leave guard failed', err);
      return true;
    })
    .then(leave => {
      if (leave) navigate(to);
    })
    .finally(() => {
      if (guarding === guard) guarding = null;
    });
}

/** The Practice tab's due count: "Practice, 4 due" for screen readers. */
function TabCount(): JSX.Element | null {
  const due = trainingCountsSafe().dueReviews;
  const text = tabCountText(due);
  if (!text) return null;
  return (
    <>
      <span class="tab-count" data-size={tabCountSize(text)} aria-hidden="true">
        {text}
      </span>
      <span class="sr-only">, {due} due</span>
    </>
  );
}

function SessionControls({ bar }: { bar: SessionBar }): JSX.Element {
  return (
    <div class="session-controls">
      <span class="session-chip">{bar.example ? `Example · ${bar.label}` : bar.label}</span>
      <span class="session-spacer" />
      <button type="button" class="btn ghost sound-toggle" aria-pressed={bar.sound} aria-label="Board sounds" onClick={() => bar.onToggleSound()}>
        <Icon name={bar.sound ? 'volume' : 'volume-off'} size={18} />
        <span class="sound-label">{bar.sound ? 'Sound on' : 'Sound off'}</span>
      </button>
      <button type="button" class="btn end-session" onClick={() => bar.onEnd()}>
        End session
      </button>
    </div>
  );
}

/** While the sticky topbar shows, --topbar-h follows its height (for scroll-padding-top). */
function useTopbarHeight(header: RefObject<HTMLElement>, active: boolean): void {
  useLayoutEffect(() => {
    const root = document.documentElement;
    const el = header.current;
    const set = (px: number): void => root.style.setProperty('--topbar-h', `${px}px`);
    if (!active || !el) {
      set(0);
      return;
    }
    const update = (): void => set(getComputedStyle(el).position === 'sticky' ? Math.round(el.getBoundingClientRect().height) : 0);
    const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(update) : null;
    observer?.observe(el);
    window.addEventListener('resize', update);
    update();
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', update);
      set(0);
    };
  }, [active]);
}

function Header({ r }: { r: Route }): JSX.Element {
  const current = toolTabOf(r);
  const topbar = r.name === 'train';
  const bar = topbar ? sessionBar.value : null;
  const ref = useRef<HTMLElement>(null);
  useTopbarHeight(ref, topbar);
  return (
    <header ref={ref} class={topbar ? 'app-head topbar' : 'app-head'} onClick={guardShellLinks}>
      <a class="brand" href={href('home')} aria-label="Chess Analyzer, start page">
        <img class="brand-mark" src={`${import.meta.env.BASE_URL}icon.svg`} alt="" width={28} height={28} />
        <span class="brand-name">Chess Analyzer</span>
      </a>
      <nav class="tabs" aria-label="Tools">
        {TABS.map(t => (
          <a key={t.tab} href={t.to} aria-current={current === t.tab ? 'page' : undefined}>
            {t.label}
            {t.tab === 'practice' ? <TabCount /> : null}
          </a>
        ))}
      </nav>
      <JobStatusPill />
      {/* OpenMoves' 16 px glyph at stroke 1.4, drawn on the 24 px icon grid (2.1 there). The title names the
          link where the topbar shows the icon only. */}
      <a class="data-entry" href={href('data')} title="Your data" aria-current={r.name === 'data' ? 'page' : undefined}>
        <Icon name="database" size={15} strokeWidth={2.1} />
        <span class="data-entry-label">Your data</span>
      </a>
      {bar ? <SessionControls bar={bar} /> : null}
    </header>
  );
}

/** "You’re looking at an example report." on every page except the trainer (spec §3.4). */
function DemoBanner({ demo }: { demo: Profile }): JSX.Element {
  const [run, pending] = useAction();
  const leave = async (): Promise<void> => {
    await store.removeProfile(demo.id);
    navigate(href('home'));
  };
  return (
    <div class="demo-banner">
      <p>
        <strong>You’re looking at an example report.</strong> A made-up player’s games. Explore freely.{' '}
        <button type="button" class="btn small" disabled={pending} onClick={() => void run(leave)}>
          Analyze my own games
        </button>
      </p>
    </div>
  );
}

/** The one-off line a page leaves for the next one ("Session ended. 3 of 10 positions practiced."). */
function PageNoteLine({ path }: { path: string }): JSX.Element | null {
  const note = pageNote.value;
  useEffect(() => {
    // A note belongs to one visit of its page: it goes once the path moves on.
    const n = pageNote.peek();
    if (n && n.path !== path) pageNote.value = null;
  }, [path]);
  if (!note || note.path !== path) return null;
  return (
    <p class="page-note" role="status">
      {note.text}
    </p>
  );
}

// ── Footer (spec §3.3) ──────────────────────────────────────────────────
const THEME_OPTIONS: readonly { value: ThemePref; label: string }[] = [
  { value: 'system', label: 'System' },
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
];

function ThemeSelect(): JSX.Element {
  const id = useId();
  const [local, setLocal] = useState<ThemePref>(storedThemePref);
  const ready = bootState.value === 'ready';
  const value = ready ? store.settings.value.theme : local;
  const change = (next: string): void => {
    if (!isThemePref(next)) return;
    setLocal(next);
    applyTheme(next);
    if (bootState.peek() === 'ready') void runAction(() => store.updateSettings({ theme: next }));
  };
  return (
    <span class="theme-choice">
      <label for={id}>Theme</label>
      <select id={id} value={value} onChange={e => change(e.currentTarget.value)}>
        {THEME_OPTIONS.map(o => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </span>
  );
}

function Footer({ r }: { r: Route }): JSX.Element {
  return (
    <footer class="footer" onClick={guardShellLinks}>
      <a href={href('about')} aria-current={r.name === 'about' ? 'page' : undefined}>
        Help
      </a>
      <a href={SOURCE_URL} target="_blank" rel="noopener noreferrer">
        Source code ↗<span class="sr-only"> (opens in a new tab)</span>
      </a>
      <details class="credits">
        <summary>Credits</summary>
        <CreditsList />
      </details>
      <ThemeSelect />
    </footer>
  );
}

// ── Navigation focus and titles ─────────────────────────────────────────
/**
 * A page change scrolls to the top and moves focus to <main>, so screen readers announce the new page
 * (spec §2.3). Both are skipped where focusesMain says so: the same path (only the query changed), the
 * Mistakes selection, a Scout report's own selection, and pages that focus their own target (?games=,
 * ?settings=, ?deleted=). This also covers `navigate(…, { replace: true })`, which fires no hashchange.
 */
function useFocusOnNavigate(r: Route): RefObject<HTMLElement> {
  const main = useRef<HTMLElement>(null);
  const previous = useRef<Route | null>(null);
  // Before paint, so the new page never shows at the old page's scroll position.
  useLayoutEffect(() => {
    const prev = previous.current;
    previous.current = r;
    if (!prev || !focusesMain(prev, r)) return;
    window.scrollTo({ top: 0 });
    main.current?.focus({ preventScroll: true });
  }, [r]);
  return main;
}

/** document.title follows the route (and the mistake or scouted player shown). */
function useDocumentTitle(): void {
  useSignalEffect(() => {
    const r = route.value;
    const hasProfile = !!store.selfProfile.value;
    const leak = r.name === 'leaks' && r.id ? safeRead(() => store.getMistakeByShortId(r.id ?? ''), undefined) : undefined;
    const scout = r.name === 'scout' && r.id ? store.profiles.value.find(p => p.id === r.id)?.name : undefined;
    document.title = pageTitle(r, { hasProfile, ...(leak ? { leak: habitLabel(leak) } : {}), ...(scout ? { scout } : {}) });
  });
}

// ── App ─────────────────────────────────────────────────────────────────
/**
 * The whole app, behind a last-resort boundary: if the shell itself cannot render (a stored row that
 * breaks every view, a bug), a recovery screen still offers a backup and a fresh start.
 */
export function App(): JSX.Element {
  return (
    <AppBoundary>
      <Shell />
    </AppBoundary>
  );
}

class AppBoundary extends Component<{ children: ComponentChildren }, BoundaryState> {
  override state: BoundaryState = { error: null };
  static override getDerivedStateFromError(error: unknown): BoundaryState {
    return { error };
  }
  override componentDidCatch(error: unknown): void {
    console.error('App crashed', error);
  }
  override render(): ComponentChildren {
    return this.state.error ? <RecoveryScreen error={this.state.error} /> : this.props.children;
  }
}

/** Shown when the app shell crashed. Uses nothing from the training views (they may be what failed). */
export function RecoveryScreen({ error }: { error: unknown }): JSX.Element {
  return (
    <div class="app">
      <main id="main" class="start-main recovery" data-page="recovery" tabIndex={-1}>
        <div class="hero">
          <h1>Chess Analyzer ran into a problem</h1>
          <p class="page-sub">Something in the data stored in this browser stopped the app from showing. Nothing has been deleted.</p>
        </div>
        <section class="card recovery-card" aria-labelledby="recovery-steps">
          <h2 id="recovery-steps">What you can do</h2>
          <ol class="recovery-steps">
            <li>Reload the page. That fixes most one-off problems.</li>
            <li>If this screen comes back, create a backup: it keeps your practice history and helps with a bug report.</li>
            <li>Then delete all data and start again (a backup made after the problem started may bring it back when restored).</li>
          </ol>
          <div class="recovery-actions">
            <ReloadButton />
            <BackupButton />
            <DeleteAllData />
          </div>
          <p class="note">
            Please report the problem on{' '}
            <a href={ISSUES_URL} target="_blank" rel="noopener noreferrer">
              GitHub
              <span class="sr-only"> (opens in a new tab)</span>
            </a>{' '}
            with the diagnostics (they contain no games).{' '}
            <CopyButton text={() => collectDiagnostics(error)} label="Copy diagnostics" />
          </p>
          <details class="small">
            <summary>Technical details</summary>
            <pre>{errorText(error)}</pre>
          </details>
        </section>
      </main>
    </div>
  );
}

/** "Create backup" with its outcome shown in place (the recovery screen has no toasts). */
function BackupButton(): JSX.Element {
  const [state, setState] = useState<{ busy: boolean; text?: string; error?: boolean }>({ busy: false });
  const run = async (): Promise<void> => {
    setState({ busy: true });
    try {
      const blob = await store.exportData();
      downloadBlob(blob, `chess-analyzer-backup-${isoDate(Date.now())}.json`);
      setState({ busy: false, text: 'Backup downloaded.' });
    } catch (err) {
      setState({ busy: false, text: `The backup couldn’t be made: ${friendlyError(err).text}`, error: true });
    }
  };
  return (
    <>
      <button type="button" class="btn" disabled={state.busy} onClick={() => void run()}>
        <Icon name="download" size={18} /> Create backup
      </button>
      {state.text ? (
        <span class={state.error ? 'error' : 'note'} role={state.error ? 'alert' : 'status'}>
          {state.text}
        </span>
      ) : null}
    </>
  );
}

function Shell(): JSX.Element {
  const r = route.value;
  const main = useFocusOnNavigate(r);
  useDocumentTitle();

  // Settings own the theme once loaded (before that, the pre-paint choice from localStorage stands).
  useSignalEffect(() => {
    if (bootState.value === 'ready') applyTheme(store.settings.value.theme);
  });

  const self = store.selfProfile.value;
  return (
    <div class="app">
      <a class="skip-link" href="#main" onClick={e => (e.preventDefault(), main.current?.focus())}>
        Skip to content
      </a>
      <Header r={r} />
      {self?.demo && r.name !== 'train' ? <DemoBanner demo={self} /> : null}
      <FatalPanel />
      <main id="main" class="start-main" data-page={r.name} data-id={r.id} ref={main} tabIndex={-1}>
        <PageNoteLine path={r.path} />
        <PageBoundary key={r.name} resetKey={r.path}>
          <PageFor r={r} />
        </PageBoundary>
      </main>
      <Footer r={r} />
      <NoticeHost>
        <UpdatePrompt />
      </NoticeHost>
      <JobAnnouncer />
      <DialogHost />
      <ShortcutsDialog />
    </div>
  );
}
