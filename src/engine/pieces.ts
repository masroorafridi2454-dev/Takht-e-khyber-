import type { PieceType } from './types';

export const PIECE_TYPES: PieceType[] = [
  'King', 'Dog', 'Elephant', 'Bear', 'Cheetah', 'Lion', 'Deer', 'Rabbit', 'Horse', 'Pawn',
];

export const ARMY: Record<PieceType, number> = {
  King: 1, Dog: 2, Elephant: 2, Bear: 1, Cheetah: 2, Lion: 1, Deer: 1, Rabbit: 1, Horse: 1, Pawn: 10,
};

export const SYMBOL: Record<PieceType, string> = {
  King: '👑', Dog: '🐕', Elephant: '🐘', Bear: '🐻', Cheetah: '🐆',
  Lion: '🦁', Deer: '🦌', Rabbit: '🐇', Horse: '🐴', Pawn: '♟',
};
