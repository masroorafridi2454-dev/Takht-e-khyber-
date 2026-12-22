// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import App from './App';
import MatchView from './components/MatchView';
import { audio } from './audio/audioManager';
import { game } from './engine/__tests__/helpers';
import type { GameState } from './engine/types';

const names = (spy: ReturnType<typeof vi.spyOn>) => (spy.mock.calls as unknown[][]).map((c) => c[0] as string);
const only = (spy: ReturnType<typeof vi.spyOn>, ...n: string[]) => names(spy).filter((x) => n.includes(x));
const sq = (n: string) => screen.getByLabelText(n);
const tap = (n: string) => fireEvent.click(sq(n));
const btn = (t: string | RegExp) => screen.getByRole('button', { name: t });
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

let play: ReturnType<typeof vi.spyOn>;
let announce: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  localStorage.clear();
  play = vi.spyOn(audio, 'play').mockReturnValue(true);
  announce = vi.spyOn(audio, 'announceVictory').mockReturnValue(true);
  vi.spyOn(audio, 'unlock').mockImplementation(() => undefined);
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

let n = 0;
const match = (initial: GameState) =>
  render(<MatchView subtitle="t" storageKey={`snd-test-${++n}`} initial={() => initial} hints showBlocked={false} previewDefault={false} restartLabel="New game" onMenu={() => {}} />);

describe('sounds in a Classic match', () => {
  it('a legal move makes exactly one move sound; selecting ticks; invalid taps make the error sound and never a move sound', async () => {
    render(<App />);
    fireEvent.click(btn('Classic game'));
    tap('B6'); // select a Pawn
    expect(only(play, 'ui')).toHaveLength(2); // the menu tap and the piece selection
    tap('K6'); // an enemy piece far out of reach
    expect(only(play, 'error')).toHaveLength(1);
    tap('B6'); // an invalid tap clears the selection, so select again
    tap('F6'); // an empty square that is not a legal destination
    expect(only(play, 'error')).toHaveLength(2);
    tap('F6'); // nothing selected now: tapping an empty square is neutral, not an error
    expect(only(play, 'error')).toHaveLength(2);
    tap('B6');
    expect(only(play, 'move', 'capture')).toHaveLength(0); // nothing illegal was ever played
    tap('C6'); // a legal move
    await waitFor(() => expect(only(play, 'move')).toHaveLength(1));
    tap('J5'); // Brown's turn: try to move a Brown piece... it is selectable (Brown moves now)
    tap('B5'); // a White piece when it is Brown's turn
    expect(only(play, 'error').length).toBeGreaterThanOrEqual(3);
    expect(only(play, 'move')).toHaveLength(1);
  });
  it('an opponent\'s piece cannot be used out of turn (error sound)', () => {
    render(<App />);
    fireEvent.click(btn('Classic game'));
    const before = only(play, 'error').length;
    tap('J6'); // Brown's Pawn on White's turn
    expect(only(play, 'error')).toHaveLength(before + 1);
  });
});

describe('special ability sounds', () => {
  const kings = (s: GameState) => s;
  it('the Dog\'s special spray howls once for the whole action, and an ordinary Dog step does not', async () => {
    match(kings(game([['W', 'Dog', 'C6'], ['B', 'Pawn', 'D6'], ['B', 'Pawn', 'E7'], ['B', 'Pawn', 'F8'], ['B', 'Pawn', 'G9']])));
    tap('C6'); tap('G9');
    await waitFor(() => expect(only(play, 'wolf')).toHaveLength(1));
    expect(only(play, 'move', 'capture', 'lion')).toHaveLength(0); // the howl is the one sound for that action
    cleanup();
    play.mockClear();
    match(kings(game([['W', 'Dog', 'C6']])));
    tap('C6'); tap('D6');
    await waitFor(() => expect(only(play, 'move')).toHaveLength(1));
    expect(only(play, 'wolf', 'lion')).toHaveLength(0);
  });
  it('the Lion\'s special formation attack roars; ordinary Lion moves and captures do not', async () => {
    match(game([['W', 'Lion', 'C6'], ['B', 'Pawn', 'D6'], ['B', 'Pawn', 'E7']]));
    tap('C6'); tap('E7');
    await waitFor(() => expect(only(play, 'lion')).toHaveLength(1));
    expect(only(play, 'move', 'capture', 'wolf')).toHaveLength(0);
    cleanup();
    play.mockClear();
    match(game([['W', 'Lion', 'C6'], ['B', 'Rabbit', 'C9']]));
    tap('C6'); tap('C9'); // an ordinary capture
    await waitFor(() => expect(only(play, 'capture')).toHaveLength(1));
    expect(only(play, 'lion', 'wolf')).toHaveLength(0);
    cleanup();
    play.mockClear();
    match(game([['W', 'Lion', 'C6']]));
    tap('C6'); tap('E7'); // an ordinary second-ring move
    await waitFor(() => expect(only(play, 'move')).toHaveLength(1));
    expect(only(play, 'lion')).toHaveLength(0);
  });
});

describe('"Khyber sta shwal"', () => {
  it('capturing the King announces it once, shows the phrase and the condition, and never "You win"', async () => {
    match(game([['W', 'Rabbit', 'K3']]));
    tap('K3'); tap('K11');
    const dialog = await screen.findByRole('dialog', { name: 'Victory' });
    expect(within(dialog).getByText('Khyber sta shwal')).toBeTruthy();
    expect(dialog.textContent).toContain('White wins');
    expect(dialog.textContent).toContain('The Brown King was captured.');
    expect(document.body.textContent).not.toMatch(/you win|victory!/i);
    await waitFor(() => expect(announce).toHaveBeenCalledTimes(1), { timeout: 3000 });
    await wait(1200);
    expect(announce).toHaveBeenCalledTimes(1); // not again later
    fireEvent.click(within(dialog).getByRole('button', { name: 'View board' }));
    await wait(100);
    expect(announce).toHaveBeenCalledTimes(1);
  });
  it('the King reaching F6 announces it, with the condition shown', async () => {
    match(game([['W', 'King', 'F5']]));
    tap('F5'); tap('F6');
    const dialog = await screen.findByRole('dialog', { name: 'Victory' });
    expect(within(dialog).getByText('Khyber sta shwal')).toBeTruthy();
    expect(dialog.textContent).toContain('The White King reached the Throne.');
    await waitFor(() => expect(announce).toHaveBeenCalledTimes(1), { timeout: 3000 });
  });
  it('a Brown win shows Brown, and a finished game that is reopened stays silent', async () => {
    match(game([['B', 'Rabbit', 'A3']], { turn: 'B' }));
    tap('A3'); tap('A1');
    const dialog = await screen.findByRole('dialog', { name: 'Victory' });
    expect(dialog.textContent).toContain('Brown wins');
    await waitFor(() => expect(announce).toHaveBeenCalledTimes(1), { timeout: 3000 });
    cleanup();
    announce.mockClear();
    render(<MatchView subtitle="t" storageKey={`snd-test-${n}`} initial={() => game([])} hints showBlocked={false} previewDefault={false} restartLabel="New game" onMenu={() => {}} />);
    await wait(1500);
    expect(announce).not.toHaveBeenCalled(); // restored finished game: no announcement
  });
  it('the name appears and the old name is gone', async () => {
    render(<App />);
    expect(document.body.textContent).toContain('TAKHT-E-KHYBER');
    expect(document.body.textContent).not.toMatch(/The Board|THE BOARD/);
    expect(readFileSync(join(__dirname, '..', 'index.html'), 'utf8')).toContain('<title>TAKHT-E-KHYBER</title>');
    const walk = (d: string): string[] => readdirSync(d).flatMap((f) => (statSync(join(d, f)).isDirectory() ? walk(join(d, f)) : [join(d, f)]));
    const bad = walk(__dirname).filter((f) => /\.(tsx?|css)$/.test(f) && !/\.test\./.test(f)).filter((f) => /The Board|THE BOARD/.test(readFileSync(f, 'utf8')));
    expect(bad).toEqual([]);
  });
});

describe('sound settings', () => {
  const openSettings = () => { render(<App />); fireEvent.click(btn('Settings')); };
  it('every control is there, changes apply at once, and mute silences all', () => {
    openSettings();
    const panel = within(screen.getByTestId('sound-settings'));
    for (const l of ['Master volume', 'Game sound effects', 'Interface sounds', 'Special ability sounds (Lion and Dog)', 'Victory announcement']) expect(panel.getByLabelText(l)).toBeTruthy();
    fireEvent.change(panel.getByLabelText('Master volume'), { target: { value: '30' } });
    fireEvent.change(panel.getByLabelText('Special ability sounds (Lion and Dog)'), { target: { value: '55' } });
    expect(audio.getSettings()).toMatchObject({ master: 0.3, special: 0.55 });
    expect(JSON.parse(localStorage.getItem('takht-sound-v1')!)).toMatchObject({ master: 0.3, special: 0.55 }); // remembered
    fireEvent.click(panel.getByLabelText('Mute all sounds'));
    expect(audio.getSettings().muted).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Unmute all sounds' })); // the always-visible switch
    expect(audio.getSettings().muted).toBe(false);
    audio.setSettings({ master: 0.8, special: 0.9 });
  });
  it('lets you hear each sound and preview the victory announcement', () => {
    openSettings();
    const panel = within(screen.getByTestId('sound-settings'));
    const pv = vi.spyOn(audio, 'playVictory').mockReturnValue(true);
    fireEvent.click(panel.getByRole('button', { name: 'Hear the Lion roar' }));
    fireEvent.click(panel.getByRole('button', { name: 'Hear the wolf howl' }));
    fireEvent.click(panel.getByRole('button', { name: 'Hear a move' }));
    fireEvent.click(panel.getByRole('button', { name: 'Hear a capture' }));
    fireEvent.click(panel.getByRole('button', { name: 'Hear an invalid move' }));
    expect(names(play)).toEqual(expect.arrayContaining(['lion', 'wolf', 'move', 'capture', 'error']));
    fireEvent.click(panel.getByRole('button', { name: 'Preview victory announcement' }));
    expect(pv).toHaveBeenCalledTimes(1);
  });
  it('you can upload your own recording, see which one is in use, and remove it', async () => {
    openSettings();
    const panel = within(screen.getByTestId('sound-settings'));
    expect(panel.getByText(/the temporary fanfare/)).toBeTruthy();
    const set = vi.spyOn(audio, 'setVoice').mockResolvedValue({ source: 'uploaded', name: 'mine.mp3' });
    const input = panel.getByLabelText('Choose your recording') as HTMLInputElement;
    const f = new File([new Uint8Array(10)], 'mine.mp3', { type: 'audio/mpeg' });
    fireEvent.change(input, { target: { files: [f] } });
    await waitFor(() => expect(panel.getByRole('status').textContent).toContain('Saved on this device: mine.mp3'));
    expect(set).toHaveBeenCalledWith(f);
    set.mockRejectedValueOnce(new Error('That recording is longer than 15 seconds. Please trim it to the phrase.'));
    fireEvent.change(input, { target: { files: [f] } });
    await waitFor(() => expect(panel.getByRole('status').textContent).toContain('longer than 15 seconds'));
  });
});

describe('sounds in other modes', () => {
  it('a computer match: the human move and the computer\'s reply each make one move sound', async () => {
    render(<App />);
    fireEvent.click(btn('Play the computer'));
    fireEvent.click(btn('Start game'));
    tap('B6'); tap('C6');
    await waitFor(() => expect(only(play, 'move', 'capture').length).toBe(2), { timeout: 10000 });
    await wait(500);
    expect(only(play, 'move', 'capture').length).toBe(2); // not repeated
    expect(only(play, 'error')).toHaveLength(0);
  }, 30000);
  it('Sandbox: a legal move sounds once; repositioning and undo are silent', async () => {
    render(<App />);
    fireEvent.click(btn('Sandbox (experiment)'));
    tap('B6'); tap('C6');
    await waitFor(() => expect(only(play, 'move')).toHaveLength(1));
    fireEvent.click(btn('Reposition (experimental)'));
    tap('C6'); tap('E3');
    fireEvent.click(btn('Undo'));
    fireEvent.click(btn('Undo'));
    await wait(100);
    expect(only(play, 'move', 'capture')).toHaveLength(1);
  });
});
