import type { GameState, Side } from '../types';
import { applyMove } from '../gameState';
import { allMoves, describeLine, describeMove, evaluate, orderMoves, previewMove, runSearch, WIN } from '../analysis';
import type { AiLevel } from './levels';
import type { Choice } from './choose';

/**
 * "Why this move?" Everything here is read from the computer's real work: its own search result, the
 * position evaluation before and after the move, and previews of the alternatives. Nothing is invented.
 */
export interface Explanation {
  move: string;
  /** what the move does, from the move preview */
  reasons: string[];
  /** how the evaluation factors changed */
  factors: string[];
  /** other options and why they were ranked lower or avoided */
  considered: string[];
  /** the line the computer expected to follow */
  expected: string;
  search: string;
  /** honest caveats, e.g. a deliberate weaker move at a low level */
  notes: string[];
}

const SN: Record<Side, string> = { W: 'White', B: 'Brown' };
const pawns = (v: number) => `${v >= 0 ? '+' : '−'}${(Math.abs(v) / 100).toFixed(1)}`;
const shown = (score: number) => (Math.abs(score) > WIN - 1000 ? (score > 0 ? 'a forced win' : 'a forced loss') : pawns(score));

export async function explainMove(before: GameState, choice: Choice, level: AiLevel): Promise<Explanation> {
  const me = before.turn;
  const after = applyMove(before, choice.move);
  const notes: string[] = [];
  const move = describeMove(before, choice.move);

  // 1. what the move does (the real move preview, in the computer's voice)
  const prev = previewMove(before, choice.move, 'its');
  const reasons = (prev?.lines ?? []).filter((l) => !/charge/i.test(l.text) || l.tone !== 'info' || choice.move.kind === 'smash').slice(0, 5).map((l) => l.text);

  // 2. which evaluation factors moved in the computer's favour or against it
  const sign = me === 'W' ? 1 : -1;
  const e0 = evaluate(before);
  const e1 = evaluate(after);
  const factors = e1.terms
    .map((t, i) => ({ label: t.label, d: (t.score - e0.terms[i].score) * sign }))
    .filter((x) => Math.abs(x.d) >= 20)
    .sort((a, b) => Math.abs(b.d) - Math.abs(a.d))
    .slice(0, 3)
    .map((x) => `${x.label}: ${x.d > 0 ? 'improves' : 'worsens'} by ${(Math.abs(x.d) / 100).toFixed(1)} for ${SN[me]}`);

  // 3. alternatives: the search's own ranking, plus tempting moves that its preview shows to be flawed
  let ranked = choice.lines;
  if (ranked.length < 2 && !after.winner) {
    const quick = await runSearch(before, { maxDepth: Math.min(level.depth, 3), timeMs: 700, lines: 3, evalTerms: level.terms }, () => {});
    ranked = quick.lines;
    if (ranked.length > 1) notes.push('The alternatives below come from a quick extra look at the position.');
  }
  const considered: string[] = [];
  for (const l of ranked) {
    if (l.move.pieceId === choice.move.pieceId && l.move.row === choice.move.row && l.move.col === choice.move.col && l.move.kind === choice.move.kind) continue;
    const pv = previewMove(before, l.move, 'its');
    const flaw = pv?.lines.find((x) => x.tone === 'warn')?.text;
    considered.push(`${describeMove(before, l.move)} was ranked lower (${pawns(l.score - ranked[0].score)})${flaw ? `: ${flaw}` : '.'}`);
    if (considered.length >= 2) break;
  }
  const tempting = orderMoves(before, allMoves(before)).filter((m) => !(m.pieceId === choice.move.pieceId && m.row === choice.move.row && m.col === choice.move.col && m.kind === choice.move.kind)).slice(0, 4);
  for (const m of tempting) {
    if (considered.length >= 3) break;
    const pv = previewMove(before, m, 'its');
    const flaw = pv && (pv.exposesKing ? pv.lines.find((x) => x.tone === 'warn') : pv.lines.find((x) => x.tone === 'warn' && x.text.startsWith('New threat')));
    if (flaw && !considered.some((c) => c.startsWith(describeMove(before, m)))) considered.push(`${describeMove(before, m)} looked tempting but was avoided: ${flaw.text}`);
  }

  // 4. the expected continuation and the search facts
  const line = describeLine(before, choice.lines[0]?.pv ?? [choice.move]).slice(0, 4);
  const expected = line.length > 1 ? line.join(' → ') : '';
  const search = `Searched ${choice.nodes.toLocaleString()} positions to depth ${choice.depth}; it judged this move worth ${shown(choice.score)} to ${SN[me]}.`;

  if (choice.slipped) {
    const top = choice.lines[0];
    notes.push(`At the ${level.name} level the computer sometimes picks a lower-ranked move on purpose. Its best-ranked option was ${describeMove(before, top.move)} (${shown(top.score)}); it played this one instead.`);
  }
  if (level.id <= 2) notes.push(`The ${level.name} computer only judges ${Object.keys(level.terms).join(', ')}, so it can overlook other factors.`);
  return { move, reasons, factors, considered, expected, search, notes };
}
