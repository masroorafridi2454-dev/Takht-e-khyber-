import { describe, expect, it } from 'vitest';
import { renderToString } from 'react-dom/server';
import App from './App';
import FreestyleEditor from './components/FreestyleEditor';
import MatchView from './components/MatchView';
import SandboxView from './components/SandboxView';
import { createGame } from './engine/gameState';
import { SAVE_KEY } from './engine/storage';

const squares = (html: string) => (html.match(/class="sq /g) ?? []).length;
const pieces = (html: string) => (html.match(/class="pc /g) ?? []).length;

describe('screens render', () => {
  it('menu offers Classic, Freestyle and Sandbox', () => {
    const html = renderToString(<App />);
    expect(html).toContain('A Battle of Strategy and Territory.');
    expect(html).toContain('Classic game');
    expect(html).toContain('Freestyle (custom setup)');
    expect(html).toContain('Sandbox (experiment)');
  });
  it('Classic match: 121 squares, 44 pieces, White to move', () => {
    const html = renderToString(
      <MatchView subtitle="x" storageKey={SAVE_KEY} initial={createGame} hints showBlocked previewDefault={false} restartLabel="New game" onMenu={() => {}} />,
    );
    expect(squares(html)).toBe(121);
    expect(pieces(html)).toBe(44);
    expect(html).toContain('class="bar on"');
  });
  it('Freestyle editor starts from the Classic arrangement with a palette and Start button', () => {
    const html = renderToString(<FreestyleEditor onStart={() => {}} onMenu={() => {}} />);
    expect(squares(html)).toBe(121);
    expect(pieces(html)).toBe(44);
    expect(html).toContain('Start game');
    expect(html).toContain('Clear board');
    expect(html).toContain('Restore Classic');
    expect(html).toContain('Saved arrangements');
  });
  it('Sandbox shows both modes and undo/redo', () => {
    const html = renderToString(<SandboxView hints showBlocked previewDefault={false} onMenu={() => {}} />);
    expect(pieces(html)).toBe(44);
    expect(html).toContain('Play legal moves');
    expect(html).toContain('Reposition (experimental)');
    expect(html).toContain('Undo');
    expect(html).toContain('Redo');
  });
});
