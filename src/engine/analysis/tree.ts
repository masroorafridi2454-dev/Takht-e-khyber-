import type { GameState, Move } from '../types';
import { applyMove } from '../gameState';

/**
 * Analysis tree: every node is a full position produced by the real `applyMove` from its parent,
 * so turns alternate exactly as in a real match. It is a copy: the real match is never touched.
 */
export interface TreeNode {
  id: number;
  parent: number | null;
  move: Move | null;
  label: string;
  state: GameState;
  children: number[];
}

export interface AnalysisTree {
  nodes: Record<number, TreeNode>;
  current: number;
  nextId: number;
}

export const ROOT = 0;

export function createTree(state: GameState): AnalysisTree {
  return { nodes: { 0: { id: 0, parent: null, move: null, label: 'Original position', state, children: [] } }, current: 0, nextId: 1 };
}

const same = (a: Move, b: Move) => a.pieceId === b.pieceId && a.row === b.row && a.col === b.col && a.kind === b.kind && a.dir === b.dir;

/** Plays a move from the current node. An identical earlier move re-uses its branch. */
export function playInTree(t: AnalysisTree, move: Move): AnalysisTree {
  const cur = t.nodes[t.current];
  if (cur.state.winner) return t;
  const existing = cur.children.map((id) => t.nodes[id]).find((n) => n.move && same(n.move, move));
  if (existing) return { ...t, current: existing.id };
  const next = applyMove(cur.state, move);
  if (next === cur.state) return t; // the real engine rejected it
  const e = next.history[next.history.length - 1];
  const label = `${e.side === 'W' ? 'White' : 'Brown'} ${e.piece} ${e.from}→${e.to}${e.captured.length ? ` ×${e.captured.join(',')}` : ''}${e.special ? ` (${e.special})` : ''}`;
  const id = t.nextId;
  return {
    nodes: { ...t.nodes, [cur.id]: { ...cur, children: [...cur.children, id] }, [id]: { id, parent: cur.id, move, label, state: next, children: [] } },
    current: id,
    nextId: id + 1,
  };
}

export const goTo = (t: AnalysisTree, id: number): AnalysisTree => (t.nodes[id] ? { ...t, current: id } : t);
export const goRoot = (t: AnalysisTree): AnalysisTree => ({ ...t, current: ROOT });

export function goBack(t: AnalysisTree): AnalysisTree {
  const p = t.nodes[t.current].parent;
  return p === null ? t : { ...t, current: p };
}

/** Next move along the first explored branch. */
export function goForward(t: AnalysisTree): AnalysisTree {
  const c = t.nodes[t.current].children[0];
  return c === undefined ? t : { ...t, current: c };
}

export function pathTo(t: AnalysisTree, id: number): TreeNode[] {
  const out: TreeNode[] = [];
  for (let n: TreeNode | undefined = t.nodes[id]; n; n = n.parent === null ? undefined : t.nodes[n.parent]) out.unshift(n);
  return out;
}

/** Other moves tried from the same position. */
export function siblings(t: AnalysisTree, id: number): TreeNode[] {
  const p = t.nodes[id]?.parent;
  return p === null || p === undefined ? [] : t.nodes[p].children.filter((c) => c !== id).map((c) => t.nodes[c]);
}

export const lineText = (path: TreeNode[]): string =>
  path.filter((n) => n.move).map((n, i) => `${i + 1}. ${n.label}`).join('  ') || 'Original position';
