import type { Piece, Side, WinReason } from './types';
import { THRONE } from './coordinates';

/** Either a King capture or a King standing on the Throne ends the game at once. */
export function checkVictory(
  mover: Piece | undefined,
  side: Side,
  kingCaptured: boolean,
): { winner: Side; reason: WinReason } | null {
  if (kingCaptured) return { winner: side, reason: 'capture' };
  if (mover && mover.type === 'King' && mover.row === THRONE[0] && mover.col === THRONE[1]) return { winner: side, reason: 'throne' };
  return null;
}
