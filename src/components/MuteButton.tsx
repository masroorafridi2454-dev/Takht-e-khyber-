import { audio } from '../audio/audioManager';
import { useSoundSettings } from '../audio/useSounds';

/** Always-visible switch to turn every sound off or on. */
export default function MuteButton() {
  const s = useSoundSettings();
  return (
    <button
      className="mutebtn" data-nosound aria-pressed={s.muted}
      aria-label={s.muted ? 'Unmute all sounds' : 'Mute all sounds'} title={s.muted ? 'Sounds are off' : 'Sounds are on'}
      onClick={() => { audio.unlock(); audio.setSettings({ muted: !s.muted }); if (s.muted) audio.play('ui'); }}
    >
      {s.muted ? '🔇' : '🔊'}
    </button>
  );
}
