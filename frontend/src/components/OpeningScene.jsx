import { useEffect, useMemo, useRef, useState } from 'react';
import { ROBOT_COLORS } from '../lib/pet';
import { RobotPet } from './RobotPet';

const TICK_MS = 600; // one simulation tick: pets blink and bob on it
const LINES = ['Beep!', 'Orders!', 'Ready', '♥', 'Zoom!', 'Boop', 'On it!', '!!'];
const RUN_LINES = ['RUN!', 'GO GO!', 'Shift on!', 'Wheee!'];

// The walkers: the app's own robot pets pacing the floor of the title screen.
const WALKERS = [
  { id: 'R1', color: ROBOT_COLORS[0], speed: 110, start: 0.18, dir: 1, size: 1.25, lane: 0, carrying: true },
  { id: 'R2', color: ROBOT_COLORS[1], speed: 80, start: 0.72, dir: -1, size: 1, lane: 1, carrying: false },
  { id: 'R3', color: ROBOT_COLORS[2], speed: 60, start: 0.45, dir: 1, size: 0.8, lane: 2, carrying: false },
];

// Seeded pixel stars, so the sky is the same on every load.
function starField(count) {
  let seed = 7;
  const rand = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  return Array.from({ length: count }, (_, i) => ({
    id: i, x: rand() * 100, y: rand() * 58, size: rand() < 0.15 ? 3 : 2, delay: rand() * 4, slow: 2 + rand() * 3,
  }));
}

const RAYS = Array.from({ length: 21 }, (_, i) => -150 + i * 20);
const HLINES = Array.from({ length: 8 }, (_, i) => i);

const reducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

// The title screen's living backdrop: stars, a pixel sunset, a scrolling neon floor grid, and robot pets
// walking it. They turn at the edges, stop now and then to cheer with a speech bubble, jump when clicked,
// and break into a run (with a shout) once the warehouse is RUNNING.
export function OpeningScene({ running }) {
  const stars = useMemo(() => starField(70), []);
  const [tick, setTick] = useState(0);
  const [pets, setPets] = useState(() => WALKERS.map((w) => ({ heading: w.dir > 0 ? 'right' : 'left', pausedUntil: 0, cheer: null, line: null })));
  const nodes = useRef([]);
  const sim = useRef(null);
  // Latest values for the animation loop (synced after each render, never written during one).
  const runningRef = useRef(running);
  const petsRef = useRef(pets);
  const tickRef = useRef(tick);
  useEffect(() => {
    runningRef.current = running;
    petsRef.current = pets;
    tickRef.current = tick;
  });

  useEffect(() => {
    const id = setInterval(() => setTick((t) => t + 1), TICK_MS);
    return () => clearInterval(id);
  }, []);

  // A shout from everyone the moment RUN is pressed.
  useEffect(() => {
    if (!running) return;
    setPets((prev) => prev.map((p, i) => ({ ...p, line: RUN_LINES[i % RUN_LINES.length], lineUntil: performance.now() + 1800, cheer: { tick } })));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [running]);

  // Walking: positions live in a ref and are written straight to the DOM each frame; React only re-renders
  // on turns, pauses and bubbles.
  useEffect(() => {
    const width = () => window.innerWidth;
    sim.current = WALKERS.map((w) => ({ x: w.start * width(), dir: w.dir, nextPause: performance.now() + 2500 + w.speed * 40 }));
    if (reducedMotion()) {
      sim.current.forEach((s, i) => { const el = nodes.current[i]; if (el) el.style.transform = `translateX(${s.x}px)`; });
      return undefined;
    }
    let last = performance.now();
    let frame = requestAnimationFrame(function step(now) {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const w = width();
      sim.current.forEach((s, i) => {
        const walker = WALKERS[i];
        const el = nodes.current[i];
        const pet = petsRef.current[i];
        const boost = runningRef.current ? 2.4 : 1;
        if (now >= (pet?.pausedUntil ?? 0)) {
          s.x += s.dir * walker.speed * boost * dt;
          const margin = 40;
          if (s.x > w - margin - 64 * walker.size || s.x < margin) {
            s.dir *= -1;
            s.x = Math.max(margin, Math.min(w - margin - 64 * walker.size, s.x));
            setPets((prev) => prev.map((p, j) => (j === i ? { ...p, heading: s.dir > 0 ? 'right' : 'left' } : p)));
          }
          if (!runningRef.current && now > s.nextPause) {
            // Stop for a moment to cheer and say something.
            s.nextPause = now + 5200 + ((i * 1777 + Math.round(s.x)) % 4000);
            setPets((prev) => prev.map((p, j) => (j === i ? {
              ...p, pausedUntil: now + 1500, cheer: { tick: tickRef.current }, line: LINES[(i * 3 + Math.round(now / 1000)) % LINES.length], lineUntil: now + 1500,
            } : p)));
          }
        }
        if (el) el.style.transform = `translateX(${s.x}px)`;
      });
      frame = requestAnimationFrame(step);
    });
    return () => cancelAnimationFrame(frame);
  }, []);

  const poke = (i) => setPets((prev) => prev.map((p, j) => (j === i ? {
    ...p, pausedUntil: performance.now() + 900, cheer: { tick }, line: 'Hi!', lineUntil: performance.now() + 1200, poked: (p.poked ?? 0) + 1,
  } : p)));

  const now = performance.now();
  return (
    <div className={`opening-scene ${running ? 'is-running' : ''}`} aria-hidden="true">
      <div className="opening-stars">
        {stars.map((s) => (
          <span key={s.id} style={{ left: `${s.x}%`, top: `${s.y}%`, width: s.size, height: s.size, animationDelay: `${s.delay}s`, animationDuration: `${s.slow}s`, '--dx': `${(s.x - 50) * 14}px`, '--dy': `${(s.y - 32) * 14}px`, '--angle': `${Math.atan2(s.y - 32, (s.x - 50) * 1.6)}rad` }} />
        ))}
      </div>
      <div className="opening-sun" />
      <div className="opening-horizon" />
      <div className="opening-floor">
        {/* A perspective grid drawn flat: rays fan out from the vanishing point, cross lines speed up toward you. */}
        <svg className="opening-rays" viewBox="0 0 100 100" preserveAspectRatio="none">
          {RAYS.map((x) => <line key={x} x1="50" y1="0" x2={x} y2="100" />)}
        </svg>
        {HLINES.map((i) => <span key={i} className="opening-hline" style={{ animationDelay: `${-i * 0.3}s` }} />)}
      </div>
      <div className="opening-crates">
        <span className="opening-crate" style={{ left: '9%' }} />
        <span className="opening-crate opening-crate-stack" style={{ left: '84%' }} />
        <span className="opening-crate small" style={{ left: '61%' }} />
      </div>
      <div className="opening-walkers">
        {WALKERS.map((w, i) => {
          const pet = pets[i];
          const walking = now >= pet.pausedUntil && !reducedMotion();
          const robot = {
            id: w.id, color: w.color, battery: 100, heading: pet.heading, order_id: 'demo', path: walking ? [[1, 0]] : [],
            status: walking ? (w.carrying ? 'to_pack' : 'to_pick') : 'idle', carrying: w.carrying ? [{ sku: 'BOX', qty: 1 }] : [],
          };
          return (
            <div key={w.id} ref={(el) => { nodes.current[i] = el; }} className={`opening-walker lane-${w.lane}`} style={{ '--s': w.size }}
              onPointerDown={() => poke(i)}>
              <div key={pet.poked ?? 0} className={`opening-walker-body ${pet.poked ? 'is-poked' : ''}`}>
                <RobotPet robot={robot} cheer={pet.cheer} tick={tick} />
              </div>
              {pet.line && now < pet.lineUntil && <span key={pet.lineUntil} className="opening-bubble">{pet.line}</span>}
              <span className="opening-walker-shadow" />
            </div>
          );
        })}
      </div>
      <div className="opening-vignette" />
    </div>
  );
}
