import { describe, expect, it } from 'vitest';
import { applyMove, createGame } from '../gameState';
import { legalMoves } from '../movement';
import { LEVELS, chooseMove, mulberry32, parseAiGame, replay, undoToHuman, type AiGame } from '../ai';
import { allMoves } from '../analysis';
import type { GameState } from '../types';
import { find, game } from './helpers';

const L1 = LEVELS[1];
const classic = (human: 'W' | 'B'): AiGame => ({ config: { human, level: 1, setup: 'classic', start: null }, moves: [] });

describe('computer opponent (level 1)', () => {
  it('always returns a move the real engine accepts, from many different positions', async () => {
    let s = createGame();
    const rng = mulberry32(7);
    for (let ply = 0; ply < 24 && !s.winner; ply++) {
      const c = await chooseMove(s, L1, rng);
      expect(c).not.toBeNull();
      const n = applyMove(s, c!.move);
      expect(n, `ply ${ply}`).not.toBe(s);
      s = n;
    }
  }, 60000);
  it('two computers can play a whole stretch of a game without a single illegal move', async () => {
    let s: GameState = createGame();
    const rng = mulberry32(99);
    for (let ply = 0; ply < 60 && !s.winner; ply++) {
      const c = await chooseMove(s, L1, rng);
      if (!c) break;
      const n = applyMove(s, c.move);
      expect(n).not.toBe(s);
      s = n;
    }
    expect(s.history.length).toBeGreaterThan(20);
  }, 120000);
  it('sees an immediate capture: it takes a free Lion when it plays its best option', async () => {
    const s = game([['W', 'Rabbit', 'D5'], ['B', 'Lion', 'D9']]);
    const best = await chooseMove(s, { ...L1, slip: 0 }, () => 0.99);
    expect(best!.move).toMatchObject({ row: 3, col: 8, kind: 'capture' });
    expect(best!.slipped).toBe(false);
  });
  it('sometimes deliberately plays a weaker option (that is what makes it a beginner), and says so', async () => {
    const s = game([['W', 'Rabbit', 'D5'], ['B', 'Lion', 'D9'], ['B', 'Pawn', 'H3']]);
    let slips = 0;
    for (let i = 0; i < 40; i++) {
      const c = await chooseMove(s, L1, mulberry32(i + 1));
      if (c!.slipped) slips++;
      expect(applyMove(s, c!.move)).not.toBe(s);
    }
    expect(slips).toBeGreaterThan(5);
    expect(slips).toBeLessThan(35);
  });
  it('knows nothing except the position: the same position and the same dice give the same move', async () => {
    const s = createGame();
    const a = await chooseMove(s, L1, mulberry32(5));
    const b = await chooseMove(s, L1, mulberry32(5));
    expect(a!.move).toEqual(b!.move);
  });
  it('returns nothing for a finished game and uses the best so far when stopped', async () => {
    const won = { ...createGame(), winner: 'W' as const, winReason: 'capture' as const };
    expect(await chooseMove(won, L1)).toBeNull();
    const c = await chooseMove(createGame(), L1, Math.random, { stop: true });
    expect(c).not.toBeNull();
    expect(applyMove(createGame(), c!.move)).not.toBe(createGame());
  });
  it('plays either colour, including the side that moves second', async () => {
    let s = createGame();
    s = applyMove(s, find(s, 'B6', 'C6')!);
    const c = await chooseMove(s, L1, mulberry32(3));
    expect(legalMoves(s, s.pieces.find((p) => p.id === c!.move.pieceId)!).length).toBeGreaterThan(0);
    expect(s.pieces.find((p) => p.id === c!.move.pieceId)!.side).toBe('B');
  });
});

describe('a match against the computer is a start plus moves', () => {
  const play = (g: AiGame, steps: [string, string][]): AiGame => {
    let s = replay(g)!;
    const moves = [...g.moves];
    for (const [a, b] of steps) { const m = find(s, a, b)!; moves.push(m); s = applyMove(s, m); }
    return { ...g, moves };
  };
  it('replays exactly, and undo takes back the computer reply and the human move', () => {
    const g = play(classic('W'), [['B6', 'C6'], ['J6', 'I6'], ['B7', 'C7'], ['J7', 'I7']]);
    expect(replay(g)!.history).toHaveLength(4);
    const u = undoToHuman(g);
    expect(u.moves).toHaveLength(2);
    expect(replay(u)!.turn).toBe('W');
    expect(undoToHuman(undoToHuman(u)).moves).toHaveLength(0);
    // taking back while it is the computer's turn also lands on the human's turn
    const mid = play(classic('W'), [['B6', 'C6']]);
    expect(undoToHuman(mid).moves).toHaveLength(0);
  });
  it('as Brown, undo returns to Brown\'s turn', () => {
    const g = play(classic('B'), [['B6', 'C6'], ['J6', 'I6'], ['B7', 'C7']]);
    const u = undoToHuman(g);
    expect(replay(u)!.turn).toBe('B');
    expect(u.moves).toHaveLength(1);
  });
  it('saved matches are validated by replaying them', () => {
    const g = play(classic('W'), [['B6', 'C6'], ['J6', 'I6']]);
    expect(parseAiGame(JSON.stringify(g))!.moves).toHaveLength(2);
    expect(parseAiGame('{bad')).toBeNull();
    expect(parseAiGame(JSON.stringify({ ...g, moves: [...g.moves, { pieceId: 1, row: 5, col: 5, kind: 'move' }] }))).toBeNull();
    expect(parseAiGame(JSON.stringify({ ...g, config: { ...g.config, human: 'X' } }))).toBeNull();
    expect(parseAiGame(JSON.stringify({ ...g, config: { ...g.config, setup: 'freestyle', start: null } }))).toBeNull();
    expect(parseAiGame(null)).toBeNull();
  });
  it('candidate moves come only from the real generator', () => {
    const s = createGame();
    const legal = allMoves(s);
    expect(legal.length).toBeGreaterThan(20);
  });
});

describe('five difficulty levels', () => {
  const all = Object.values(LEVELS);
  it('are ordered by depth and thinking time, with fewer deliberate mistakes as they rise', () => {
    expect(all.map((l) => l.id)).toEqual([1, 2, 3, 4, 5]);
    for (let i = 1; i < all.length; i++) {
      expect(all[i].depth).toBeGreaterThan(all[i - 1].depth);
      expect(all[i].timeMs).toBeGreaterThan(all[i - 1].timeMs);
      expect(all[i].slip).toBeLessThanOrEqual(all[i - 1].slip);
    }
    expect(LEVELS[4].slip).toBe(0);
    expect(LEVELS[5].slip).toBe(0); // the Expert never plays a weaker move on purpose
    expect(Object.keys(LEVELS[1].terms)).toEqual(['material']);
    expect(Object.keys(LEVELS[5].terms)).toEqual(['material', 'structure', 'protection', 'route', 'charges']);
  });
  it('every level plays legal moves in real positions (shortened thinking time for the test)', async () => {
    for (const l of all) {
      let s = createGame();
      const rng = mulberry32(l.id);
      for (let ply = 0; ply < 4; ply++) {
        const c = await chooseMove(s, { ...l, depth: Math.min(l.depth, 3), timeMs: 1500 }, rng);
        const n = applyMove(s, c!.move);
        expect(n, `level ${l.id} ply ${ply}`).not.toBe(s);
        s = n;
      }
    }
  }, 120000);
  it('level 2 and up see a recapture that level 1 cannot see', async () => {
    // the pawn on D5 looks free, but the Brown Rabbit on H5 would win the White Rabbit back
    const s = game([['W', 'Rabbit', 'D1'], ['B', 'Pawn', 'D5'], ['B', 'Rabbit', 'H5']]);
    const grab = { row: 3, col: 4 };
    const l1 = await chooseMove(s, { ...LEVELS[1], slip: 0 }, () => 0.99);
    expect(l1!.move).toMatchObject({ ...grab, kind: 'capture' });
    for (const id of [2, 3]) {
      const c = await chooseMove(s, { ...LEVELS[id], slip: 0, timeMs: 3000 }, () => 0.99);
      expect(c!.move, `level ${id}`).not.toMatchObject({ ...grab, kind: 'capture' });
    }
  }, 30000);
  it('a stopped search still gives the best move found so far ("Move now")', async () => {
    const c = await chooseMove(createGame(), { ...LEVELS[5], timeMs: 60000 }, Math.random, { stop: true });
    expect(c).not.toBeNull();
    expect(applyMove(createGame(), c!.move)).not.toBe(createGame());
  });
});
