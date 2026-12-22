import { useMemo } from 'react';
import type { GameState, Side } from '../engine/types';
import { analyzePosition, type AttackItem, type KingRoute } from '../engine/analysis';

const SN: Record<Side, string> = { W: 'White', B: 'Brown' };

function Attacks({ title, items }: { title: string; items: AttackItem[] }) {
  return (
    <>
      <h3>{title}</h3>
      {items.length === 0 ? <p>None right now.</p> : (
        <ul>{items.map((a) => <li key={a.text + a.to} className={a.kingAttack ? 'king' : ''}>{a.kingAttack ? '⚠ ' : ''}{a.text}</li>)}</ul>
      )}
    </>
  );
}

function Route({ r }: { r: KingRoute | null }) {
  return r ? <li><b>{SN[r.side]} King:</b> {r.note}</li> : null;
}

/** Read-only report about the current position; it never changes the match. */
export default function AnalysisPanel({ state }: { state: GameState }) {
  const rep = useMemo(() => analyzePosition(state), [state]);
  return (
    <details className="ana">
      <summary>Analysis: threats, protection and King routes</summary>
      <p className="hint">Only real legal captures are counted. A piece inside another piece's range is not threatened unless that piece can actually capture it.</p>
      {!state.winner && (
        <>
          <h3>{SN[state.turn]} to move: opportunities</h3>
          {rep.opportunities.length === 0 ? <p>No captures or special moves available.</p> : (
            <ul>{rep.opportunities.map((o) => <li key={o.text} className={o.winning ? 'king' : ''}>{o.winning ? '★ ' : ''}{o.text}</li>)}</ul>
          )}
        </>
      )}
      <Attacks title="Threats against White (Brown's capturing moves)" items={rep.attacks.B} />
      <Attacks title="Threats against Brown (White's capturing moves)" items={rep.attacks.W} />
      <h3>Elephant protection</h3>
      {rep.protections.length === 0 ? <p>No piece is currently protected by an Elephant.</p> : (
        <ul>{rep.protections.map((p) => <li key={`${p.piece.id}-${p.elephant.id}`}>{SN[p.piece.side]} {p.piece.type} on {p.piece.square} is protected by the Elephant on {p.elephant.square}</li>)}</ul>
      )}
      <h3>King routes to the Throne (F6)</h3>
      <ul><Route r={rep.routes.W} /><Route r={rep.routes.B} /></ul>
    </details>
  );
}
