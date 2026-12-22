import { describe, expect, it } from 'vitest';
import { applyMove, createGame } from '../gameState';
import { LEVELS, chooseMove, explainMove, highlights, mulberry32, replay, reviewGame, type AiGame } from '../ai';
import { previewMove } from '../analysis';
import { find, game } from './helpers';

const L3 = { ...LEVELS[3], timeMs: 1500, slip: 0 };

describe('"Why this move?" is read from the computer\'s own work', () => {
  it('reports the capture, the search facts and what changed in the evaluation', async () => {
    const s = game([['W', 'Rabbit', 'D5'], ['B', 'Lion', 'D9']]);
    const c = (await chooseMove(s, L3, () => 0.99))!;
    const e = await explainMove(s, c, L3);
    expect(e.move).toBe('Rabbit D5→D9');
    expect(e.reasons.join(' ')).toContain('Captures Lion');
    expect(e.factors.some((f) => f.startsWith('Material'))).toBe(true);
    expect(e.search).toMatch(/Searched [\d,]+ positions to depth \d; it judged this move worth/);
  });
  it('says when a tempting move was avoided because it exposes its own King', async () => {
    // the Rabbit on A3 shields the King from the Brown Rabbit; taking the Pawn on E3 would remove the shield
    const s = game([['W', 'Rabbit', 'A3'], ['B', 'Rabbit', 'A8'], ['B', 'Pawn', 'E3']]);
    const c = (await chooseMove(s, L3, () => 0.99))!;
    expect(c.move).not.toMatchObject({ row: 4, col: 2, kind: 'capture' });
    const e = await explainMove(s, c, L3);
    expect(e.considered.join(' ')).toMatch(/looked tempting but was avoided: Exposes its King/);
  });
  it('is honest when a weaker level deliberately played a lower-ranked move', async () => {
    const s = game([['W', 'Rabbit', 'D5'], ['B', 'Lion', 'D9'], ['B', 'Pawn', 'H3']]);
    let found = false;
    for (let i = 1; i < 40 && !found; i++) {
      const c = (await chooseMove(s, LEVELS[1], mulberry32(i)))!;
      if (!c.slipped) continue;
      found = true;
      const e = await explainMove(s, c, LEVELS[1]);
      expect(e.notes.join(' ')).toContain('on purpose');
      expect(e.notes.join(' ')).toContain('Its best-ranked option was');
    }
    expect(found).toBe(true);
  });
  it('previews can speak in the computer\'s voice without changing the facts', () => {
    const s = game([['W', 'Rabbit', 'A3'], ['B', 'Rabbit', 'A8']]);
    const m = find(s, 'A3', 'B3')!;
    expect(previewMove(s, m, 'you')!.lines.map((l) => l.text).join(' ')).toContain('Exposes your King');
    expect(previewMove(s, m, 'its')!.lines.map((l) => l.text).join(' ')).toContain('Exposes its King');
    expect(previewMove(s, m, 'you')!.exposesKing).toBe(previewMove(s, m, 'its')!.exposesKing);
  });
});

describe('match review', () => {
  const g: AiGame = { config: { human: 'W', level: 1, setup: 'classic', start: null }, moves: [] };
  it('replays every position and finds big swings, such as winning a Lion', () => {
    const s0 = game([['W', 'Rabbit', 'D5'], ['B', 'Lion', 'D9'], ['B', 'Pawn', 'H3']]);
    const start = { position: s0.pieces.map(({ type, side, row, col }) => ({ type, side, row, col })), first: 'W' as const };
    const custom: AiGame = { config: { human: 'W', level: 1, setup: 'freestyle', start }, moves: [find(s0, 'D5', 'D9')!] };
    const r = reviewGame(custom)!;
    expect(r.states).toHaveLength(2);
    expect(r.totals).toHaveLength(2);
    expect(r.moments[0].side).toBe('W');
    expect(r.moments[0].delta).toBeGreaterThan(500);
    expect(highlights(r, 'W').best[0].label).toContain('captures Lion');
    expect(highlights(r, 'B').worst).toHaveLength(0);
  });
  it('matches the engine position for position and refuses an impossible game', () => {
    let s = createGame();
    const moves = [] as AiGame['moves'];
    for (const [a, b] of [['B6', 'C6'], ['J6', 'I6'], ['A5', 'C4']] as const) { const m = find(s, a, b)!; moves.push(m); s = applyMove(s, m); }
    const r = reviewGame({ ...g, moves })!;
    expect(r.states[3]).toEqual(s);
    expect(replay({ ...g, moves })).toEqual(s);
    expect(reviewGame({ ...g, moves: [{ pieceId: 1, row: 5, col: 5, kind: 'move' }] })).toBeNull();
    for (const t of r.totals) expect(Math.abs(t)).toBeLessThanOrEqual(1500);
  });
});
