import type { GameState, Move, Side } from '../types';
import { applyMove, createGame } from '../gameState';
import { buildGame, parsePositionLike, type Position } from '../position';
import { parseMove } from '../../online/protocol';

/**
 * A match against the computer is just a starting point plus the list of moves played. The position is
 * always rebuilt by replaying those moves through the real engine, so undo and saving cannot drift.
 */
export interface AiConfig {
  human: Side;
  level: number;
  setup: 'classic' | 'freestyle';
  /** custom start for Freestyle matches */
  start: { position: Position; first: Side } | null;
}

export interface AiGame { config: AiConfig; moves: Move[] }

export const startState = (c: AiConfig): GameState =>
  c.setup === 'freestyle' && c.start ? buildGame(c.start.position, c.start.first) : createGame();

/** Replays the moves; returns null if any move is not accepted by the engine. */
export function replay(game: AiGame): GameState | null {
  let s = startState(game.config);
  for (const m of game.moves) {
    const n = applyMove(s, m);
    if (n === s) return null;
    s = n;
  }
  return s;
}

/** Undo for casual games: takes back moves until it is the human's turn again (at most the computer's reply and the human's move). */
export function undoToHuman(game: AiGame): AiGame {
  const moves = [...game.moves];
  let s = replay({ ...game, moves });
  if (!s || !moves.length) return game;
  const human = game.config.human;
  // always take back at least one move, then keep going until the human is to move
  do {
    moves.pop();
    s = replay({ ...game, moves });
  } while (s && moves.length && s.turn !== human);
  return { ...game, moves };
}

export const AI_SAVE_KEY = 'theboard-ai-v1';

/** Reads a saved match from untrusted storage text; returns null unless every move replays legally. */
export function parseAiGame(raw: string | null): AiGame | null {
  try {
    const x = JSON.parse(raw ?? 'null');
    if (!x || typeof x !== 'object' || !x.config || !Array.isArray(x.moves) || x.moves.length > 2000) return null;
    const c = x.config;
    if ((c.human !== 'W' && c.human !== 'B') || !Number.isInteger(c.level) || (c.setup !== 'classic' && c.setup !== 'freestyle')) return null;
    let start: AiConfig['start'] = null;
    if (c.setup === 'freestyle') {
      const pos = parsePositionLike(c.start?.position);
      if (!pos || (c.start.first !== 'W' && c.start.first !== 'B')) return null;
      start = { position: pos, first: c.start.first };
    }
    const moves: Move[] = [];
    for (const m of x.moves) {
      const pm = parseMove(m);
      if (!pm) return null;
      moves.push(pm);
    }
    const game: AiGame = { config: { human: c.human, level: c.level, setup: c.setup, start }, moves };
    return replay(game) ? game : null;
  } catch {
    return null;
  }
}
