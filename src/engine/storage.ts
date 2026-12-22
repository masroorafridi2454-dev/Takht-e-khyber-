import type { GameState, Piece } from './types';
import { SIZE } from './coordinates';
import { PIECE_TYPES } from './pieces';

export const SAVE_KEY = 'theboard-save-v2';

export function serialize(s: GameState): string {
  return JSON.stringify(s);
}

const clean = (v: unknown) => String(v).replace(/[<>&"]/g, '');

/** Validates saved data; returns null when anything does not make sense. */
export function restore(raw: string | null): GameState | null {
  try {
    const s = JSON.parse(raw ?? 'null');
    if (!s || !Array.isArray(s.pieces) || !Array.isArray(s.history) || !s.charges || !s.kingMoved) return null;
    const ps: Piece[] = s.pieces;
    const okPieces = ps.every(
      (p) => p && PIECE_TYPES.includes(p.type) && (p.side === 'W' || p.side === 'B') && Number.isInteger(p.id) &&
        Number.isInteger(p.row) && Number.isInteger(p.col) && p.row >= 0 && p.row < SIZE && p.col >= 0 && p.col < SIZE &&
        (p.stack === undefined || p.stack === 2),
    );
    if (!okPieces || new Set(ps.map((p) => p.row * SIZE + p.col)).size !== ps.length) return null;
    if (!['W', 'B'].includes(s.turn) || ![null, 'W', 'B'].includes(s.winner)) return null;
    for (const k of ['W', 'B'] as const) {
      if (!Number.isInteger(s.charges[k]) || s.charges[k] < 0 || typeof s.kingMoved[k] !== 'boolean') return null;
      const kings = ps.filter((p) => p.side === k && p.type === 'King').length;
      if (kings > 1 || (kings === 0 && !s.winner)) return null;
    }
    return {
      pieces: ps.map((p) => ({ id: p.id, type: p.type, side: p.side, row: p.row, col: p.col, ...(p.stack ? { stack: p.stack } : {}) })),
      turn: s.turn, winner: s.winner, winReason: s.winner ? (s.winReason === 'throne' ? 'throne' : 'capture') : null,
      charges: { W: s.charges.W, B: s.charges.B }, kingMoved: { W: s.kingMoved.W, B: s.kingMoved.B },
      history: s.history.map((h: Record<string, unknown>, i: number) => ({
        turn: i + 1, side: h.side === 'B' ? 'B' : 'W', piece: PIECE_TYPES.includes(h.piece as never) ? h.piece : 'Pawn',
        from: clean(h.from), to: clean(h.to), captured: (Array.isArray(h.captured) ? h.captured : []).map(clean),
        special: h.special ? clean(h.special) : undefined, chargesBefore: Number(h.chargesBefore) || 0, chargesAfter: Number(h.chargesAfter) || 0,
      })),
      nextId: Math.max(Number(s.nextId) || 1, ...ps.map((p) => p.id + 1)),
    };
  } catch {
    return null;
  }
}

export function saveGame(s: GameState, key: string = SAVE_KEY): void {
  try { localStorage.setItem(key, serialize(s)); } catch { /* storage unavailable */ }
}

export function loadGame(key: string = SAVE_KEY): GameState | null {
  try { return restore(localStorage.getItem(key)); } catch { return null; }
}

export function clearGame(key: string): void {
  try { localStorage.removeItem(key); } catch { /* storage unavailable */ }
}
