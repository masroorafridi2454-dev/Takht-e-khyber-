import { describe, expect, it } from 'vitest';
import { applyMove } from '../gameState';
import { legalMoves } from '../movement';
import { blockedSquares, analyzePosition } from '../analysis';
import { PIECE_TYPES } from '../pieces';
import { isRoad, name, parse } from '../coordinates';
import type { PieceType } from '../types';
import { at, dests, find, game, list, movesOf } from './helpers';

describe('King Road rule: a piece standing on the road cannot move along it or capture the King', () => {
  it("the Lion from the player's screenshot: on F8 it has only off-road moves and cannot take the King on F11", () => {
    const s = game([['W', 'Lion', 'F8'], ['B', 'King', 'F11']]);
    const d = dests(s, 'F8');
    expect(d.some((q) => isRoad(...parse(q)))).toBe(false); // no road square at all
    expect(d).toContain('G8'); // it can leave the road on either side
    expect(d).toContain('E8');
    expect(movesOf(s, 'F8').some((m) => m.kind === 'capture')).toBe(false);
    expect(analyzePosition(s).attacks.W.some((a) => a.kingAttack)).toBe(false); // not a threat either
  });
  it('the same Lion off the road CAN take the King, and can jump onto the road from outside', () => {
    const s = game([['W', 'Lion', 'C8'], ['B', 'King', 'F8']], { turn: 'W' });
    const cap = find(s, 'C8', 'F8', 'capture');
    expect(cap).toBeDefined();
    expect(applyMove(s, cap!).winner).toBe('W');
    // ring squares that land on the road from outside are fine too
    const ring = game([['W', 'Lion', 'D6']]);
    expect(dests(ring, 'D6')).toContain('F6');
  });
  it('after leaving the road, a piece may come back onto a different road square', () => {
    let s = game([['W', 'Rabbit', 'F4']]);
    expect(dests(s, 'F4')).not.toContain('F9');
    s = applyMove(s, find(s, 'F4', 'C4')!); // off the road to the white side
    s = { ...s, turn: 'W' };
    expect(dests(s, 'C4')).toContain('F4'); // back on, to the very square it left or any other it can reach
    expect(dests(game([['W', 'Rabbit', 'C9']]), 'C9')).toContain('F9');
  });
  it('holds for every piece type except the King: no legal move goes from the road to the road', () => {
    for (const t of PIECE_TYPES.filter((x): x is Exclude<PieceType, 'King'> => x !== 'King')) {
      for (const sq of ['F5', 'F6', 'F9', 'E1', 'C1', 'H11', 'J11', 'B1']) {
        const stack = t === 'Pawn' ? [['W', 'Pawn', 'F4'], ['B', 'Rabbit', 'G5']] : [['B', 'Pawn', 'G6'], ['B', 'Rabbit', 'I9']];
        const s = game([['W', t, sq], ...(stack as never[])]);
        for (const m of legalMoves(s, at(s, sq))) expect(isRoad(m.row, m.col), `${t} on ${sq} -> ${name(m.row, m.col)}`).toBe(false);
      }
    }
  });
  it('covers the special moves: stacking, spray, Elephant steps, Dog steps and Horse teleport', () => {
    // a Pawn on the road cannot stack onto a friendly Pawn that is also on the road
    const stack = game([['W', 'Pawn', 'F2'], ['W', 'Pawn', 'F3']]);
    expect(dests(stack, 'F2')).not.toContain('F3');
    expect(dests(game([['W', 'Pawn', 'F2'], ['W', 'Pawn', 'E3']]), 'F2')).toContain('E3'); // leaving the road to stack is fine
    // an Elephant on the road steps off it only
    expect(dests(game([['W', 'Elephant', 'F6']]), 'F6')).toEqual(list('G5 G6 G7 E5 E6 E7'));
    // a Dog on the road cannot step forward onto the next road square, but can when that square is off the road
    expect(dests(game([['W', 'Dog', 'E1']]), 'E1')).toEqual([]); // F1 is road
    expect(dests(game([['W', 'Dog', 'E2']]), 'E2')).toEqual(['F2']); // E2 is off the road: F2 is a road square it may enter
    // Horse standing on the road may still teleport to a square off the road
    expect(movesOf(game([['W', 'Horse', 'K11']]), 'K11').some((m) => m.kind === 'teleport' && name(m.row, m.col) === 'A11')).toBe(true);
  });
  it('the Horse that starts on B1 (a road square) cannot move to D1 now, but still has its other squares', () => {
    const d = dests(game([['W', 'Horse', 'B1']]), 'B1');
    expect(d).not.toContain('D1');
    expect(d).toContain('D2');
    expect(d).toContain('C3');
  });
  it('the King himself is not limited: he still dashes along the road and can smash a blocker or capture a King on the road', () => {
    expect(dests(game([], { charges: { W: 3 } }), 'A1')).toEqual(list('B1 C1 D1'));
    const smash = game([['B', 'Pawn', 'B1']], { charges: { W: 3 } });
    expect(movesOf(smash, 'A1').map((m) => m.kind)).toEqual(['smash']);
    const kings = game([['W', 'King', 'F5'], ['B', 'King', 'F6']], { charges: { W: 3 } });
    expect(movesOf(kings, 'F5').map((m) => m.kind)).toEqual(['smash']); // the King may smash an adjacent enemy blocker, even the King
  });
  it('danger detection follows the rule: a piece on the road does not attack the King, a piece outside the road does', () => {
    const onRoad = game([['B', 'Rabbit', 'F9']], { charges: { W: 2 } }); // Brown Rabbit on the road
    const k1 = game([['W', 'King', 'F4']], { charges: { W: 2 } });
    expect(dests({ ...k1, pieces: [...k1.pieces, ...onRoad.pieces.filter((p) => p.type === 'Rabbit').map((p) => ({ ...p, id: 99 }))] }, 'F4')).toEqual(list('F5 F6'));
    const outside = game([['B', 'Rabbit', 'A6']], { charges: { W: 2 } }); // attacks up column 6, including the road square F6
    const k2 = game([['W', 'King', 'F4'], ['B', 'Rabbit', 'A6']], { charges: { W: 2 } });
    expect(dests(k2, 'F4')).toEqual(['F5']);
    void outside;
  });
  it('blocked-square explanations name the rule', () => {
    const s = game([['W', 'Lion', 'F8'], ['B', 'King', 'F11']]);
    const reasons = blockedSquares(s, at(s, 'F8')).map((b) => `${name(b.row, b.col)}:${b.reason}`);
    expect(reasons.some((r) => r.startsWith('F7:') && r.includes('cannot move to another road square'))).toBe(true);
    expect(reasons.some((r) => r.startsWith('F11:') && r.includes('cannot capture the King'))).toBe(true);
    expect(reasons.some((r) => r.startsWith('G8:'))).toBe(false); // off-road squares are not blocked by this rule
  });
});
