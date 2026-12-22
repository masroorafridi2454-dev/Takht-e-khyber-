import type { PieceType } from '../types';

/**
 * Starting estimates of how much each piece is worth (a Pawn = 100). They are NOT proven: they are
 * meant to be tuned later by playing the engine against itself. Pieces are also judged by position,
 * so material is only one of several factors.
 */
export const VALUE: Record<PieceType, number> = {
  King: 0, // the King decides the game by the Throne or by capture, so it has no material value
  Pawn: 100, Dog: 160, Deer: 260, Cheetah: 320, Horse: 320, Bear: 340, Elephant: 380, Rabbit: 480, Lion: 800,
};

export const WEIGHTS = {
  stack: 40,          // two Pawns on one square are one step from a Lion
  protection: 0.1,    // share of a piece's value gained when an Elephant protects it
  routeStep: 14,      // per step the King has already covered towards the Throne
  routePast: -80,     // the King is past the Throne and can no longer win there
  enemyBlocker: -35,  // an enemy piece on the road towards the Throne
  ownBlocker: -20,    // a friendly piece on the road towards the Throne
  charge: 12,         // per King charge (up to chargeCap)
  chargeCap: 6,
  mobility: 2.5,      // per legal move (up to mobilityCap)
  mobilityCap: 70,
  lionMove: 2,        // extra per Lion move
  threat: 0.12,       // share of a threatened piece's value
  threatToMove: 1,    // threats count fully for the side to move
  threatWaiting: 0.5, // and half for the side that has to wait
  kingAttackedToMove: -300,
  kingAttackedWaiting: -2500, // the enemy can capture the King next move
  centre: 3,          // per central square a side can move to
} as const;
