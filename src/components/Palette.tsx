import type { PieceType, Side } from '../engine/types';
import { PIECE_TYPES, SYMBOL } from '../engine/pieces';

export interface PaletteSel { type: PieceType; side: Side }

interface Props {
  remaining: Record<Side, Record<PieceType, number>>;
  selected: PaletteSel | null;
  onSelect: (s: PaletteSel | null) => void;
}

/** The pieces each player still has available; tap one (or drag it) then use the board. */
export default function Palette({ remaining, selected, onSelect }: Props) {
  return (
    <div className="palette">
      {(['W', 'B'] as const).map((side) => (
        <div key={side} className="prow">
          <b>{side === 'W' ? 'White' : 'Brown'}</b>
          {PIECE_TYPES.map((type) => {
            const n = remaining[side][type];
            const on = !!selected && selected.type === type && selected.side === side;
            return (
              <button
                key={type}
                className={`pal ${side === 'W' ? 'w' : 'b'}${on ? ' on' : ''}`}
                disabled={n <= 0}
                title={`${side === 'W' ? 'White' : 'Brown'} ${type}: ${n} left`}
                draggable={n > 0}
                onDragStart={(e) => e.dataTransfer.setData('text/plain', `new:${type}:${side}`)}
                onClick={() => onSelect(on ? null : { type, side })}
              >
                <span>{SYMBOL[type]}</span>
                <small>{n}</small>
              </button>
            );
          })}
        </div>
      ))}
    </div>
  );
}
