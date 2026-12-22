import { useEffect, useMemo, useRef, useState } from 'react';
import Board from './Board';
import PlayerBar from './GameHeader';
import MoveHistory from './MoveHistory';
import { DEFAULT_API, useOnlineGame } from '../hooks/useOnlineGame';
import { legalMoves } from '../engine/movement';
import { pieceAt } from '../engine/board';
import { TIME_CONTROLS, isCode, type Minutes } from '../online/protocol';
import { loadStart } from '../engine/positionStorage';
import VictoryScreen from './VictoryScreen';
import { audio } from '../audio/audioManager';
import { invalidTap } from '../audio/events';
import { useMoveSounds, useSelectionSound, useVictorySound } from '../audio/useSounds';
import type { Side } from '../engine/types';

interface Props {
  hints: boolean;
  onMenu: () => void;
  /** where the room function lives; defaults to this site's /api/room */
  api?: string;
  store?: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | null;
  initialCode?: string;
  /** shorter polling pauses (tests only) */
  fast?: boolean;
}

const SN: Record<Side, string> = { W: 'White', B: 'Brown' };
const fmt = (ms: number) => {
  const s = Math.ceil(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

/** Play a friend over the internet with a link. The server checks every move and runs the clocks. */
export default function OnlineView({ hints, onMenu, api, store, initialCode, fast }: Props) {
  const { view, create, join, move, resign, rematch, refresh } = useOnlineGame(api ?? DEFAULT_API, store, fast);
  const [color, setColor] = useState<Side | 'random'>('random');
  const [minutes, setMinutes] = useState<Minutes>(10);
  const [kind, setKind] = useState<'classic' | 'freestyle'>('classic');
  const [code, setCode] = useState(initialCode ?? '');
  const [selected, setSelected] = useState<number | null>(null);
  const [copied, setCopied] = useState(false);
  const [seen, setSeen] = useState(false);
  const [, setTick] = useState(0);
  const started = useRef(false);
  const asked = useRef(0);
  const freestyle = useMemo(() => loadStart(), []);

  useEffect(() => {
    if (!started.current && initialCode && isCode(initialCode.toUpperCase())) { started.current = true; join(initialCode); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialCode]);

  const { state, role, clock } = view;
  const timeLeft = (s: Side): number => {
    if (!clock) return 0;
    const run = clock.running === s ? Date.now() - view.receivedAt : 0;
    return Math.max(0, clock.remaining[s] - run);
  };
  // redraw the clocks while one is running; ask the server as soon as one reaches zero
  useEffect(() => {
    if (!clock?.running) return;
    const t = setInterval(() => {
      setTick((n) => n + 1);
      if (timeLeft(clock.running!) <= 0 && asked.current !== view.version) { asked.current = view.version; refresh(); }
    }, 250);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clock?.running, view.receivedAt]);

  const mySide: Side | null = role === 'W' || role === 'B' ? role : null;
  const over = !!state?.winner || !!view.resigned || !!view.flagged;
  const myTurn = !!state && !!mySide && state.turn === mySide && !over && view.full;
  useMoveSounds(state);
  useSelectionSound(selected);
  useVictorySound(over, state);
  const moves = useMemo(() => {
    const p = state?.pieces.find((x) => x.id === selected);
    return state && p && myTurn && p.side === mySide ? legalMoves(state, p) : [];
  }, [state, selected, myTurn, mySide]);

  const tap = (r: number, c: number) => {
    if (!state) return;
    const m = moves.find((x) => x.row === r && x.col === c);
    if (m) { move(m); setSelected(null); return; }
    const p = pieceAt(state.pieces, r, c);
    if (invalidTap({ isMove: false, selected: selected !== null, piece: p ? p.side : null, side: myTurn ? mySide : null, over })) audio.play('error');
    setSelected(p && myTurn && p.side === mySide ? p.id : null);
  };

  const invite = view.code ? `${location.origin}${location.pathname}#join=${view.code}` : '';
  const copy = async () => {
    try { await navigator.clipboard.writeText(invite); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch { /* clipboard unavailable */ }
  };

  if (!state || !view.code) {
    return (
      <main>
        <h1>Play online</h1>
        <p className="sub">Play a friend over the internet. No account needed: send them the link.</p>
        {view.error && <p className="errs">{view.error}{view.link === 'failed' && view.error.startsWith('Could not reach') ? ' Online play only works on the deployed copy of the game (see the README).' : ''}</p>}
        <h2 className="hh">Start a game</h2>
        <div className="row">
          <label>I play <select value={color} onChange={(e) => setColor(e.target.value as Side | 'random')}>
            <option value="random">Random</option><option value="W">White</option><option value="B">Brown</option>
          </select></label>
          <label>Clock <select value={minutes} onChange={(e) => setMinutes(Number(e.target.value) as Minutes)}>
            {TIME_CONTROLS.map((m) => <option key={m} value={m}>{m === 0 ? 'Untimed' : `${m} minutes each`}</option>)}
          </select></label>
          <label>Setup <select value={kind} onChange={(e) => setKind(e.target.value as 'classic' | 'freestyle')}>
            <option value="classic">Classic</option>
            <option value="freestyle" disabled={!freestyle}>{freestyle ? 'My Freestyle setup' : 'Freestyle (build one first)'}</option>
          </select></label>
        </div>
        <button className="mb pri" disabled={view.link === 'busy'} onClick={() => create(color, minutes, kind === 'freestyle' && freestyle ? { position: freestyle.pieces, first: freestyle.first } : undefined)}>
          {view.link === 'busy' ? 'Connecting…' : 'Create game'}
        </button>
        <h2 className="hh">Join a game</h2>
        <div className="row">
          <input className="txt" placeholder="Room code" value={code} maxLength={5} autoCapitalize="characters" onChange={(e) => setCode(e.target.value.toUpperCase())} />
          <button className="nb" disabled={!isCode(code) || view.link === 'busy'} onClick={() => join(code)}>Join</button>
        </div>
        <button className="nb" onClick={onMenu}>Menu</button>
      </main>
    );
  }

  const opp: Side | null = mySide ? (mySide === 'W' ? 'B' : 'W') : null;
  const waiting = !view.full;
  const timed = !!clock && clock.minutes > 0;
  const status = view.link === 'lost' ? 'Connection problem. Trying again…'
    : waiting ? 'Waiting for your opponent to join…'
    : view.flagged ? `${SN[view.flagged]} ran out of time. ${SN[view.flagged === 'W' ? 'B' : 'W']} wins.`
    : view.resigned ? `${SN[view.resigned]} resigned.`
    : state.winner ? `${SN[state.winner]} wins${state.winReason === 'throne' ? ': the King reached the Throne.' : ': the King was captured.'}`
    : mySide ? (myTurn ? 'Your turn. Tap a piece, then a marked square.' : `Waiting for ${SN[state.turn]} to move…`)
    : `Watching. ${SN[state.turn]} to move.`;
  const oppGone = !waiting && opp && !view.connected[opp] && !over;
  const top: Side = mySide === 'B' ? 'W' : 'B';
  const bottom: Side = mySide === 'B' ? 'B' : 'W';
  const clockText = (s: Side) => (timed ? fmt(timeLeft(s)) : undefined);
  const low = (s: Side) => timed && clock!.running === s && timeLeft(s) < 30000;

  return (
    <main>
      <h1>Online game</h1>
      <p className="sub">Room <b>{view.code}</b> · you are {mySide ? SN[mySide] : 'a spectator'} · {timed ? `${clock!.minutes} minutes each` : 'untimed'}</p>
      {waiting && (
        <div className="exp-note on">
          Send this link to your friend: <b>{invite}</b>
          <div className="row"><button className="nb" onClick={copy}>{copied ? 'Copied' : 'Copy invite link'}</button></div>
        </div>
      )}
      <PlayerBar state={state} side={top} you={mySide === top} clock={clockText(top)} low={low(top)} />
      <Board state={state} selected={selected} moves={moves} last={view.last} hints={hints} flip={mySide === 'B'} onTap={tap} />
      <PlayerBar state={state} side={bottom} you={mySide === bottom} clock={clockText(bottom)} low={low(bottom)} />
      <p className="info">
        {status}
        {oppGone && opp ? ` ${SN[opp]} seems to be disconnected${timed ? ' (their clock is still running)' : ''} and can rejoin with the same link.` : ''}
        {view.error ? ` ${view.error}` : ''}
      </p>
      <div className="row">
        {mySide && !over && !waiting && <button className="nb" onClick={resign}>Resign</button>}
        {mySide && over && (
          <button className="nb" disabled={view.rematch[mySide]} onClick={rematch}>
            {view.rematch[mySide] ? 'Waiting for opponent…' : opp && view.rematch[opp] ? 'Accept rematch' : 'Rematch (swap colours)'}
          </button>
        )}
        <button className="nb" onClick={onMenu}>Leave</button>
      </div>
      <MoveHistory history={state.history} />
      {over && !seen && (() => {
        const loser: Side | null = state.winner ? (state.winner === 'W' ? 'B' : 'W') : view.resigned ?? view.flagged;
        const winner: Side = state.winner ?? (loser === 'W' ? 'B' : 'W');
        return (
          <VictoryScreen
            winner={winner} reason={state.winner ? (state.winReason === 'throne' ? 'throne' : 'capture') : view.resigned ? 'resign' : 'time'}
            actions={[
              ...(mySide ? [{ label: view.rematch[mySide] ? 'Waiting for opponent…' : opp && view.rematch[opp] ? 'Accept rematch' : 'Rematch (swap colours)', onClick: rematch, disabled: view.rematch[mySide] }] : []),
              { label: 'View board', onClick: () => setSeen(true) }, { label: 'Leave', onClick: onMenu },
            ]}
          />
        );
      })()}
    </main>
  );
}
