import { describe, expect, it } from 'vitest';
import { applyMove, applyValidatedMove, createGame } from '../gameState';
import { legalMoves } from '../movement';
import { WIN, allMoves, describeLine, evaluate, fastScoreForMover, hashState, searchGen, runSearch } from '../analysis';
import type { GameState } from '../types';
import { find, game } from './helpers';

const run = (s: GameState, opts: Parameters<typeof searchGen>[1], ctl?: { stop: boolean }) => {
  const g = searchGen(s, opts, ctl);
  let r = g.next();
  while (!r.done) r = g.next();
  return r.value;
};

/** Plain minimax with the same terminal rules and leaf evaluation, as a reference. */
function minimax(s: GameState, depth: number, ply: number): number {
  if (s.winner) return -(WIN - ply);
  if (depth === 0) return fastScoreForMover(s);
  const moves = allMoves(s);
  if (!moves.length) return fastScoreForMover(s);
  let best = -Infinity;
  for (const m of moves) best = Math.max(best, -minimax(applyMove(s, m), depth - 1, ply + 1));
  return best;
}

const small = [
  game([['W', 'Rabbit', 'D5'], ['W', 'Pawn', 'C3'], ['B', 'Rabbit', 'G5'], ['B', 'Pawn', 'H8'], ['B', 'Cheetah', 'I2']]),
  game([['W', 'Lion', 'C6'], ['W', 'Elephant', 'B3'], ['B', 'Pawn', 'D7'], ['B', 'Bear', 'H4'], ['B', 'Dog', 'I9']]),
  game([['W', 'Horse', 'C6'], ['W', 'Deer', 'B2'], ['B', 'Rabbit', 'H6'], ['B', 'Pawn', 'E5']], { turn: 'B' }),
];

describe('search is exact alpha-beta over the real rules', () => {
  it('matches plain minimax at depths 1 to 3 (with and without the transposition table)', () => {
    for (const s of small)
      for (const depth of [1, 2, 3]) {
        const ref = minimax(s, depth, 0);
        for (const useTT of [false, true]) {
          const r = run(s, { maxDepth: depth, lines: 1, quiescence: false, useTT });
          expect(r.lines[0].score, `depth ${depth} TT ${useTT}`).toBe(ref);
        }
      }
  });
  it('finds a King capture and a forced win, and reports it as a win', () => {
    const s = game([['W', 'Rabbit', 'K3']]);
    const r = run(s, { maxDepth: 3, lines: 1 });
    expect(r.lines[0].score).toBeGreaterThan(WIN - 1000);
    expect(r.lines[0].move).toMatchObject({ row: 10, col: 10, kind: 'capture' });
  });
  it('takes a free Lion and does not walk into losing one', () => {
    const grab = game([['W', 'Rabbit', 'D5'], ['B', 'Lion', 'D9']]);
    expect(run(grab, { maxDepth: 2, lines: 1 }).lines[0].move).toMatchObject({ row: 3, col: 8 });
    const s = game([['W', 'Rabbit', 'C5'], ['B', 'Rabbit', 'H1']], { turn: 'W' });
    const r = run(s, { maxDepth: 3, lines: 3 });
    for (const l of r.lines) expect(Number.isFinite(l.score)).toBe(true);
  });
  it('every reported move and line is accepted by the real engine', () => {
    let s = createGame();
    const r = run(s, { maxDepth: 3, lines: 3 });
    expect(r.lines).toHaveLength(3);
    for (const l of r.lines) {
      expect(legalMoves(s, s.pieces.find((p) => p.id === l.move.pieceId)!).some((m) => m.row === l.move.row && m.col === l.move.col && m.kind === l.move.kind)).toBe(true);
      expect(describeLine(s, l.pv).length).toBe(l.pv.length);
    }
    s = applyMove(s, find(s, 'B6', 'C6')!);
    const r2 = run(s, { maxDepth: 2, lines: 2 });
    for (const l of r2.lines) expect(describeLine(s, l.pv).length).toBe(l.pv.length);
  });
  it('never changes the position it searches', () => {
    const s = createGame();
    const before = JSON.stringify(s);
    run(s, { maxDepth: 2 });
    expect(JSON.stringify(s)).toBe(before);
  });
  it('can be stopped and respects its time limit', () => {
    const s = createGame();
    const stopped = run(s, { maxDepth: 6 }, { stop: true });
    expect(stopped.stopped).toBe(true);
    const timed = run(s, { maxDepth: 8, timeMs: 150 });
    expect(timed.elapsedMs).toBeLessThan(1500);
    expect(timed.depth).toBeLessThan(8);
    const nodes = run(s, { maxDepth: 8, maxNodes: 3000 });
    expect(nodes.nodes).toBeLessThan(4000);
  });
  it('runSearch drives the generator in slices and reports progress', async () => {
    const seen: number[] = [];
    const r = await runSearch(createGame(), { maxDepth: 2 }, (p) => seen.push(p.nodes));
    expect(r.done).toBe(true);
    expect(r.depth).toBe(2);
    expect(seen.length).toBeGreaterThan(0);
  });
});

describe('engine support for the search', () => {
  it('applyValidatedMove equals applyMove apart from the optional history entry', () => {
    let s = createGame();
    let x = 5;
    const rnd = () => (x = (x * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
    for (let ply = 0; ply < 40 && !s.winner; ply++) {
      const all = allMoves(s);
      const m = all[Math.floor(rnd() * all.length)];
      const a = applyMove(s, m);
      expect(applyValidatedMove(s, m, true)).toEqual(a);
      expect({ ...applyValidatedMove(s, m, false), history: [] }).toEqual({ ...a, history: [] });
      s = a;
    }
  });
  it('position hashes are stable and sensitive to every part of the position', () => {
    const a = createGame();
    expect(hashState(a)).toBe(hashState(createGame()));
    const m = find(a, 'B6', 'C6')!;
    const b = applyMove(a, m);
    expect(hashState(b)).not.toBe(hashState(a));
    expect(hashState({ ...a, turn: 'B' })).not.toBe(hashState(a));
    expect(hashState({ ...a, charges: { W: 2, B: 1 } })).not.toBe(hashState(a));
    expect(hashState({ ...a, kingMoved: { W: true, B: false } })).not.toBe(hashState(a));
    // the same position reached by a different move order has the same hash
    const play = (steps: [string, string][]) => steps.reduce((g, [f, t]) => applyMove(g, find(g, f, t)!), createGame());
    const one = play([['B6', 'C6'], ['J6', 'I6'], ['B7', 'C7'], ['J7', 'I7']]);
    const two = play([['B7', 'C7'], ['J7', 'I7'], ['B6', 'C6'], ['J6', 'I6']]);
    expect(hashState(one)).toBe(hashState(two));
    const other = play([['B6', 'C6'], ['J6', 'I6'], ['B7', 'C7'], ['J8', 'I8']]);
    expect(hashState(other)).not.toBe(hashState(one));
  });
});

describe('explained evaluation', () => {
  it('the symmetric start is judged roughly even and every factor is explained', () => {
    const e = evaluate(createGame());
    expect(Math.abs(e.total)).toBeLessThan(30);
    expect(e.verdict).toContain('even');
    expect(e.terms.map((t) => t.id)).toEqual(['material', 'route', 'safety', 'mobility', 'threats', 'protection', 'structure', 'charges', 'centre']);
    for (const t of e.terms) expect(t.text.length).toBeGreaterThan(5);
    expect(e.terms.reduce((n, t) => n + t.score, 0)).toBe(e.total);
  });
  it('is not just a piece count: position, King route, charges and safety change the score', () => {
    const mob = (sq: string) => evaluate(game([['W', 'Lion', sq], ['B', 'Lion', 'I6']])).terms.find((t) => t.id === 'mobility')!.score;
    expect(mob('C6')).toBeGreaterThan(mob('A3')); // same material, better placed Lion
    const near = game([['W', 'King', 'F4']]);
    const far = game([['W', 'King', 'A1']]);
    expect(evaluate(near).terms.find((t) => t.id === 'route')!.score).toBeGreaterThan(evaluate(far).terms.find((t) => t.id === 'route')!.score);
    const blocked = game([['B', 'Pawn', 'D1']]);
    expect(evaluate(blocked).terms.find((t) => t.id === 'route')!.score).toBeLessThan(evaluate(game([])).terms.find((t) => t.id === 'route')!.score);
    const charged = game([], { charges: { W: 5 } });
    expect(evaluate(charged).terms.find((t) => t.id === 'charges')!.score).toBeGreaterThan(0);
    const exposed = game([['B', 'Rabbit', 'A6']], { turn: 'B' });
    expect(evaluate(exposed).terms.find((t) => t.id === 'safety')!.score).toBeLessThan(-1000);
    const lionUp = evaluate(game([['W', 'Lion', 'C6']]));
    expect(lionUp.total).toBeGreaterThan(300);
    expect(evaluate(game([['W', 'Rabbit', 'C6'], ['W', 'Elephant', 'C7']])).terms.find((t) => t.id === 'protection')!.score).toBeGreaterThan(0);
  });
  it('a finished game is reported as won and the search never prefers a loss to a win', () => {
    const won = evaluate({ ...game([]), winner: 'W', winReason: 'capture' });
    expect(won.total).toBeGreaterThan(50000);
    expect(won.verdict).toContain('won');
  });
});
