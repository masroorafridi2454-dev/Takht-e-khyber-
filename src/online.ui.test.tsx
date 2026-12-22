// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, waitFor, within } from '@testing-library/react';
import OnlineView from './components/OnlineView';
import { handle } from '../server/handler';
import { MemoryStore } from '../server/store';

let skew = 0; // lets a test jump the server's clock forward
let down = false;
const store = new MemoryStore();
beforeEach(() => {
  skew = 0; down = false;
  (globalThis as unknown as { fetch: unknown }).fetch = async (_url: string, init: { body: string }) => {
    if (down) throw new Error('offline');
    const out = await handle(JSON.parse(init.body), store, Date.now() + skew);
    return { json: async () => out.res };
  };
});
afterEach(cleanup);

const memory = () => {
  const d: Record<string, string> = {};
  return { getItem: (k: string) => d[k] ?? null, setItem: (k: string, v: string) => { d[k] = v; }, removeItem: (k: string) => { delete d[k]; } };
};
const sq = (c: HTMLElement, n: string) => within(c).getByLabelText(n);
const pieceOn = (c: HTMLElement, n: string) => within(sq(c, n)).queryByTitle(/.+/)?.getAttribute('title') ?? null;
const text = (c: HTMLElement) => c.textContent ?? '';
const mount = (s = memory()) => render(<OnlineView hints onMenu={() => {}} api="/api/room" store={s} fast />).container;
const create = async (c: HTMLElement, minutes: string, color = 'W') => {
  const sel = within(c).getAllByRole('combobox');
  fireEvent.change(sel[0], { target: { value: color } });
  fireEvent.change(sel[1], { target: { value: minutes } });
  fireEvent.click(within(c).getByRole('button', { name: 'Create game' }));
  await waitFor(() => expect(text(c)).toContain('Waiting for your opponent'), { timeout: 5000 });
  return c.querySelector('.sub b')!.textContent!;
};
const joinRoom = async (c: HTMLElement, code: string) => {
  fireEvent.change(within(c).getByPlaceholderText('Room code'), { target: { value: code } });
  fireEvent.click(within(c).getByRole('button', { name: 'Join' }));
  await waitFor(() => expect(text(c)).toContain('you are Brown'), { timeout: 5000 });
};

describe('two browsers in one private room (no accounts)', () => {
  it('create, join by code, play real moves both ways, see the same board, resign and rematch', async () => {
    const A = mount();
    const B = mount();
    const code = await create(A, '10');
    expect(code).toMatch(/^[A-HJ-NP-Z2-9]{5}$/);
    expect(text(A)).toContain(`#join=${code}`);
    await joinRoom(B, code);
    await waitFor(() => expect(text(A)).toContain('Your turn'), { timeout: 5000 });
    expect(text(B)).toContain('Waiting for White to move');
    expect(B.querySelector('.board button')!.getAttribute('aria-label')).toBe('A1'); // Brown sees its own side at the bottom
    fireEvent.click(sq(A, 'B6')); fireEvent.click(sq(A, 'C6'));
    await waitFor(() => expect(pieceOn(B, 'C6')).toBe('Pawn'), { timeout: 5000 });
    await waitFor(() => expect(text(B)).toContain('Your turn'), { timeout: 5000 });
    fireEvent.click(sq(A, 'B5')); // White cannot touch Brown's pieces or move out of turn
    expect(sq(A, 'B5').className).not.toContain('sel');
    fireEvent.click(sq(B, 'J6')); fireEvent.click(sq(B, 'I6'));
    await waitFor(() => expect(pieceOn(A, 'I6')).toBe('Pawn'), { timeout: 5000 });
    expect(text(A)).toContain('Your turn');
    fireEvent.click(within(A).getByRole('button', { name: 'Resign' }));
    await waitFor(() => expect(text(B)).toContain('White resigned'), { timeout: 5000 });
    // both players are told "Khyber sta shwal" (the winner is Brown, who did not resign) and see why
    await waitFor(() => expect(within(A).getByRole('dialog').textContent).toContain('Khyber sta shwal'), { timeout: 5000 });
    expect(within(B).getByRole('dialog').textContent).toContain('Brown wins');
    expect(within(B).getByRole('dialog').textContent).toContain('White resigned.');
    expect(within(A).getByRole('dialog').textContent).not.toMatch(/you win/i);
    fireEvent.click(within(within(A).getByRole('dialog')).getByRole('button', { name: /Rematch/ }));
    fireEvent.click(await within(within(B).getByRole('dialog')).findByRole('button', { name: /Accept rematch/ }, { timeout: 5000 }));
    await waitFor(() => expect(text(A)).toContain('you are Brown'), { timeout: 5000 });
    await waitFor(() => expect(text(B)).toContain('you are White'), { timeout: 5000 });
    expect(pieceOn(B, 'B6')).toBe('Pawn');
  }, 40000);

  it('shows a chess clock that counts down for the player to move and decides a loss on time', async () => {
    const A = mount();
    const B = mount();
    const code = await create(A, '5');
    await joinRoom(B, code);
    await waitFor(() => expect(A.querySelectorAll('.clk').length).toBe(2), { timeout: 5000 });
    expect([...A.querySelectorAll('.clk')].map((e) => e.textContent!.trim())).toEqual(expect.arrayContaining(['5:00']));
    await waitFor(() => expect(text(A)).toMatch(/4:5\d/), { timeout: 4000 }); // White's clock is running
    fireEvent.click(sq(A, 'B6')); fireEvent.click(sq(A, 'C6'));
    await waitFor(() => expect(pieceOn(B, 'C6')).toBe('Pawn'), { timeout: 5000 });
    skew = 5 * 60 * 1000 + 1000; // five minutes pass on the server while Brown thinks
    await waitFor(() => expect(text(B)).toContain('Brown ran out of time. White wins.'), { timeout: 8000 });
    await waitFor(() => expect(text(A)).toContain('Brown ran out of time'), { timeout: 8000 });
  }, 40000);

  it('untimed rooms show no clock; a bad code and a dead server are explained', async () => {
    const A = mount();
    const code = await create(A, '0');
    expect(A.querySelectorAll('.clk').length).toBe(0);
    expect(text(A)).toContain('untimed');
    const X = mount();
    fireEvent.change(within(X).getByPlaceholderText('Room code'), { target: { value: 'ZZZZZ' } });
    fireEvent.click(within(X).getByRole('button', { name: 'Join' }));
    await waitFor(() => expect(text(X)).toContain('No game with that code'), { timeout: 5000 });
    cleanup();
    down = true;
    const Y = mount();
    fireEvent.click(within(Y).getByRole('button', { name: 'Create game' }));
    await waitFor(() => expect(text(Y)).toContain('Could not reach the game server'), { timeout: 5000 });
    expect(text(Y)).toContain('README');
    void code;
  }, 30000);

  it('a player who closes the page rejoins the same seat with the same link', async () => {
    const stA = memory();
    const A1 = mount(stA);
    const B = mount();
    const code = await create(A1, '0');
    await joinRoom(B, code);
    await waitFor(() => expect(text(A1)).toContain('Your turn'), { timeout: 5000 });
    cleanup(); // White closes the tab; the seat token stays in this browser's storage
    const B2 = mount();
    void B2;
    const A2 = render(<OnlineView hints onMenu={() => {}} api="/api/room" store={stA} fast initialCode={code} />).container;
    await waitFor(() => expect(text(A2)).toContain('you are White'), { timeout: 5000 });
    await waitFor(() => expect(text(A2)).toContain('Your turn'), { timeout: 5000 });
  }, 30000);
});
