import type { GameState, Move } from './types';
import { foe, name } from './coordinates';
import { createInitialPieces } from './initialSetup';
import { INITIAL_CHARGES, nextCharges } from './kingCharges';
import { legalMoves } from './movement';
import { resolveMove } from './specialMoves';
import { checkVictory } from './victory';

export function createGame(): GameState {
  const { pieces, nextId } = createInitialPieces();
  return {
    pieces, nextId, turn: 'W',
    charges: { W: INITIAL_CHARGES, B: INITIAL_CHARGES },
    kingMoved: { W: false, B: false },
    history: [], winner: null, winReason: null,
  };
}

/** Central validation: the move must be one of the piece's legal moves for the side to play. */
export function applyMove(s: GameState, m: Move): GameState {
  if (s.winner) return s;
  const piece = s.pieces.find((p) => p.id === m.pieceId);
  if (!piece || piece.side !== s.turn) return s;
  const ok = legalMoves(s, piece).some((x) => x.row === m.row && x.col === m.col && x.kind === m.kind && x.dir === m.dir);
  if (!ok) return s;
  return applyValidatedMove(s, m, true);
}

/**
 * Applies a move that already came from `legalMoves` for the side to play (used by the search so
 * it does not generate every move twice). `record = false` skips the history entry; nothing else differs.
 */
export function applyValidatedMove(s: GameState, m: Move, record = true): GameState {
  const piece = s.pieces.find((p) => p.id === m.pieceId)!;
  const from = name(piece.row, piece.col);
  const before = s.charges[piece.side];
  const res = resolveMove(s.pieces, piece, m, s.nextId);
  const { charges, kingMoved } = nextCharges(s.charges, s.kingMoved, piece.side, piece.type === 'King');
  const verdict = checkVictory(res.pieces.find((p) => p.id === piece.id), piece.side, res.kingCaptured);
  return {
    ...s,
    pieces: res.pieces, nextId: res.nextId, charges, kingMoved,
    turn: verdict ? s.turn : foe(s.turn),
    winner: verdict ? verdict.winner : null,
    winReason: verdict ? verdict.reason : null,
    history: record
      ? [
          ...s.history,
          {
            turn: s.history.length + 1, side: piece.side, piece: piece.type, from, to: name(m.row, m.col),
            captured: res.captured, special: res.special, chargesBefore: before, chargesAfter: charges[piece.side],
          },
        ]
      : s.history,
  };
}
