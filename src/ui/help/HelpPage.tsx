// Help (#/about, spec §4.9): short answers, keyboard shortcuts, credits and licenses, privacy, bugs.
// The one page that explains; still a few sentences per answer.
import type { ComponentChildren, JSX } from 'preact';
import { LOW_CONFIDENCE_BELOW, THRESHOLDS, pawnsForLoss } from '../../core/winrate';
import type { Severity } from '../../core/types';
import * as store from '../../state/store';
import { Badge } from '../components/Badge';
import { CreditsList } from '../components/Credits';
import { SeverityBadge } from '../components/SeverityPill';
import { ShortcutTable, SingleKeyToggle } from '../components/ShortcutsDialog';
import { ISSUES_URL, PRIVACY_TEXT, SOURCE_URL } from '../components/siteInfo';
import { CopyDiagnostics } from '../data/CopyDiagnostics';
import { href, type PageProps } from '../router';
import '../styles/help.css';

function Item({ q, open, children }: { q: string; open?: boolean; children: ComponentChildren }): JSX.Element {
  return (
    <details class="help-item" open={open}>
      <summary>{q}</summary>
      <div class="help-body">{children}</div>
    </details>
  );
}

/** A link that opens in a new tab: "Source code ↗", the arrow kept on the last word's line. */
function External({ to, children }: { to: string; children: ComponentChildren }): JSX.Element {
  return (
    <a href={to} target="_blank" rel="noopener noreferrer">
      {children}
      <span aria-hidden="true">{'\u00a0'}↗</span>
      <span class="sr-only"> (opens in a new tab)</span>
    </a>
  );
}

const severity = (s: Severity): JSX.Element => <SeverityBadge mistake={{ severity: s, kind: 'mistake', confidence: 'normal' }} />;

export default function HelpPage(_props: PageProps): JSX.Element {
  // The analysis depth setting counts plies; the answer counts moves.
  const firstMoves = Math.ceil(store.settings.value.openingPlies / 2);
  return (
    <div class="help-page">
      <section class="hero">
        <h1>Help</h1>
      </section>
      <div class="help-list">
        <Item q="What is a recurring mistake?" open>
          <p>
            A move you played in the same position in at least two games that costs at least {THRESHOLDS.inaccuracy}% winning
            chances.
          </p>
          <p>The list is ranked by cost: how often you play the move, recent games counting more, times how much it loses.</p>
        </Item>

        <Item q="What does “winning chances” mean?">
          <p>
            The engine’s score turned into your chance of winning, as on Lichess. A move’s cost is the share it gives away: from an
            equal position, {THRESHOLDS.inaccuracy}% is about {pawnsForLoss(THRESHOLDS.inaccuracy).toFixed(2)} pawns.
          </p>
          <ul class="help-scale">
            <li>
              {severity('inaccuracy')} {THRESHOLDS.inaccuracy}% or more
            </li>
            <li>
              {severity('mistake')} {THRESHOLDS.mistake}% or more
            </li>
            <li>
              {severity('blunder')} {THRESHOLDS.blunder}% or more
            </li>
            <li>
              <Badge tone="outline">Borderline</Badge> {THRESHOLDS.inaccuracy}–{LOW_CONFIDENCE_BELOW}%, within engine noise; hidden by
              default
            </li>
          </ul>
          <p>Evaluations are always from your side.</p>
        </Item>

        <Item q="What do the arrows mean?">
          <ul class="help-steps">
            <li>Blue, dashed: your move.</li>
            <li>Green: the better move, or how to punish a scouted player’s move.</li>
            <li>Amber, dashed: a scouted player’s move before its punishment is computed.</li>
          </ul>
        </Item>

        <Item q="How does practice work?">
          <p>
            New positions start with the answer shown and come back once later in the session; that retry is the first grade.
            Reviews are asked once each.
          </p>
          <p>Right answers push the next review further out; misses bring it closer. Quiz in Mistakes is unscored.</p>
        </Item>

        <Item q="Why is my gambit flagged?">
          <p>
            A move that reaches a named opening and costs less than {THRESHOLDS.mistake}% is a{' '}
            <SeverityBadge mistake={{ severity: 'inaccuracy', kind: 'book', confidence: 'normal' }} />: it stays out of practice and is
            listed on <a href={href('openings')}>Openings</a>.
          </p>
          <p>For anything else you play on purpose, choose “It’s my repertoire”.</p>
        </Item>

        <Item q="How does the analysis work?">
          <ol class="help-steps">
            <li>Your public games are downloaded into this browser, or read from a PGN file.</li>
            <li>Positions you reached in two or more games within the first {firstMoves} moves are collected.</li>
            <li>Stockfish 19 checks them on your device. Results are cached, so updates only check new positions.</li>
          </ol>
        </Item>

        <Item q="Why is it slow on my phone?">
          <p>
            Stockfish runs on your device, and phones run at most two engines. Keep the tab open; progress is saved. The Quick
            depth in <a href={href('leaks', undefined, { games: 'settings' })}>Analysis settings</a> is faster.
          </p>
        </Item>

        <Item q="Where is my data, and how do I back it up?">
          <p>
            Only in this browser. Safari may clear it after 7 days without a visit, unless the app is on your Home Screen.{' '}
            <a href={href('data')}>Your data</a> creates and restores backup files.
          </p>
        </Item>

        <Item q="Keyboard shortcuts">
          <SingleKeyToggle />
          <ShortcutTable headingLevel={2} />
        </Item>

        <Item q="Credits and licenses">
          <CreditsList />
        </Item>

        <Item q="Privacy">
          <p>{PRIVACY_TEXT}</p>
        </Item>

        <Item q="Is this made by Lichess or Chess.com?">
          <p>
            No. It’s an independent, free and open-source project that uses their public game APIs.{' '}
            <External to={SOURCE_URL}>Source code</External>
          </p>
        </Item>

        <Item q="I found a bug">
          <p>
            <External to={ISSUES_URL}>Open an issue on GitHub</External> and paste the diagnostics; they contain no games.
          </p>
          <CopyDiagnostics />
        </Item>
      </div>
    </div>
  );
}
