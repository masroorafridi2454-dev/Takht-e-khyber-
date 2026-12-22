// Plays the computer levels against each other to check that higher levels are really stronger.
// Run: npx esbuild tools/tournament.ts --bundle --platform=node --format=esm --outfile=/tmp/tournament.mjs && node /tmp/tournament.mjs
import { appendFileSync, writeFileSync } from 'node:fs';
import { applyMove, createGame } from '../src/engine/gameState';
import { LEVELS, chooseMove, mulberry32, type AiLevel } from '../src/engine/ai';
import { VALUE } from '../src/engine/analysis';
import type { GameState, Side } from '../src/engine/types';

const OUT = process.env.OUT ?? '/tmp/tourney.txt';
const CAP_MS = Number(process.env.CAP_MS ?? 1500);
const MAX_PLIES = Number(process.env.MAX_PLIES ?? 40);
const out = (s: string) => { console.log(s); appendFileSync(OUT, s + '\n'); };

const material = (s: GameState, me: Side) => s.pieces.reduce((n, p) => n + (p.side === me ? 1 : -1) * VALUE[p.type] * (p.stack ?? 1), 0);

async function game(white: AiLevel, brown: AiLevel, seed: number) {
  let s = createGame();
  const rng = mulberry32(seed);
  for (let ply = 0; ply < MAX_PLIES && !s.winner; ply++) {
    const lv = s.turn === 'W' ? white : brown;
    const c = await chooseMove(s, { ...lv, timeMs: Math.min(lv.timeMs, CAP_MS) }, rng);
    if (!c) break;
    const n = applyMove(s, c.move);
    if (n === s) throw new Error('ILLEGAL MOVE BY COMPUTER');
    s = n;
  }
  if (s.winner) return { result: s.winner, how: s.winReason ?? 'win', plies: s.history.length };
  const m = material(s, 'W');
  return { result: m >= 150 ? 'W' : m <= -150 ? 'B' : 'draw', how: `material ${m >= 0 ? '+' : ''}${m / 100}`, plies: s.history.length };
}

const FROM = Number(process.env.FROM ?? 0);
if (FROM === 0) writeFileSync(OUT, `cap ${CAP_MS} ms per move, ${MAX_PLIES} plies per game, adjudicated by material (150+) if nobody wins\n`);
const pairs: [number, number][] = process.env.PAIRS
  ? process.env.PAIRS.split(',').map((x) => x.split('-').map(Number) as [number, number])
  : [[1, 2], [2, 3], [3, 4], [4, 5], [1, 5]];
for (const [a, b] of pairs.slice(FROM)) {
  let aPts = 0, bPts = 0;
  for (let g = 0; g < 2; g++) {
    const aWhite = g === 0;
    const r = await game(aWhite ? LEVELS[a] : LEVELS[b], aWhite ? LEVELS[b] : LEVELS[a], 100 * a + 10 * b + g);
    const aWon = r.result === (aWhite ? 'W' : 'B');
    const bWon = r.result === (aWhite ? 'B' : 'W');
    aPts += aWon ? 1 : bWon ? 0 : 0.5;
    bPts += bWon ? 1 : aWon ? 0 : 0.5;
    out(`L${a} (${aWhite ? 'White' : 'Brown'}) vs L${b} (${aWhite ? 'Brown' : 'White'}): ${aWon ? `L${a} wins` : bWon ? `L${b} wins` : 'draw'} [${r.how}, ${r.plies} plies]`);
  }
  out(`>> L${a} ${aPts} - ${bPts} L${b}`);
}
out('DONE');
