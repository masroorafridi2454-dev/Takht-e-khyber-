import type { GameState, HistoryEntry, Side } from '../types';
import { applyMove } from '../gameState';
import { ROAD, parse } from '../coordinates';
import { analyzePosition } from './threats';
import { WIN, quietValue, type SearchProgress } from './search';
import { VALUE } from './weights';

/**
 * Combination discovery. There is no list of known strategies: the search finds lines, and a line is
 * reported when it is worth clearly more at full depth than it looks after only its first move
 * ("the payoff is hidden"), or when it forces a win. The tags only DESCRIBE what happens in the line.
 */
export interface Combination {
  line: SearchProgress['lines'][number];
  /** steps of the line, replayed by the real engine */
  steps: string[];
  tags: string[];
  /** value (centipawns, mover's view) at full depth and after only the first move */
  deep: number;
  shallow: number;
  gain: number;
  /** material change for the mover by the end of the line, and the worst temporary loss on the way */
  materialSwing: number;
  sacrifice: number;
  forcedWin: boolean;
  explanation: string;
}

const SN: Record<Side, string> = { W: 'White', B: 'Brown' };
const GAIN_MIN = 120;
const NOTABLE = ['Lion', 'Elephant', 'Rabbit', 'Bear', 'Horse'];

const matDiff = (s: GameState, me: Side) =>
  s.pieces.reduce((n, p) => n + (p.side === me ? 1 : -1) * VALUE[p.type] * (p.stack ?? 1), 0);
const pawns = (v: number) => `${v >= 0 ? '+' : '−'}${(Math.abs(v) / 100).toFixed(1)}`;
const stepText = (e: HistoryEntry) =>
  `${SN[e.side]} ${e.piece} ${e.from}→${e.to}${e.captured.length ? ` (captures ${e.captured.join(', ')})` : ''}${e.special ? ` (${e.special})` : ''}`;
const roadIdx = (sq: string) => { const [r, c] = parse(sq); return ROAD.findIndex(([a, b]) => a === r && b === c); };

export function discoverFromSearch(root: GameState, res: SearchProgress, max = 5): Combination[] {
  if (root.winner) return [];
  const me = root.turn;
  const before = analyzePosition(root);
  const start = matDiff(root, me);
  const out: Combination[] = [];

  for (const line of res.lines) {
    let s = root;
    const entries: HistoryEntry[] = [];
    const deltas: number[] = [];
    let ok = line.pv.length > 0;
    for (const m of line.pv) {
      const n = applyMove(s, m);
      if (n === s) { ok = false; break; }
      entries.push(n.history[n.history.length - 1]);
      deltas.push(matDiff(n, me) - start);
      s = n;
    }
    if (!ok) continue;

    const first = applyMove(root, line.move);
    const shallow = -quietValue(first);
    const deep = line.score;
    const gain = deep - shallow;
    const forcedWin = deep > WIN - 1000;
    const materialSwing = deltas[deltas.length - 1];
    const sacrifice = Math.max(0, -Math.min(...deltas));
    if (!forcedWin && gain < GAIN_MIN) continue;

    const after = analyzePosition(s);
    const tags = new Set<string>();
    const mine = entries.filter((e) => e.side === me);
    for (const e of entries) {
      if (e.special?.includes('Lion')) tags.add('Three Pawns become a Lion');
      if (e.special === 'Diagonal spray') tags.add('Diagonal spray');
      if (e.special === 'King Smash') tags.add('King Smash breaks a blocker');
      if (e.special === 'Horse teleport') tags.add(e.captured.length ? 'Horse teleports into an attack' : 'Horse teleport');
      if (e.piece === 'King' && e.side === me && Math.abs(roadIdx(e.to) - roadIdx(e.from)) >= 2) tags.add(`King dash of ${Math.abs(roadIdx(e.to) - roadIdx(e.from))} squares`);
    }
    for (const e of mine) for (const c of e.captured) if (NOTABLE.includes(c.replace(' stack', ''))) tags.add(`Captures a ${c.replace(' stack', '')}`);
    if (s.winner === me) tags.add(s.winReason === 'throne' ? 'King reaches the Throne' : 'Captures the enemy King');
    if (sacrifice >= 150 && materialSwing > -sacrifice) tags.add('Gives up material first');
    const had = new Set(before.protections.map((p) => `${p.piece.id}-${p.elephant.id}`));
    const gained = after.protections.filter((p) => p.piece.side === me && !had.has(`${p.piece.id}-${p.elephant.id}`));
    const hadAttacks = new Set(before.attacks[me].map((a) => `${a.attacker.id}:${a.to}`));
    if (gained.length && after.attacks[me].some((a) => !hadAttacks.has(`${a.attacker.id}:${a.to}`))) tags.add('Elephant protection supports the attack');
    const foe: Side = me === 'W' ? 'B' : 'W';
    const hadBlock = new Set((before.routes[foe]?.blockers ?? []).map((b) => b.square));
    for (const b of (after.routes[foe]?.blockers ?? []).filter((x) => x.enemy && !hadBlock.has(x.square))) tags.add(`${b.piece.split(' ')[1]} blocks the enemy King's road`);
    if (after.routes[me]?.reachableNow && !before.routes[me]?.reachableNow) tags.add('Opens a King route to the Throne');

    const plies = line.pv.length;
    const why = [...tags];
    out.push({
      line, steps: entries.map(stepText), tags: why, deep, shallow, gain, materialSwing, sacrifice, forcedWin,
      explanation:
        `${forcedWin ? `A forced win for ${SN[me]} within ${WIN - deep} ply. ` : ''}` +
        `Looking ${res.depth} plies ahead this line is worth ${pawns(deep)} to ${SN[me]}, but judging only the first move it looks like ${pawns(shallow)}. ` +
        `The payoff is hidden behind ${plies - 1} more move${plies - 1 === 1 ? '' : 's'}.` +
        (why.length ? ` What happens: ${why.join('; ').toLowerCase()}.` : '') +
        (sacrifice >= 150 ? ` It risks up to ${pawns(sacrifice).slice(1)} Pawns of material on the way.` : ''),
    });
  }
  return out.sort((a, b) => Number(b.forcedWin) - Number(a.forcedWin) || b.gain - a.gain).slice(0, max);
}
