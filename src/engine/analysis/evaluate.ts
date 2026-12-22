import type { GameState, Move, Side } from '../types';
import { ROAD, THRONE, foe } from '../coordinates';
import { legalMoves } from '../movement';
import { pieceAt } from '../board';
import { VALUE, WEIGHTS } from './weights';

/** Positive = better for White. An estimate of strategic advantage, never a certainty. */
interface Part { w: number; b: number; note: string }
export interface EvalTerm { id: string; label: string; white: number; brown: number; score: number; text: string }
export interface Evaluation { total: number; terms: EvalTerm[]; verdict: string; headline: string[] }

const SN: Record<Side, string> = { W: 'White', B: 'Brown' };
const sides = ['W', 'B'] as const;
const part = (w: number, b: number, note: string): Part => ({ w, b, note });
const pawns = (v: number) => (v / 100).toFixed(1);

function material(s: GameState, x: boolean): Part {
  let w = 0, b = 0;
  for (const p of s.pieces) {
    const v = VALUE[p.type] * (p.stack ?? 1);
    if (p.side === 'W') w += v; else b += v;
  }
  return part(w, b, x ? `White ${w}, Brown ${b}. Pieces are valued by their role, not just counted.` : '');
}

function structure(s: GameState, x: boolean): Part {
  const n = { W: 0, B: 0 };
  for (const p of s.pieces) if ((p.stack ?? 1) > 1) n[p.side] += 1;
  return part(n.W * WEIGHTS.stack, n.B * WEIGHTS.stack, x ? `Pawn stacks (one step from a Lion): White ${n.W}, Brown ${n.B}.` : '');
}

function protection(s: GameState, x: boolean): Part {
  const v = { W: 0, B: 0 };
  const n = { W: 0, B: 0 };
  for (const p of s.pieces) {
    if (p.type === 'Elephant' || p.type === 'King') continue;
    if (s.pieces.some((e) => e.type === 'Elephant' && e.side === p.side && Math.max(Math.abs(e.row - p.row), Math.abs(e.col - p.col)) === 1)) {
      v[p.side] += VALUE[p.type] * (p.stack ?? 1) * WEIGHTS.protection;
      n[p.side] += 1;
    }
  }
  return part(v.W, v.B, x ? `Pieces protected by their own Elephant: White ${n.W}, Brown ${n.B}.` : '');
}

const TARGET = ROAD.findIndex(([r, c]) => r === THRONE[0] && c === THRONE[1]);

function routeFor(s: GameState, side: Side): { score: number; note: string } {
  const king = s.pieces.find((p) => p.side === side && p.type === 'King');
  if (!king) return { score: 0, note: 'no King' };
  const idx = ROAD.findIndex(([r, c]) => r === king.row && c === king.col);
  const dir = side === 'W' ? 1 : -1;
  if ((TARGET - idx) * dir <= 0) return { score: WEIGHTS.routePast, note: 'already past the Throne' };
  const steps = Math.abs(TARGET - idx);
  let score = (10 - steps) * WEIGHTS.routeStep;
  let blockers = 0;
  for (let i = 1; i <= steps; i++) {
    const [r, c] = ROAD[idx + dir * i];
    const q = pieceAt(s.pieces, r, c);
    if (q) { score += q.side === side ? WEIGHTS.ownBlocker : WEIGHTS.enemyBlocker; blockers += 1; }
  }
  return { score, note: `${steps} step${steps === 1 ? '' : 's'} from the Throne${blockers ? `, ${blockers} piece${blockers === 1 ? '' : 's'} in the way` : ''}` };
}

function kingRoute(s: GameState, x: boolean): Part {
  const w = routeFor(s, 'W');
  const b = routeFor(s, 'B');
  return part(w.score, b.score, x ? `White King: ${w.note}. Brown King: ${b.note}.` : '');
}

function charges(s: GameState, x: boolean): Part {
  const f = (c: number) => Math.min(c, WEIGHTS.chargeCap) * WEIGHTS.charge;
  return part(f(s.charges.W), f(s.charges.B), x ? `King charges: White ${s.charges.W}, Brown ${s.charges.B}.` : '');
}

/** Which cheap terms a search should use. Weaker computer levels leave some out, so they are less strategic. */
export interface EvalMask { material?: boolean; structure?: boolean; protection?: boolean; route?: boolean; charges?: boolean }

const FAST: [keyof EvalMask, (s: GameState, x: boolean) => Part][] = [
  ['material', material], ['structure', structure], ['protection', protection], ['route', kingRoute], ['charges', charges],
];

/** The cheap terms used inside the search (no move generation). */
export function fastScore(s: GameState, mask?: EvalMask): number {
  let t = 0;
  for (const [k, f] of FAST) {
    if (mask && !mask[k]) continue;
    const p = f(s, false);
    t += p.w - p.b;
  }
  return t;
}

/** Search value from the point of view of the side to move. */
export function fastScoreForMover(s: GameState, mask?: EvalMask): number {
  return s.turn === 'W' ? fastScore(s, mask) : -fastScore(s, mask);
}

const inCentre = (r: number, c: number) => r >= 3 && r <= 7 && c >= 3 && c <= 7;

/** Terms that need the real legal moves of both sides: mobility, threats, King safety, centre. */
function activity(s: GameState, x: boolean): { mobility: Part; threats: Part; safety: Part; centre: Part } {
  const moves: Record<Side, Move[]> = { W: [], B: [] };
  const lion = { W: 0, B: 0 };
  for (const p of s.pieces) {
    const ms = legalMoves(s, p);
    moves[p.side].push(...ms);
    if (p.type === 'Lion') lion[p.side] += ms.length;
  }
  const mob = { W: 0, B: 0 }, thr = { W: 0, B: 0 }, saf = { W: 0, B: 0 }, cen = { W: 0, B: 0 };
  const hits = { W: 0, B: 0 };
  for (const side of sides) {
    mob[side] = Math.min(moves[side].length, WEIGHTS.mobilityCap) * WEIGHTS.mobility + lion[side] * WEIGHTS.lionMove;
    const squares = new Set<number>();
    const weight = s.turn === side ? WEIGHTS.threatToMove : WEIGHTS.threatWaiting;
    for (const m of moves[side]) {
      if (inCentre(m.row, m.col)) squares.add(m.row * 11 + m.col);
      if (m.kind === 'capture' || m.kind === 'smash') {
        const q = pieceAt(s.pieces, m.row, m.col);
        if (q) thr[side] += VALUE[q.type] * (q.stack ?? 1) * WEIGHTS.threat * weight;
      } else if (m.kind === 'spray') thr[side] += 200 * WEIGHTS.threat * weight;
    }
    cen[side] = squares.size * WEIGHTS.centre;
    thr[side] = Math.min(thr[side], 400);
    const k = s.pieces.find((p) => p.side === foe(side) && p.type === 'King');
    if (k && moves[side].some((m) => m.row === k.row && m.col === k.col && m.kind !== 'move')) hits[foe(side)] = 1;
  }
  for (const side of sides) if (hits[side]) saf[side] = s.turn === side ? WEIGHTS.kingAttackedToMove : WEIGHTS.kingAttackedWaiting;
  return {
    mobility: part(mob.W, mob.B, x ? `Legal moves: White ${moves.W.length}, Brown ${moves.B.length} (Lion moves count extra).` : ''),
    threats: part(thr.W, thr.B, x ? 'Value of enemy pieces each side could capture right now (counts half for the side that must wait).' : ''),
    safety: part(saf.W, saf.B, x ? (hits.W || hits.B ? `${hits.W ? 'White' : 'Brown'} King can be captured.` : 'Neither King can be captured right now.') : ''),
    centre: part(cen.W, cen.B, x ? 'Central squares each side can move to.' : ''),
  };
}

function verdictFor(total: number): string {
  const a = Math.abs(total);
  const who = total > 0 ? 'White' : 'Brown';
  if (a < 60) return 'Roughly even (an estimate)';
  if (a < 200) return `Slightly better for ${who} (an estimate)`;
  if (a < 500) return `Better for ${who} (an estimate)`;
  return `Much better for ${who} (an estimate)`;
}

/** Full, explained evaluation. Positive favours White. Not a mathematical certainty. */
export function evaluate(s: GameState): Evaluation {
  if (s.winner) {
    const t = s.winner === 'W' ? 100000 : -100000;
    return { total: t, terms: [], verdict: `${SN[s.winner]} has won`, headline: [] };
  }
  const act = activity(s, true);
  const defs: [string, string, Part][] = [
    ['material', 'Material (by piece role)', material(s, true)],
    ['route', 'King route to the Throne', kingRoute(s, true)],
    ['safety', 'King safety', act.safety],
    ['mobility', 'Mobility and Lion activity', act.mobility],
    ['threats', 'Attacking chances', act.threats],
    ['protection', 'Elephant protection', protection(s, true)],
    ['structure', 'Pawn formations', structure(s, true)],
    ['charges', 'King charges', charges(s, true)],
    ['centre', 'Control of the centre', act.centre],
  ];
  const terms: EvalTerm[] = defs.map(([id, label, p]) => ({ id, label, white: Math.round(p.w), brown: Math.round(p.b), score: Math.round(p.w - p.b), text: p.note }));
  const total = terms.reduce((n, t) => n + t.score, 0);
  const biggest = [...terms].filter((t) => Math.abs(t.score) >= 20).sort((a, b) => Math.abs(b.score) - Math.abs(a.score)).slice(0, 3);
  const headline = biggest.map((t) => `${t.label}: favours ${t.score > 0 ? 'White' : 'Brown'} by ${pawns(Math.abs(t.score))}`);
  return { total, terms, verdict: verdictFor(total), headline };
}

