import { useCallback, useEffect, useState, type ReactElement } from 'react';
import FreestyleEditor from './components/FreestyleEditor';
import MatchView from './components/MatchView';
import Menu from './components/Menu';
import SandboxView from './components/SandboxView';
import OnlineView from './components/OnlineView';
import AiView from './components/AiView';
import Brand from './components/Brand';
import MuteButton from './components/MuteButton';
import SplashScreen from './components/SplashScreen';
import { installInterfaceSounds } from './audio/useSounds';
import { useSettings } from './hooks/useSettings';
import { createGame } from './engine/gameState';
import { SAVE_KEY, clearGame, loadGame } from './engine/storage';
import { buildGame, classicPosition, type Position } from './engine/position';
import { FREESTYLE_SAVE_KEY, loadStart, saveStart } from './engine/positionStorage';
import type { Side } from './engine/types';

type Screen = 'menu' | 'classic' | 'edit' | 'freestyle' | 'sandbox' | 'online' | 'ai';

/** An invite link looks like  https://host/#join=ABCDE */
const inviteCode = (): string => {
  try { return /^#join=([A-Za-z0-9]{5})$/.exec(location.hash)?.[1]?.toUpperCase() ?? ''; } catch { return ''; }
};

const unfinished = (key: string) => {
  const s = loadGame(key);
  return !!s && s.history.length > 0 && !s.winner;
};

/** Only chooses which screen to show. Every match, in every mode, runs on the same engine. */
export default function App() {
  const [splash, setSplash] = useState(true);
  const endSplash = useCallback(() => setSplash(false), []);
  useEffect(() => installInterfaceSounds(), []);
  return (
    <>
      <Screens />
      <MuteButton />
      {splash && <SplashScreen onDone={endSplash} />}
    </>
  );
}

function Screens() {
  const { settings, setSettings } = useSettings();
  const [invite] = useState(inviteCode);
  const [screen, setScreen] = useState<Screen>(invite && import.meta.env.VITE_ONLINE !== 'false' ? 'online' : 'menu');
  const toMenu = () => setScreen('menu');

  const startFreestyle = (pos: Position, first: Side) => {
    saveStart(pos, first);
    clearGame(FREESTYLE_SAVE_KEY);
    setScreen('freestyle');
  };
  const freestyleStart = () => {
    const st = loadStart();
    return buildGame(st?.pieces ?? classicPosition(), st?.first ?? 'W');
  };

  const withBrand = (el: ReactElement) => <><div className="brandbar"><Brand /></div>{el}</>;
  if (screen === 'classic')
    return (
      <MatchView
        subtitle="Classic game. Tap a piece, then a marked square."
        storageKey={SAVE_KEY} initial={createGame} hints={settings.hints} showBlocked={settings.blocked} previewDefault={settings.preview} restartLabel="New game" onMenu={toMenu}
      />
    );
  if (screen === 'freestyle')
    return (
      <MatchView
        subtitle="Freestyle game from your custom setup. Same rules as Classic."
        storageKey={FREESTYLE_SAVE_KEY} initial={freestyleStart} hints={settings.hints} showBlocked={settings.blocked} previewDefault={settings.preview} restartLabel="Restart this setup"
        onMenu={toMenu}
        extra={<button className="nb" onClick={() => setScreen('edit')}>Edit setup</button>}
      />
    );
  if (screen === 'edit') return withBrand(<FreestyleEditor onStart={startFreestyle} onMenu={toMenu} />);
  if (screen === 'online') return withBrand(<OnlineView hints={settings.hints} onMenu={() => { try { history.replaceState(null, '', location.pathname); } catch { /* ignore */ } setScreen('menu'); }} initialCode={invite} />);
  if (screen === 'ai') return withBrand(<AiView hints={settings.hints} onMenu={toMenu} />);
  if (screen === 'sandbox') return withBrand(<SandboxView hints={settings.hints} showBlocked={settings.blocked} previewDefault={settings.preview} onMenu={toMenu} />);
  return (
    <Menu
      continueClassic={unfinished(SAVE_KEY)}
      continueFreestyle={unfinished(FREESTYLE_SAVE_KEY)}
      settings={settings}
      onSettings={setSettings}
      onClassic={() => setScreen('classic')}
      onFreestyleSetup={() => setScreen('edit')}
      onFreestyleContinue={() => setScreen('freestyle')}
      onSandbox={() => setScreen('sandbox')}
      onOnline={() => setScreen('online')}
      onAi={() => setScreen('ai')}
    />
  );
}
