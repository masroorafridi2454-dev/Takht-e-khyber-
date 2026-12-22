import { useMemo, useState } from 'react';
import Board from './Board';
import MoveHistory from './MoveHistory';
import AnalysisPanel from './AnalysisPanel';
import PreviewPanel from './PreviewPanel';
import AnalysisView from './AnalysisView';
import { audio } from '../audio/audioManager';
import { invalidTap } from '../audio/events';
import { useMoveSounds, useSelectionSound, useVictorySound } from '../audio/useSounds';
import type { Move } from '../engine/types';
import { blockedSquares, previewMove } from '../engine/analysis';
import Palette, { type PaletteSel } from './Palette';
import { pieceAt } from '../engine/board';
import { name } from '../engine/coordinates';
import { remaining, toPosition } from '../engine/position';
import {
  rangeOf, redo, sandboxAdd, sandboxPlay, sandboxRemove, sandboxReposition, sandboxReset, sandboxSetCharges, sandboxSetTurn,
  startSandbox, undo, type SandboxEdit, type SandboxState,
} from '../engine/sandbox';

type Mode = 'play' | 'edit';

/** Experiment area: not a match. "Play" uses the real rules; "Reposition" only edits the board. */
export default function SandboxView({ hints, showBlocked, previewDefault, onMenu }: { hints: boolean; showBlocked: boolean; previewDefault: boolean; onMenu: () => void }) {
  const [sb, setSb] = useState<SandboxState>(() => startSandbox());
  const [mode, setMode] = useState<Mode>('play');
  const [sel, setSel] = useState<number | null>(null);
  const [palette, setPalette] = useState<PaletteSel | null>(null);
  const [msg, setMsg] = useState('');
  const [previewOn, setPreviewOn] = useState(previewDefault);
  const [pending, setPending] = useState<Move | null>(null);
  const [analyzing, setAnalyzing] = useState(false);
  const g = sb.game;
  useMoveSounds(g);
  useSelectionSound(sel);
  useVictorySound(!!g.winner, g);
  const preview = useMemo(() => (pending ? previewMove(sb.game, pending) : null), [sb, pending]);
  const moves = useMemo(() => (sel !== null ? rangeOf(sb, sel) : []), [sb, sel]);
  const selected = g.pieces.find((p) => p.id === sel);
  const blocked = useMemo(() => (showBlocked && selected ? blockedSquares(g, selected) : []), [g, selected, showBlocked]);
  const left = useMemo(() => remaining(toPosition(g.pieces)), [g.pieces]);

  const edit = (r: SandboxEdit) => {
    if (r.error) { setMsg(r.error); return; }
    setSb(r.sb);
    setMsg('');
  };

  const tap = (row: number, col: number) => {
    const here = pieceAt(g.pieces, row, col);
    if (preview) return; // a preview is open: use its buttons
    if (mode === 'play') {
      const m = moves.find((x) => x.row === row && x.col === col);
      if (invalidTap({ isMove: !!m, selected: sel !== null, piece: here ? here.side : null, side: here ? here.side : null })) audio.play('error');
      if (m && previewOn) { setPending(m); return; }
      if (m) { setSb(sandboxPlay(sb, m)); setSel(null); setMsg(''); return; }
      setSel(here ? here.id : null);
      return;
    }
    if (palette) { edit(sandboxAdd(sb, palette.type, palette.side, row, col)); return; }
    if (sel !== null && !here) { edit(sandboxReposition(sb, sel, row, col)); return; }
    setSel(here && here.id !== sel ? here.id : null);
  };

  const drop = (row: number, col: number, data: string) => {
    if (mode !== 'edit') return;
    const [kind, a, b] = data.split(':');
    if (kind === 'new') edit(sandboxAdd(sb, a as PaletteSel['type'], b as PaletteSel['side'], row, col));
    else if (kind === 'piece') edit(sandboxReposition(sb, Number(a), row, col));
  };

  const captures = moves.filter((m) => m.kind === 'capture' || m.kind === 'smash' || m.kind === 'spray').length;
  const info = msg || (selected
    ? `${selected.side === 'W' ? 'White' : 'Brown'} ${selected.type} on ${name(selected.row, selected.col)}: ${moves.length} legal moves, ${captures} captures.${mode === 'edit' ? ' Tap an empty square to reposition it.' : ''}`
    : mode === 'play' ? 'Tap any piece to see its real legal range.' : 'Tap a piece to reposition or remove it, or pick a piece to add.');

  return (
    <main>
      <h1>Sandbox</h1>
      <p className="sub">Experiment freely. This is not a match.</p>
      <div className="row">
        <button className={`nb${mode === 'play' ? ' act' : ''}`} onClick={() => { setMode('play'); setPalette(null); }}>Play legal moves</button>
        <button className={`nb${mode === 'edit' ? ' act' : ''}`} onClick={() => { setMode('edit'); setSel(null); }}>Reposition (experimental)</button>
      </div>
      <div className={mode === 'edit' ? 'exp-note on' : 'exp-note'}>
        {mode === 'edit' ? 'Experimental edit: moves made here are NOT game moves and are not recorded.' : 'Real rules: every move is a legal move and is recorded in the history.'}
      </div>
      <div className={mode === 'edit' ? 'exp' : ''}>
        <div className={preview ? 'prevboard' : ''}>
          <Board state={preview ? preview.after : g} selected={preview ? null : sel} moves={preview ? [] : moves} last={null} hints={hints} blocked={preview ? [] : blocked} onTap={tap} onDropData={mode === 'edit' && !preview ? drop : undefined} />
        </div>
      </div>
      {mode === 'edit' && (
        <Palette remaining={left} selected={palette} onSelect={(s) => { setPalette(s); setSel(null); }} />
      )}
      {preview ? (
        <PreviewPanel preview={preview} onPlay={() => { if (pending) { setSb(sandboxPlay(sb, pending)); setSel(null); setPending(null); setMsg(''); } }} onBack={() => setPending(null)} />
      ) : <p className="info">{info}</p>}
      <button className="nb" onClick={() => { setPreviewOn(!previewOn); setPending(null); }}>Preview: {previewOn ? 'on' : 'off'}</button>
      {g.winner && <p className="info">{g.winner === 'W' ? 'White' : 'Brown'}{g.winReason === 'throne' ? ' King reached the Throne' : ' captured the enemy King'}. In a match the game would end here; the Sandbox keeps going.</p>}
      <div className="row">
        <button className="nb" disabled={!sb.past.length} onClick={() => { setSb(undo(sb)); setSel(null); }}>Undo</button>
        <button className="nb" disabled={!sb.future.length} onClick={() => { setSb(redo(sb)); setSel(null); }}>Redo</button>
        <button className="nb" onClick={() => { setSb(sandboxReset(sb)); setSel(null); setMsg(''); }}>Reset to Classic</button>
        <button className="nb" onClick={() => { setSb(sandboxReset(sb, [])); setSel(null); setMsg(''); }}>Clear board</button>
        {mode === 'edit' && <button className="nb" disabled={sel === null} onClick={() => { if (sel !== null) { setSb(sandboxRemove(sb, sel)); setSel(null); } }}>Remove selected</button>}
      </div>
      <div className="row">
        <label><input type="checkbox" checked={sb.alternate} onChange={(e) => setSb({ ...sb, alternate: e.target.checked })} /> Alternate turns</label>
        <button className="nb" onClick={() => setSb(sandboxSetTurn(sb, g.turn === 'W' ? 'B' : 'W'))}>To move: {g.turn === 'W' ? 'White' : 'Brown'}</button>
      </div>
      <div className="row">
        {(['W', 'B'] as const).map((s) => (
          <span key={s} className="chg">
            {s === 'W' ? 'White' : 'Brown'} King charges
            <button className="nb" onClick={() => setSb(sandboxSetCharges(sb, s, g.charges[s] - 1))}>−</button>
            <b>{g.charges[s]}</b>
            <button className="nb" onClick={() => setSb(sandboxSetCharges(sb, s, g.charges[s] + 1))}>+</button>
          </span>
        ))}
      </div>
      <button className="nb" onClick={() => { setPending(null); setAnalyzing(true); }}>Analyze</button>
      <button className="nb" onClick={onMenu}>Menu</button>
      <AnalysisPanel state={g} />
      <MoveHistory history={g.history} />
      {analyzing && <AnalysisView start={g} hints={hints} showBlocked={showBlocked} onClose={() => setAnalyzing(false)} />}
    </main>
  );
}
