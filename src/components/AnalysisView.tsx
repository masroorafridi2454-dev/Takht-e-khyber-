import { useEffect, useMemo, useRef, useState } from 'react';
import Board from './Board';
import AnalysisPanel from './AnalysisPanel';
import {
  WIN, blockedSquares, createTree, describeLine, discoverFromSearch, evaluate, runSearch, goBack, goForward, goRoot, goTo, lineText, pathTo, playInTree, previewMove, siblings, summarizePosition,
  type AnalysisTree, type Combination, type SearchProgress,
} from '../engine/analysis';
import type { GameState, Side } from '../engine/types';
import { legalMoves } from '../engine/movement';
import { pieceAt } from '../engine/board';
import { foe, name } from '../engine/coordinates';
import type { LastMove } from '../hooks/useGame';

const SN: Record<Side, string> = { W: 'White', B: 'Brown' };
const MAX_PINS = 3;

/** Score from the side to move's point of view, shown from White's point of view. */
function fmtScore(score: number, turn: Side): string {
  if (Math.abs(score) > WIN - 1000) {
    const plies = WIN - Math.abs(score);
    return `${SN[score > 0 ? turn : foe(turn)]} wins in ${plies} ply`;
  }
  const w = (turn === 'W' ? score : -score) / 100;
  return Math.abs(w) < 0.05 ? 'even' : `${w > 0 ? 'White' : 'Brown'} +${Math.abs(w).toFixed(1)}`;
}

function TreeList({ tree, id, pins, onGo }: { tree: AnalysisTree; id: number; pins: number[]; onGo: (id: number) => void }) {
  const n = tree.nodes[id];
  const cls = `${id === tree.current ? 'cur' : ''}${pins.includes(id) ? ' pin' : ''}`;
  return (
    <li>
      <button className={cls} onClick={() => onGo(id)}>{pins.includes(id) ? '★ ' : ''}{n.label}</button>
      {n.children.length > 0 && <ul>{n.children.map((c) => <TreeList key={c} tree={tree} id={c} pins={pins} onGo={onGo} />)}</ul>}
    </li>
  );
}

/**
 * Explore several moves ahead on a copy of the position. Turns alternate exactly as in a real match
 * and nothing here can change the real game, its turn or its saved data.
 */
export default function AnalysisView({ start, hints, showBlocked, onClose }: { start: GameState; hints: boolean; showBlocked: boolean; onClose: () => void }) {
  const [tree, setTree] = useState<AnalysisTree>(() => createTree(start));
  const [sel, setSel] = useState<number | null>(null);
  const [pins, setPins] = useState<number[]>([]);
  const [depth, setDepth] = useState(3);
  const [running, setRunning] = useState(false);
  const [prog, setProg] = useState<SearchProgress | null>(null);
  const [found, setFound] = useState<{ nodeId: number; turn: Side; root: GameState; prog: SearchProgress; mode: 'best' | 'combos'; combos: Combination[] } | null>(null);
  const ctl = useRef({ stop: false });
  const alive = useRef(true);
  useEffect(() => () => { alive.current = false; ctl.current.stop = true; }, []);
  const node = tree.nodes[tree.current];
  const state = node.state;
  const piece = state.pieces.find((p) => p.id === sel);
  const moves = useMemo(() => (piece && !state.winner && piece.side === state.turn ? legalMoves(state, piece) : []), [state, piece]);
  const blocked = useMemo(() => (showBlocked && piece && !state.winner && piece.side === state.turn ? blockedSquares(state, piece) : []), [state, piece, showBlocked]);
  const parent = node.parent === null ? null : tree.nodes[node.parent];
  const effects = useMemo(() => (parent && node.move ? previewMove(parent.state, node.move) : null), [parent, node]);
  const last: LastMove | null = useMemo(() => {
    if (!parent || !node.move) return null;
    const mover = parent.state.pieces.find((p) => p.id === node.move!.pieceId);
    if (!mover) return null;
    const gone = parent.state.pieces.filter((x) => x.side !== mover.side && !state.pieces.some((y) => y.id === x.id)).map((x) => name(x.row, x.col));
    return { pieceId: mover.id, from: [mover.row, mover.col], to: [node.move.row, node.move.col], kind: node.move.kind, gone, seq: node.id };
  }, [parent, node, state]);
  const path = pathTo(tree, tree.current);
  const alts = siblings(tree, tree.current);
  const nav = (t: AnalysisTree) => { ctl.current.stop = true; setTree(t); setSel(null); };
  const evalNow = useMemo(() => evaluate(state), [state]);
  const shown = found && found.nodeId === tree.current ? found : null;

  const tap = (r: number, c: number) => {
    const m = moves.find((x) => x.row === r && x.col === c);
    if (m) { nav(playInTree(tree, m)); return; }
    const p = pieceAt(state.pieces, r, c);
    setSel(p && p.side === state.turn && !state.winner ? p.id : null);
  };
  const analyze = async (mode: 'best' | 'combos') => {
    if (running || state.winner) return;
    const c = { stop: false };
    ctl.current = c;
    const snap = { nodeId: tree.current, turn: state.turn, root: state };
    setRunning(true);
    setFound(null);
    const res = await runSearch(state, { maxDepth: depth, timeMs: 30000, lines: mode === 'combos' ? 6 : 3 }, (p) => { if (alive.current) setProg(p); }, c);
    if (!alive.current) return;
    setRunning(false);
    setProg(null);
    setFound({ ...snap, prog: res, mode, combos: mode === 'combos' ? discoverFromSearch(state, res) : [] });
  };
  const exploreLine = (pv: SearchProgress['lines'][number]['pv']) => nav(pv.reduce((t, m) => playInTree(t, m), tree));
  const togglePin = () => setPins(pins.includes(tree.current) ? pins.filter((x) => x !== tree.current) : pins.length < MAX_PINS ? [...pins, tree.current] : pins);
  const summaries = useMemo(() => pins.map((id) => ({ id, path: pathTo(tree, id), s: summarizePosition(tree.nodes[id].state) })), [pins, tree]);

  return (
    <div className="anaview">
      <h1>Analysis</h1>
      <p className="sub">Exploring a copy of the position. Your match is not changed.</p>
      <div className="exp-note on">{state.winner ? `${SN[state.winner]} wins in this line.` : `${SN[state.turn]} to move · ${path.length - 1} move${path.length === 2 ? '' : 's'} explored`}</div>
      <div className="prevboard">
        <Board state={state} selected={sel} moves={moves} last={last} hints={hints} blocked={blocked} onTap={tap} />
      </div>
      <div className="row">
        <button className="nb" disabled={node.parent === null} onClick={() => nav(goBack(tree))}>◀ Back</button>
        <button className="nb" disabled={!node.children.length} onClick={() => nav(goForward(tree))}>Next ▶</button>
        <button className="nb" disabled={tree.current === 0} onClick={() => nav(goRoot(tree))}>Original position</button>
        <button className="nb" onClick={togglePin}>{pins.includes(tree.current) ? 'Unpin line' : 'Pin line to compare'}</button>
        <button className="nb" onClick={onClose}>Close analysis</button>
      </div>
      <p className="info">
        {piece && moves.length ? `${moves.length} legal moves. Tap a marked square to explore it.` : piece ? 'No legal moves for this piece.' : state.winner ? 'This line is over.' : 'Tap a piece to explore its moves.'}
      </p>
      <p className="line">{lineText(path)}</p>

      {effects && (
        <details className="ana" open>
          <summary>What the last move did</summary>
          <ul className="fx">{effects.lines.map((l, i) => <li key={i} className={l.tone}>{l.text}</li>)}</ul>
        </details>
      )}
      <h2 className="hh">Computer analysis</h2>
      <div className="row">
        <label>Depth (plies ahead)
          <select value={depth} onChange={(e) => setDepth(Number(e.target.value))}>
            <option value={1}>1 – immediate</option>
            <option value={2}>2</option>
            <option value={3}>3 – quick</option>
            <option value={4}>4 – a few seconds</option>
            <option value={5}>5 – slow (max 30 s)</option>
          </select>
        </label>
        {running
          ? <button className="nb" onClick={() => { ctl.current.stop = true; }}>Stop</button>
          : (
            <>
              <button className="nb" disabled={!!state.winner} onClick={() => analyze('best')}>Analyze position</button>
              <button className="nb" disabled={!!state.winner} onClick={() => analyze('combos')}>Find combinations</button>
            </>
          )}
      </div>
      {running && prog && (
        <p className="info">Searching depth {prog.searching} (finished {prog.depth}) · {prog.nodes.toLocaleString()} positions · {(prog.elapsedMs / 1000).toFixed(1)} s</p>
      )}
      {shown && shown.mode === 'best' && (
        <div className="srch">
          <p className="hint">
            Searched {shown.prog.nodes.toLocaleString()} positions to depth {shown.prog.depth} in {(shown.prog.elapsedMs / 1000).toFixed(1)} s{shown.prog.stopped ? ' (stopped early)' : ''}.
            This is an estimate. The engine cannot examine every possible game, and deeper searches can change the result.
          </p>
          {shown.prog.lines.length === 0 && <p>No finished depth yet. Try again or allow more time.</p>}
          {shown.prog.lines.map((l, i) => (
            <div key={i} className="sline">
              <b>{i === 0 ? 'Best: ' : `Option ${i + 1}: `}{fmtScore(l.score, shown.turn)}</b>
              <div>{describeLine(shown.root, l.pv).join(' → ')}</div>
              <button className="nb" onClick={() => exploreLine(l.pv)}>Explore this line</button>
            </div>
          ))}
        </div>
      )}
      {shown && shown.mode === 'combos' && (
        <div className="srch">
          <p className="hint">
            Searched {shown.prog.nodes.toLocaleString()} positions to depth {shown.prog.depth}{shown.prog.stopped ? ' (stopped early)' : ''}.
            A combination is reported when a line is worth clearly more than it looks after its first move, or forces a win.
            Others may exist beyond this depth; this is not a complete list.
          </p>
          {shown.combos.length === 0 && <p>No hidden combination found within this depth. The best moves here are straightforward. Try a greater depth.</p>}
          {shown.combos.map((c, i) => (
            <div key={i} className="sline">
              <b>{c.forcedWin ? 'Forced win' : `Idea ${i + 1}`}: {fmtScore(c.deep, shown.turn)}</b>
              {c.tags.length > 0 && <div className="tags">{c.tags.map((t) => <span key={t}>{t}</span>)}</div>}
              <p>{c.explanation}</p>
              <ol className="steps">{c.steps.map((t, j) => <li key={j}>{t}</li>)}</ol>
              <button className="nb" onClick={() => exploreLine(c.line.pv)}>Explore this line</button>
            </div>
          ))}
        </div>
      )}
      <details className="ana" open>
        <summary>Position evaluation: {evalNow.verdict}</summary>
        <p className="hint">A strategic estimate, not a certainty. Positive numbers favour White. Weights are starting estimates that will be tuned.</p>
        {evalNow.headline.length > 0 && <ul>{evalNow.headline.map((h) => <li key={h}>{h}</li>)}</ul>}
        <div className="cmp">
          <table>
            <thead><tr><th>Factor</th><th>White</th><th>Brown</th><th>Edge</th></tr></thead>
            <tbody>
              {evalNow.terms.map((t) => (
                <tr key={t.id}>
                  <td>{t.label}<br /><small>{t.text}</small></td>
                  <td>{(t.white / 100).toFixed(1)}</td><td>{(t.brown / 100).toFixed(1)}</td>
                  <td>{t.score === 0 ? '–' : `${t.score > 0 ? 'W' : 'B'} ${(Math.abs(t.score) / 100).toFixed(1)}`}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
      {alts.length > 0 && (
        <>
          <h3 className="hh">Alternatives tried from the same position</h3>
          <div className="row">{alts.map((a) => <button key={a.id} className="nb" onClick={() => nav(goTo(tree, a.id))}>{a.label}</button>)}</div>
        </>
      )}

      <h2 className="hh">Analysis tree</h2>
      <ul className="tree"><TreeList tree={tree} id={0} pins={pins} onGo={(id) => nav(goTo(tree, id))} /></ul>

      {summaries.length > 0 && (
        <>
          <h2 className="hh">Compare pinned lines</h2>
          <div className="cmp">
            <table>
              <thead><tr><th></th>{summaries.map((x, i) => <th key={x.id}>Line {i + 1}</th>)}</tr></thead>
              <tbody>
                <tr><td>Moves</td>{summaries.map((x) => <td key={x.id}>{lineText(x.path)}</td>)}</tr>
                <tr><td>Pieces W–B</td>{summaries.map((x) => <td key={x.id}>{x.s.pieces.W} – {x.s.pieces.B}</td>)}</tr>
                <tr><td>Legal moves W–B</td>{summaries.map((x) => <td key={x.id}>{x.s.mobility.W} – {x.s.mobility.B}</td>)}</tr>
                <tr><td>Threats on W / on B</td>{summaries.map((x) => <td key={x.id}>{x.s.threatsAgainst.W} / {x.s.threatsAgainst.B}</td>)}</tr>
                <tr><td>King attacked</td>{summaries.map((x) => <td key={x.id}>W {x.s.kingAttacked.W ? 'yes' : 'no'}, B {x.s.kingAttacked.B ? 'yes' : 'no'}</td>)}</tr>
                <tr><td>King charges W–B</td>{summaries.map((x) => <td key={x.id}>{x.s.charges.W} – {x.s.charges.B}</td>)}</tr>
                <tr><td>Steps to F6 W–B</td>{summaries.map((x) => <td key={x.id}>{x.s.routeSteps.W ?? '–'} – {x.s.routeSteps.B ?? '–'}</td>)}</tr>
                <tr><td>Result</td>{summaries.map((x) => <td key={x.id}>{x.s.winner ? `${SN[x.s.winner]} wins` : 'Ongoing'}</td>)}</tr>
              </tbody>
            </table>
          </div>
          <p className="hint">Plain counts, not a verdict. A strategic evaluation with explanations is planned for a later stage.</p>
        </>
      )}
      <AnalysisPanel state={state} />
      <button className="nb" onClick={onClose}>Close analysis</button>
    </div>
  );
}
