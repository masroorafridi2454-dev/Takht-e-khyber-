import type { GameState, Move, Side } from '../types';
import { applyMove } from '../gameState';
import { legalMoves } from '../movement';
import { foe } from '../coordinates';
import { analyzePosition, type AttackItem } from './threats';

export interface PreviewLine { tone: 'good' | 'warn' | 'info'; text: string }

export interface MovePreview {
  move: Move;
  mover: Side;
  /** the position after the move; the real match is never touched */
  after: GameState;
  lines: PreviewLine[];
  exposesKing: boolean;
  winsNow: boolean;
}

const SN: Record<Side, string> = { W: 'White', B: 'Brown' };
const key = (a: AttackItem) => `${a.attacker.id}:${a.kind}:${a.to}:${a.targets.map((t) => t.id).join(',')}`;
const limited = (xs: string[], n: number): string[] => (xs.length > n ? [...xs.slice(0, n), `…and ${xs.length - n} more`] : xs);

/**
 * What would this move do? The move must be one of the piece's real legal moves; the result is
 * produced by the real `applyMove` on a copy, then compared with the position before it.
 */
export function previewMove(state: GameState, move: Move, voice: 'you' | 'its' = 'you'): MovePreview | null {
  const piece = state.pieces.find((p) => p.id === move.pieceId);
  if (!piece) return null;
  if (!legalMoves(state, piece).some((m) => m.row === move.row && m.col === move.col && m.kind === move.kind && m.dir === move.dir)) return null;
  const base: GameState = piece.side === state.turn && !state.winner ? state : { ...state, turn: piece.side, winner: null, winReason: null };
  const after = applyMove(base, move);
  if (after === base) return null;

  const me = piece.side;
  const op = foe(me);
  const you = voice === 'you';
  const your = you ? 'your' : 'its';
  const Your = you ? 'Your' : 'Its';
  const against = you ? 'you' : 'it';
  const rb = analyzePosition(base);
  const ra = analyzePosition(after);
  const entry = after.history[after.history.length - 1];
  const lines: PreviewLine[] = [];
  const add = (tone: PreviewLine['tone'], text: string) => lines.push({ tone, text });

  if (after.winner) {
    add('good', after.winReason === 'throne' ? `This move wins the game: ${your} King reaches the Throne.` : 'This move wins the game: it captures the enemy King.');
    return { move, mover: me, after, lines, exposesKing: false, winsNow: true };
  }
  if (entry.captured.length) add('good', `Captures ${entry.captured.join(', ')}.`);
  if (entry.special) add(entry.special.includes('Lion') ? 'good' : 'info', `${entry.special}.`);

  // King charges and cooldown
  if (piece.type === 'King') add('info', `Spends all ${entry.chargesBefore} charge${entry.chargesBefore === 1 ? '' : 's'}; the King cannot move again next turn.`);
  else if (after.charges[me] > base.charges[me]) add('info', `${Your} King gains a charge (now ${after.charges[me]}).`);
  else if (!base.kingMoved[me]) add('info', `${Your} King stays at 1 charge until it makes its first move.`);

  // threats against the mover
  const beforeAgainst = new Set(rb.attacks[op].map(key));
  const afterAgainst = new Set(ra.attacks[op].map(key));
  const kingBefore = rb.attacks[op].some((a) => a.kingAttack);
  const kingAfter = ra.attacks[op].some((a) => a.kingAttack);
  const created = ra.attacks[op].filter((a) => !beforeAgainst.has(key(a)));
  const removed = rb.attacks[op].filter((a) => !afterAgainst.has(key(a)));
  const exposesKing = created.some((a) => a.kingAttack);
  if (exposesKing) add('warn', `Exposes ${your} King: ${created.find((a) => a.kingAttack)!.text}.`);
  else if (kingAfter) add('warn', `${Your} King is still under attack after this move.`);
  else if (kingBefore) add('good', `Removes the attack on ${your} King.`);
  for (const t of limited(created.filter((a) => !a.kingAttack).map((a) => a.text), 4)) add('warn', `New threat against ${against}: ${t}.`);
  for (const t of limited(removed.filter((a) => !a.kingAttack).map((a) => a.text), 3)) add('good', `Removes a threat: ${t}.`);

  // new chances for the mover
  const beforeMine = new Set(rb.attacks[me].map(key));
  const mine = ra.attacks[me].filter((a) => !beforeMine.has(key(a)));
  for (const a of mine.filter((x) => x.kingAttack)) add('good', `Threatens the enemy King: ${a.text}.`);
  for (const t of limited(mine.filter((a) => !a.kingAttack).map((a) => a.text), 4)) add('good', `Creates an attacking chance: ${t}.`);

  // Elephant protection
  const pk = (p: { piece: { id: number }; elephant: { id: number } }) => `${p.piece.id}-${p.elephant.id}`;
  const protBefore = new Set(rb.protections.map(pk));
  const protAfter = new Set(ra.protections.map(pk));
  for (const p of ra.protections.filter((x) => x.piece.side === me && !protBefore.has(pk(x))))
    add('good', `${p.piece.type} on ${p.piece.square} becomes protected by the Elephant on ${p.elephant.square}.`);
  for (const p of rb.protections.filter((x) => x.piece.side === me && !protAfter.has(pk(x))))
    add('warn', `${p.piece.type} on ${p.piece.square} loses the protection of the Elephant on ${p.elephant.square}.`);

  // King routes
  const blockedBefore = new Set((rb.routes[op]?.blockers ?? []).map((b) => b.square));
  for (const b of (ra.routes[op]?.blockers ?? []).filter((x) => x.enemy && !blockedBefore.has(x.square)))
    add('good', `Blocks the ${SN[op]} King's road at ${b.square}.`);
  if (ra.routes[me]?.reachableNow && !rb.routes[me]?.reachableNow) add('good', `${Your} King could reach the Throne on ${you ? 'its' : 'the'} next move.`);

  const order = { warn: 0, good: 1, info: 2 } as const;
  lines.sort((x, y) => order[x.tone] - order[y.tone]);
  if (!lines.length) add('info', 'No immediate effect on threats, protection or King routes.');
  return { move, mover: me, after, lines, exposesKing, winsNow: false };
}
