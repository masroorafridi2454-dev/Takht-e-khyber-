import { describe, expect, it } from 'vitest';
import { applyMove } from '../gameState';
import { at, dests, find, game, list, movesOf } from './helpers';

describe('King movement', () => {
  it('1 charge: one step forward; blocked by its own piece', () => {
    expect(dests(game([]), 'A1')).toEqual(['B1']);
    expect(dests(game([['W', 'Horse', 'B1']]), 'A1')).toEqual([]);
  });
  it('dashes up to its charges, forward only, along the road', () => {
    expect(dests(game([], { charges: { W: 5 } }), 'A1')).toEqual(list('B1 C1 D1 E1 F1'));
    expect(dests(game([['W', 'King', 'E1']], { charges: { W: 5 } }), 'E1')).not.toContain('D1');
    expect(dests(game([], { charges: { B: 2 } }), 'K11')).toEqual(list('J11 I11'));
  });
  it('stops before blockers and attacked squares', () => {
    expect(dests(game([['B', 'Dog', 'D1']], { charges: { W: 4 } }), 'A1')).toEqual(list('B1 C1'));
    expect(dests(game([['B', 'Rabbit', 'B5']]), 'A1')).toEqual([]);
    expect(dests(game([['B', 'Rabbit', 'D5']], { charges: { W: 4 } }), 'A1')).toEqual(list('B1 C1'));
  });
  it('a Dog or an Elephant never attacks the King; an Elephant zone protects it', () => {
    expect(movesOf(game([['B', 'Dog', 'C1']], { charges: { W: 2 } }), 'A1').length).toBeGreaterThan(0);
    expect(dests(game([['W', 'Elephant', 'B2'], ['B', 'Rabbit', 'B5']], { charges: { W: 3 } }), 'A1')).toContain('B1');
  });
});

describe('King Smash', () => {
  it('kills an adjacent enemy blocker with 3+ charges, takes its square, spends all charges', () => {
    let s = game([['B', 'Pawn', 'B1']], { charges: { W: 3 } });
    const m = movesOf(s, 'A1');
    expect(m).toHaveLength(1);
    expect(m[0].kind).toBe('smash');
    s = applyMove(s, m[0]);
    expect(at(s, 'B1').type).toBe('King');
    expect(s.charges.W).toBe(0);
    expect(s.history[0].special).toBe('King Smash');
  });
  it('needs 3 charges, adjacency, and an enemy that is not an Elephant', () => {
    expect(dests(game([['B', 'Pawn', 'B1']], { charges: { W: 2 } }), 'A1')).toEqual([]);
    expect(movesOf(game([['B', 'Pawn', 'C1']], { charges: { W: 3 } }), 'A1').some((m) => m.kind === 'smash')).toBe(false);
    expect(movesOf(game([['B', 'Elephant', 'B1']], { charges: { W: 3 } }), 'A1').some((m) => m.kind === 'smash')).toBe(false);
    expect(movesOf(game([['W', 'Pawn', 'B1']], { charges: { W: 3 } }), 'A1').some((m) => m.kind === 'smash')).toBe(false);
  });
});

describe('King charges and winning', () => {
  it('stays at 1 before the first King move, then spends to 0 and charges again', () => {
    let s = game([['W', 'Pawn', 'C3']]);
    s = applyMove(s, find(s, 'C3', 'D3')!);
    expect(s.charges.W).toBe(1);
    s = game([]);
    s = applyMove(s, movesOf(s, 'A1')[0]);
    expect(s.charges.W).toBe(0);
    expect(s.kingMoved.W).toBe(true);
    let t = game([['W', 'King', 'B1'], ['W', 'Pawn', 'C3']], { charges: { W: 0 }, kingMoved: true });
    t = applyMove(t, find(t, 'C3', 'D3')!);
    expect(t.charges.W).toBe(1);
    expect(t.charges.B).toBe(1);
  });
  it('the King reaching F6 wins immediately and ends the game', () => {
    let s = game([['W', 'King', 'F4']], { charges: { W: 2 } });
    s = applyMove(s, find(s, 'F4', 'F6')!);
    expect(s.winner).toBe('W');
    expect(s.winReason).toBe('throne');
    expect(applyMove(s, movesOf(s, 'K11')[0] ?? { pieceId: 0, row: 0, col: 0, kind: 'move' })).toBe(s);
  });
  it('capturing the enemy King wins', () => {
    let s = game([['W', 'Rabbit', 'K3']]);
    const m = find(s, 'K3', 'K11')!;
    expect(m.kind).toBe('capture');
    s = applyMove(s, m);
    expect(s.winner).toBe('W');
    expect(s.winReason).toBe('capture');
  });
});

describe('turns and validation', () => {
  it('rejects moves by the wrong side and moves that are not legal', () => {
    const s = game([['W', 'Pawn', 'C3'], ['B', 'Pawn', 'I3']]);
    const bm = movesOf(game([['W', 'Pawn', 'C3'], ['B', 'Pawn', 'I3']], { turn: 'B' }), 'I3')[0];
    expect(applyMove(s, bm)).toBe(s);
    expect(applyMove(s, { pieceId: at(s, 'C3').id, row: 9, col: 9, kind: 'move' })).toBe(s);
  });
  it('alternates turns and records history with charges', () => {
    let s = game([['W', 'Pawn', 'C3'], ['B', 'Pawn', 'I3']]);
    s = applyMove(s, find(s, 'C3', 'D3')!);
    expect(s.turn).toBe('B');
    s = applyMove(s, find(s, 'I3', 'H3')!);
    expect(s.turn).toBe('W');
    expect(s.history.map((h) => `${h.turn} ${h.side} ${h.piece} ${h.from}-${h.to}`)).toEqual(['1 W Pawn C3-D3', '2 B Pawn I3-H3']);
  });
});
