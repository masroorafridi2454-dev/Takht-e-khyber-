import type { Side } from './types';

export const INITIAL_CHARGES = 1;

/** Moving the King spends every charge; other moves add one only after the King's first move. */
export function nextCharges(
  charges: Record<Side, number>,
  kingMoved: Record<Side, boolean>,
  side: Side,
  movedKing: boolean,
): { charges: Record<Side, number>; kingMoved: Record<Side, boolean> } {
  const c = { ...charges };
  const k = { ...kingMoved };
  if (movedKing) {
    c[side] = 0;
    k[side] = true;
  } else if (k[side]) {
    c[side] += 1;
  }
  return { charges: c, kingMoved: k };
}
