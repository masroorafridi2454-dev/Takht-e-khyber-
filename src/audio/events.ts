import type { HistoryEntry, Side } from '../engine/types';

export type MoveSound = 'move' | 'capture' | 'lion' | 'wolf';

/**
 * Which sound a move that was just accepted by the game engine should make. It reads only the engine's own
 * record of the move, so the sound can never disagree with what really happened.
 *
 * - The Lion's special ability in the rules is its formation attack ("Diagonal spray"): roar.
 * - The Dog's special ability is its Diagonal spray: wolf howl (once, however many Pawns fall).
 * - Everything else that captures: capture sound. Everything else: the ordinary move sound.
 * Change SPECIAL_SOUNDS to attach a roar or howl to a different ability.
 */
export const SPECIAL_SOUNDS: { ability: string; piece: HistoryEntry['piece']; sound: 'lion' | 'wolf' }[] = [
  { ability: 'Diagonal spray', piece: 'Lion', sound: 'lion' },
  { ability: 'Diagonal spray', piece: 'Dog', sound: 'wolf' },
];

export function soundForEntry(e: HistoryEntry): MoveSound {
  const s = SPECIAL_SOUNDS.find((x) => x.ability === e.special && x.piece === e.piece);
  if (s) return s.sound;
  return e.captured.length > 0 ? 'capture' : 'move';
}

/**
 * Was this tap an invalid action? `side` is the side this person may move right now (null when it is not their
 * turn or the game is over); `piece` is the side of the piece on the tapped square (null for an empty square).
 */
export function invalidTap(o: { isMove: boolean; selected: boolean; piece: Side | null; side: Side | null; over?: boolean }): boolean {
  if (o.isMove || o.over) return false;
  if (o.piece === null) return o.selected; // an empty square that is not a legal destination
  if (o.side === null) return true; // a piece tapped when it is not your turn
  return o.piece !== o.side; // the opponent's piece that cannot be captured
}
