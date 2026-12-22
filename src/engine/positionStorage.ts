import type { PieceType, Side } from './types';
import { PIECE_TYPES } from './pieces';
import { validatePlacement, type Position } from './position';

export interface SavedPosition { name: string; savedAt: number; pieces: Position }
export type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

export const POSITIONS_KEY = 'theboard-positions-v1';
export const FREESTYLE_SAVE_KEY = 'theboard-save-freestyle-v1';
export const FREESTYLE_START_KEY = 'theboard-freestyle-start-v1';
export const FREESTYLE_DRAFT_KEY = 'theboard-freestyle-draft-v1';

const store = (): Store | null => {
  try { return localStorage; } catch { return null; }
};
const cleanName = (n: string) => n.replace(/[<>&"]/g, '').trim().slice(0, 40);

/** Returns a valid Position or null. Incomplete arrangements (no King yet) are allowed. */
export function parsePosition(x: unknown): Position | null {
  if (!Array.isArray(x)) return null;
  const out: Position = [];
  for (const p of x) {
    if (!p || typeof p !== 'object') return null;
    const q = p as Record<string, unknown>;
    if (!PIECE_TYPES.includes(q.type as PieceType) || (q.side !== 'W' && q.side !== 'B')) return null;
    if (!Number.isInteger(q.row) || !Number.isInteger(q.col)) return null;
    out.push({ type: q.type as PieceType, side: q.side as Side, row: q.row as number, col: q.col as number });
  }
  return validatePlacement(out).length ? null : out;
}

function read<T>(key: string, s: Store | null = store()): T | null {
  try { return JSON.parse(s?.getItem(key) ?? 'null') as T | null; } catch { return null; }
}
function write(key: string, v: unknown, s: Store | null = store()): void {
  try { s?.setItem(key, JSON.stringify(v)); } catch { /* storage unavailable */ }
}

export function listPositions(s?: Store): SavedPosition[] {
  const raw = read<unknown>(POSITIONS_KEY, s ?? store());
  if (!Array.isArray(raw)) return [];
  const out: SavedPosition[] = [];
  for (const r of raw) {
    const pieces = parsePosition(r?.pieces);
    if (pieces && typeof r.name === 'string' && cleanName(r.name)) out.push({ name: cleanName(r.name), savedAt: Number(r.savedAt) || 0, pieces });
  }
  return out;
}

/** Saves under a name (replacing a same-named arrangement). Returns the new list, or null for a bad name. */
export function savePosition(nameIn: string, pieces: Position, s?: Store): SavedPosition[] | null {
  const n = cleanName(nameIn);
  if (!n || parsePosition(pieces) === null) return null;
  const list = [...listPositions(s).filter((p) => p.name !== n), { name: n, savedAt: Date.now(), pieces }];
  write(POSITIONS_KEY, list, s ?? store());
  return list;
}

export function deletePosition(n: string, s?: Store): SavedPosition[] {
  const list = listPositions(s).filter((p) => p.name !== n);
  write(POSITIONS_KEY, list, s ?? store());
  return list;
}

export const loadDraft = (): Position | null => parsePosition(read<unknown>(FREESTYLE_DRAFT_KEY));
export const saveDraft = (p: Position): void => write(FREESTYLE_DRAFT_KEY, p);

export function loadStart(): { pieces: Position; first: Side } | null {
  const r = read<{ pieces?: unknown; first?: unknown }>(FREESTYLE_START_KEY);
  const pieces = parsePosition(r?.pieces);
  return pieces && (r?.first === 'W' || r?.first === 'B') ? { pieces, first: r.first } : null;
}
export const saveStart = (pieces: Position, first: Side): void => write(FREESTYLE_START_KEY, { pieces, first });
