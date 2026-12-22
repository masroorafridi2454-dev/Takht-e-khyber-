// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import App from './App';

const sq = (name: string) => screen.getByLabelText(name);
const click = (el: HTMLElement) => fireEvent.click(el);
const btn = (text: string | RegExp) => screen.getByRole('button', { name: text });
const piecesOn = (n: string) => within(sq(n)).queryByTitle(/.+/);

beforeEach(() => localStorage.clear());
afterEach(cleanup);

describe('Classic through the real interface', () => {
  it('plays a move: select, mark appears, tap, turn passes, history logs', () => {
    render(<App />);
    click(btn('Classic game'));
    click(sq('B6'));
    expect(sq('C6').className).toContain('mv');
    click(sq('C6'));
    expect(piecesOn('C6')?.getAttribute('title')).toBe('Pawn');
    expect(piecesOn('B6')).toBeNull();
    expect(screen.getByText(/Turn 1 – White/)).toBeTruthy();
    // a Brown piece cannot be selected on White's turn... it is Brown's turn now, White cannot
    click(sq('B5'));
    expect(sq('B5').className).not.toContain('sel');
    // progress is saved and restored in Classic only
    expect(localStorage.getItem('theboard-save-v2')).toContain('"history"');
    expect(localStorage.getItem('theboard-save-freestyle-v1')).toBeNull();
  });
});

describe('Analysis in the interface', () => {
  it('explains blocked squares and shows the analysis panel without changing the match', () => {
    render(<App />);
    click(btn('Classic game'));
    click(sq('B6'));
    expect(sq('A6').className).toContain('blk');
    expect(screen.getByText(/blocked square/)).toBeTruthy();
    click(sq('A6'));
    expect(screen.getByText('A6 is blocked: Your own piece is there.')).toBeTruthy();
    expect(sq('B6').className).toContain('sel'); // still selected, nothing moved
    expect(piecesOn('B6')?.getAttribute('title')).toBe('Pawn');
    expect(screen.getByText(/Analysis: threats, protection and King routes/)).toBeTruthy();
    expect(screen.getByText(/King routes to the Throne/)).toBeTruthy();
    expect(screen.getByText(/White King:/).closest('li')!.textContent).toContain('10 steps from the Throne');
  });
});

describe('Move preview in the interface', () => {
  it('previews a move, goes back without playing, then plays it', () => {
    render(<App />);
    click(btn('Classic game'));
    click(btn('Preview: off'));
    click(sq('B6'));
    click(sq('C6'));
    expect(screen.getByText('Preview only: this move has not been played.')).toBeTruthy();
    expect(piecesOn('C6')?.getAttribute('title')).toBe('Pawn'); // the preview board
    // nothing has been committed or saved
    expect(JSON.parse(localStorage.getItem('theboard-save-v2')!).history).toHaveLength(0);
    click(btn('Back to current position'));
    expect(piecesOn('B6')?.getAttribute('title')).toBe('Pawn');
    expect(piecesOn('C6')).toBeNull();
    expect(screen.queryByText(/Turn 1/)).toBeNull();
    click(sq('C6')); // still selected, preview again
    click(btn('Play this move'));
    expect(piecesOn('C6')?.getAttribute('title')).toBe('Pawn');
    expect(piecesOn('B6')).toBeNull();
    expect(screen.getByText(/Turn 1 – White/)).toBeTruthy();
  });
});

describe('Analysis tree in the interface', () => {
  it('explores both sides, branches, compares, and leaves the match untouched', () => {
    render(<App />);
    click(btn('Classic game'));
    const saved = localStorage.getItem('theboard-save-v2');
    click(btn('Analyze'));
    expect(screen.getByText('Exploring a copy of the position. Your match is not changed.')).toBeTruthy();
    const view = () => within(document.querySelector('.anaview') as HTMLElement);
    const cell = (n: string) => view().getByLabelText(n);
    const note = () => document.querySelector('.anaview .exp-note')!.textContent;
    click(cell('B6')); click(cell('C6'));            // White
    expect(note()).toContain('Brown to move · 1 move explored');
    click(cell('J6')); click(cell('I6'));            // Brown replies
    expect(note()).toContain('White to move · 2 moves explored');
    expect(document.querySelector('.anaview .line')!.textContent).toBe('1. White Pawn B6→C6  2. Brown Pawn J6→I6');
    click(view().getByRole('button', { name: 'Pin line to compare' }));
    click(view().getByRole('button', { name: '◀ Back' }));
    click(view().getByRole('button', { name: '◀ Back' }));
    click(cell('B7')); click(cell('C7'));            // an alternative first move
    expect(view().getByText('Alternatives tried from the same position')).toBeTruthy();
    click(view().getByRole('button', { name: 'Pin line to compare' }));
    expect(view().getByText('Compare pinned lines')).toBeTruthy();
    click(view().getAllByRole('button', { name: 'Original position' })[0]);
    expect(note()).toContain('White to move · 0 moves explored');
    click(view().getAllByRole('button', { name: 'Close analysis' })[0]);
    expect(document.querySelector('.anaview')).toBeNull();
    // the real match, its turn and its saved data are exactly as before
    expect(localStorage.getItem('theboard-save-v2')).toBe(saved);
    expect(piecesOn('B6')?.getAttribute('title')).toBe('Pawn');
    expect(screen.getAllByText(/to move/)[0].closest('.bar')?.textContent).toContain('White');
  });
});

describe('Search and evaluation in the interface', () => {
  it('searches a copy, shows scored lines, explains the evaluation, explores a line and can be stopped', async () => {
    render(<App />);
    click(btn('Classic game'));
    const saved = localStorage.getItem('theboard-save-v2');
    click(btn('Analyze'));
    const view = () => within(document.querySelector('.anaview') as HTMLElement);
    expect(view().getByText(/Position evaluation: Roughly even/)).toBeTruthy();
    expect(view().getByText('Material (by piece role)')).toBeTruthy();
    fireEvent.change(view().getByRole('combobox'), { target: { value: '2' } });
    click(view().getByRole('button', { name: 'Analyze position' }));
    await waitFor(() => expect(view().getByText(/Searched [\d,]+ positions to depth 2/)).toBeTruthy(), { timeout: 20000 });
    expect(view().getByText(/Best:/)).toBeTruthy();
    expect(view().getByText(/cannot examine every possible game/)).toBeTruthy();
    expect(view().getAllByRole('button', { name: 'Explore this line' })).toHaveLength(3);
    click(view().getAllByRole('button', { name: 'Explore this line' })[0]);
    expect(document.querySelector('.anaview .exp-note')!.textContent).toContain('2 moves explored');
    // a deep search can be stopped at any time
    fireEvent.change(view().getByRole('combobox'), { target: { value: '5' } });
    click(view().getByRole('button', { name: 'Analyze position' }));
    click(await view().findByRole('button', { name: 'Stop' }));
    await waitFor(() => expect(view().getByRole('button', { name: 'Analyze position' })).toBeTruthy(), { timeout: 20000 });
    click(view().getAllByRole('button', { name: 'Close analysis' })[0]);
    expect(localStorage.getItem('theboard-save-v2')).toBe(saved); // the real match is untouched
  }, 60000);
});

describe('Combination discovery in the interface', () => {
  it('runs from the analysis screen and explains what it did and did not find', async () => {
    render(<App />);
    click(btn('Classic game'));
    click(btn('Analyze'));
    const view = () => within(document.querySelector('.anaview') as HTMLElement);
    fireEvent.change(view().getByRole('combobox'), { target: { value: '2' } });
    click(view().getByRole('button', { name: 'Find combinations' }));
    await waitFor(() => expect(view().getByText(/not a complete list/)).toBeTruthy(), { timeout: 20000 });
    expect(view().getByText(/Searched [\d,]+ positions to depth 2/)).toBeTruthy();
  }, 40000);
});

describe('Freestyle editor', () => {
  const open = () => {
    render(<App />);
    click(btn('Freestyle (custom setup)'));
  };
  it('classic arrangement is valid and Start game is enabled; clear disables it with clear errors', () => {
    open();
    expect((btn('Start game') as HTMLButtonElement).disabled).toBe(false);
    click(btn('Clear board'));
    expect((btn('Start game') as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText('White needs a King.')).toBeTruthy();
    expect(screen.getByText('Brown needs a King.')).toBeTruthy();
  });
  it('places pieces anywhere, refuses a King off the road, enforces counts, then starts a normal match', () => {
    open();
    click(btn('Clear board'));
    // White King on the road
    click(screen.getByTitle('White King: 1 left'));
    click(sq('C3'));
    expect(screen.getByText('A King can only stand on the grey King Road.')).toBeTruthy();
    click(sq('F2'));
    expect(piecesOn('F2')?.getAttribute('title')).toBe('King');
    expect(screen.getByTitle('White King: 0 left')).toBeTruthy();
    // Brown King on the road, Brown Rabbit deep in White's territory
    click(screen.getByTitle('Brown King: 1 left'));
    click(sq('F10'));
    click(screen.getByTitle('Brown Rabbit: 1 left'));
    click(sq('A1'));
    expect(piecesOn('A1')?.getAttribute('title')).toBe('Rabbit');
    // replace the Rabbit with a Lion on the same square
    click(screen.getByTitle('Brown Lion: 1 left'));
    click(sq('A1'));
    expect(piecesOn('A1')?.getAttribute('title')).toBe('Lion');
    expect(screen.getByTitle('Brown Rabbit: 1 left')).toBeTruthy();
    // move a placed piece
    click(sq('A1')); // the last Lion was placed, so this selects it
    click(sq('A2'));
    expect(piecesOn('A2')?.getAttribute('title')).toBe('Lion');
    // Brown moves first
    click(screen.getByLabelText('Brown'));
    expect((btn('Start game') as HTMLButtonElement).disabled).toBe(false);
    click(btn('Start game'));
    expect(screen.getAllByText(/to move/)[0].closest('.bar')?.textContent).toContain('Brown');
    // the match uses the normal rules: the Lion can be selected and shows real legal moves
    click(sq('A2'));
    expect(document.querySelectorAll('.sq.mv, .sq.cap').length).toBeGreaterThan(5);
    // and classic is untouched
    expect(localStorage.getItem('theboard-save-v2')).toBeNull();
  });
  it('saves and loads an arrangement', () => {
    open();
    click(btn('Clear board'));
    click(screen.getByTitle('White King: 1 left'));
    click(sq('F2'));
    click(screen.getByTitle('White Pawn: 10 left'));
    click(sq('D4'));
    fireEvent.change(screen.getByPlaceholderText('Name'), { target: { value: 'my plan' } });
    click(btn('Save arrangement'));
    expect(screen.getAllByText(/my plan/).length).toBeGreaterThan(0);
    click(btn('Clear board'));
    expect(piecesOn('D4')).toBeNull();
    click(btn('Load'));
    expect(piecesOn('D4')?.getAttribute('title')).toBe('Pawn');
    click(btn('Restore Classic'));
    expect(piecesOn('A1')?.getAttribute('title')).toBe('King');
    expect(document.querySelectorAll('.pc').length).toBe(44);
  });
});

describe('Sandbox', () => {
  it('separates legal moves from experimental repositioning, with undo and redo', () => {
    render(<App />);
    click(btn('Sandbox (experiment)'));
    click(sq('B6'));
    expect(sq('C6').className).toContain('mv'); // real range
    click(sq('C6'));
    expect(screen.getByText(/Turn 1 – White/)).toBeTruthy();
    // switch to experimental repositioning: no history entry
    click(btn('Reposition (experimental)'));
    expect(screen.getByText(/NOT game moves/)).toBeTruthy();
    click(sq('C6'));
    click(sq('E3'));
    expect(piecesOn('E3')?.getAttribute('title')).toBe('Pawn');
    expect(screen.queryByText(/Turn 2/)).toBeNull();
    click(btn('Undo'));
    expect(piecesOn('C6')?.getAttribute('title')).toBe('Pawn');
    click(btn('Redo'));
    expect(piecesOn('E3')?.getAttribute('title')).toBe('Pawn');
    click(btn('Reset to Classic'));
    expect(piecesOn('B6')?.getAttribute('title')).toBe('Pawn');
    // sandbox never touches saved matches
    expect(localStorage.getItem('theboard-save-v2')).toBeNull();
  });
});

describe('Playing the computer through the interface', () => {
  it('human White: moves, the computer answers, undo, restart, and it survives a reload', async () => {
    render(<App />);
    click(btn('Play the computer'));
    click(btn('Start game'));
    expect(screen.getByText(/Beginner computer · you are White/)).toBeTruthy();
    click(sq('B6')); click(sq('C6'));
    await waitFor(() => expect(screen.getByText(/Turn 2 – Brown/)).toBeTruthy(), { timeout: 10000 });
    await waitFor(() => expect(screen.getByText(/Your turn/)).toBeTruthy(), { timeout: 10000 });
    expect(piecesOn('C6')?.getAttribute('title')).toBe('Pawn');
    expect(screen.getByText(/Captured by the computer:/)).toBeTruthy();
    // the player cannot move the computer's pieces
    click(sq('J6'));
    expect(sq('J6').className).not.toContain('sel');
    // saved: a fresh screen offers to continue the same game
    cleanup();
    render(<App />);
    click(btn('Play the computer'));
    click(screen.getByRole('button', { name: /Continue your game/ }));
    expect(piecesOn('C6')?.getAttribute('title')).toBe('Pawn');
    expect(screen.getByText(/Turn 2 – Brown/)).toBeTruthy();
    click(btn('Undo'));
    await waitFor(() => expect(screen.queryByText(/Turn 1/)).toBeNull());
    expect(piecesOn('B6')?.getAttribute('title')).toBe('Pawn');
    click(sq('B7')); click(sq('C7'));
    await waitFor(() => expect(screen.getByText(/Turn 2 – Brown/)).toBeTruthy(), { timeout: 10000 });
    await waitFor(() => expect(screen.getByText(/Your turn/)).toBeTruthy(), { timeout: 10000 });
    click(btn('Restart'));
    await waitFor(() => expect(screen.queryByText(/Turn 1/)).toBeNull());
  }, 60000);

  it('human Brown: the computer, playing White, moves first and the board is turned round', async () => {
    render(<App />);
    click(btn('Play the computer'));
    fireEvent.change(screen.getAllByRole('combobox')[0], { target: { value: 'B' } });
    click(btn('Start game'));
    await waitFor(() => expect(screen.getByText(/Turn 1 – White/)).toBeTruthy(), { timeout: 10000 });
    await waitFor(() => expect(screen.getByText(/Your turn/)).toBeTruthy(), { timeout: 10000 });
    expect(document.querySelector('.board button')!.getAttribute('aria-label')).toBe('A1');
  }, 30000);
});

describe('Levels and Move now in the interface', () => {
  it('offers all five levels and lets you cut the Expert short', async () => {
    render(<App />);
    click(btn('Play the computer'));
    const selects = screen.getAllByRole('combobox');
    expect(within(selects[1]).getAllByRole('option').map((o) => o.textContent)).toEqual(['1. Beginner', '2. Easy', '3. Intermediate', '4. Hard', '5. Expert']);
    fireEvent.change(selects[0], { target: { value: 'B' } });
    fireEvent.change(selects[1], { target: { value: '5' } });
    click(btn('Start game'));
    click(await screen.findByRole('button', { name: 'Move now' }, { timeout: 5000 }));
    await waitFor(() => expect(screen.getByText(/Turn 1 – White/)).toBeTruthy(), { timeout: 10000 });
    await waitFor(() => expect(screen.getByText(/Your turn/)).toBeTruthy(), { timeout: 10000 });
  }, 40000);
});

describe('Why this move and match review in the interface', () => {
  it('explains the computer\'s latest move, hides the button when it no longer applies, and reviews the game', async () => {
    render(<App />);
    click(btn('Play the computer'));
    click(btn('Start game'));
    click(sq('B6')); click(sq('C6'));
    await waitFor(() => expect(screen.getByText(/Turn 2 – Brown/)).toBeTruthy(), { timeout: 10000 });
    click(await screen.findByRole('button', { name: 'Why this move?' }, { timeout: 10000 }));
    await waitFor(() => expect(screen.getByText(/Searched [\d,]+ positions to depth/)).toBeTruthy(), { timeout: 10000 });
    expect(screen.getByText(/comes from the computer's own search and evaluation/)).toBeTruthy();
    // it only applies to the computer's latest move
    click(btn('Undo'));
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Why this move?' })).toBeNull());
    // play again and review
    click(sq('B7')); click(sq('C7'));
    await waitFor(() => expect(screen.getByText(/Turn 2 – Brown/)).toBeTruthy(), { timeout: 10000 });
    await waitFor(() => expect(screen.getByText(/Your turn/)).toBeTruthy(), { timeout: 10000 });
    click(btn('Review game'));
    const view = () => within(document.querySelector('.anaview') as HTMLElement);
    await waitFor(() => expect(view().getByText('Move 2 of 2')).toBeTruthy(), { timeout: 10000 });
    expect(view().getByRole('img', { name: 'Evaluation over the game' })).toBeTruthy();
    click(view().getByRole('button', { name: '◀' }));
    expect(view().getByText('Move 1 of 2')).toBeTruthy();
    click(view().getByRole('button', { name: '⏮' }));
    expect(view().getByText('Move 0 of 2')).toBeTruthy();
    expect(within(document.querySelector('.anaview') as HTMLElement).getByLabelText('B7').querySelector('[title="Pawn"]')).toBeTruthy(); // the start position
    click(view().getByRole('button', { name: 'Close review' }));
    expect(document.querySelector('.anaview')).toBeNull();
  }, 60000);
});
