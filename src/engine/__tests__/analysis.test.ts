import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { applyMove, createGame } from '../gameState';
import { legalMoves } from '../movement';
import { name } from '../coordinates';
import { analyzePosition, blockedSquares, kingRoute } from '../analysis';
import { at, game } from './helpers';
import type { GameState } from '../types';

const reasons = (s: GameState, sq: string) => blockedSquares(s, at(s, sq)).map((b) => `${name(b.row, b.col)}:${b.reason}`);

describe('blocked squares explain why a square is unavailable', () => {
  it('friendly piece, path blocked, enemy Elephant, Dog restriction', () => {
    const rab = reasons(game([['W', 'Rabbit', 'C6'], ['W', 'Pawn', 'C8']]), 'C6');
    expect(rab).toContain('C8:Your own piece is there');
    expect(rab).toContain('C9:Another piece blocks the way');
    const ele = reasons(game([['W', 'Rabbit', 'C6'], ['B', 'Elephant', 'E6']]), 'C6');
    expect(ele.some((r) => r.endsWith('Protected by an enemy Elephant'))).toBe(true);
    expect(reasons(game([['W', 'Dog', 'C6'], ['B', 'Rabbit', 'D6']]), 'C6')).toContain('D6:A Dog can only capture Pawns');
    expect(reasons(game([['W', 'Cheetah', 'C6'], ['B', 'Elephant', 'E7']]), 'C6')).toContain('E7:Only a Lion can kill an Elephant');
  });
  it('King: own piece, blocked road, attacked square', () => {
    const k = reasons(game([['W', 'Pawn', 'B1']], { charges: { W: 3 } }), 'A1');
    expect(k).toContain('B1:Your own piece is there');
    expect(k).toContain('C1:A piece blocks the road before this square');
    expect(reasons(game([['B', 'Rabbit', 'B5']]), 'A1')).toContain('B1:This square is attacked by the enemy');
  });
  it('a legal move is never reported as blocked, in any position of random games', () => {
    for (const seed of [1, 2, 3, 4, 5]) {
      let s = createGame();
      let x = seed * 7919;
      const rnd = () => (x = (x * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
      for (let ply = 0; ply < 24 && !s.winner; ply++) {
        for (const p of s.pieces) {
          const legal = legalMoves(s, p);
          for (const b of blockedSquares(s, p)) expect(legal.some((m) => m.row === b.row && m.col === b.col)).toBe(false);
        }
        const all = s.pieces.filter((p) => p.side === s.turn).flatMap((p) => legalMoves(s, p));
        if (!all.length) break;
        s = applyMove(s, all[Math.floor(rnd() * all.length)]);
      }
    }
  });
});

describe('threat detection', () => {
  it('only counts real capturing moves, not mere range', () => {
    // Dog cannot capture a Rabbit; a Rabbit behind a blocker cannot capture either
    const s = game([['B', 'Dog', 'D6'], ['W', 'Rabbit', 'C6'], ['B', 'Rabbit', 'C10'], ['W', 'Pawn', 'C8'], ['W', 'Pawn', 'C3']]);
    const a = analyzePosition(s).attacks.B.map((x) => x.text);
    expect(a.some((t) => t.includes('capture White Rabbit'))).toBe(false);
    expect(a.some((t) => t.includes('Brown Rabbit on C10 can capture White Pawn on C8'))).toBe(true);
    expect(a.some((t) => t.includes('Pawn on C3'))).toBe(false);
  });
  it('Elephant protection stops an attack', () => {
    const s = game([['W', 'Elephant', 'C6'], ['W', 'Pawn', 'D6'], ['B', 'Rabbit', 'D1']]);
    const rep = analyzePosition(s);
    expect(rep.attacks.B.some((x) => x.targets.some((t) => t.square === 'D6'))).toBe(false);
    expect(rep.protections.map((p) => `${p.piece.square} by ${p.elephant.square}`)).toContain('D6 by C6');
  });
  it('flags King attacks first, and a King capture as a winning opportunity', () => {
    const s = game([['B', 'Rabbit', 'A6'], ['B', 'Pawn', 'K1']], { turn: 'B' });
    const rep = analyzePosition(s);
    expect(rep.attacks.B[0].kingAttack).toBe(true);
    expect(rep.opportunities.some((o) => o.winning && o.text.includes('King'))).toBe(true);
  });
  it('lists spray, Smash, teleport, Lion and Throne opportunities', () => {
    const spray = analyzePosition(game([['W', 'Dog', 'C6'], ['B', 'Pawn', 'D6'], ['B', 'Pawn', 'E7']]));
    expect(spray.opportunities.some((o) => o.text.includes('spray 2 Pawns'))).toBe(true);
    const smash = analyzePosition(game([['B', 'Pawn', 'B1']], { charges: { W: 3 } }));
    expect(smash.opportunities.some((o) => o.text.includes('King Smash'))).toBe(true);
    const tp = analyzePosition(game([['W', 'Horse', 'K6']]));
    expect(tp.opportunities.some((o) => o.text.includes('teleport to A6'))).toBe(true);
    const lion = analyzePosition(game([['W', 'Lion', 'C6'], ['B', 'Elephant', 'E7']]));
    expect(lion.opportunities.some((o) => o.text.includes('capture Brown Elephant'))).toBe(true);
    const throne = analyzePosition(game([['W', 'King', 'F5']], { charges: { W: 1 } }));
    expect(throne.opportunities.some((o) => o.text.includes('reach the Throne'))).toBe(true);
    const stack = analyzePosition(game([['W', 'Pawn', 'C6'], ['W', 'Pawn', 'D6', 2]]));
    expect(stack.opportunities.some((o) => o.text.includes('become a Lion'))).toBe(true);
  });
});

describe('King route analysis', () => {
  it('counts steps, blockers, attacked squares and charge turns', () => {
    const r = kingRoute(game([['B', 'Pawn', 'D1'], ['B', 'Rabbit', 'E5']], { charges: { W: 1 } }), 'W')!;
    expect(r.steps).toBe(10);
    expect(r.blockers).toEqual([{ square: 'D1', piece: 'Brown Pawn', enemy: true }]);
    expect(r.attacked).toContain('E1');
    expect(r.minOtherTurns).toBe(9); // before its first move the charge stays at 1
    expect(kingRoute(game([], { charges: { W: 3 }, kingMoved: true }), 'W')!.minOtherTurns).toBe(7);
  });
  it('knows when F6 is reachable, and when the King is past it', () => {
    const near = kingRoute(game([['W', 'King', 'F4']], { charges: { W: 2 }, kingMoved: true }), 'W')!;
    expect(near.reachableNow).toBe(true);
    expect(near.minOtherTurns).toBe(0);
    const past = kingRoute(game([['W', 'King', 'F7']]), 'W')!;
    expect(past.steps).toBeNull();
    expect(past.note).toContain('past the Throne');
    expect(kingRoute(game([]), 'B')!.steps).toBe(10);
  });
});

describe('analysis is read-only and shares the real engine', () => {
  it('never changes the state it analyses and every attack is a real legal move', () => {
    let s = createGame();
    let x = 42;
    const rnd = () => (x = (x * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
    for (let ply = 0; ply < 30 && !s.winner; ply++) {
      const before = JSON.stringify(s);
      const rep = analyzePosition(s);
      expect(JSON.stringify(s)).toBe(before);
      for (const side of ['W', 'B'] as const)
        for (const a of rep.attacks[side]) {
          const p = s.pieces.find((q) => q.id === a.attacker.id)!;
          expect(legalMoves(s, p).some((m) => name(m.row, m.col) === a.to && m.kind === a.kind)).toBe(true);
        }
      const all = s.pieces.filter((p) => p.side === s.turn).flatMap((p) => legalMoves(s, p));
      if (!all.length) break;
      s = applyMove(s, all[Math.floor(rnd() * all.length)]);
    }
  });
  it('the analysis module imports only the engine, never the interface; the engine never imports it', () => {
    const dir = join(__dirname, '..', 'analysis');
    for (const f of readdirSync(dir)) expect(readFileSync(join(dir, f), 'utf8'), f).not.toMatch(/components|hooks|react/);
    const core = readdirSync(join(__dirname, '..')).filter((f) => f.endsWith('.ts'));
    for (const f of core) expect(readFileSync(join(__dirname, '..', f), 'utf8'), f).not.toMatch(/analysis/);
  });
});
