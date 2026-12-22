import type { GameState, Side } from '../engine/types';

const NAME: Record<Side, string> = { W: 'White', B: 'Brown' };

/** Turn indicator and King charge display for one player. */
export default function PlayerBar({ state, side, you = false, clock, low = false }: { state: GameState; side: Side; you?: boolean; clock?: string; low?: boolean }) {
  const mine = state.history.filter((h) => h.side === side);
  const cooldown = !state.winner && mine.length > 0 && mine[mine.length - 1].piece === 'King';
  const active = !state.winner && state.turn === side;
  const count = state.pieces.filter((p) => p.side === side).length;
  return (
    <div className={`bar${active ? ' on' : ''}`}>
      <b>{NAME[side]}{you ? ' (you)' : ''}{state.winner === side ? ' wins!' : active ? ' \u2013 to move' : ''}</b>
      <span>
        {clock !== undefined && <b className={`clk${low ? ' low' : ''}`}>{clock} </b>}Pieces {count} · King charges {state.charges[side]}{cooldown ? ' · King on cooldown' : ''}
      </span>
    </div>
  );
}
