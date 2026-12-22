import Brand from './Brand';
import type { Side } from '../engine/types';

export type VictoryReason = 'throne' | 'capture' | 'resign' | 'time';
export interface VictoryAction { label: string; onClick: () => void; disabled?: boolean }

const SN: Record<Side, string> = { W: 'White', B: 'Brown' };

/** The signature victory announcement. It always says "Khyber sta shwal", never a generic message. */
export default function VictoryScreen({ winner, reason, actions }: { winner: Side; reason: VictoryReason; actions: VictoryAction[] }) {
  const loser: Side = winner === 'W' ? 'B' : 'W';
  const how =
    reason === 'throne' ? `The ${SN[winner]} King reached the Throne.`
    : reason === 'capture' ? `The ${SN[loser]} King was captured.`
    : reason === 'resign' ? `${SN[loser]} resigned.`
    : `${SN[loser]} ran out of time.`;
  return (
    <div className={`vic ${winner === 'W' ? 'vw' : 'vb'}`} role="dialog" aria-label="Victory">
      <div className="vic-rays" aria-hidden="true" />
      <div className="vic-card">
        <Brand />
        <div className="vic-crown" aria-hidden="true">👑</div>
        <h2 className="khyber">Khyber sta shwal</h2>
        <p className="vic-who">{SN[winner]} wins</p>
        <p className="vic-how">{how}</p>
        <div className="row vic-actions">
          {actions.map((a) => <button key={a.label} className="nb" disabled={a.disabled} onClick={a.onClick}>{a.label}</button>)}
        </div>
      </div>
    </div>
  );
}
