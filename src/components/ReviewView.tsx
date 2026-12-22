import { useEffect, useMemo, useState } from 'react';
import Board from './Board';
import { highlights, reviewGame, type AiGame, type Review } from '../engine/ai';
import { evaluate, previewMove } from '../engine/analysis';
import { lastBetween } from '../hooks/useOnlineGame';
import type { Side } from '../engine/types';

const SN: Record<Side, string> = { W: 'White', B: 'Brown' };
const pawns = (v: number) => `${v >= 0 ? '+' : '−'}${(Math.abs(v) / 100).toFixed(1)}`;

/** Step through a finished (or current) game: every position, what each move did, and the biggest swings. */
export default function ReviewView({ game, hints, onClose }: { game: AiGame; hints: boolean; onClose: () => void }) {
  const [rev, setRev] = useState<Review | null>(null);
  const [ply, setPly] = useState(game.moves.length);
  useEffect(() => {
    const t = setTimeout(() => setRev(reviewGame(game)), 0); // let "Analysing…" show first
    return () => clearTimeout(t);
  }, [game]);

  const human = game.config.human;
  const ai: Side = human === 'W' ? 'B' : 'W';
  const state = rev?.states[ply];
  const prev = rev && ply > 0 ? rev.states[ply - 1] : null;
  const effects = useMemo(() => (rev && prev ? previewMove(prev, game.moves[ply - 1], 'its') : null), [rev, prev, ply, game.moves]);
  const verdict = useMemo(() => (state ? evaluate(state) : null), [state]);
  const last = useMemo(() => (prev && state ? lastBetween(prev, state) : null), [prev, state]);
  const mine = rev ? highlights(rev, human) : null;
  const theirs = rev ? highlights(rev, ai) : null;

  const chart = useMemo(() => {
    if (!rev) return '';
    const n = Math.max(1, rev.totals.length - 1);
    return rev.totals.map((t, i) => `${(i / n) * 300},${40 - (t / 1500) * 38}`).join(' ');
  }, [rev]);

  return (
    <div className="anaview">
      <h1>Match review</h1>
      <p className="sub">{game.config.setup === 'freestyle' ? 'Freestyle' : 'Classic'} game · you were {SN[human]}</p>
      {!rev || !state ? <p className="info">Analysing every position…</p> : (
        <>
          <Board state={state} selected={null} moves={[]} last={last} hints={hints} flip={human === 'B'} onTap={() => {}} />
          <div className="row">
            <button className="nb" disabled={ply === 0} onClick={() => setPly(0)}>⏮</button>
            <button className="nb" disabled={ply === 0} onClick={() => setPly(ply - 1)}>◀</button>
            <span>Move {ply} of {game.moves.length}</span>
            <button className="nb" disabled={ply === game.moves.length} onClick={() => setPly(ply + 1)}>▶</button>
            <button className="nb" disabled={ply === game.moves.length} onClick={() => setPly(game.moves.length)}>⏭</button>
          </div>
          <input className="slider" type="range" min={0} max={game.moves.length} value={ply} onChange={(e) => setPly(Number(e.target.value))} aria-label="Move number" />
          <svg viewBox="0 0 300 80" className="chart" role="img" aria-label="Evaluation over the game" onClick={(e) => {
            const r = e.currentTarget.getBoundingClientRect();
            setPly(Math.round(((e.clientX - r.left) / r.width) * game.moves.length));
          }}>
            <line x1="0" y1="40" x2="300" y2="40" stroke="currentColor" opacity=".3" />
            <polyline points={chart} fill="none" stroke="#d97706" strokeWidth="2" />
            <line x1={(ply / Math.max(1, game.moves.length)) * 300} y1="0" x2={(ply / Math.max(1, game.moves.length)) * 300} y2="80" stroke="currentColor" opacity=".6" />
          </svg>
          <p className="hint">Evaluation over the game: above the line favours White, below favours Brown. An estimate, not a verdict.</p>
          {ply > 0 && (
            <div className="srch">
              <b>Move {ply}: {SN[rev.moments[ply - 1].side]} {rev.moments[ply - 1].label}</b>
              <ul className="fx">{effects?.lines.map((l, i) => <li key={i} className={l.tone}>{l.text}</li>)}</ul>
            </div>
          )}
          {state.winner && ply === game.moves.length && <p className="info">{SN[state.winner]} won{state.winReason === 'throne' ? ': the King reached the Throne.' : ': the King was captured.'}</p>}
          {verdict && <p className="info">Position now: {verdict.verdict}{verdict.headline.length ? `. ${verdict.headline[0]}` : ''}.</p>}
          {([['Your best moves', mine?.best], ['Your biggest slips', mine?.worst], ["The computer's best moves", theirs?.best], ["The computer's biggest slips", theirs?.worst]] as const).map(([title, list]) =>
            list && list.length > 0 ? (
              <div key={title}>
                <h3 className="hh">{title}</h3>
                <ul className="fx">{list.map((m) => (
                  <li key={m.ply}><button className="link" onClick={() => setPly(m.ply)}>Move {m.ply}: {m.label}</button> ({pawns(m.delta)} for {SN[m.side]})</li>
                ))}</ul>
              </div>
            ) : null)}
          <p className="hint">Swings are measured by the position evaluation, which is an estimate; a move that looks like a slip may have reasons the evaluation does not see.</p>
        </>
      )}
      <button className="nb" onClick={onClose}>Close review</button>
    </div>
  );
}
