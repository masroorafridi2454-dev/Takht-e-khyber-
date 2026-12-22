import { useEffect, useMemo, useState } from 'react';
import type { GameState, Move, MoveKind } from '../engine/types';
import { createGame, applyMove } from '../engine/gameState';
import { legalMoves } from '../engine/movement';
import { SAVE_KEY, loadGame, saveGame } from '../engine/storage';
import { name } from '../engine/coordinates';
import { pieceAt } from '../engine/board';

export interface LastMove {
  pieceId: number;
  from: [number, number];
  to: [number, number];
  kind: MoveKind;
  gone: string[];
  seq: number;
}

/** All rules live in the engine; this hook only holds UI state around it. */
export function useGame(storageKey: string = SAVE_KEY, initial: () => GameState = createGame) {
  const [state, setState] = useState<GameState>(() => loadGame(storageKey) ?? initial());
  const [selected, setSelected] = useState<number | null>(null);
  const [last, setLast] = useState<LastMove | null>(null);

  useEffect(() => saveGame(state, storageKey), [state, storageKey]);

  const moves: Move[] = useMemo(() => {
    const p = state.pieces.find((x) => x.id === selected);
    return p && !state.winner && p.side === state.turn ? legalMoves(state, p) : [];
  }, [state, selected]);

  const tap = (row: number, col: number) => {
    const move = moves.find((m) => m.row === row && m.col === col);
    if (move) {
      const mover = state.pieces.find((p) => p.id === move.pieceId)!;
      const next = applyMove(state, move);
      if (next === state) return;
      const gone = state.pieces
        .filter((x) => x.side !== mover.side && !next.pieces.some((y) => y.id === x.id))
        .map((x) => name(x.row, x.col));
      setLast({ pieceId: mover.id, from: [mover.row, mover.col], to: [move.row, move.col], kind: move.kind, gone, seq: next.history.length });
      setState(next);
      setSelected(null);
      return;
    }
    const p = pieceAt(state.pieces, row, col);
    setSelected(p && p.side === state.turn && !state.winner ? p.id : null);
  };

  const newGame = () => {
    setState(initial());
    setSelected(null);
    setLast(null);
  };

  return { state, selected, moves, last, tap, newGame };
}
