import type { Side } from './types';

export const SIZE = 11;
export const name = (r: number, c: number): string => String.fromCharCode(65 + r) + (c + 1);
export const parse = (s: string): [number, number] => [s.charCodeAt(0) - 65, parseInt(s.slice(1), 10) - 1];
export const inBoard = (r: number, c: number): boolean => r >= 0 && r < SIZE && c >= 0 && c < SIZE;
export const forward = (s: Side): number => (s === 'W' ? 1 : -1);
export const foe = (s: Side): Side => (s === 'W' ? 'B' : 'W');
export const THRONE: [number, number] = [5, 5];

/** Grey King Road squares (A1-F1, F1-F11, F11-K11) */
export const isRoad = (r: number, c: number): boolean => (c === 0 && r <= 5) || r === 5 || (c === 10 && r >= 5);

/** The predefined ordered road, from White's end (A1) to Brown's end (K11). */
export const ROAD: [number, number][] = [];
for (let r = 0; r <= 5; r++) ROAD.push([r, 0]);
for (let c = 1; c <= 10; c++) ROAD.push([5, c]);
for (let r = 6; r <= 10; r++) ROAD.push([r, 10]);

export type Territory = 'white' | 'brown' | 'road' | 'throne';
export const territory = (r: number, c: number): Territory =>
  r === THRONE[0] && c === THRONE[1] ? 'throne' : isRoad(r, c) ? 'road' : r < 5 ? 'white' : 'brown';
