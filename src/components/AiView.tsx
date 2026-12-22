import { useEffect, useMemo, useRef, useState } from 'react';
import Board from './Board';
import PlayerBar from './GameHeader';
import MoveHistory from './MoveHistory';
import VictoryScreen from './VictoryScreen';
import { audio } from '../audio/audioManager';
import { invalidTap } from '../audio/events';
import { useMoveSounds, useSelectionSound, useVictorySound } from '../audio/useSounds';
import ReviewView from './ReviewView';
import { AI_SAVE_KEY, AVAILABLE_LEVELS, LEVELS, chooseMove, explainMove, type Choice, type Explanation, parseAiGame, replay, undoToHuman, type AiConfig, type AiGame } from '../engine/ai';
import { applyMove } from '../engine/gameState';
import { legalMoves } from '../engine/movement';
import { pieceAt } from '../engine/board';
import { SYMBOL } from '../engine/pieces';
import { loadStart } from '../engine/positionStorage';
import { name, parse } from '../engine/coordinates';
import type { GameState, Move, PieceType, Side } from '../engine/types';
import type { LastMove } from '../hooks/useGame';

const SN: Record<Side, string> = { W: 'White', B: 'Brown' };
const MIN_THINK_MS = 350; // so the player can follow the computer's move

function load(): AiGame | null {
  try { return parseAiGame(localStorage.getItem(AI_SAVE_KEY)); } catch { return null; }
}
function save(g: AiGame | null) {
  try { if (g) localStorage.setItem(AI_SAVE_KEY, JSON.stringify(g)); else localStorage.removeItem(AI_SAVE_KEY); } catch { /* ignore */ }
}

function Captured({ state, by }: { state: GameState; by: Side }) {
  const got = state.history.filter((e) => e.side === by).flatMap((e) => e.captured);
  const icons = got.flatMap((c) => {
    const t = c.replace(' stack', '') as PieceType;
    return Array(c.endsWith('stack') ? 2 : 1).fill(SYMBOL[t] ?? '?');
  });
  return <span className="cap">{icons.length ? icons.join(' ') : 'none yet'}</span>;
}

/** Play against the computer. The computer uses the same engine and the same legal moves as a person. */
export default function AiView({ hints, onMenu }: { hints: boolean; onMenu: () => void }) {
  const saved = useMemo(load, []);
  const freestyle = useMemo(() => loadStart(), []);
  const [game, setGame] = useState<AiGame | null>(null);
  const [color, setColor] = useState<Side | 'random'>('W');
  const [level, setLevel] = useState(1);
  const [setup, setSetup] = useState<'classic' | 'freestyle'>('classic');
  const [selected, setSelected] = useState<number | null>(null);
  const [thinking, setThinking] = useState(false);
  const [note, setNote] = useState('');
  const [seen, setSeen] = useState(false);
  const [reviewing, setReviewing] = useState(false);
  const [lastChoice, setLastChoice] = useState<{ at: number; before: GameState; choice: Choice } | null>(null);
  const [why, setWhy] = useState<{ at: number; text: Explanation | null } | null>(null);
  const run = useRef(0);
  const ctl = useRef({ stop: false });
  const alive = useRef(true);
  useEffect(() => () => { alive.current = false; ctl.current.stop = true; }, []);

  const state = useMemo(() => (game ? replay(game) : null), [game]);
  useMoveSounds(state);
  const human = game?.config.human ?? 'W';
  const ai: Side = human === 'W' ? 'B' : 'W';
  const humanTurn = !!state && state.turn === human && !state.winner;
  useSelectionSound(selected);
  useVictorySound(!!state?.winner, state);

  const askWhy = () => {
    if (!game || !lastChoice || lastChoice.at !== game.moves.length) return;
    const at = lastChoice.at;
    setWhy({ at, text: null });
    explainMove(lastChoice.before, lastChoice.choice, LEVELS[game.config.level]!).then((text) => { if (alive.current) setWhy({ at, text }); });
  };
  const update = (g: AiGame | null) => { run.current++; ctl.current.stop = true; setGame(g); save(g); setSelected(null); setThinking(false); };

  // the computer's turn
  useEffect(() => {
    if (!game || !state || state.winner || state.turn !== ai) return;
    const id = ++run.current;
    const c = { stop: false };
    ctl.current = c;
    setThinking(true);
    setNote('');
    const started = performance.now();
    chooseMove(state, LEVELS[game.config.level]!, Math.random, c).then(async (choice) => {
      const wait = MIN_THINK_MS - (performance.now() - started);
      if (wait > 0) await new Promise((r) => setTimeout(r, wait));
      if (!alive.current || id !== run.current) return;
      setThinking(false);
      if (!choice) { setNote('The computer has no legal move.'); return; }
      const next = applyMove(state, choice.move);
      if (next === state) { setNote('The computer chose a move the engine refused (this should never happen).'); return; }
      const g: AiGame = { ...game, moves: [...game.moves, choice.move] };
      setLastChoice({ at: g.moves.length, before: state, choice });
      setGame(g);
      save(g);
    });
    return () => { run.current++; c.stop = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [game?.moves.length, game?.config, ai]);

  const moves = useMemo(() => {
    const p = state?.pieces.find((x) => x.id === selected);
    return state && p && humanTurn && p.side === human ? legalMoves(state, p) : [];
  }, [state, selected, humanTurn, human]);

  const last: LastMove | null = useMemo(() => {
    if (!game || !state || !game.moves.length) return null;
    const prev = replay({ ...game, moves: game.moves.slice(0, -1) });
    const e = state.history[state.history.length - 1];
    if (!prev || !e) return null;
    const [fr, fc] = parse(e.from);
    const [tr, tc] = parse(e.to);
    const mover = prev.pieces.find((p) => p.row === fr && p.col === fc);
    if (!mover) return null;
    const gone = prev.pieces.filter((x) => x.side !== mover.side && !state.pieces.some((y) => y.id === x.id)).map((x) => name(x.row, x.col));
    return { pieceId: mover.id, from: [fr, fc], to: [tr, tc], kind: game.moves[game.moves.length - 1].kind, gone, seq: state.history.length };
  }, [game, state]);

  const begin = () => {
    const c: AiConfig = {
      human: color === 'random' ? (Math.random() < 0.5 ? 'W' : 'B') : color, level,
      setup: setup === 'freestyle' && freestyle ? 'freestyle' : 'classic',
      start: setup === 'freestyle' && freestyle ? { position: freestyle.pieces, first: freestyle.first } : null,
    };
    setSeen(false);
    setNote('');
    update({ config: c, moves: [] });
  };

  const tap = (r: number, c: number) => {
    if (!state || !game) return;
    const m = moves.find((x) => x.row === r && x.col === c);
    if (m) {
      const g: AiGame = { ...game, moves: [...game.moves, m] as Move[] };
      setSelected(null);
      setGame(g);
      save(g);
      return;
    }
    const p = pieceAt(state.pieces, r, c);
    if (invalidTap({ isMove: false, selected: selected !== null, piece: p ? p.side : null, side: humanTurn ? human : null, over: !!state.winner })) audio.play('error');
    setSelected(p && humanTurn && p.side === human ? p.id : null);
  };

  if (!game || !state) {
    return (
      <main>
        <h1>Play the computer</h1>
        <p className="sub">The computer follows exactly the same rules as you and sees only the board.</p>
        {saved && replay(saved) && !replay(saved)!.winner && (
          <button className="mb pri" onClick={() => { setSeen(false); setGame(saved); }}>Continue your game ({LEVELS[saved.config.level]?.name ?? 'computer'}, you are {SN[saved.config.human]})</button>
        )}
        <h2 className="hh">New game</h2>
        <div className="row">
          <label>I play <select value={color} onChange={(e) => setColor(e.target.value as Side | 'random')}>
            <option value="W">White</option><option value="B">Brown</option><option value="random">Random</option>
          </select></label>
          <label>Level <select value={level} onChange={(e) => setLevel(Number(e.target.value))}>
            {AVAILABLE_LEVELS.map((l) => <option key={l.id} value={l.id}>{l.id}. {l.name}</option>)}
          </select></label>
          <label>Setup <select value={setup} onChange={(e) => setSetup(e.target.value as 'classic' | 'freestyle')}>
            <option value="classic">Classic</option>
            <option value="freestyle" disabled={!freestyle}>{freestyle ? 'My Freestyle setup' : 'Freestyle (build one first)'}</option>
          </select></label>
        </div>
        <p className="hint">{LEVELS[level]?.description}</p>
        <button className="mb pri" onClick={begin}>Start game</button>
        <button className="nb" onClick={onMenu}>Menu</button>
      </main>
    );
  }

  const status = state.winner
    ? `${SN[state.winner]} wins${state.winner === human ? '. You win!' : '. The computer wins.'}`
    : thinking ? 'The computer is thinking…'
    : humanTurn ? 'Your turn. Tap a piece, then a marked square.' : '';
  const canUndo = game.moves.length > 0;

  return (
    <main>
      <h1>Play the computer</h1>
      <p className="sub">{LEVELS[game.config.level]?.name} computer · you are {SN[human]}</p>
      <PlayerBar state={state} side={ai} you={false} />
      <p className="capline">Captured by the computer: <Captured state={state} by={ai} /></p>
      <Board state={state} selected={selected} moves={moves} last={last} hints={hints} flip={human === 'B'} onTap={tap} />
      <p className="capline">Captured by you: <Captured state={state} by={human} /></p>
      <PlayerBar state={state} side={human} you />
      <p className="info">{note || status}{thinking && <span className="dots"> ●</span>}</p>
      <div className="row">
        {thinking && <button className="nb" onClick={() => { ctl.current.stop = true; }}>Move now</button>}
        {lastChoice && lastChoice.at === game.moves.length && !thinking && <button className="nb" onClick={askWhy}>Why this move?</button>}
        <button className="nb" disabled={!canUndo} onClick={() => { setSeen(false); update(undoToHuman(game)); }}>Undo</button>
        <button className="nb" onClick={() => { setSeen(false); update({ ...game, moves: [] }); }}>Restart</button>
        <button className="nb" onClick={() => { update(null); }}>New game / change level</button>
        <button className="nb" disabled={game.moves.length === 0} onClick={() => setReviewing(true)}>Review game</button>
        <button className="nb" onClick={onMenu}>Menu</button>
      </div>
      {why && why.at === game.moves.length && (
        <div className="srch">
          <h3 className="hh">Why this move?</h3>
          {!why.text ? <p>Working it out…</p> : (
            <>
              <p><b>{why.text.move}</b></p>
              {why.text.reasons.length > 0 && <ul className="fx">{why.text.reasons.map((r, i) => <li key={i}>{r}</li>)}</ul>}
              {why.text.factors.length > 0 && <><p className="hint">How the evaluation changed:</p><ul className="fx">{why.text.factors.map((r, i) => <li key={i}>{r}</li>)}</ul></>}
              {why.text.considered.length > 0 && <><p className="hint">Other options:</p><ul className="fx">{why.text.considered.map((r, i) => <li key={i}>{r}</li>)}</ul></>}
              {why.text.expected && <p className="hint">It expected: {why.text.expected}</p>}
              <p className="hint">{why.text.search}</p>
              {why.text.notes.map((n, i) => <p key={i} className="hint">{n}</p>)}
              <p className="hint">This comes from the computer's own search and evaluation, and shows what that move does, not a guarantee that it is best.</p>
            </>
          )}
        </div>
      )}
      <MoveHistory history={state.history} />
      {reviewing && <ReviewView game={game} hints={hints} onClose={() => setReviewing(false)} />}
      {state.winner && !seen && (
        <VictoryScreen
          winner={state.winner} reason={state.winReason === 'throne' ? 'throne' : 'capture'}
          actions={[{ label: 'New game', onClick: () => { setSeen(false); update({ ...game, moves: [] }); } }, { label: 'View board', onClick: () => setSeen(true) }, { label: 'Review game', onClick: () => { setSeen(true); setReviewing(true); } }, { label: 'Menu', onClick: onMenu }]}
        />
      )}
    </main>
  );
}
