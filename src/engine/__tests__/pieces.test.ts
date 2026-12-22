import { describe, expect, it } from 'vitest';
import { applyMove } from '../gameState';
import { at, dests, find, game, list, movesOf } from './helpers';
import { parse } from '../coordinates';

describe('Pawn', () => {
  it('moves 1 straight and 1-2 diagonally in every direction', () => {
    expect(dests(game([['W', 'Pawn', 'C6']]), 'C6')).toEqual(list('D6 B6 D5 D7 B5 B7 E4 E8 A4 A8'));
  });
  it('2-step diagonal cannot pass over any piece', () => {
    expect(dests(game([['W', 'Pawn', 'C6'], ['B', 'Rabbit', 'D7']]), 'C6')).not.toContain('E8');
    expect(dests(game([['W', 'Pawn', 'C6'], ['W', 'Pawn', 'D7']]), 'C6')).not.toContain('E8');
  });
  it('captures an enemy and can stack on a friendly Pawn', () => {
    expect(find(game([['W', 'Pawn', 'C6'], ['B', 'Rabbit', 'D7']]), 'C6', 'D7')?.kind).toBe('capture');
    expect(find(game([['W', 'Pawn', 'C6'], ['W', 'Pawn', 'D7']]), 'C6', 'D7')?.kind).toBe('stack');
  });
  it('a stack of 2 cannot move, and dies together when captured', () => {
    expect(movesOf(game([['W', 'Pawn', 'C6', 2]]), 'C6')).toHaveLength(0);
    const s = game([['W', 'Pawn', 'C6'], ['B', 'Pawn', 'D6', 2]]);
    const n = applyMove(s, find(s, 'C6', 'D6')!);
    expect(n.pieces.filter((p) => p.type === 'Pawn')).toHaveLength(1);
  });
  it('two Pawns make a stack, a third makes a Lion', () => {
    let s = game([['W', 'Pawn', 'C6'], ['W', 'Pawn', 'D6']]);
    s = applyMove(s, find(s, 'C6', 'D6')!);
    expect(at(s, 'D6')).toMatchObject({ type: 'Pawn', stack: 2 });
    let t = game([['W', 'Pawn', 'C6'], ['W', 'Pawn', 'D6', 2]]);
    t = applyMove(t, find(t, 'C6', 'D6')!);
    expect(at(t, 'D6')).toMatchObject({ type: 'Lion', side: 'W' });
    expect(t.pieces.some((p) => p.type === 'Pawn')).toBe(false);
    expect(t.history[0].special).toBe('Three Pawns became a Lion');
  });
});

describe('Rabbit, Deer, Cheetah', () => {
  it('Rabbit slides like a Rook and stops at pieces', () => {
    // F6 is a King Road square: a Rabbit standing there cannot slide along the road, only leave it
    expect(dests(game([['W', 'Rabbit', 'F6']]), 'F6')).toEqual(list('A6 B6 C6 D6 E6 G6 H6 I6 J6 K6'));
    expect(dests(game([['W', 'Rabbit', 'C6']]), 'C6')).toContain('F6'); // but it may enter the road from outside
    const d = dests(game([['W', 'Rabbit', 'C6'], ['W', 'Pawn', 'C8'], ['B', 'Pawn', 'E6']]), 'C6');
    expect(d).toContain('C7');
    expect(d).not.toContain('C8');
    expect(d).toContain('E6');
    expect(d).not.toContain('F6');
  });
  it('Deer moves exactly 3 diagonally with no jumping', () => {
    expect(dests(game([['W', 'Deer', 'F6']]), 'F6')).toEqual(list('I9 I3 C9 C3'));
    expect(dests(game([['W', 'Deer', 'F6'], ['B', 'Pawn', 'G7']]), 'F6')).not.toContain('I9');
    expect(dests(game([['W', 'Deer', 'F6'], ['W', 'Pawn', 'H8']]), 'F6')).not.toContain('I9');
    expect(find(game([['W', 'Deer', 'F6'], ['B', 'Pawn', 'I9']]), 'F6', 'I9')?.kind).toBe('capture');
  });
  it('Cheetah moves like a Knight and jumps', () => {
    expect(dests(game([['W', 'Cheetah', 'F6'], ['B', 'Pawn', 'F7'], ['W', 'Pawn', 'G6']]), 'F6')).toEqual(list('H7 H5 D7 D5 G8 G4 E8 E4'));
  });
});

describe('Horse', () => {
  it('uses its 7-square semicircle, rotated for Brown', () => {
    expect(dests(game([['W', 'Horse', 'C6']]), 'C6')).toEqual(list('E5 E6 E7 D4 D8 C4 C8'));
    expect(dests(game([['B', 'Horse', 'I6']]), 'I6')).toEqual(list('G5 G6 G7 H4 H8 I4 I8'));
  });
  it('cannot jump: straight squares and L squares are blocked by pieces', () => {
    expect(dests(game([['W', 'Horse', 'C6'], ['B', 'Pawn', 'D6']]), 'C6')).not.toContain('E6');
    expect(dests(game([['W', 'Horse', 'C6'], ['B', 'Pawn', 'D6']]), 'C6')).toContain('E7');
    expect(dests(game([['W', 'Horse', 'C6'], ['B', 'Pawn', 'D6'], ['B', 'Pawn', 'C7']]), 'C6')).not.toContain('E7');
  });
  it('teleports only from the far end and never onto a friend', () => {
    expect(find(game([['W', 'Horse', 'K6']]), 'K6', 'A6', 'teleport')).toBeDefined();
    expect(find(game([['W', 'Horse', 'K6'], ['W', 'Pawn', 'A6']]), 'K6', 'A6', 'teleport')).toBeUndefined();
    expect(movesOf(game([['W', 'Horse', 'C6']]), 'C6').some((m) => m.kind === 'teleport')).toBe(false);
    expect(find(game([['B', 'Horse', 'A3']]), 'A3', 'K3', 'teleport')).toBeDefined();
  });
});

describe('Bear', () => {
  it('uses the five diagram squares, rotated for Brown, and jumps', () => {
    expect(dests(game([['W', 'Bear', 'C6']]), 'C6')).toEqual(list('D6 D7 D8 C7 C8'));
    expect(dests(game([['B', 'Bear', 'I6']]), 'I6')).toEqual(list('H6 H5 H4 I5 I4'));
    const d = dests(game([['W', 'Bear', 'C6'], ['W', 'Pawn', 'D6'], ['B', 'Pawn', 'C7']]), 'C6');
    expect(d).toContain('C8');
    expect(d).toContain('D8');
    expect(d).not.toContain('D6');
  });
});

describe('Lion', () => {
  it('moves like a Rook plus the 12 second-ring squares (no corners, no first ring)', () => {
    const d = dests(game([['W', 'Lion', 'C6']]), 'C6');
    expect(d).toHaveLength(28);
    for (const q of ['E5', 'E7', 'A5', 'A7', 'D8', 'B8', 'D4', 'B4', 'E6', 'A6', 'C8', 'C4']) expect(d).toContain(q);
    for (const q of ['E8', 'E4', 'A8', 'A4', 'D7', 'D5', 'B7', 'B5']) expect(d).not.toContain(q);
  });
  it('cannot slide through pieces', () => {
    expect(dests(game([['W', 'Lion', 'C6'], ['W', 'Pawn', 'D6']]), 'C6')).not.toContain('E6');
  });
});

describe('Elephant', () => {
  it('moves one step in any direction onto empty squares', () => {
    expect(dests(game([['W', 'Elephant', 'C6']]), 'C6')).toEqual(list('D5 D6 D7 C5 C7 B5 B6 B7'));
    expect(movesOf(game([['W', 'Elephant', 'C6'], ['B', 'Pawn', 'D6']]), 'C6').some((m) => m.kind === 'capture')).toBe(false);
  });
  it('enemies cannot enter or capture inside its protection zone', () => {
    const s = game([['W', 'Elephant', 'C6'], ['W', 'Pawn', 'D6'], ['B', 'Rabbit', 'D1']]);
    const d = dests(s, 'D1');
    for (const q of ['D5', 'D6', 'D7']) expect(d).not.toContain(q);
    expect(d).toContain('D2');
    expect(dests(game([['W', 'Elephant', 'C6'], ['B', 'Cheetah', 'E7']]), 'E7')).not.toContain('D5');
  });
  it('only a Lion ring move kills an Elephant, and the protection then disappears', () => {
    expect(find(game([['W', 'Lion', 'C6'], ['B', 'Elephant', 'E7']]), 'C6', 'E7')?.kind).toBe('capture');
    expect(dests(game([['W', 'Rabbit', 'E1'], ['B', 'Elephant', 'E7']]), 'E1')).not.toContain('E7');
    expect(dests(game([['W', 'Cheetah', 'C6'], ['B', 'Elephant', 'E7']]), 'C6')).not.toContain('E7');
    let s = game([['W', 'Elephant', 'C6'], ['W', 'Pawn', 'D6'], ['B', 'Lion', 'E7'], ['B', 'Rabbit', 'D1']], { turn: 'B' });
    s = applyMove(s, find(s, 'E7', 'C6')!);
    expect(s.pieces.some((p) => p.type === 'Elephant')).toBe(false);
    expect(dests(s, 'D1')).toContain('D6');
  });
});

describe('Dog and Lion spray', () => {
  it('Dog moves one square forward (Brown the other way) and captures only Pawns', () => {
    expect(dests(game([['W', 'Dog', 'C6']]), 'C6')).toEqual(['D6']);
    expect(dests(game([['B', 'Dog', 'I6']]), 'I6')).toEqual(['H6']);
    expect(dests(game([['W', 'Dog', 'C6'], ['B', 'Rabbit', 'D6']]), 'C6')).toEqual([]);
    expect(find(game([['W', 'Dog', 'C6'], ['B', 'Pawn', 'D6']]), 'C6', 'D6')?.kind).toBe('capture');
  });
  it('a Pawn can capture a Dog in front of it', () => {
    expect(find(game([['B', 'Pawn', 'D6'], ['W', 'Dog', 'C6']]), 'D6', 'C6')?.kind).toBe('capture');
  });
  it('needs a formation of at least 2 Pawns, starting directly in front', () => {
    expect(movesOf(game([['W', 'Dog', 'C6'], ['B', 'Pawn', 'D6']]), 'C6').some((m) => m.kind === 'spray')).toBe(false);
    expect(movesOf(game([['W', 'Dog', 'C6'], ['B', 'Pawn', 'D7'], ['B', 'Pawn', 'E8']]), 'C6').some((m) => m.kind === 'spray')).toBe(false);
  });
  it('kills the whole diagonal line and lands on the last Pawn', () => {
    let s = game([['W', 'Dog', 'C6'], ['B', 'Pawn', 'D6'], ['B', 'Pawn', 'E7'], ['B', 'Pawn', 'F8']]);
    const sp = movesOf(s, 'C6').filter((m) => m.kind === 'spray');
    expect(sp).toHaveLength(1);
    s = applyMove(s, sp[0]);
    expect(s.pieces.filter((p) => p.type === 'Pawn')).toHaveLength(0);
    expect(at(s, 'F8').type).toBe('Dog');
    expect(s.history[0].captured).toHaveLength(3);
  });
  it('a gap ends the formation; each diagonal direction is its own option', () => {
    const gap = movesOf(game([['W', 'Dog', 'C6'], ['B', 'Pawn', 'D6'], ['B', 'Pawn', 'E7'], ['B', 'Pawn', 'G9']]), 'C6').filter((m) => m.kind === 'spray');
    expect(gap).toHaveLength(1);
    expect([gap[0].row, gap[0].col]).toEqual(parse('E7'));
    expect(movesOf(game([['W', 'Dog', 'C6'], ['B', 'Pawn', 'D6'], ['B', 'Pawn', 'E7'], ['B', 'Pawn', 'E5']]), 'C6').filter((m) => m.kind === 'spray')).toHaveLength(2);
  });
  it('the Lion sprays too and leaves other pieces alone', () => {
    let s = game([['W', 'Lion', 'C6'], ['B', 'Pawn', 'D6'], ['B', 'Pawn', 'E7'], ['B', 'Rabbit', 'E5']]);
    s = applyMove(s, movesOf(s, 'C6').find((m) => m.kind === 'spray')!);
    expect(s.pieces.some((p) => p.type === 'Rabbit')).toBe(true);
    expect(at(s, 'E7').type).toBe('Lion');
  });
});
