import { useEffect, useRef, useSyncExternalStore } from 'react';
import type { GameState } from '../engine/types';
import { audio, type SoundSettings } from './audioManager';
import { soundForEntry } from './events';

let victoryCount = 0;

/** React view of the sound settings; updates the moment a slider moves. */
export function useSoundSettings(): SoundSettings {
  return useSyncExternalStore((f) => audio.subscribe(f), () => audio.getSettings(), () => audio.getSettings());
}

/**
 * Plays the sound for each move the engine has accepted. It watches the number of moves played: only a growth in
 * that number makes a sound, so loading a saved game, undoing, restarting or re-rendering never makes noise, and a
 * move that arrives from the network or the computer is heard exactly once.
 */
export function useMoveSounds(state: GameState | null): void {
  const prev = useRef<number | null>(null);
  useEffect(() => {
    if (!state) { prev.current = null; return; }
    const len = state.history.length;
    if (prev.current !== null && len > prev.current) audio.play(soundForEntry(state.history[len - 1]));
    prev.current = len;
  }, [state]);
}

/** Announces "Khyber sta shwal" once when a game that was running becomes won. A game that is already over when the screen opens stays silent. */
export function useVictorySound(over: boolean, state: GameState | null): void {
  const prev = useRef<boolean | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    if (prev.current === false && over) {
      const last = state?.history[state.history.length - 1];
      const special = last ? soundForEntry(last) === 'lion' || soundForEntry(last) === 'wolf' : false;
      const token = `victory-${++victoryCount}`;
      timer.current = setTimeout(() => { audio.announceVictory(token); }, special ? 2000 : 750);
    }
    prev.current = over;
  }, [over, state]);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
}

/** A soft tick when a different piece gets selected. */
export function useSelectionSound(selected: number | null): void {
  const prev = useRef<number | null>(null);
  useEffect(() => {
    if (selected !== null && selected !== prev.current) audio.play('ui');
    prev.current = selected;
  }, [selected]);
}

/** Starts audio on the first tap or key press, and gives every button, menu choice and switch its soft tick. */
export function installInterfaceSounds(): () => void {
  const unlock = () => audio.unlock();
  const interactive = (el: EventTarget | null): Element | null =>
    el instanceof Element ? el.closest('button, summary, [role="button"]') : null;
  const onClick = (e: Event) => {
    const t = interactive(e.target);
    if (!t || (t as HTMLButtonElement).disabled || t.closest('.board, [data-nosound]')) return;
    audio.play('ui');
  };
  const onChange = (e: Event) => {
    const t = e.target;
    if (t instanceof HTMLSelectElement || (t instanceof HTMLInputElement && (t.type === 'checkbox' || t.type === 'radio'))) {
      if (!t.closest('[data-nosound]')) audio.play('ui');
    }
  };
  document.addEventListener('pointerdown', unlock, true);
  document.addEventListener('touchend', unlock, true);
  document.addEventListener('keydown', unlock, true);
  document.addEventListener('click', onClick, true);
  document.addEventListener('change', onChange, true);
  return () => {
    document.removeEventListener('pointerdown', unlock, true);
    document.removeEventListener('touchend', unlock, true);
    document.removeEventListener('keydown', unlock, true);
    document.removeEventListener('click', onClick, true);
    document.removeEventListener('change', onChange, true);
  };
}
