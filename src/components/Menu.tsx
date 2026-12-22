import { useState } from 'react';
import { HOW_TO_PLAY, RULES } from '../content';
import type { Settings } from '../hooks/useSettings';
import Brand from './Brand';
import SoundSettings from './SoundSettings';

interface Props {
  continueClassic: boolean;
  continueFreestyle: boolean;
  settings: Settings;
  onSettings: (s: Settings) => void;
  onClassic: () => void;
  onFreestyleSetup: () => void;
  onFreestyleContinue: () => void;
  onSandbox: () => void;
  onOnline: () => void;
  onAi: () => void;
}

type View = 'main' | 'how' | 'rules' | 'settings';

function Sections({ items }: { items: { title: string; text: string }[] }) {
  return <>{items.map((x, i) => <details key={x.title} open={i === 0}><summary>{x.title}</summary><p>{x.text}</p></details>)}</>;
}

export default function Menu(p: Props) {
  const [view, setView] = useState<View>('main');
  const back = <button className="mb" onClick={() => setView('main')}>Back</button>;
  return (
    <div className="menu">
      {view === 'main' && (
        <div>
          <Brand size="big" tag="h1" />
          <p className="tag">A Battle of Strategy and Territory.</p>
          <button className="mb pri" onClick={p.onClassic}>{p.continueClassic ? 'Continue Classic game' : 'Classic game'}</button>
          {p.continueFreestyle && <button className="mb pri" onClick={p.onFreestyleContinue}>Continue Freestyle game</button>}
          <button className="mb" onClick={p.onAi}>Play the computer</button>
          <button className="mb" onClick={p.onFreestyleSetup}>Freestyle (custom setup)</button>
          <button className="mb" onClick={p.onSandbox}>Sandbox (experiment)</button>
          {import.meta.env.VITE_ONLINE !== 'false' && <button className="mb" onClick={p.onOnline}>Play online</button>}
          <button className="mb" onClick={() => setView('how')}>How to play</button>
          <button className="mb" onClick={() => setView('rules')}>Game rules</button>
          <button className="mb" onClick={() => setView('settings')}>Settings</button>
        </div>
      )}
      {view === 'how' && <div className="pg"><h2>How to play</h2><Sections items={HOW_TO_PLAY} />{back}</div>}
      {view === 'rules' && <div className="pg"><h2>Game rules</h2><Sections items={RULES} />{back}</div>}
      {view === 'settings' && (
        <div className="pg">
          <h2>Settings</h2>
          <label>
            Theme
            <select value={p.settings.theme} onChange={(e) => p.onSettings({ ...p.settings, theme: e.target.value as Settings['theme'] })}>
              <option value="auto">Match my device</option>
              <option value="light">Light</option>
              <option value="dark">Dark</option>
            </select>
          </label>
          <label>
            <input type="checkbox" checked={p.settings.hints} onChange={(e) => p.onSettings({ ...p.settings, hints: e.target.checked })} /> Show legal-move marks
          </label>
          <label>
            <input type="checkbox" checked={p.settings.blocked} onChange={(e) => p.onSettings({ ...p.settings, blocked: e.target.checked })} /> Show blocked squares and why
          </label>
          <label>
            <input type="checkbox" checked={p.settings.preview} onChange={(e) => p.onSettings({ ...p.settings, preview: e.target.checked })} /> Preview moves before playing them
          </label>
          <SoundSettings />
          {back}
        </div>
      )}
    </div>
  );
}
