import { useMemo, useState, type ReactNode } from 'react';
import Board from './Board';
import PlayerBar from './GameHeader';
import MoveHistory from './MoveHistory';
import VictoryScreen from './VictoryScreen';
import Brand from './Brand';
import { audio } from '../audio/audioManager';
import { invalidTap } from '../audio/events';
import { useMoveSounds, useSelectionSound, useVictorySound } from '../audio/useSounds';
import { pieceAt } from '../engine/board';
import AnalysisPanel from './AnalysisPanel';
import PreviewPanel from './PreviewPanel';
import AnalysisView from './AnalysisView';
import type { LastMove } from '../hooks/useGame';
import type { Move } from '../engine/types';
import { blockedSquares, previewMove } from '../engine/analysis';
import { name } from '../engine/coordinates';
import { useGame } from '../hooks/useGame';
import type { GameState } from '../engine/types';

interface Props {
  subtitle: string;
  storageKey: string;
  initial: () => GameState;
  hints: boolean;
  showBlocked: boolean;
  previewDefault: boolean;
  restartLabel: string;
  onMenu: () => void;
  extra?: ReactNode;
}

/** A normal match. Classic and Freestyle both use this: same engine, only the start differs. */
export default function MatchView({ subtitle, storageKey, initial, hints, showBlocked, previewDefault, restartLabel, onMenu, extra }: Props) {
  const { state, selected, moves, last, tap, newGame } = useGame(storageKey, initial);
  useMoveSounds(state);
  useSelectionSound(selected);
  useVictorySound(!!state.winner, state);
  const [seen, setSeen] = useState(false);
  const [note, setNote] = useState('');
  const [previewOn, setPreviewOn] = useState(previewDefault);
  const [pending, setPending] = useState<Move | null>(null);
  const [analyzing, setAnalyzing] = useState(false);
  const preview = useMemo(() => (pending ? previewMove(state, pending) : null), [state, pending]);
  const pLast: LastMove | null = useMemo(() => {
    const p = pending && preview ? state.pieces.find((x) => x.id === pending.pieceId) : undefined;
    if (!p || !pending || !preview) return null;
    const gone = state.pieces.filter((x) => x.side !== p.side && !preview.after.pieces.some((y) => y.id === x.id)).map((x) => name(x.row, x.col));
    return { pieceId: p.id, from: [p.row, p.col], to: [pending.row, pending.col], kind: pending.kind, gone, seq: -1 };
  }, [state, pending, preview]);
  const blocked = useMemo(() => {
    const p = state.pieces.find((x) => x.id === selected);
    return showBlocked && p && !state.winner && p.side === state.turn ? blockedSquares(state, p) : [];
  }, [state, selected, showBlocked]);
  const onTap = (r: number, c: number) => {
    const b = blocked.find((x) => x.row === r && x.col === c);
    if (b && !moves.some((m) => m.row === r && m.col === c)) { setNote(`${name(r, c)} is blocked: ${b.reason}.`); audio.play('error'); return; }
    setNote('');
    if (preview) return; // a preview is open: use its buttons
    const m = previewOn ? moves.find((x) => x.row === r && x.col === c) : undefined;
    const tapped = pieceAt(state.pieces, r, c);
    if (invalidTap({ isMove: moves.some((x) => x.row === r && x.col === c), selected: selected !== null, piece: tapped ? tapped.side : null, side: state.winner ? null : state.turn, over: !!state.winner })) audio.play('error');
    if (m) { setPending(m); return; }
    tap(r, c);
  };
  const play = () => { if (pending) { tap(pending.row, pending.col); setPending(null); } };
  const info = note || (state.winner
    ? 'Game over.'
    : selected !== null
      ? moves.length
        ? `${moves.length} legal move${moves.length === 1 ? '' : 's'}${blocked.length ? `, ${blocked.length} blocked square${blocked.length === 1 ? '' : 's'} (tap one to see why)` : ''}. Tap a marked square to move.`
        : 'No legal moves for this piece.'
      : 'Tap a piece to see its legal moves.');
  const restart = () => { newGame(); setSeen(false); setPending(null); };
  return (
    <main>
      <Brand tag="h1" />
      <p className="sub">{subtitle}</p>
      <PlayerBar state={state} side="B" />
      <div className={preview ? 'prevboard' : ''}>
        <Board
          state={preview ? preview.after : state} selected={preview ? null : selected} moves={preview ? [] : moves}
          last={preview ? pLast : last} hints={hints} blocked={preview ? [] : blocked} onTap={onTap}
        />
      </div>
      <PlayerBar state={state} side="W" />
      {preview ? <PreviewPanel preview={preview} onPlay={play} onBack={() => setPending(null)} /> : <p className="info">{info}</p>}
      <button className="nb" onClick={() => { setPreviewOn(!previewOn); setPending(null); }}>Preview: {previewOn ? 'on' : 'off'}</button>
      <button className="nb" onClick={() => { setPending(null); setAnalyzing(true); }}>Analyze</button>
      <button className="nb" onClick={restart}>{restartLabel}</button>
      {extra}
      <button className="nb" onClick={onMenu}>Menu</button>
      <AnalysisPanel state={state} />
      <MoveHistory history={state.history} />
      {analyzing && <AnalysisView start={state} hints={hints} showBlocked={showBlocked} onClose={() => setAnalyzing(false)} />}
      {state.winner && !seen && (
        <VictoryScreen
          winner={state.winner} reason={state.winReason === 'throne' ? 'throne' : 'capture'}
          actions={[{ label: restartLabel, onClick: restart }, { label: 'View board', onClick: () => setSeen(true) }, { label: 'Menu', onClick: onMenu }]}
        />
      )}
    </main>
  );
}
