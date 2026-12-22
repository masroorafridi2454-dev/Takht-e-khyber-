import { describe, expect, it } from 'vitest';
import { createGame } from '../gameState';
import { ARMY, PIECE_TYPES } from '../pieces';
import { ROAD, name } from '../coordinates';

describe('starting position', () => {
  const g = createGame();
  it('has 44 pieces with the right army for each side', () => {
    expect(g.pieces).toHaveLength(44);
    for (const side of ['W', 'B'] as const)
      for (const t of PIECE_TYPES) expect(g.pieces.filter((p) => p.side === side && p.type === t)).toHaveLength(ARMY[t]);
  });
  it('Brown is an exact 180-degree rotation of White', () => {
    for (const w of g.pieces.filter((p) => p.side === 'W'))
      expect(g.pieces.some((b) => b.side === 'B' && b.type === w.type && b.row === 10 - w.row && b.col === 10 - w.col)).toBe(true);
  });
  it('key squares', () => {
    const t = (sq: string) => g.pieces.find((p) => name(p.row, p.col) === sq);
    expect(t('A1')).toMatchObject({ type: 'King', side: 'W' });
    expect(t('K11')).toMatchObject({ type: 'King', side: 'B' });
    expect(t('A6')?.type).toBe('Lion');
    expect(t('K6')?.type).toBe('Lion');
    expect(t('B1')?.type).toBe('Horse');
    expect(t('J11')?.type).toBe('Horse');
    expect(t('A9')?.type).toBe('Rabbit');
    expect(t('K3')?.type).toBe('Rabbit');
  });
  it('King Road is one ordered 21-square path from A1 to K11 through F6', () => {
    expect(ROAD).toHaveLength(21);
    expect(new Set(ROAD.map((x) => x.join())).size).toBe(21);
    expect([0, 5, 10, 20].map((i) => name(...ROAD[i]))).toEqual(['A1', 'F1', 'F6', 'K11']);
  });
  it('White starts with 1 charge and moves first', () => {
    expect(g.turn).toBe('W');
    expect(g.charges).toEqual({ W: 1, B: 1 });
  });
});
