// App shell: the header with the four tools and the page's own controls, routing to the pages, the
// footer, toasts, dialogs, the update prompt, boot and crash states.
// Pages live in feature folders and default-export a component taking PageProps; a page
// whose file doesn't exist yet shows a placeholder, so the shell ships before the pages.
import { useSignalEffect } from '@preact/signals';
import { Component, type ComponentChildren, type ComponentType, type JSX, type RefObject } from 'preact';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import * as store from '../state/store';
import { CopyButton } from './components/buttons';
import { CreditsList } from './components/Credits';
import { DeleteAllData } from './components/DeleteAllData';
import { bootError, bootState, collectDiagnostics, errorText } from './components/diagnostics';
import { DialogHost } from './components/dialogs';
import { Icon } from './components/Icon';
import { habitLabel } from './components/leakView';
import { NoticeHost, UpdatePrompt } from './components/Notice';
import { JobAnnouncer } from './components/ProgressCard';
import { safeRead } from './components/safe';
import { focusesMain, inAppTarget, isPlainLeftClick, toolTabOf, type ToolTab } from './components/shell';
import { leaveGuard, pageControls, pageNote, type LeaveGuard, type PageControls } from './components/shellSlots';
import { ShortcutsDialog } from './components/ShortcutsDialog';
import { AUTHOR_URL, ISSUES_URL, SOURCE_URL } from './components/siteInfo';
import { Spinner } from './components/Spinner';
import { pageTitle } from './pageTitle';
import { href, navigate, route, type PageProps, type Route, type RouteName } from './router';
import { BackupControl } from './data/BackupControl';

// ── Pages ───────────────────────────────────────────────────────────────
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
]);

const PAGE_FILE: Readonly<Partial<Record<RouteName, string>>> = {
  home: './practice/PracticePage.tsx',
  train: './practice/SessionPage.tsx',
  leaks: './mistakes/MistakesPage.tsx',
  scout: './scout/ScoutPage.tsx',
  openings: './openings/OpeningsPage.tsx',
  data: './data/DataPage.tsx',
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
        Check your connection, then reload.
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
  return <SystemCard title="Not available yet" actions={practice ? null : <GoToPractice />} />;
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

/** Routes that show your own data; a prep drill (#/train?scout=) never needs an own profile. */
function needsOwnProfile(r: Route): boolean {
  return r.name === 'leaks' || r.name === 'openings' || (r.name === 'train' && !r.query.scout);
}

function PageFor({ r }: { r: Route }): JSX.Element | null {
  const self = store.selfProfile.value;
  const loading = bootState.value === 'loading';
  if (r.name === 'not-found') return <NotFound />;
  if (r.name === 'settings') return <SettingsRedirect />;
  if (r.name === 'about') return <HomeRedirect />;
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

/** #/about was the Help page; its facts are now tips on the pages. */
function HomeRedirect(): null {
  useEffect(() => navigate(href('home'), { replace: true }), []);
  return null;
}

// ── System screens ──────────────────────────────────────────────────────
function SystemCard({ title, children, actions }: { title: string; children?: ComponentChildren; actions?: ComponentChildren }): JSX.Element {
  return (
    <div class="start-page">
      <section class="card system-card">
        <h1>{title}</h1>
        {children ? <p class="muted">{children}</p> : null}
        {actions ? <div class="row">{actions}</div> : null}
      </section>
    </div>
  );
}

function GoToPractice(): JSX.Element {
  return (
    <a class="btn filled" href={href('home')}>
      Go to Practice
    </a>
  );
}

function NeedsProfile(): JSX.Element {
  return <SystemCard title="No games yet" actions={<GoToPractice />} />;
}

function NotFound(): JSX.Element {
  return <SystemCard title="Page not found" actions={<GoToPractice />} />;
}

function BootSplash(): JSX.Element {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const id = setTimeout(() => setSlow(true), 10_000);
    return () => clearTimeout(id);
  }, []);
  return (
    <div class="start-page">
      <section class="card system-card">
        <p class="row" role="status">
          <Spinner label="" size={18} /> Opening your data…
        </p>
        {slow ? <p class="muted">Close other Chess Analyzer tabs, then reload.</p> : null}
      </section>
    </div>
  );
}

function ReloadButton(): JSX.Element {
  return (
    <button type="button" class="btn" onClick={() => location.reload()}>
      Reload
    </button>
  );
}

/** Storage failed: one line under the header, with Reload. */
function FatalPanel(): JSX.Element | null {
  const [hidden, setHidden] = useState(false);
  if (bootState.value !== 'failed' || hidden) return null;
  const err = bootError.value;
  return (
    <div class="start-page fatal" role="alert">
      <section class="card system-card">
        <h1>Nothing can be saved in this browser</h1>
        <p class="muted">Try a normal window or another browser.</p>
        <div class="row">
          <ReloadButton />
          <CopyButton text={() => collectDiagnostics(err)} label="Copy diagnostics" class="btn" />
          <button type="button" class="btn subtle" onClick={() => setHidden(true)}>
            Dismiss
          </button>
        </div>
        <details class="small">
          <summary>Technical details</summary>
          <pre>{errorText(err)}</pre>
        </details>
      </section>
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
        title="Something went wrong"
        actions={
          <>
            <GoToPractice />
            <ReloadButton />
            <CopyButton text={() => collectDiagnostics(error)} label="Copy diagnostics" class="btn" />
          </>
        }
      >
        Your data is safe.
      </SystemCard>
    );
  }
}

// ── Header ──────────────────────────────────────────────────────────────
const TABS: readonly { tab: ToolTab; label: string; to: string }[] = [
  { tab: 'practice', label: 'Practice', to: href('home') },
  { tab: 'mistakes', label: 'Mistakes', to: href('leaks') },
  { tab: 'openings', label: 'Openings', to: href('openings') },
  { tab: 'scout', label: 'Scout', to: href('scout') },
];

/** The leave guard that is asking right now, so a second click on a shell link doesn't ask twice. */
let guarding: LeaveGuard | null = null;

/**
 * Shell links (brand, tabs, Your data, footer) ask shellSlots.leaveGuard before leaving a page that
 * would lose something. Plain left clicks only: modifier clicks keep their native behaviour, and links
 * that open a new tab or leave the app are never held back.
 */
function guardShellLinks(e: JSX.TargetedMouseEvent<HTMLElement>): void {
  const guard = leaveGuard.peek();
  if (!guard || !isPlainLeftClick(e) || !(e.target instanceof Element)) return;
  const link = e.target.closest('a[href]');
  const to = link ? inAppTarget({ href: link.getAttribute('href'), target: link.getAttribute('target') }) : null;
  if (!to) return;
  e.preventDefault();
  if (guarding === guard) return;
  guarding = guard;
  new Promise<boolean>(resolve => resolve(guard(to)))
    .catch((err: unknown) => {
      // A broken guard must not trap the user on the page.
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

function SoundToggle({ controls }: { controls: PageControls }): JSX.Element {
  // Named by its visible words; aria-pressed carries the state.
  return (
    <button type="button" class="btn subtle" aria-pressed={controls.sound} onClick={() => controls.onToggleSound()}>
      <Icon name={controls.sound ? 'volume' : 'volume-off'} size={18} />
      <span>{controls.sound ? 'Sound on' : 'Sound off'}</span>
    </button>
  );
}

function Header({ r }: { r: Route }): JSX.Element {
  const current = toolTabOf(r);
  const controls = pageControls.value;
  return (
    <header class="topbar" onClick={guardShellLinks}>
      <a class="brand" href={href('home')} aria-label="Chess Analyzer, start page">
        <img src={`${import.meta.env.BASE_URL}icon.svg`} alt="" width={28} height={28} />
        <span>Chess Analyzer</span>
      </a>
      <nav class="tabs" aria-label="Tools">
        {TABS.map(t => (
          <a key={t.tab} href={t.to} aria-current={current === t.tab ? 'page' : undefined}>
            {t.label}
          </a>
        ))}
      </nav>
      <a class="data-entry" href={href('data')} title="Your data" aria-current={r.name === 'data' ? 'page' : undefined}>
        <Icon name="database" size={16} strokeWidth={2.1} />
        <span>Your data</span>
      </a>
      <div class="page-controls">{controls ? <SoundToggle controls={controls} /> : null}</div>
    </header>
  );
}

/** The one-off line a page leaves for the next one ("Club rival removed."). */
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

// ── Footer ──────────────────────────────────────────────────────────────
function NewTab(): JSX.Element {
  return <span class="sr-only"> (opens in a new tab)</span>;
}

function Footer(): JSX.Element {
  return (
    <footer class="footer" onClick={guardShellLinks}>
      <span>
        By{' '}
        <a href={AUTHOR_URL} target="_blank" rel="noopener noreferrer">
          S M A Nahian
          <NewTab />
        </a>
      </span>
      <a href={SOURCE_URL} target="_blank" rel="noopener noreferrer">
        Source code
        <NewTab />
      </a>
      <details>
        <summary>Credits</summary>
        <CreditsList />
      </details>
    </footer>
  );
}

// ── Navigation focus and titles ─────────────────────────────────────────
/**
 * A page change scrolls to the top and moves focus to <main>, so screen readers announce the new page.
 * Both are skipped where focusesMain says so: the same path (only the query changed), the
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
      <main id="main" class="start-page" data-page="recovery" tabIndex={-1}>
        <div class="hero">
          <h1>Something went wrong</h1>
          <p class="muted">Nothing has been deleted. If reloading doesn’t help, create a backup, then delete all data.</p>
        </div>
        <div class="row">
          <ReloadButton />
          <BackupControl />
          <DeleteAllData />
        </div>
        <p class="row small">
          <a href={ISSUES_URL} target="_blank" rel="noopener noreferrer">
            Report on GitHub
            <span class="sr-only"> (opens in a new tab)</span>
          </a>
          <CopyButton text={() => collectDiagnostics(error)} label="Copy diagnostics" class="btn xs" />
        </p>
        <details class="small">
          <summary>Technical details</summary>
          <pre>{errorText(error)}</pre>
        </details>
      </main>
    </div>
  );
}

function Shell(): JSX.Element {
  const r = route.value;
  const main = useFocusOnNavigate(r);
  useDocumentTitle();
  return (
    <div class="app">
      <a class="skip-link" href="#main" onClick={e => (e.preventDefault(), main.current?.focus())}>
        Skip to content
      </a>
      <Header r={r} />
      <FatalPanel />
      <main id="main" data-page={r.name} data-id={r.id} ref={main} tabIndex={-1}>
        <PageNoteLine path={r.path} />
        <PageBoundary key={r.name} resetKey={r.path}>
          <PageFor r={r} />
        </PageBoundary>
      </main>
      <Footer />
      <NoticeHost>
        <UpdatePrompt />
      </NoticeHost>
      <JobAnnouncer />
      <DialogHost />
      <ShortcutsDialog />
    </div>
  );
}
