import type { ReactElement } from 'react';
import type { GameState, Move } from '../engine/types';
import { name, territory } from '../engine/coordinates';
import { pieceAt } from '../engine/board';
import type { LastMove } from '../hooks/useGame';
import type { BlockedSquare } from '../engine/analysis';
import Piece from './Piece';
import Square from './Square';

interface Props {
  state: GameState;
  selected: number | null;
  moves: Move[];
  last: LastMove | null;
  hints: boolean;
  /** squares the selected piece cannot use, with the reason (analysis, read-only) */
  blocked?: BlockedSquare[];
  onTap: (row: number, col: number) => void;
  /** Freestyle and Sandbox editing only: enables drag and drop of pieces */
  onDropData?: (row: number, col: number, data: string) => void;
  /** Online play: turn the board round so the player's own side is at the bottom */
  flip?: boolean;
}

export default function Board({ state, selected, moves, last, hints, blocked, onTap, onDropData, flip = false }: Props) {
  const rows: ReactElement[] = [];
  const rowOrder = Array.from({ length: 11 }, (_, i) => (flip ? i : 10 - i));
  const colOrder = Array.from({ length: 11 }, (_, i) => (flip ? i + 1 : 11 - i));
  const sgn = flip ? -1 : 1;
  for (const r of rowOrder) {
    for (const n of colOrder) {
      const c = n - 1;
      const p = pieceAt(state.pieces, r, c);
      const m = hints ? moves.find((x) => x.row === r && x.col === c) : undefined;
      const lion = !!m && m.kind === 'stack' && (pieceAt(state.pieces, r, c)?.stack ?? 1) >= 2;
      let anim: { dx: number; dy: number; kind: 'slide' | 'pop' } | undefined;
      if (p && last && p.id === last.pieceId && r === last.to[0] && c === last.to[1]) {
        // display columns run 11..1 left to right, rows K..A top to bottom
        anim = last.kind === 'teleport' || last.kind === 'stack'
          ? { dx: 0, dy: 0, kind: 'pop' }
          : { dx: sgn * (last.to[1] - last.from[1]), dy: sgn * (last.to[0] - last.from[0]), kind: 'slide' };
      } else if (p && last && last.kind === 'stack' && r === last.to[0] && c === last.to[1]) {
        anim = { dx: 0, dy: 0, kind: 'pop' };
      }
      rows.push(
        <Square
          key={`${r}-${c}`}
          label={name(r, c)}
          territory={territory(r, c)}
          selected={!!p && p.id === selected}
          mark={m ? m.kind : null}
          lion={lion}
          flash={!!last && last.gone.includes(name(r, c))}
          blockedReason={blocked?.find((b) => b.row === r && b.col === c)?.reason}
          onTap={() => onTap(r, c)}
          onDropData={onDropData ? (d) => onDropData(r, c, d) : undefined}
        >
          {p && <Piece piece={p} charges={state.charges[p.side]} anim={anim} dragData={onDropData ? `piece:${p.id}` : undefined} />}
        </Square>,
      );
    }
    rows.push(<div key={`l${r}`} className="lab">{String.fromCharCode(65 + r)}</div>);
  }
  for (const n of colOrder) rows.push(<div key={`n${n}`} className="lab">{n}</div>);
  return (
    <div className="board" role="grid" aria-label="Game board">
      {rows}
    </div>
  );
}
