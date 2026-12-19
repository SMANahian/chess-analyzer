import { describe, expect, it } from 'vitest';
import type { Notice } from '../../state/store';
import { jobSurfaces, noticeCoveredBy, registerJobSurface, type JobSurface } from './notices';

const notice = (n: Partial<Notice>): Notice => ({ kind: 'error', text: 'Couldn’t reach Lichess.', ...n });

describe('noticeCoveredBy', () => {
  const surfaces: JobSurface[] = [
    { profileId: 'self', key: 'sCouldn’t reach Lichess.' },
    { profileId: 'rival', key: 'other-tab' },
  ];
  it('covers a job notice that a card of the same profile already shows', () => {
    expect(noticeCoveredBy(notice({ topic: 'job', profileId: 'self', dedupeKey: 'sCouldn’t reach Lichess.' }), surfaces)).toBe(true);
  });
  it('shows it when the card belongs to another profile', () => {
    expect(noticeCoveredBy(notice({ topic: 'job', profileId: 'rival', dedupeKey: 'sCouldn’t reach Lichess.' }), surfaces)).toBe(false);
  });
  it('shows a notice without a dedupeKey or a profile (a partial account failure)', () => {
    expect(noticeCoveredBy(notice({ topic: 'job', profileId: 'self' }), surfaces)).toBe(false);
    expect(noticeCoveredBy(notice({ topic: 'job', dedupeKey: 'sCouldn’t reach Lichess.' }), surfaces)).toBe(false);
    expect(noticeCoveredBy(null, surfaces)).toBe(false);
  });
  it('covers the other-tab notice only where a card says so', () => {
    expect(noticeCoveredBy(notice({ topic: 'job', profileId: 'rival', dedupeKey: 'other-tab' }), surfaces)).toBe(true);
    expect(noticeCoveredBy(notice({ topic: 'job', profileId: 'self', dedupeKey: 'other-tab' }), surfaces)).toBe(false);
  });
  it('covers nothing when no card is mounted', () => {
    expect(noticeCoveredBy(notice({ topic: 'job', profileId: 'self', dedupeKey: 'other-tab' }), [])).toBe(false);
  });
});

describe('registerJobSurface', () => {
  it('adds a surface while registered, and removes exactly that one', () => {
    const before = jobSurfaces.value.length;
    const a = registerJobSurface({ profileId: 'p', key: 'other-tab' });
    const b = registerJobSurface({ profileId: 'p', key: 'other-tab' });
    expect(jobSurfaces.value).toHaveLength(before + 2);
    a();
    expect(jobSurfaces.value).toHaveLength(before + 1);
    expect(noticeCoveredBy(notice({ profileId: 'p', dedupeKey: 'other-tab' }), jobSurfaces.value)).toBe(true);
    b();
    expect(jobSurfaces.value).toHaveLength(before);
  });
});
