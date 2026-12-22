import { describe, expect, it } from 'vitest';
import { applyMove, createGame } from '../gameState';
import { legalMoves } from '../movement';
import { previewMove } from '../analysis';
import { at, find, game } from './helpers';

const texts = (p: ReturnType<typeof previewMove>) => p!.lines.map((l) => `${l.tone}:${l.text}`).join('\n');

describe('move preview', () => {
  it('shows the resulting position without touching the real one', () => {
    const s = createGame();
    const before = JSON.stringify(s);
    const m = find(s, 'B6', 'C6')!;
    const p = previewMove(s, m)!;
    expect(JSON.stringify(s)).toBe(before);
    expect(p.after).toEqual(applyMove(s, m));
    expect(p.after.turn).toBe('B');
  });
  it('refuses moves the real engine would reject', () => {
    const s = game([['W', 'Rabbit', 'C6']]);
    expect(previewMove(s, { pieceId: at(s, 'C6').id, row: 0, col: 0, kind: 'move' })).toBeNull();
    expect(previewMove(s, { pieceId: 999, row: 0, col: 0, kind: 'move' })).toBeNull();
  });
  it('warns when a move exposes the King', () => {
    const s = game([['W', 'Rabbit', 'A3'], ['B', 'Rabbit', 'A8']]);
    const p = previewMove(s, find(s, 'A3', 'B3')!)!;
    expect(p.exposesKing).toBe(true);
    expect(texts(p)).toContain('warn:Exposes your King');
    const safe = previewMove(s, find(s, 'A3', 'A5')!)!; // still blocks the row
    expect(safe.exposesKing).toBe(false);
  });
  it('reports captures, new threats, removed threats and attacking chances', () => {
    const s = game([['W', 'Rabbit', 'D5'], ['B', 'Pawn', 'D9'], ['B', 'Rabbit', 'H1']]);
    const cap = previewMove(s, find(s, 'D5', 'D9')!)!;
    expect(texts(cap)).toContain('good:Captures Pawn.');
    const c = game([['W', 'Rabbit', 'E5'], ['B', 'Pawn', 'D9']]);
    expect(texts(previewMove(c, find(c, 'E5', 'E9')!)!)).toContain('good:Creates an attacking chance: White Rabbit on E9 can capture Brown Pawn on D9');
    const threat = previewMove(game([['W', 'Pawn', 'C6'], ['B', 'Rabbit', 'F6']]), find(game([['W', 'Pawn', 'C6'], ['B', 'Rabbit', 'F6']]), 'C6', 'D6')!)!;
    expect(texts(threat)).toContain('warn:New threat against you');
  });
  it('announces an immediate win', () => {
    const s = game([['W', 'Rabbit', 'K3']]);
    const p = previewMove(s, find(s, 'K3', 'K11')!)!;
    expect(p.winsNow).toBe(true);
    expect(p.lines[0].text).toContain('captures the enemy King');
    const t = game([['W', 'King', 'F5']]);
    expect(previewMove(t, find(t, 'F5', 'F6')!)!.lines[0].text).toContain('reaches the Throne');
  });
  it('shows Elephant protection gained, Lion creation, King charges and road blocks', () => {
    const e = game([['W', 'Elephant', 'C2'], ['W', 'Pawn', 'D4']]);
    expect(texts(previewMove(e, find(e, 'C2', 'C3')!)!)).toContain('Pawn on D4 becomes protected by the Elephant on C3');
    const l = game([['W', 'Pawn', 'C6'], ['W', 'Pawn', 'D6', 2]]);
    expect(texts(previewMove(l, find(l, 'C6', 'D6')!)!)).toContain('good:Three Pawns became a Lion.');
    const k = game([], { charges: { W: 1 } });
    expect(texts(previewMove(k, find(k, 'A1', 'B1')!)!)).toContain('Spends all 1 charge');
    const b = game([['W', 'Rabbit', 'J1']]);
    expect(texts(previewMove(b, find(b, 'J1', 'J11')!)!)).toContain("Blocks the Brown King's road at J11");
    const c = game([['W', 'Pawn', 'C3']], { kingMoved: true, charges: { W: 0 } });
    expect(texts(previewMove(c, find(c, 'C3', 'D3')!)!)).toContain('gains a charge (now 1)');
  });
  it('every legal move of a real game can be previewed and matches the real engine', () => {
    let s = createGame();
    let x = 99;
    const rnd = () => (x = (x * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
    for (let ply = 0; ply < 14 && !s.winner; ply++) {
      const all = s.pieces.filter((p) => p.side === s.turn).flatMap((p) => legalMoves(s, p));
      for (const m of all.slice(0, 12)) {
        const p = previewMove(s, m);
        expect(p).not.toBeNull();
        expect(p!.after).toEqual(applyMove(s, m));
      }
      s = applyMove(s, all[Math.floor(rnd() * all.length)]);
    }
  });
});
