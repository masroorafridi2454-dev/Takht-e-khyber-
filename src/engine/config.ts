import type { Side } from './types';

/**
 * Rules the rulebook marks as "needs confirmation" live here so they are easy to change.
 */
export const RULES = {
  /** Horse teleport: where the Horse lands (same column, own side). */
  teleportRow: (side: Side): number => (side === 'W' ? 0 : 10),
  /** Row on which the Horse may teleport (far end of enemy territory). */
  teleportFromRow: (side: Side): number => (side === 'W' ? 10 : 0),
  /**
   * Horse / Lion ring squares that are not in a straight line: 'any' = at least one of the two
   * L-shaped routes must be empty, 'all' = both routes must be empty.
   */
  ringRoutes: 'any' as 'any' | 'all',
};
