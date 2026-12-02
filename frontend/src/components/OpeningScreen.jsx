import { useEffect, useRef, useState } from 'react';
import { startOpeningRun } from '../lib/openingRun';
import { OpeningScene } from './OpeningScene';
import { PixelBurn } from './PixelBurn';
import { api } from '../services/api';

const WARP_MS = 450; // warp jump: shake, star streaks, robots launch, title zooms at you
const BURN_MS = 950; // pixel blocks burn away from the START button onto the running warehouse

// The black title screen shown on every page load. RUN (small, top right) starts the endless run in the
// built-in warehouse behind the screen and then greys out for good; START (big, bottom) makes a warp jump
// (shake, hyperspace stars, robots rocketing off, the title zooming at you), flashes, then burns the screen
// away in pixel blocks from the button, onto the warehouse already running. START starts the run itself if
// RUN wasn't pressed, so the reveal always lands on robots at work.
// onRunPressed runs inside the RUN click itself, so the app can go fullscreen (browsers only allow that
// straight from a click).
export function OpeningScreen({ onRunPressed, onRunStarted, onDone }) {
  const [run, setRun] = useState('idle'); // idle → starting → running (never back: refresh to reset)
  const [revealing, setRevealing] = useState(false);
  const [burn, setBurn] = useState(null); // { x, y } once the pixel burn starts
  const [error, setError] = useState(null);
  const pending = useRef(null);
  const rootRef = useRef(null);
  const startRef = useRef(null);

  useEffect(() => { startRef.current?.focus(); }, []);

  const ensureRun = () => {
    if (!pending.current) {
      setRun('starting');
      setError(null);
      pending.current = startOpeningRun(api)
        .then((id) => { setRun('running'); onRunStarted(id); return id; })
        .catch((err) => { pending.current = null; setRun('idle'); setError(err.message); throw err; });
    }
    return pending.current;
  };

  const start = async () => {
    if (revealing) return;
    try {
      await ensureRun();
    } catch {
      return;
    }
    // The burn spreads from the middle of the START button.
    const box = startRef.current.getBoundingClientRect();
    const origin = { x: box.left + box.width / 2, y: box.top + box.height / 2 };
    setRevealing(true);
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (reduced) { setTimeout(onDone, 320); return; }
    setTimeout(() => setBurn(origin), WARP_MS);
  };

  const used = run !== 'idle';
  return (
    <div ref={rootRef} className={`opening ${revealing ? 'is-revealing' : ''} ${burn ? 'is-burning' : ''}`} role="dialog" aria-modal="true" aria-label="RoboWare">
      <div className="opening-screen">
        <OpeningScene running={run === 'running'} />
        <div className="opening-scanlines" aria-hidden="true" />
        <button type="button" className="opening-run" disabled={used} onClick={() => { onRunPressed?.(); ensureRun().catch(() => {}); }}
          title={used ? 'The warehouse is running. Refresh the page to start over.' : 'Start the warehouse: 4 robots, regular orders, no end'}>
          <span className="opening-run-led" aria-hidden="true" />{run === 'starting' ? 'RUN…' : 'RUN'}
        </button>
        <div className="opening-center">
          <h1 className="opening-title" data-text="ROBOWARE" aria-label="RoboWare">
            {[...'ROBOWARE'].map((ch, i) => <span key={i} className="opening-letter" style={{ '--i': i }} aria-hidden="true">{ch}</span>)}
          </h1>
          <p className={`opening-status ${run === 'running' ? 'is-online' : ''}`}>
            <span className="opening-status-led" aria-hidden="true" />
            {run === 'running' ? 'SYSTEMS ONLINE' : run === 'starting' ? 'BOOTING…' : 'STANDBY'}
          </p>
        </div>
        {error && <p className="opening-error" role="alert">{error}</p>}
        <p className="opening-press" aria-hidden="true">▶ PRESS START</p>
        <button ref={startRef} type="button" className="opening-start" onClick={start} disabled={revealing} data-sound="select">
          {run === 'starting' && !revealing ? 'LOADING…' : 'START'}
        </button>
      </div>
      {revealing && <div className="opening-flash" aria-hidden="true" />}
      {burn && <PixelBurn originX={burn.x} originY={burn.y} duration={BURN_MS} onDone={onDone} />}
    </div>
  );
}
