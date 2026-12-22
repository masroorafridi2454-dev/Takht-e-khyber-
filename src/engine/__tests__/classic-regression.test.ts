import { describe, expect, it } from 'vitest';
import { applyMove, createGame } from '../gameState';
import { find } from './helpers';

/**
 * Golden test: Classic Mode must never change. The snapshot was recorded from the engine
 * before the Freestyle and Sandbox modes were added.
 */
describe('Classic Mode stays exactly the same', () => {
  it('starting position', () => {
    expect(createGame()).toMatchSnapshot();
  });
  it('a scripted game replays to the same state', () => {
    const script: [string, string][] = [
      ['B6', 'C6'], ['J6', 'I6'], ['A5', 'C4'], ['K7', 'I8'], ['C4', 'E5'], ['I8', 'G7'], ['E5', 'G6'],
    ];
    let s = createGame();
    for (const [from, to] of script) {
      const m = find(s, from, to);
      expect(m, `${from}-${to} must be legal`).toBeDefined();
      s = applyMove(s, m!);
    }
    expect(s).toMatchSnapshot();
  });
});
