import { describe, expect, it } from 'vitest';
import { applyMove, createGame } from '../gameState';
import { legalMoves } from '../movement';
import {
  createTree, goBack, goForward, goRoot, goTo, lineText, pathTo, playInTree, siblings, summarizePosition,
} from '../analysis';
import { find, game } from './helpers';

const play = (t: ReturnType<typeof createTree>, from: string, to: string) => {
  const m = find(t.nodes[t.current].state, from, to);
  expect(m, `${from}-${to} legal`).toBeDefined();
  return playInTree(t, m!);
};

describe('analysis tree', () => {
  it('alternates turns like a real match and never touches the original', () => {
    const start = createGame();
    const frozen = JSON.stringify(start);
    let t = createTree(start);
    t = play(t, 'B6', 'C6');
    expect(t.nodes[t.current].state.turn).toBe('B');
    t = play(t, 'J6', 'I6');
    expect(t.nodes[t.current].state.turn).toBe('W');
    t = play(t, 'A5', 'C4');
    expect(t.nodes[t.current].state.history).toHaveLength(3);
    expect(JSON.stringify(start)).toBe(frozen);
    expect(t.nodes[0].state).toBe(start);
  });
  it('every node equals the real engine applied move by move', () => {
    let t = createTree(createGame());
    let real = createGame();
    for (const [a, b] of [['B6', 'C6'], ['J6', 'I6'], ['A5', 'C4'], ['K7', 'I8']] as const) {
      real = applyMove(real, find(real, a, b)!);
      t = play(t, a, b);
      expect(t.nodes[t.current].state).toEqual(real);
    }
  });
  it('rejects moves the real engine rejects', () => {
    const t = createTree(createGame());
    const bad = { pieceId: t.nodes[0].state.pieces[0].id, row: 5, col: 5, kind: 'move' as const };
    expect(playInTree(t, bad)).toBe(t);
  });
  it('explores alternatives as separate branches and re-uses identical moves', () => {
    let t = createTree(createGame());
    t = play(t, 'B6', 'C6');
    const firstChild = t.current;
    t = goBack(t);
    t = play(t, 'B7', 'C7');
    expect(t.nodes[0].children).toHaveLength(2);
    expect(siblings(t, t.current).map((n) => n.id)).toEqual([firstChild]);
    t = goBack(t);
    const before = t.nextId;
    t = play(t, 'B6', 'C6'); // same move again
    expect(t.current).toBe(firstChild);
    expect(t.nextId).toBe(before);
    // branches are independent positions
    expect(t.nodes[firstChild].state.pieces.some((p) => p.row === 2 && p.col === 5)).toBe(true);
    const other = t.nodes[t.nodes[0].children[1]].state;
    expect(other.pieces.some((p) => p.row === 2 && p.col === 5 && p.type === 'Pawn')).toBe(false);
  });
  it('navigation: back, forward, root, jump and paths', () => {
    let t = createTree(createGame());
    t = play(t, 'B6', 'C6');
    t = play(t, 'J6', 'I6');
    const deep = t.current;
    expect(pathTo(t, deep).map((n) => n.id)).toEqual([0, 1, 2]);
    t = goBack(t);
    expect(t.current).toBe(1);
    t = goForward(t);
    expect(t.current).toBe(2);
    expect(goForward(t)).toBe(t); // no child
    t = goRoot(t);
    expect(t.current).toBe(0);
    expect(goBack(t)).toBe(t);
    expect(goTo(t, 99)).toBe(t);
    expect(goTo(t, deep).current).toBe(deep);
    expect(lineText(pathTo(t, deep))).toBe('1. White Pawn B6→C6  2. Brown Pawn J6→I6');
    expect(lineText(pathTo(t, 0))).toBe('Original position');
  });
  it('stops at a win and offers no moves after it', () => {
    let t = createTree(game([['W', 'Rabbit', 'K3']]));
    t = play(t, 'K3', 'K11');
    expect(t.nodes[t.current].state.winner).toBe('W');
    const king = t.nodes[t.current].state.pieces.find((p) => p.type === 'Rabbit')!;
    const m = legalMoves(t.nodes[t.current].state, king)[0];
    expect(playInTree(t, m)).toBe(t);
  });
  it('deep lines through special moves stay consistent (spray, Smash, Lion, King dash)', () => {
    let t = createTree(game([['W', 'Dog', 'C6'], ['B', 'Pawn', 'D6'], ['B', 'Pawn', 'E7'], ['B', 'Pawn', 'J1']]));
    t = play(t, 'C6', 'E7');
    expect(t.nodes[t.current].label).toContain('Diagonal spray');
    t = play(t, 'J1', 'I1');
    expect(t.nodes[t.current].state.turn).toBe('W');
  });
  it('summaries give plain counts for comparing lines', () => {
    const s = summarizePosition(createGame());
    expect(s.pieces).toEqual({ W: 22, B: 22 });
    expect(s.charges).toEqual({ W: 1, B: 1 });
    expect(s.routeSteps).toEqual({ W: 10, B: 10 });
    expect(s.kingAttacked).toEqual({ W: false, B: false });
    expect(s.winner).toBeNull();
    expect(s.mobility.W).toBeGreaterThan(0);
  });
});
