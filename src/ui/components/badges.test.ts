// Badges, the learned bar's name and the eval chip's text: what each one says (rendered as plain VNodes, no DOM).
import { describe, expect, it } from 'vitest';
import type { VNode } from 'preact';
import type { Mistake } from '../../core/types';
import { badgeClass } from './Badge';
import { evalChipText } from './EvalChip';
import { learnBarLabel } from './Progress';

type Props = { class?: string; children?: unknown; 'aria-hidden'?: string };

const isVNode = (node: unknown): node is VNode<Props> => typeof node === 'object' && node !== null && 'props' in node;

/** All text in a VNode tree, as a screen reader would get it (aria-hidden parts left out). */
function spoken(node: unknown): string {
  if (node === null || node === undefined || typeof node === 'boolean') return '';
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(spoken).join('');
  if (!isVNode(node) || node.props['aria-hidden'] === 'true') return '';
  return spoken(node.props.children);
}

/** The class of every element that is a badge, in order. */
function badges(node: unknown): string[] {
  if (Array.isArray(node)) return node.flatMap(badges);
  if (!isVNode(node)) return [];
  const own = node.props.class?.split(' ').includes('badge') ? [node.props.class] : [];
  return [...own, ...badges(node.props.children)];
}

const mistake = (p: Partial<Pick<Mistake, 'severity' | 'kind' | 'confidence'>>): Pick<Mistake, 'severity' | 'kind' | 'confidence'> => ({
  severity: 'mistake',
  kind: 'mistake',
  confidence: 'normal',
  ...p,
});

describe('badgeClass', () => {
  it('maps tones to the OpenMoves classes', () => {
    expect(badgeClass('new')).toBe('badge reason-new');
    expect(badgeClass('due', 'extra')).toBe('badge reason-due extra');
    expect(badgeClass('neutral')).toBe('badge');
  });
});

describe('learnBarLabel', () => {
  it('names the stacked bar in words', () => {
    expect(learnBarLabel({ upToDate: 27, due: 4, total: 64 })).toBe('27 of 64 positions up to date, 4 due');
    expect(learnBarLabel({ upToDate: 0, due: 0, total: 1 })).toBe('0 of 1 position up to date, 0 due');
  });
});

describe('evalChipText', () => {
  it('shows the number from the viewer’s side and speaks it with words', () => {
    // Black to move and better by 0.31: from White’s side that is −0.31.
    expect(evalChipText({ cp: 31 }, 'black', 'white')).toEqual({ text: '−0.31', spoken: 'Engine: −0.31, slightly worse' });
    expect(evalChipText({ cp: 250 }, 'white', 'white').spoken).toBe('Engine: +2.50, clearly better');
  });

  it('speaks a mate in words only', () => {
    expect(evalChipText({ mate: 3 }, 'white', 'white').spoken).toBe('Engine: mate in 3');
  });
});
