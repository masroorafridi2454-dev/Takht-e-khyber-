import { useEffect } from 'react';
import Brand from './Brand';

/** Opening screen. Dismisses itself, or on a tap (which also lets the browser start the sound). */
export default function SplashScreen({ onDone }: { onDone: () => void }) {
  useEffect(() => {
    const t = setTimeout(onDone, 1700);
    return () => clearTimeout(t);
  }, [onDone]);
  return (
    <div className="splash" onClick={onDone} role="presentation" data-nosound>
      <div className="splash-in">
        <Brand size="big" />
        <p className="tag">A Battle of Strategy and Territory.</p>
        <p className="tap">Tap to enter</p>
      </div>
    </div>
  );
}
