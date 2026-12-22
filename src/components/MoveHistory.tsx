import type { HistoryEntry } from '../engine/types';

export default function MoveHistory({ history }: { history: HistoryEntry[] }) {
  return (
    <>
      <h2 className="hh">Move history</h2>
      <ol className="hist" reversed>
        {history.length === 0 && <li>No moves yet.</li>}
        {[...history].reverse().map((h) => (
          <li key={h.turn}>
            <b>Turn {h.turn} – {h.side === 'W' ? 'White' : 'Brown'}</b>
            <br />{h.piece}: {h.from} → {h.to}
            {h.captured.length > 0 && <><br />Captured: {h.captured.join(', ')}</>}
            {h.special && <><br />{h.special}</>}
            <br /><small>King charges {h.chargesBefore} → {h.chargesAfter}</small>
          </li>
        ))}
      </ol>
    </>
  );
}
