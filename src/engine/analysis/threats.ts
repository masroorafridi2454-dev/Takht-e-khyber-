import type { GameState, MoveKind, Piece, PieceType, Side } from '../types';
import { ROAD, THRONE, name } from '../coordinates';
import { legalMoves } from '../movement';
import { isAttacked } from '../movement/king';
import { resolveMove } from '../specialMoves';
import { pieceAt } from '../board';

export interface PieceRef { id: number; side: Side; type: PieceType; square: string }
const ref = (p: Piece): PieceRef => ({ id: p.id, side: p.side, type: p.type, square: name(p.row, p.col) });
const SN: Record<Side, string> = { W: 'White', B: 'Brown' };
const label = (r: PieceRef) => `${SN[r.side]} ${r.type} on ${r.square}`;

export interface AttackItem {
  attacker: PieceRef;
  kind: MoveKind;
  to: string;
  targets: PieceRef[];
  kingAttack: boolean;
  text: string;
}

export interface Opportunity { piece: PieceRef; text: string; winning: boolean }

export interface KingRoute {
  side: Side;
  /** forward steps to F6 along the road, or null if the King is already past it */
  steps: number | null;
  charges: number;
  blockers: { square: string; piece: string; enemy: boolean }[];
  attacked: string[];
  reachableNow: boolean;
  /** fewest non-King turns of your own needed before a dash could reach F6 (ignores the opponent) */
  minOtherTurns: number | null;
  note: string;
}

export interface PositionReport {
  /** attacks[side] = capturing moves that side's pieces could make right now (if it were their move) */
  attacks: Record<Side, AttackItem[]>;
  protections: { piece: PieceRef; elephant: PieceRef }[];
  routes: Record<Side, KingRoute | null>;
  /** good moves for the side to play, taken straight from its legal moves */
  opportunities: Opportunity[];
}

/** A capture is a real legal move; targets are whatever the engine's own resolver removes. */
function attacksBy(state: GameState, side: Side): AttackItem[] {
  const out: AttackItem[] = [];
  for (const p of state.pieces.filter((x) => x.side === side)) {
    for (const m of legalMoves(state, p)) {
      if (m.kind === 'move' || m.kind === 'stack') continue;
      const after = resolveMove(state.pieces, p, m, state.nextId).pieces;
      const targets = state.pieces.filter((x) => x.side !== side && !after.some((y) => y.id === x.id)).map(ref);
      if (!targets.length) continue;
      const a = ref(p);
      const king = targets.some((t) => t.type === 'King');
      const what = m.kind === 'spray'
        ? `spray ${targets.length} Pawns (${targets.map((t) => t.square).join(', ')})`
        : m.kind === 'smash' ? `King Smash ${label(targets[0])}` : `capture ${label(targets[0])}`;
      out.push({ attacker: a, kind: m.kind, to: name(m.row, m.col), targets, kingAttack: king, text: `${label(a)} can ${what}` });
    }
  }
  return out.sort((x, y) => Number(y.kingAttack) - Number(x.kingAttack));
}

export function kingRoute(state: GameState, side: Side): KingRoute | null {
  const king = state.pieces.find((p) => p.side === side && p.type === 'King');
  if (!king) return null;
  const idx = ROAD.findIndex(([r, c]) => r === king.row && c === king.col);
  const target = ROAD.findIndex(([r, c]) => r === THRONE[0] && c === THRONE[1]);
  const dir = side === 'W' ? 1 : -1;
  const steps = (target - idx) * dir > 0 ? Math.abs(target - idx) : null;
  const charges = state.charges[side];
  const route: KingRoute = { side, steps, charges, blockers: [], attacked: [], reachableNow: false, minOtherTurns: null, note: '' };
  if (steps === null) {
    route.note = 'The King is already past the Throne and can only move forward, so it cannot reach F6.';
    return route;
  }
  for (let i = 1; i <= steps; i++) {
    const [r, c] = ROAD[idx + dir * i];
    const q = pieceAt(state.pieces, r, c);
    if (q) route.blockers.push({ square: name(r, c), piece: `${SN[q.side]} ${q.type}`, enemy: q.side !== side });
    if (isAttacked(state, side, r, c)) route.attacked.push(name(r, c));
  }
  route.reachableNow = legalMoves(state, king).some((m) => m.row === THRONE[0] && m.col === THRONE[1]);
  const moved = state.kingMoved[side];
  route.minOtherTurns = charges >= steps ? 0 : moved ? steps - charges : steps - 1;
  const parts = [`${steps} step${steps === 1 ? '' : 's'} from the Throne with ${charges} charge${charges === 1 ? '' : 's'}.`];
  if (route.reachableNow) parts.push('It can reach F6 this move.');
  else if (route.minOtherTurns > 0) parts.push(`At least ${route.minOtherTurns} more turn${route.minOtherTurns === 1 ? '' : 's'} moving other pieces are needed to charge a dash that long.`);
  if (route.blockers.length) parts.push(`Blocked by ${route.blockers.map((b) => `${b.piece} on ${b.square}`).join(', ')}.`);
  if (route.attacked.length) parts.push(`Attacked road squares: ${route.attacked.join(', ')}.`);
  route.note = parts.join(' ');
  return route;
}

export function analyzePosition(state: GameState): PositionReport {
  const attacks: Record<Side, AttackItem[]> = { W: attacksBy(state, 'W'), B: attacksBy(state, 'B') };
  const protections: PositionReport['protections'] = [];
  for (const e of state.pieces.filter((p) => p.type === 'Elephant'))
    for (const p of state.pieces)
      if (p.side === e.side && p.id !== e.id && Math.max(Math.abs(p.row - e.row), Math.abs(p.col - e.col)) === 1)
        protections.push({ piece: ref(p), elephant: ref(e) });
  const opportunities: Opportunity[] = [];
  if (!state.winner) {
    const side = state.turn;
    for (const a of attacks[side]) {
      opportunities.push({ piece: a.attacker, text: a.text, winning: a.kingAttack });
    }
    for (const p of state.pieces.filter((x) => x.side === side)) {
      for (const m of legalMoves(state, p)) {
        if (m.kind === 'teleport' && !pieceAt(state.pieces, m.row, m.col))
          opportunities.push({ piece: ref(p), text: `${label(ref(p))} can teleport to ${name(m.row, m.col)}`, winning: false });
        if (p.type === 'King' && m.row === THRONE[0] && m.col === THRONE[1])
          opportunities.push({ piece: ref(p), text: `${label(ref(p))} can reach the Throne and win`, winning: true });
        if (m.kind === 'stack' && (pieceAt(state.pieces, m.row, m.col)?.stack ?? 1) >= 2)
          opportunities.push({ piece: ref(p), text: `${label(ref(p))} can stack on ${name(m.row, m.col)} and become a Lion`, winning: false });
      }
    }
  }
  return { attacks, protections, routes: { W: kingRoute(state, 'W'), B: kingRoute(state, 'B') }, opportunities };
}

