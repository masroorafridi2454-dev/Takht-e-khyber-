import type { GameState, Move, Piece } from '../types';
import { ORTHO, slide } from './helpers';

export const rabbitMoves = (s: GameState, p: Piece): Move[] => slide(s, p, ORTHO);
