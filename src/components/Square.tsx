import type { ReactNode } from 'react';
import type { MoveKind } from '../engine/types';
import type { Territory } from '../engine/coordinates';

interface Props {
  label: string;
  territory: Territory;
  selected: boolean;
  mark: MoveKind | null;
  lion: boolean;
  flash: boolean;
  blockedReason?: string;
  onTap: () => void;
  onDropData?: (data: string) => void;
  children?: ReactNode;
}

const MARK: Record<MoveKind, string> = { move: 'mv', capture: 'cap', smash: 'cap', teleport: 'tp', stack: 'stkm', spray: 'sp' };

export default function Square({ label, territory, selected, mark, lion, flash, blockedReason, onTap, onDropData, children }: Props) {
  const cls = ['sq', territory, selected ? 'sel' : '', mark ? MARK[mark] : '', lion ? 'lionm' : '', flash ? 'flash' : '', blockedReason ? 'blk' : ''].filter(Boolean).join(' ');
  return (
    <button
      className={cls}
      onClick={onTap}
      aria-label={label}
      title={blockedReason ? `Blocked: ${blockedReason}` : undefined}
      onDragOver={onDropData ? (e) => e.preventDefault() : undefined}
      onDrop={onDropData ? (e) => { e.preventDefault(); onDropData(e.dataTransfer.getData('text/plain')); } : undefined}
    >
      {children}
    </button>
  );
}
