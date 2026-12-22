import { describe, expect, it } from 'vitest';
import { applyMove, createGame } from '../gameState';
import { restore, serialize } from '../storage';
import { find } from './helpers';

describe('saving and restoring', () => {
  it('round-trips an unfinished game', () => {
    let s = createGame();
    s = applyMove(s, find(s, 'B6', 'C6')!);
    const back = restore(serialize(s));
    expect(back).toEqual(s);
  });
  it('rejects damaged or impossible saves', () => {
    const s = createGame();
    const raw = JSON.parse(serialize(s));
    expect(restore('{bad json')).toBeNull();
    expect(restore(null)).toBeNull();
    expect(restore(JSON.stringify({ ...raw, pieces: [...raw.pieces, { ...raw.pieces[0], id: 999 }] }))).toBeNull();
    expect(restore(JSON.stringify({ ...raw, pieces: raw.pieces.filter((p: { type: string; side: string }) => !(p.type === 'King' && p.side === 'W')) }))).toBeNull();
    const bad = JSON.parse(serialize(s));
    bad.pieces[0].type = 'constructor';
    expect(restore(JSON.stringify(bad))).toBeNull();
    expect(restore(JSON.stringify({ ...raw, turn: 'X' }))).toBeNull();
  });
});
