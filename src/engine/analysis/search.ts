import type { GameState, Move, Piece } from '../types';
import { applyMove, applyValidatedMove } from '../gameState';
import { legalMoves } from '../movement';
import { pieceAt } from '../board';
import { fastScoreForMover, type EvalMask } from './evaluate';
import { VALUE } from './weights';
import { name } from '../coordinates';

/**
 * Alpha-beta search over the real rules: every move comes from `legalMoves` and every position from the
 * engine's own move application. It is a generator so the caller can run it in small time slices,
 * show progress and stop it at any moment. It estimates; it never examines every possible game.
 */
export const WIN = 100000;
const INF = 1e9;

export interface SearchOptions {
  maxDepth: number;
  /** wall-clock limit for the whole search */
  timeMs?: number;
  maxNodes?: number;
  /** how many best lines to report */
  lines?: number;
  quiescence?: boolean;
  useTT?: boolean;
  /** cheap evaluation terms to use (default: all). Weaker computer levels use fewer. */
  evalTerms?: EvalMask;
}

export interface RootLine { move: Move; score: number; pv: Move[] }

export interface SearchProgress {
  /** deepest fully searched depth */
  depth: number;
  /** depth currently being searched */
  searching: number;
  nodes: number;
  elapsedMs: number;
  /** best lines of the last completed depth; score is from the side to move's point of view (centipawns) */
  lines: RootLine[];
  done: boolean;
  stopped: boolean;
}

export interface Control { stop: boolean }

interface TTEntry { depth: number; score: number; flag: 0 | 1 | 2; move?: Move } // 0 exact, 1 lower bound, 2 upper bound

const sameMove = (a: Move | undefined, b: Move) => !!a && a.pieceId === b.pieceId && a.row === b.row && a.col === b.col && a.kind === b.kind && a.dir === b.dir;

/* Zobrist hashing of everything that decides the future of a position. */
function mulberry(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return (t ^ (t >>> 14)) >>> 0;
  };
}
const rnd = mulberry(0x5eed);
const TYPES = ['King', 'Dog', 'Elephant', 'Bear', 'Cheetah', 'Lion', 'Deer', 'Rabbit', 'Horse', 'Pawn'];
const Z1: number[] = [], Z2: number[] = [];
for (let i = 0; i < 2 * 10 * 121 * 2; i++) { Z1.push(rnd()); Z2.push(rnd()); }
const ZT1 = rnd(), ZT2 = rnd();
const ZC1: number[] = [], ZC2: number[] = [];
for (let i = 0; i < 2 * 22 * 2; i++) { ZC1.push(rnd()); ZC2.push(rnd()); }

export function hashState(s: GameState): number {
  let h1 = s.turn === 'B' ? ZT1 : 0;
  let h2 = s.turn === 'B' ? ZT2 : 0;
  for (const p of s.pieces) {
    const i = ((((p.side === 'W' ? 0 : 1) * 10 + TYPES.indexOf(p.type)) * 121) + p.row * 11 + p.col) * 2 + ((p.stack ?? 1) > 1 ? 1 : 0);
    h1 ^= Z1[i]; h2 ^= Z2[i];
  }
  for (const [k, side] of [[0, 'W'], [1, 'B']] as const) {
    const j = (k * 22 + Math.min(s.charges[side], 21)) * 2 + (s.kingMoved[side] ? 1 : 0);
    h1 ^= ZC1[j]; h2 ^= ZC2[j];
  }
  return (h1 >>> 0) * 2097152 + (h2 >>> 11);
}

export function allMoves(s: GameState): Move[] {
  const out: Move[] = [];
  for (const p of s.pieces) if (p.side === s.turn) out.push(...legalMoves(s, p));
  return out;
}

const isCapture = (m: Move) => m.kind === 'capture' || m.kind === 'smash' || m.kind === 'spray';

function moveScore(s: GameState, m: Move, tt: Move | undefined, killers: Move[] | undefined): number {
  if (sameMove(tt, m)) return 1e6;
  const mover = s.pieces.find((p) => p.id === m.pieceId) as Piece;
  const q = pieceAt(s.pieces, m.row, m.col);
  if (q && q.side !== mover.side && q.type === 'King') return 9e5;
  if (m.kind === 'spray') return 5000;
  if (m.kind === 'smash') return 4000;
  if (q && q.side !== mover.side) return 3000 + (VALUE[q.type] * (q.stack ?? 1) * 10 - VALUE[mover.type]) / 10;
  if (m.kind === 'stack') return (pieceAt(s.pieces, m.row, m.col)?.stack ?? 1) >= 2 ? 2500 : 40;
  if (killers && killers.some((k) => sameMove(k, m))) return 900;
  if (mover.type === 'King') return 300;
  if (m.kind === 'teleport') return 100;
  return 0;
}

/** Moves sorted by how promising they look at a glance (captures first). Used for search ordering and explanations. */
export const orderMoves = (s: GameState, moves: Move[]): Move[] => order(s, moves);

const order = (s: GameState, moves: Move[], tt?: Move, killers?: Move[]): Move[] =>
  moves.map((m) => [moveScore(s, m, tt, killers), m] as const).sort((a, b) => b[0] - a[0]).map((x) => x[1]);

/** What a short, quiet look sees: stand-pat value after a couple of capture exchanges (side to move's view). */
export function quietValue(s: GameState, depth = 2): number {
  const rec = (st: GameState, alpha: number, beta: number, ply: number, d: number): number => {
    if (st.winner) return -(WIN - ply);
    const stand = fastScoreForMover(st);
    if (stand >= beta) return stand;
    if (stand > alpha) alpha = stand;
    if (d === 0) return stand;
    for (const m of order(st, allMoves(st).filter(isCapture))) {
      const v = -rec(applyValidatedMove(st, m, false), -beta, -alpha, ply + 1, d - 1);
      if (v >= beta) return v;
      if (v > alpha) alpha = v;
    }
    return alpha;
  };
  return rec(s, -INF, INF, 0, depth);
}

/** Describes a move as text for a position, e.g. "Lion C6→E7". */
export function describeMove(s: GameState, m: Move): string {
  const p = s.pieces.find((x) => x.id === m.pieceId);
  return p ? `${p.type} ${name(p.row, p.col)}→${name(m.row, m.col)}` : '?';
}

export function* searchGen(root: GameState, opts: SearchOptions, ctl: Control = { stop: false }): Generator<SearchProgress, SearchProgress> {
  const t0 = performance.now();
  const deadline = opts.timeMs ? t0 + opts.timeMs : Infinity;
  const maxNodes = opts.maxNodes ?? Infinity;
  const wantLines = opts.lines ?? 3;
  const useQ = opts.quiescence ?? true;
  const useTT = opts.useTT ?? true;
  const ev = (st: GameState) => fastScoreForMover(st, opts.evalTerms);
  const tt = new Map<number, TTEntry>();
  const killers: Move[][] = [];
  const pvs: Move[][] = [];
  let nodes = 0;
  let aborted = false;
  let depthDone = 0;
  let searching = 1;
  let lines: RootLine[] = [];

  const snapshot = (done = false): SearchProgress => ({ depth: depthDone, searching, nodes, elapsedMs: performance.now() - t0, lines, done, stopped: aborted });

  function* tick(): Generator<SearchProgress, void> {
    nodes++;
    if ((nodes & 255) === 0) {
      if (ctl.stop || performance.now() > deadline || nodes > maxNodes) { aborted = true; return; }
    }
    if ((nodes & 511) === 0) yield snapshot();
  }

  function* quiesce(s: GameState, alpha: number, beta: number, ply: number, qd: number): Generator<SearchProgress, number> {
    yield* tick();
    if (aborted) return 0;
    if (s.winner) return -(WIN - ply);
    const stand = ev(s);
    if (stand >= beta) return stand;
    if (stand > alpha) alpha = stand;
    if (qd === 0) return stand;
    for (const m of order(s, allMoves(s).filter(isCapture))) {
      const v = -(yield* quiesce(applyValidatedMove(s, m, false), -beta, -alpha, ply + 1, qd - 1));
      if (aborted) return 0;
      if (v >= beta) return v;
      if (v > alpha) alpha = v;
    }
    return alpha;
  }

  function* negamax(s: GameState, depth: number, alpha: number, beta: number, ply: number): Generator<SearchProgress, number> {
    yield* tick();
    if (aborted) return 0;
    pvs[ply] = [];
    if (s.winner) return -(WIN - ply); // the side to move has just lost: the winner moved last
    const alphaOrig = alpha;
    let ttMove: Move | undefined;
    let key = 0;
    if (useTT) {
      key = hashState(s);
      const e = tt.get(key);
      if (e) {
        ttMove = e.move;
        if (e.depth >= depth) {
          const sc = e.score > WIN - 1000 ? e.score - ply : e.score < -WIN + 1000 ? e.score + ply : e.score;
          if (e.flag === 0) return sc;
          if (e.flag === 1 && sc > alpha) alpha = sc;
          else if (e.flag === 2 && sc < beta) beta = sc;
          if (alpha >= beta) return sc;
        }
      }
    }
    if (depth === 0) return useQ ? yield* quiesce(s, alpha, beta, ply, 2) : ev(s);
    const moves = allMoves(s);
    if (!moves.length) return ev(s); // no rule covers this, so just judge the position
    let best = -INF;
    let bestMove: Move | undefined;
    for (const m of order(s, moves, ttMove, killers[ply])) {
      const v = -(yield* negamax(applyValidatedMove(s, m, false), depth - 1, -beta, -alpha, ply + 1));
      if (aborted) return 0;
      if (v > best) {
        best = v;
        bestMove = m;
        if (v > alpha) { alpha = v; pvs[ply] = [m, ...(pvs[ply + 1] ?? [])]; }
      }
      if (alpha >= beta) {
        if (!isCapture(m)) killers[ply] = [m, ...(killers[ply] ?? []).filter((k) => !sameMove(k, m))].slice(0, 2);
        break;
      }
    }
    if (useTT) {
      const stored = best > WIN - 1000 ? best + ply : best < -WIN + 1000 ? best - ply : best;
      tt.set(key, { depth, score: stored, flag: best <= alphaOrig ? 2 : best >= beta ? 1 : 0, move: bestMove });
    }
    return best;
  }

  const rootMoves = allMoves(root);
  if (!rootMoves.length || root.winner) return snapshot(true);
  let ordered = order(root, rootMoves);

  for (let d = 1; d <= opts.maxDepth; d++) {
    searching = d;
    const found: RootLine[] = [];
    for (const m of ordered) {
      const alpha = found.length >= wantLines ? found[wantLines - 1].score : -INF;
      const v = -(yield* negamax(applyValidatedMove(root, m, false), d - 1, -INF, -alpha, 1));
      if (aborted) break;
      if (found.length < wantLines || v > alpha) {
        found.push({ move: m, score: v, pv: [m, ...(pvs[1] ?? [])] });
        found.sort((a, b) => b.score - a.score);
        if (found.length > wantLines) found.pop();
      }
    }
    if (aborted) break;
    lines = found;
    depthDone = d;
    ordered = [...found.map((l) => l.move), ...ordered.filter((m) => !found.some((l) => sameMove(l.move, m)))];
    if (found[0] && Math.abs(found[0].score) > WIN - 1000) break; // a forced win or loss was found
    yield snapshot();
    if (ctl.stop || performance.now() > deadline) { aborted = true; break; }
  }
  return snapshot(true);
}

/** Drives the generator in short slices so the page stays responsive. */
export async function runSearch(
  root: GameState,
  opts: SearchOptions,
  onProgress: (p: SearchProgress) => void,
  ctl: Control = { stop: false },
): Promise<SearchProgress> {
  const gen = searchGen(root, opts, ctl);
  let slice = performance.now();
  for (;;) {
    const r = gen.next();
    if (r.done) return r.value;
    onProgress(r.value);
    if (performance.now() - slice > 25) {
      await new Promise((res) => setTimeout(res, 0));
      slice = performance.now();
    }
  }
}

/** Replays a line with the real engine to describe each move; stops if a move is not legal. */
export function describeLine(root: GameState, moves: Move[]): string[] {
  const out: string[] = [];
  let s = root;
  for (const m of moves) {
    const next = applyMove(s, m);
    if (next === s) break;
    out.push(`${s.turn === 'W' ? 'White' : 'Brown'} ${describeMove(s, m)}`);
    s = next;
  }
  return out;
}
