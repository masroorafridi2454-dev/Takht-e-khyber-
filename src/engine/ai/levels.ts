import type { EvalMask } from '../analysis';

/**
 * Computer opponent strength. Every level plays by exactly the same rules as a human and sees only
 * the position on the board. Levels differ in how deep the shared search looks, how long it may think,
 * which strategic factors it judges positions by, and how often it deliberately picks a weaker option.
 */
export interface AiLevel {
  id: number;
  name: string;
  description: string;
  depth: number;
  timeMs: number;
  quiescence: boolean;
  /** chance (0 to 1) of choosing one of the lower-ranked options instead of the best found */
  slip: number;
  /** how many ranked options to consider (1 when it never slips: faster search) */
  lines: number;
  /** strategic factors this level judges positions by */
  terms: EvalMask;
}

const ALL: EvalMask = { material: true, structure: true, protection: true, route: true, charges: true };

export const LEVELS: Record<number, AiLevel> = {
  1: {
    id: 1, name: 'Beginner', description: 'Looks one move ahead and counts only material. Sees a free capture but often misses plans. Replies at once.',
    depth: 1, timeMs: 400, quiescence: false, slip: 0.45, lines: 5, terms: { material: true },
  },
  2: {
    id: 2, name: 'Easy', description: 'Looks two moves ahead, so it avoids simple blunders and protects its King, but still makes tactical mistakes. Replies quickly.',
    depth: 2, timeMs: 1000, quiescence: true, slip: 0.25, lines: 4, terms: { material: true, protection: true, structure: true },
  },
  3: {
    id: 3, name: 'Intermediate', description: 'Looks three moves ahead and weighs Elephant protection, Pawn formations and the King\'s route. Thinks for a few seconds.',
    depth: 3, timeMs: 4000, quiescence: true, slip: 0.08, lines: 3, terms: { material: true, protection: true, structure: true, route: true },
  },
  4: {
    id: 4, name: 'Hard', description: 'Searches four moves ahead, plans King routes and uses King charges. Can think for up to about 10 seconds.',
    depth: 4, timeMs: 10000, quiescence: true, slip: 0, lines: 1, terms: ALL,
  },
  5: {
    id: 5, name: 'Expert', description: 'Searches as deep as its time allows (about 20 seconds), judging every factor. Plays the best move it finds, with no deliberate mistakes.',
    depth: 7, timeMs: 20000, quiescence: true, slip: 0, lines: 1, terms: ALL,
  },
};

export const AVAILABLE_LEVELS: AiLevel[] = Object.values(LEVELS);
