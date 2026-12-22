import type { MovePreview } from '../engine/analysis';

const MARK = { good: '✓', warn: '⚠', info: '•' } as const;

/** Shows what a move would do. Nothing is played until "Play this move" is pressed. */
export default function PreviewPanel({ preview, onPlay, onBack }: { preview: MovePreview; onPlay: () => void; onBack: () => void }) {
  return (
    <div className="prev">
      <div className="exp-note on">Preview only: this move has not been played.</div>
      <ul>
        {preview.lines.map((l, i) => <li key={i} className={l.tone}><span>{MARK[l.tone]}</span> {l.text}</li>)}
      </ul>
      <p className="hint">An estimate of immediate effects, not a prediction of the opponent's reply.</p>
      <button className="nb" onClick={onPlay}>Play this move</button>
      <button className="nb" onClick={onBack}>Back to current position</button>
    </div>
  );
}
