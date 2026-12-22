import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { applyMove, createGame } from '../gameState';
import { legalMoves } from '../movement';
import { parse } from '../coordinates';
import {
  buildGame, classicPosition, movePiece, placePiece, remaining, removePiece, validateForMatch, validatePlacement, withIds,
  type Position,
} from '../position';
import { deletePosition, listPositions, parsePosition, savePosition, type Store } from '../positionStorage';
import {
  rangeOf, redo, sandboxAdd, sandboxPlay, sandboxRemove, sandboxReposition, sandboxReset, sandboxSetCharges, startSandbox, undo,
} from '../sandbox';
import { find, game, at } from './helpers';

const P = (type: Position[number]['type'], side: 'W' | 'B', sq: string): Position[number] => {
  const [row, col] = parse(sq);
  return { type, side, row, col };
};
const fakeStore = (): Store & { data: Record<string, string> } => {
  const data: Record<string, string> = {};
  return {
    data,
    getItem: (k) => (k in data ? data[k] : null),
    setItem: (k, v) => { data[k] = v; },
    removeItem: (k) => { delete data[k]; },
  };
};

describe('Classic is untouched by the new modes', () => {
  it('the classic position builds exactly the Classic game', () => {
    expect(buildGame(classicPosition(), 'W')).toEqual(createGame());
  });
  it('the classic position is a valid match', () => {
    expect(validateForMatch(classicPosition())).toEqual([]);
  });
  it('engine code never imports from the interface or the modes', () => {
    const dir = join(__dirname, '..');
    const files = [...readdirSync(dir), ...readdirSync(join(dir, 'movement')).map((f) => join('movement', f))].filter((f) => f.endsWith('.ts'));
    const core = files.filter((f) => !['position.ts', 'positionStorage.ts', 'sandbox.ts'].includes(f));
    for (const f of core) {
      const src = readFileSync(join(dir, f), 'utf8');
      expect(src, f).not.toMatch(/components|hooks|sandbox|analysis|\/ai|positionStorage|from '\.\/position'|from '\.\.\/position'/);
    }
  });
});

describe('Freestyle validation', () => {
  it('requires one King per side and respects the army limits', () => {
    expect(validateForMatch([P('King', 'W', 'A1')])).toContain('Brown needs a King.');
    expect(validateForMatch([P('King', 'W', 'A1'), P('King', 'B', 'K11')])).toEqual([]);
    const twoKings = [P('King', 'W', 'A1'), P('King', 'W', 'B1')];
    expect(validatePlacement(twoKings).join()).toMatch(/no more King/);
    const pawns = Array.from({ length: 11 }, (_, i) => P('Pawn', 'W', `C${i + 1}`));
    expect(validatePlacement(pawns).join()).toMatch(/no more Pawn/);
  });
  it('allows fewer than 22 pieces and unusual arrangements anywhere on the board', () => {
    const odd = [P('King', 'W', 'F2'), P('King', 'B', 'F10'), P('Lion', 'W', 'K1'), P('Rabbit', 'B', 'A1'), P('Elephant', 'W', 'F6')];
    expect(validateForMatch(odd)).toEqual([]);
  });
  it('a King must stand on the road and not on the Throne', () => {
    expect(validatePlacement([P('King', 'W', 'C3')]).join()).toMatch(/King Road/);
    expect(validatePlacement([P('King', 'W', 'F6')]).join()).toMatch(/Throne/);
    expect(validatePlacement([P('King', 'W', 'F2')])).toEqual([]);
  });
  it('rejects two pieces on a square and squares off the board', () => {
    expect(validatePlacement([P('Pawn', 'W', 'C3'), P('Rabbit', 'B', 'C3')]).join()).toMatch(/share C3/);
    expect(validatePlacement([{ type: 'Pawn', side: 'W', row: 11, col: 0 }]).length).toBeGreaterThan(0);
  });
  it('counts what is left to place', () => {
    const r = remaining(classicPosition());
    expect(r.W.Pawn).toBe(0);
    expect(remaining([P('Pawn', 'W', 'C3')]).W.Pawn).toBe(9);
    expect(remaining([]).B.King).toBe(1);
  });
  it('editing helpers refuse invalid edits and replace on placement', () => {
    const ps = withIds([P('King', 'W', 'A1'), P('Pawn', 'W', 'C3')]);
    expect(placePiece(ps, 'King', 'W', 2, 2).error).toBeDefined();
    const rep = placePiece(ps, 'Rabbit', 'B', 2, 2);
    expect(rep.error).toBeUndefined();
    expect(rep.pieces.filter((p) => p.row === 2 && p.col === 2)).toHaveLength(1);
    expect(movePiece(ps, 2, 0, 0).error).toMatch(/occupied/);
    expect(removePiece(ps, 2)).toHaveLength(1);
  });
});

describe('Freestyle matches use the exact same rules', () => {
  it('a custom position plays with the normal engine, either side first', () => {
    const pos = [P('King', 'W', 'A1'), P('King', 'B', 'K11'), P('Rabbit', 'W', 'D5'), P('Pawn', 'B', 'D9')];
    const s = buildGame(pos, 'B');
    expect(s.turn).toBe('B');
    expect(s.charges).toEqual({ W: 1, B: 1 });
    const g = game([['W', 'Rabbit', 'D5'], ['B', 'Pawn', 'D9']]);
    expect(find(g, 'D5', 'D9')?.kind).toBe('capture');
  });
  it('Elephants, spray and King rules still behave the same in a custom start', () => {
    const s = buildGame([P('King', 'W', 'A1'), P('King', 'B', 'K11'), P('Dog', 'W', 'C6'), P('Pawn', 'B', 'D6'), P('Pawn', 'B', 'E7')], 'W');
    const dog = s.pieces.find((p) => p.type === 'Dog')!;
    const spray = legalMoves(s, dog).find((m) => m.kind === 'spray')!;
    expect(spray).toBeDefined();
    const n = applyMove(s, spray);
    expect(n.pieces.some((p) => p.type === 'Pawn')).toBe(false);
  });
});

describe('Saved arrangements', () => {
  it('save, list, load and delete reliably', () => {
    const st = fakeStore();
    const pos = [P('King', 'W', 'A1'), P('Lion', 'W', 'C3')];
    expect(savePosition('My plan', pos, st)).toHaveLength(1);
    expect(savePosition('My plan', [...pos, P('Pawn', 'W', 'D4')], st)).toHaveLength(1);
    expect(listPositions(st)[0].pieces).toHaveLength(3);
    expect(listPositions(st)[0].name).toBe('My plan');
    expect(deletePosition('My plan', st)).toHaveLength(0);
  });
  it('rejects bad names and bad data', () => {
    const st = fakeStore();
    expect(savePosition('   ', [P('King', 'W', 'A1')], st)).toBeNull();
    expect(savePosition('x', [P('King', 'W', 'C3')], st)).toBeNull();
    st.data['theboard-positions-v1'] = '{oops';
    expect(listPositions(st)).toEqual([]);
    st.data['theboard-positions-v1'] = JSON.stringify([{ name: 'bad', savedAt: 1, pieces: [{ type: 'constructor', side: 'W', row: 0, col: 0 }] }]);
    expect(listPositions(st)).toEqual([]);
    expect(parsePosition([{ type: 'Pawn', side: 'W', row: 'a', col: 0 }])).toBeNull();
  });
});

describe('Sandbox', () => {
  it('shows the real range of any piece, either side', () => {
    const sb = startSandbox([P('King', 'W', 'A1'), P('King', 'B', 'K11'), P('Rabbit', 'B', 'F6')]);
    const rabbit = sb.game.pieces.find((p) => p.type === 'Rabbit')!;
    expect(rangeOf(sb, rabbit.id)).toEqual(legalMoves(sb.game, rabbit));
    expect(rangeOf(sb, rabbit.id).length).toBeGreaterThan(0);
  });
  it('real moves use the engine and are recorded; repositioning is never a move', () => {
    let sb = startSandbox();
    const g0 = sb.game;
    const pawn = at(g0, 'B6');
    sb = sandboxPlay(sb, find(g0, 'B6', 'C6')!);
    expect(sb.game.history).toHaveLength(1);
    const e = sandboxReposition(sb, pawn.id, 5, 3);
    expect(e.error).toBeUndefined();
    expect(e.sb.game.history).toHaveLength(1); // no history entry, charges untouched
    expect(e.sb.game.charges).toEqual(sb.game.charges);
    expect(e.sb.game.turn).toBe(sb.game.turn);
  });
  it('either side may move at any time unless alternate turns is on', () => {
    let sb = startSandbox();
    sb = sandboxPlay(sb, find(sb.game, 'B6', 'C6')!);
    const brown = sandboxPlay(sb, find({ ...sb.game, turn: 'B' }, 'J6', 'I6')!);
    expect(brown.game.history).toHaveLength(2);
    const locked = { ...sb, alternate: true };
    expect(locked.game.turn).toBe('B');
    const white = find(sb.game, 'B7', 'C7')!; // White moving out of turn is refused
    expect(sandboxPlay(locked, white)).toBe(locked);
  });
  it('undo and redo restore exact positions', () => {
    let sb = startSandbox();
    const start = sb.game;
    sb = sandboxPlay(sb, find(sb.game, 'B6', 'C6')!);
    sb = sandboxRemove(sb, at(sb.game, 'A9').id);
    expect(sb.game.pieces).toHaveLength(43);
    sb = undo(sb);
    expect(sb.game.pieces).toHaveLength(44);
    sb = undo(sb);
    expect(sb.game).toEqual(start);
    sb = redo(sb);
    expect(sb.game.history).toHaveLength(1);
    expect(undo(startSandbox()).past).toHaveLength(0);
  });
  it('add, remove, charges and reset', () => {
    let sb = startSandbox([P('King', 'W', 'A1'), P('King', 'B', 'K11')]);
    const added = sandboxAdd(sb, 'Elephant', 'W', 5, 5);
    expect(added.error).toBeUndefined();
    expect(sandboxAdd(sb, 'King', 'W', 3, 3).error).toBeDefined();
    sb = sandboxSetCharges(added.sb, 'W', 5);
    expect(sb.game.charges.W).toBe(5);
    expect(sandboxSetCharges(sb, 'W', 99).game.charges.W).toBe(20);
    expect(sandboxReset(sb).game).toEqual(createGame());
  });
  it('the King dash and Smash can be tried by giving charges', () => {
    let sb = startSandbox([P('King', 'W', 'A1'), P('King', 'B', 'K11'), P('Pawn', 'B', 'B1')]);
    sb = sandboxSetCharges(sb, 'W', 3);
    const king = sb.game.pieces.find((p) => p.type === 'King' && p.side === 'W')!;
    expect(rangeOf(sb, king.id).map((m) => m.kind)).toEqual(['smash']);
  });
});
