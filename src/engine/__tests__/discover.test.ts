import { describe, expect, it } from 'vitest';
import { applyMove, createGame } from '../gameState';
import { WIN, describeLine, discoverFromSearch, searchGen } from '../analysis';
import type { GameState } from '../types';
import { game } from './helpers';

const search = (s: GameState, depth: number, lines = 6) => {
  const g = searchGen(s, { maxDepth: depth, lines, timeMs: 60000 });
  let r = g.next();
  while (!r.done) r = g.next();
  return r.value;
};

describe('combination discovery', () => {
  it('finds a hidden payoff: stacking Pawns into a Lion takes two quiet moves', () => {
    const s = game([['W', 'Pawn', 'C5'], ['W', 'Pawn', 'D5'], ['W', 'Pawn', 'E4'], ['B', 'Pawn', 'I9']]);
    const combos = discoverFromSearch(s, search(s, 3));
    const lion = combos.find((c) => c.tags.includes('Three Pawns become a Lion'));
    expect(lion, 'a Lion-making line is discovered').toBeDefined();
    expect(lion!.gain).toBeGreaterThan(120);
    expect(lion!.deep).toBeGreaterThan(lion!.shallow);
    expect(lion!.explanation).toContain('hidden behind');
    expect(lion!.steps[0]).toContain('White Pawn');
  });
  it('reports a forced win first', () => {
    const s = game([['W', 'Rabbit', 'K3']]);
    const combos = discoverFromSearch(s, search(s, 2));
    expect(combos[0].forcedWin).toBe(true);
    expect(combos[0].tags).toContain('Captures the enemy King');
    expect(combos[0].line.score).toBeGreaterThan(WIN - 1000);
  });
  it('every discovered line is a real line that the engine accepts, with consistent numbers', () => {
    const starts: GameState[] = [
      createGame(),
      game([['W', 'Lion', 'C6'], ['W', 'Elephant', 'C4'], ['B', 'Pawn', 'E7'], ['B', 'Pawn', 'F8'], ['B', 'Rabbit', 'H6']]),
      game([['W', 'Horse', 'K6'], ['W', 'Dog', 'C6'], ['B', 'Pawn', 'D6'], ['B', 'Pawn', 'E7'], ['B', 'Lion', 'H3']]),
    ];
    for (const s of starts) {
      const res = search(s, 3);
      const combos = discoverFromSearch(s, res);
      expect(combos.length).toBeLessThanOrEqual(5);
      for (const c of combos) {
        expect(describeLine(s, c.line.pv)).toHaveLength(c.line.pv.length);
        expect(c.steps).toHaveLength(c.line.pv.length);
        expect(c.gain).toBe(c.deep - c.shallow);
        expect(c.sacrifice).toBeGreaterThanOrEqual(0);
        expect(c.forcedWin || c.gain >= 120).toBe(true);
        let t = s;
        for (const m of c.line.pv) { const n = applyMove(t, m); expect(n).not.toBe(t); t = n; }
      }
    }
  });
  it('says nothing is hidden when nothing is, and ignores finished games', () => {
    const quiet = game([['W', 'Pawn', 'C3'], ['B', 'Pawn', 'I9']]);
    const combos = discoverFromSearch(quiet, search(quiet, 2));
    for (const c of combos) expect(c.gain).toBeGreaterThanOrEqual(120);
    expect(discoverFromSearch({ ...quiet, winner: 'W', winReason: 'capture' }, search(quiet, 1))).toEqual([]);
  });
  it('does not change the position it studies', () => {
    const s = createGame();
    const before = JSON.stringify(s);
    discoverFromSearch(s, search(s, 2));
    expect(JSON.stringify(s)).toBe(before);
  });
});
