import type { CSSProperties } from 'react';
import type { Piece as P } from '../engine/types';
import { SYMBOL } from '../engine/pieces';

interface Props {
  piece: P;
  charges?: number;
  anim?: { dx: number; dy: number; kind: 'slide' | 'pop' };
  /** When set, the piece can be dragged (desktop) and carries this data */
  dragData?: string;
}

export default function Piece({ piece, charges, anim, dragData }: Props) {
  const style = anim ? ({ '--dx': anim.dx, '--dy': anim.dy } as CSSProperties) : undefined;
  return (
    <>
      <div className={`pc ${piece.side === 'W' ? 'w' : 'b'}${anim ? ' ' + anim.kind : ''}`} style={style} title={piece.type}
        draggable={!!dragData} onDragStart={dragData ? (e) => e.dataTransfer.setData('text/plain', dragData) : undefined}>
        <span>{SYMBOL[piece.type]}</span>
      </div>
      {piece.type === 'King' && <span className="badge cnt">{charges}</span>}
      {(piece.stack ?? 1) > 1 && <span className="badge stk">×{piece.stack}</span>}
    </>
  );
}
