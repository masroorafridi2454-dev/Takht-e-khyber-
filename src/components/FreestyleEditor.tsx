import { useEffect, useMemo, useState } from 'react';
import Board from './Board';
import Palette, { type PaletteSel } from './Palette';
import type { GameState, Piece, Side } from '../engine/types';
import { pieceAt } from '../engine/board';
import { name } from '../engine/coordinates';
import {
  classicPosition, movePiece, placePiece, remaining, removePiece, toPosition, validateForMatch, withIds,
  type EditResult, type Position,
} from '../engine/position';
import { deletePosition, listPositions, loadDraft, saveDraft, savePosition, type SavedPosition } from '../engine/positionStorage';

interface Props { onStart: (pos: Position, first: Side) => void; onMenu: () => void }

const view = (pieces: Piece[]): GameState => ({
  pieces, nextId: 0, turn: 'W', charges: { W: 1, B: 1 }, kingMoved: { W: false, B: false },
  history: [], winner: null, winReason: null,
});

/** Builds a starting Position. Nothing here is a game move: the match only starts from a validated Position. */
export default function FreestyleEditor({ onStart, onMenu }: Props) {
  const [pieces, setPieces] = useState<Piece[]>(() => withIds(loadDraft() ?? classicPosition()));
  const [palette, setPalette] = useState<PaletteSel | null>(null);
  const [sel, setSel] = useState<number | null>(null);
  const [msg, setMsg] = useState('');
  const [first, setFirst] = useState<Side>('W');
  const [saveName, setSaveName] = useState('');
  const [saved, setSaved] = useState<SavedPosition[]>(() => listPositions());
  const pos = useMemo(() => toPosition(pieces), [pieces]);
  const errors = useMemo(() => validateForMatch(pos), [pos]);
  const left = useMemo(() => remaining(pos), [pos]);
  useEffect(() => saveDraft(pos), [pos]);

  const apply = (r: EditResult): boolean => {
    if (r.error) { setMsg(r.error); return false; }
    setPieces(r.pieces);
    setMsg('');
    return true;
  };

  const tap = (row: number, col: number) => {
    const here = pieceAt(pieces, row, col);
    if (palette) {
      const r = placePiece(pieces, palette.type, palette.side, row, col);
      // once the last piece of a kind is placed, stop placing so the next tap selects instead
      if (apply(r) && remaining(toPosition(r.pieces))[palette.side][palette.type] <= 0) setPalette(null);
      return;
    }
    if (sel !== null) {
      if (here) setSel(here.id === sel ? null : here.id);
      else apply(movePiece(pieces, sel, row, col));
      return;
    }
    if (here) setSel(here.id);
  };

  const drop = (row: number, col: number, data: string) => {
    const [kind, a, b] = data.split(':');
    if (kind === 'new') apply(placePiece(pieces, a as Piece['type'], b as Side, row, col));
    else if (kind === 'piece') apply(movePiece(pieces, Number(a), row, col));
  };

  const remove = (id: number | null) => {
    if (id === null) return;
    setPieces(removePiece(pieces, id));
    setSel(null);
  };

  const selected = pieces.find((p) => p.id === sel);
  const save = () => {
    const r = savePosition(saveName, pos);
    if (r) { setSaved(r); setMsg(`Saved "${saveName.trim()}".`); } else setMsg('Enter a name and make sure the arrangement is valid.');
  };

  return (
    <main>
      <h1>Freestyle setup</h1>
      <p className="sub">
        Build any starting position, then press Start game. Tap a piece below (or drag it) and tap a square. Tap a piece on the board to move or remove it.
      </p>
      <div className="exp-note">Setup only: nothing here is a game move.</div>
      <Board
        state={view(pieces)} selected={sel} moves={[]} last={null} hints={false} onTap={tap} onDropData={drop}
      />
      <Palette
        remaining={left} selected={palette}
        onSelect={(s) => { setPalette(s); setSel(null); }}
      />
      <p className="info">
        {msg || (palette ? `Placing ${palette.side === 'W' ? 'White' : 'Brown'} ${palette.type}. Tap a square.` : selected ? `${selected.side === 'W' ? 'White' : 'Brown'} ${selected.type} on ${name(selected.row, selected.col)} selected. Tap an empty square to move it.` : 'Pick a piece to place, or tap a piece on the board.')}
      </p>
      <div className="row">
        <button className="nb" disabled={sel === null} onClick={() => remove(sel)}>Remove selected</button>
        <button
          className="nb" onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => { const [k, id] = e.dataTransfer.getData('text/plain').split(':'); if (k === 'piece') remove(Number(id)); }}
        >
          Drop here to remove
        </button>
        <button className="nb" onClick={() => { setPieces([]); setSel(null); setPalette(null); setMsg(''); }}>Clear board</button>
        <button className="nb" onClick={() => { setPieces(withIds(classicPosition())); setSel(null); setPalette(null); setMsg(''); }}>Restore Classic</button>
      </div>

      <h2 className="hh">Start the match</h2>
      <div className="row">
        <span>First move:</span>
        <label><input type="radio" checked={first === 'W'} onChange={() => setFirst('W')} /> White</label>
        <label><input type="radio" checked={first === 'B'} onChange={() => setFirst('B')} /> Brown</label>
      </div>
      {errors.length > 0 && <ul className="errs">{errors.map((e) => <li key={e}>{e}</li>)}</ul>}
      <button className="mb pri" disabled={errors.length > 0} onClick={() => onStart(pos, first)}>Start game</button>

      <h2 className="hh">Saved arrangements</h2>
      <div className="row">
        <input className="txt" placeholder="Name" value={saveName} maxLength={40} onChange={(e) => setSaveName(e.target.value)} />
        <button className="nb" onClick={save}>Save arrangement</button>
      </div>
      <ul className="saved">
        {saved.length === 0 && <li>Nothing saved yet.</li>}
        {saved.map((s) => (
          <li key={s.name}>
            <span>{s.name} <small>({s.pieces.length} pieces)</small></span>
            <button className="nb" onClick={() => { setPieces(withIds(s.pieces)); setSel(null); setPalette(null); setMsg(`Loaded "${s.name}".`); }}>Load</button>
            <button className="nb" onClick={() => setSaved(deletePosition(s.name))}>Delete</button>
          </li>
        ))}
      </ul>
      <button className="nb" onClick={onMenu}>Menu</button>
    </main>
  );
}
