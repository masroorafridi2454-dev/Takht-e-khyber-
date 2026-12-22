// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render } from '@testing-library/react';
import { AudioManager, DEFAULT_SETTINGS, GROUP_OF } from './audioManager';
import { RECIPES } from './synth';
import { memoryVoiceStore } from './voiceStore';
import { invalidTap, soundForEntry } from './events';
import { audio } from './audioManager';
import { installInterfaceSounds, useMoveSounds, useSelectionSound, useVictorySound } from './useSounds';
import { applyMove, createGame } from '../engine/gameState';
import { find, game } from '../engine/__tests__/helpers';
import type { GameState } from '../engine/types';

/* A pretend audio device that records what is asked of it. */
class Param {
  value = 0; targets: number[] = []; exp: number[] = [];
  setValueAtTime(v: number) { this.value = v; }
  exponentialRampToValueAtTime(v: number) { this.targets.push(v); this.exp.push(v); }
  linearRampToValueAtTime(v: number) { this.targets.push(v); }
}
class Node {
  gain = new Param(); frequency = new Param(); detune = new Param(); Q = new Param();
  type = ''; buffer: unknown = null; loop = false; curve: unknown = null; started: number[] = []; stopped = 0; onended: (() => void) | null = null;
  connect(n: Node) { return n; }
  start(t: number) { this.started.push(t); }
  stop() { this.stopped++; }
}
class FakeCtx {
  state = 'suspended'; currentTime = 1; sampleRate = 8000; destination = new Node(); nodes: Node[] = []; resumed = 0;
  make() { const n = new Node(); this.nodes.push(n); return n; }
  createGain() { return this.make(); }
  createOscillator() { return this.make(); }
  createBufferSource() { return this.make(); }
  createBiquadFilter() { return this.make(); }
  createWaveShaper() { return this.make(); }
  createBuffer(_c: number, len: number) { return { getChannelData: () => new Float32Array(len), duration: len / 8000 }; }
  async resume() { this.resumed++; this.state = 'running'; }
  decodeAudioData(data: ArrayBuffer, ok?: (b: unknown) => void, bad?: (e: unknown) => void) {
    const view = new Uint8Array(data);
    if (view[0] === 0xff) { bad?.(new Error('bad')); return Promise.reject(new Error('bad')); }
    const buf = { duration: data.byteLength / 1000, tag: data.byteLength };
    ok?.(buf);
    return Promise.resolve(buf);
  }
  sources(buf?: unknown) { return this.nodes.filter((n) => n.started.length && (buf === undefined || n.buffer === buf)); }
}

let clock = 1000;
let ctx: FakeCtx;
const memStore = () => { const d: Record<string, string> = {}; return { getItem: (k: string) => d[k] ?? null, setItem: (k: string, v: string) => { d[k] = v; }, d }; };
const make = (opts: { store?: ReturnType<typeof memStore>; factory?: () => AudioContext | null; voices?: ReturnType<typeof memoryVoiceStore> } = {}) =>
  new AudioManager(opts.factory ?? (() => (ctx = new FakeCtx()) as unknown as AudioContext), opts.store ?? memStore(), opts.voices ?? memoryVoiceStore(), () => clock, 'http://localhost/');
const bytes = (n: number, first = 1) => { const b = new Uint8Array(n); b[0] = first; return b.buffer; };
const file = (name: string, size: number, first = 1) => ({ name, size, arrayBuffer: async () => bytes(size, first) });

beforeEach(() => { clock = 1000; vi.stubGlobal('fetch', async () => ({ ok: false })); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.useRealTimers(); vi.restoreAllMocks(); });

describe('audio manager basics', () => {
  it('makes no sound until unlocked, then starts the audio device once and resumes it', () => {
    const m = make();
    expect(m.play('move')).toBe(false);
    m.unlock(); m.unlock(); m.unlock();
    expect(m.available).toBe(true);
    expect(ctx.resumed).toBe(1);
    expect(m.play('move')).toBe(true);
    expect(ctx.sources().length).toBeGreaterThan(0);
  });
  it('plays every built-in sound, each in its own volume group', () => {
    const m = make();
    m.unlock();
    for (const name of Object.keys(RECIPES) as (keyof typeof RECIPES)[]) { clock += 100; expect(m.play(name), name).toBe(true); }
    expect(GROUP_OF).toMatchObject({ move: 'sfx', capture: 'sfx', ui: 'ui', error: 'ui', lion: 'special', wolf: 'special', victory: 'victory' });
  });
  it('mute silences everything at once and nothing is scheduled; unmute brings it back', () => {
    const m = make();
    m.unlock();
    m.setSettings({ muted: true });
    const before = ctx.nodes.length;
    for (const n of Object.keys(RECIPES) as (keyof typeof RECIPES)[]) expect(m.play(n)).toBe(false);
    expect(m.announceVictory('x')).toBe(false);
    expect(ctx.nodes.length).toBe(before);
    m.setSettings({ muted: false });
    clock += 100;
    expect(m.play('capture')).toBe(true);
  });
  it('volume changes take effect immediately and are remembered between visits', () => {
    const store = memStore();
    const m = make({ store });
    m.unlock();
    const gains = () => ctx.nodes.filter((n) => n.gain.value !== 0).map((n) => n.gain.value);
    m.setSettings({ master: 0.5, sfx: 0.4, ui: 0.2, special: 0.7, victory: 0.9 });
    expect(gains()).toEqual(expect.arrayContaining([0.5, 0.4, 0.2, 0.7, 0.9]));
    m.setSettings({ master: 2, sfx: -3 }); // out-of-range values are clamped
    expect(m.getSettings()).toMatchObject({ master: 1, sfx: 0 });
    m.setSettings({ master: 0.25, muted: true });
    const again = make({ store });
    expect(again.getSettings()).toMatchObject({ master: 0.25, muted: true });
    const junk = memStore(); junk.d['takht-sound-v1'] = '{nope';
    expect(make({ store: junk }).getSettings()).toEqual(DEFAULT_SETTINGS);
  });
  it('ignores an identical sound asked for twice within a few milliseconds', () => {
    const m = make(); m.unlock();
    expect(m.play('move')).toBe(true);
    expect(m.play('move')).toBe(false);
    expect(m.play('capture')).toBe(true); // a different sound is fine
    clock += 50;
    expect(m.play('move')).toBe(true);
  });
  it('a new roar or howl stops the previous one, so they never pile up', () => {
    const m = make(); m.unlock();
    m.play('lion');
    const first = ctx.nodes.filter((n) => n.started.length);
    clock += 100;
    m.play('wolf');
    expect(first.every((n) => n.stopped >= 1)).toBe(true);
  });
  it('the Lion roar and wolf howl are long, and ordinary sounds are short', () => {
    const c = new FakeCtx() as unknown as AudioContext;
    const len = (n: keyof typeof RECIPES) => RECIPES[n](c, (c as unknown as FakeCtx).destination as unknown as AudioNode, 0, () => {});
    expect(len('move')).toBeLessThan(0.2);
    expect(len('capture')).toBeLessThan(0.4);
    expect(len('ui')).toBeLessThan(0.15);
    expect(len('error')).toBeLessThan(0.4);
    expect(len('lion')).toBeGreaterThan(1.5);
    expect(len('wolf')).toBeGreaterThan(2);
    expect(len('victory')).toBeGreaterThan(1.5);
  });
  it('no built-in sound loudness envelope goes above full scale', () => {
    const c = new FakeCtx();
    for (const n of Object.keys(RECIPES) as (keyof typeof RECIPES)[]) RECIPES[n](c as unknown as AudioContext, c.destination as unknown as AudioNode, 0, () => {});
    // loudness envelopes use exponential ramps (the wolf's vibrato depth is a pitch setting in Hz, not a volume)
    for (const node of c.nodes) for (const v of node.gain.exp) expect(v).toBeLessThanOrEqual(1);
  });
});

describe('victory announcement and the player\'s own recording', () => {
  it('plays once per victory however many times it is asked', () => {
    const m = make(); m.unlock();
    expect(m.announceVictory('game-1')).toBe(true);
    clock += 1000;
    expect(m.announceVictory('game-1')).toBe(false);
    expect(m.announceVictory('game-1')).toBe(false);
    expect(m.announceVictory('game-2')).toBe(true);
  });
  it('uses a temporary fanfare until a recording is supplied, then plays the recording once after the fanfare', async () => {
    const m = make(); m.unlock();
    expect(m.getVoiceInfo().source).toBe('temporary');
    m.announceVictory('a');
    const noVoice = ctx.sources().filter((n) => n.buffer !== null && n.buffer !== undefined && (n.buffer as { tag?: number }).tag).length;
    expect(noVoice).toBe(0);
    const info = await m.setVoice(file('khyber.mp3', 4000));
    expect(info).toMatchObject({ source: 'uploaded', name: 'khyber.mp3', persisted: true });
    clock += 1000;
    m.announceVictory('b');
    const voices = ctx.nodes.filter((n) => (n.buffer as { tag?: number } | null)?.tag === 4000 && n.started.length);
    expect(voices).toHaveLength(1);
    expect(voices[0].started[0]).toBeGreaterThan(ctx.currentTime); // after the fanfare begins
    clock += 1000;
    m.announceVictory('b');
    expect(ctx.nodes.filter((n) => (n.buffer as { tag?: number } | null)?.tag === 4000 && n.started.length)).toHaveLength(1);
  });
  it('the preview plays it again on demand, replacing any earlier copy instead of overlapping', async () => {
    const m = make(); m.unlock();
    await m.setVoice(file('v.wav', 3000));
    m.playVictory();
    const first = ctx.nodes.filter((n) => (n.buffer as { tag?: number } | null)?.tag === 3000 && n.started.length);
    m.playVictory();
    expect(first.every((n) => n.stopped >= 1)).toBe(true);
  });
  it('replaces the recording later, keeps it between visits, and can go back to the temporary sound', async () => {
    const voices = memoryVoiceStore();
    const a = make({ voices }); a.unlock();
    await a.setVoice(file('one.mp3', 2000));
    await a.setVoice(file('two.wav', 2500));
    expect(a.getVoiceInfo().name).toBe('two.wav');
    const b = make({ voices }); b.unlock();
    await new Promise((r) => setTimeout(r, 20));
    expect(b.getVoiceInfo()).toMatchObject({ source: 'uploaded', name: 'two.wav' });
    await b.clearVoice();
    expect(b.getVoiceInfo().source).toBe('temporary');
    expect(await voices.get()).toBeNull();
  });
  it('says so when the browser cannot keep the recording after the page closes', async () => {
    const volatile = { ...memoryVoiceStore(), put: async () => false };
    const m = make({ voices: volatile }); m.unlock();
    expect((await m.setVoice(file('v.mp3', 2000))).persisted).toBe(false);
    expect(m.getVoiceInfo().source).toBe('uploaded'); // it still works for this visit
  });
  it('refuses files that are not audio, too big, too long or unreadable, with a clear message', async () => {
    const m = make(); m.unlock();
    await expect(m.setVoice(file('notes.txt', 100))).rejects.toThrow(/MP3 or WAV/);
    await expect(m.setVoice(file('big.mp3', 7 * 1024 * 1024))).rejects.toThrow(/too large/);
    await expect(m.setVoice(file('long.mp3', 20000))).rejects.toThrow(/longer than 15 seconds/);
    await expect(m.setVoice(file('broken.mp3', 500, 0xff))).rejects.toThrow(/could not be read/);
    expect(m.getVoiceInfo().source).toBe('temporary');
  });
  it('a recording placed in the project (sounds/manifest.json) is picked up, and unsafe file names are ignored', async () => {
    const asked: string[] = [];
    vi.stubGlobal('fetch', async (url: string) => {
      asked.push(url);
      if (url.endsWith('manifest.json')) return { ok: true, json: async () => ({ move: 'my-move.mp3', victoryVoice: 'khyber-sta-shwal.mp3', evil: '../secret.mp3' }) };
      return { ok: true, arrayBuffer: async () => bytes(1234) };
    });
    const m = make(); m.unlock();
    await new Promise((r) => setTimeout(r, 30));
    expect(asked.some((u) => u.includes('secret'))).toBe(false);
    expect(m.getVoiceInfo()).toEqual({ source: 'asset', name: 'khyber-sta-shwal.mp3' });
    m.play('move');
    expect(ctx.nodes.some((n) => (n.buffer as { tag?: number } | null)?.tag === 1234 && n.started.length)).toBe(true);
  });
  it('keeps working when audio is missing or fails', async () => {
    const none = make({ factory: () => null });
    none.unlock();
    expect(none.available).toBe(false);
    expect(none.play('move')).toBe(false);
    expect(none.announceVictory('x')).toBe(false);
    await expect(none.setVoice(file('a.mp3', 100))).rejects.toThrow(/cannot play audio/);
    const boom = make({ factory: () => { throw new Error('no audio'); } });
    expect(() => boom.unlock()).not.toThrow();
    expect(boom.play('ui')).toBe(false);
    const m = make(); m.unlock();
    vi.spyOn(ctx, 'createBufferSource').mockImplementation(() => { throw new Error('device lost'); });
    vi.spyOn(ctx, 'createOscillator').mockImplementation(() => { throw new Error('device lost'); });
    expect(m.play('move')).toBe(false);
  });
});

describe('which sound a move makes (read from the engine\'s own record of the move)', () => {
  const entry = (s: GameState) => s.history[s.history.length - 1];
  it('ordinary moves of every kind use the move sound', () => {
    const s = createGame();
    expect(soundForEntry(entry(applyMove(s, find(s, 'B6', 'C6')!)))).toBe('move'); // Pawn
    expect(soundForEntry(entry(applyMove(s, find(s, 'A5', 'C4')!)))).toBe('move'); // Cheetah
    const lion = game([['W', 'Lion', 'C6']]);
    expect(soundForEntry(entry(applyMove(lion, find(lion, 'C6', 'E7')!)))).toBe('move'); // Lion, second ring
    expect(soundForEntry(entry(applyMove(lion, find(lion, 'C6', 'C9')!)))).toBe('move'); // Lion, along a line
    const dog = game([['W', 'Dog', 'C6']]);
    expect(soundForEntry(entry(applyMove(dog, find(dog, 'C6', 'D6')!)))).toBe('move'); // ordinary Dog step
    const horse = game([['W', 'Horse', 'K6']]);
    expect(soundForEntry(entry(applyMove(horse, find(horse, 'K6', 'A6', 'teleport')!)))).toBe('move'); // teleport
    const stack = game([['W', 'Pawn', 'C6'], ['W', 'Pawn', 'D6', 2]]);
    expect(soundForEntry(entry(applyMove(stack, find(stack, 'C6', 'D6')!)))).toBe('move'); // stacking into a Lion
  });
  it('ordinary captures use the capture sound, including by the Lion and the Dog and the King\'s Smash', () => {
    const r = game([['W', 'Rabbit', 'D5'], ['B', 'Pawn', 'D9']]);
    expect(soundForEntry(entry(applyMove(r, find(r, 'D5', 'D9')!)))).toBe('capture');
    const l = game([['W', 'Lion', 'C6'], ['B', 'Rabbit', 'C9']]);
    expect(soundForEntry(entry(applyMove(l, find(l, 'C6', 'C9')!)))).toBe('capture');
    const d = game([['W', 'Dog', 'C6'], ['B', 'Pawn', 'D6']]);
    expect(soundForEntry(entry(applyMove(d, find(d, 'C6', 'D6')!)))).toBe('capture'); // plain Dog capture, no howl
    const k = game([['B', 'Pawn', 'B1']], { charges: { W: 3 } });
    expect(soundForEntry(entry(applyMove(k, find(k, 'A1', 'B1')!)))).toBe('capture');
  });
  it('the Lion\'s special formation attack roars and the Dog\'s special spray howls, once, however many Pawns fall', () => {
    const lion = game([['W', 'Lion', 'C6'], ['B', 'Pawn', 'D6'], ['B', 'Pawn', 'E7']]);
    const afterLion = applyMove(lion, lion.pieces.length ? find(lion, 'C6', 'E7', 'spray')! : { pieceId: 0, row: 0, col: 0, kind: 'move' });
    expect(soundForEntry(entry(afterLion))).toBe('lion');
    const dog = game([['W', 'Dog', 'C6'], ['B', 'Pawn', 'D6'], ['B', 'Pawn', 'E7'], ['B', 'Pawn', 'F8'], ['B', 'Pawn', 'G9']]);
    const afterDog = applyMove(dog, find(dog, 'C6', 'G9', 'spray')!);
    expect(afterDog.history).toHaveLength(1); // one move, so one sound
    expect(entry(afterDog).captured).toHaveLength(4);
    expect(soundForEntry(entry(afterDog))).toBe('wolf');
  });
  it('invalid-tap rule', () => {
    expect(invalidTap({ isMove: true, selected: true, piece: null, side: 'W' })).toBe(false);
    expect(invalidTap({ isMove: false, selected: true, piece: null, side: 'W' })).toBe(true); // tapped a non-destination
    expect(invalidTap({ isMove: false, selected: false, piece: null, side: 'W' })).toBe(false); // empty square, nothing selected
    expect(invalidTap({ isMove: false, selected: false, piece: 'W', side: 'W' })).toBe(false); // selecting your own piece
    expect(invalidTap({ isMove: false, selected: false, piece: 'B', side: 'W' })).toBe(true); // the other side's piece
    expect(invalidTap({ isMove: false, selected: false, piece: 'W', side: null })).toBe(true); // not your turn
    expect(invalidTap({ isMove: false, selected: false, piece: 'W', side: null, over: true })).toBe(false);
  });
});

function Harness({ state, over, selected }: { state: GameState; over: boolean; selected: number | null }) {
  useMoveSounds(state);
  useVictorySound(over, state);
  useSelectionSound(selected);
  return null;
}

describe('hooks trigger each sound exactly once', () => {
  it('a sound for each new move only: not on load, re-render, undo or restart', () => {
    const play = vi.spyOn(audio, 'play').mockReturnValue(true);
    const s0 = createGame();
    const s1 = applyMove(s0, find(s0, 'B6', 'C6')!);
    const s2 = applyMove(s1, find(s1, 'J6', 'I6')!);
    const { rerender } = render(<Harness state={s1} over={false} selected={null} />);
    expect(play).not.toHaveBeenCalled(); // a loaded game is silent
    rerender(<Harness state={s1} over={false} selected={null} />);
    rerender(<Harness state={{ ...s1 }} over={false} selected={null} />);
    expect(play).not.toHaveBeenCalled(); // re-rendering is silent
    rerender(<Harness state={s2} over={false} selected={null} />);
    expect(play).toHaveBeenCalledTimes(1);
    expect(play).toHaveBeenLastCalledWith('move');
    rerender(<Harness state={s1} over={false} selected={null} />); // undo
    rerender(<Harness state={s0} over={false} selected={null} />); // restart
    expect(play).toHaveBeenCalledTimes(1);
    rerender(<Harness state={s1} over={false} selected={null} />); // first move of the new game
    expect(play).toHaveBeenCalledTimes(2);
  });
  it('two moves arriving at once (a slow connection) make one sound for the latest move', () => {
    const play = vi.spyOn(audio, 'play').mockReturnValue(true);
    const s0 = createGame();
    const s1 = applyMove(s0, find(s0, 'B6', 'C6')!);
    const s2 = applyMove(s1, find(s1, 'J6', 'I6')!);
    const { rerender } = render(<Harness state={s0} over={false} selected={null} />);
    rerender(<Harness state={s2} over={false} selected={null} />);
    expect(play).toHaveBeenCalledTimes(1);
  });
  it('the victory announcement is made once, after a short pause, and never for a game that is already over', () => {
    vi.useFakeTimers();
    const announce = vi.spyOn(audio, 'announceVictory').mockReturnValue(true);
    const s = createGame();
    const { unmount } = render(<Harness state={s} over={true} selected={null} />);
    vi.advanceTimersByTime(5000);
    expect(announce).not.toHaveBeenCalled(); // opened on a finished game: silent
    unmount();
    const r = render(<Harness state={s} over={false} selected={null} />);
    r.rerender(<Harness state={s} over={true} selected={null} />);
    r.rerender(<Harness state={s} over={true} selected={null} />);
    r.rerender(<Harness state={{ ...s }} over={true} selected={null} />);
    expect(announce).not.toHaveBeenCalled(); // not before the pause
    vi.advanceTimersByTime(1000);
    expect(announce).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(10000);
    expect(announce).toHaveBeenCalledTimes(1);
  });
  it('leaving the screen cancels a pending announcement', () => {
    vi.useFakeTimers();
    const announce = vi.spyOn(audio, 'announceVictory').mockReturnValue(true);
    const s = createGame();
    const r = render(<Harness state={s} over={false} selected={null} />);
    r.rerender(<Harness state={s} over={true} selected={null} />);
    r.unmount();
    vi.advanceTimersByTime(5000);
    expect(announce).not.toHaveBeenCalled();
  });
  it('selecting a piece ticks once; clearing it does not', () => {
    const play = vi.spyOn(audio, 'play').mockReturnValue(true);
    const s = createGame();
    const { rerender } = render(<Harness state={s} over={false} selected={null} />);
    rerender(<Harness state={s} over={false} selected={5} />);
    rerender(<Harness state={s} over={false} selected={5} />);
    expect(play).toHaveBeenCalledTimes(1);
    expect(play).toHaveBeenLastCalledWith('ui');
    rerender(<Harness state={s} over={false} selected={null} />);
    expect(play).toHaveBeenCalledTimes(1);
  });
  it('interface sounds: buttons, menus and switches tick once; board squares, disabled and opt-out controls stay quiet', () => {
    const play = vi.spyOn(audio, 'play').mockReturnValue(true);
    const unlock = vi.spyOn(audio, 'unlock').mockImplementation(() => undefined);
    const off = installInterfaceSounds();
    document.body.innerHTML = '<button id="b">Go</button><button id="d" disabled>No</button><div class="board"><button id="sq">A1</button></div><button id="q" data-nosound>Quiet</button><label><input id="c" type="checkbox"> x</label><select id="s"><option>1</option><option>2</option></select><details><summary id="sum">More</summary></details>';
    const click = (id: string) => act(() => { (document.getElementById(id) as HTMLElement).click(); });
    click('b'); expect(play).toHaveBeenCalledTimes(1);
    click('d'); click('sq'); click('q'); expect(play).toHaveBeenCalledTimes(1);
    click('c'); expect(play).toHaveBeenCalledTimes(2); // a switch ticks once, not twice
    act(() => { const s = document.getElementById('s') as HTMLSelectElement; s.value = '2'; s.dispatchEvent(new Event('change', { bubbles: true })); });
    expect(play).toHaveBeenCalledTimes(3);
    click('sum'); expect(play).toHaveBeenCalledTimes(4);
    act(() => { document.dispatchEvent(new Event('pointerdown', { bubbles: true })); });
    expect(unlock).toHaveBeenCalled();
    off();
    click('b'); expect(play).toHaveBeenCalledTimes(4);
    document.body.innerHTML = '';
  });
});
