// Part 5 slide, "Frontend — Connecting the User to the Simulation": one round trip in five presses.
// Play (React) → REST command → FastAPI + Python engine → WebSocket frames → sessionReducer → the page redraws.
// The engine is scripted (flowScript.js) so it plays the same every time, but each frame goes through the
// app's real sessionReducer.
import './flow.css';
import { useCallback, useEffect, useRef, useState } from 'react';
import { initialSessionState, sessionReducer } from '../../services/sessionStream';
import { GRID, GRID_H, GRID_W, advance, frameOf, initialSim, snapshotOf } from './flowScript';

const TICK_MS = 500; // one engine tick (and one WebSocket frame) every half second
const REST_MS = 1300; // REST request travel time across the wire
const WS_MS = 1100; // WebSocket frame travel time across the wire

const STEPS = [
  { title: 'React in the browser, Python on the server', text: 'Press → (or Next) to follow one round trip.' },
  { title: 'The user presses Play', text: 'React handles the click. User interaction lives in the browser.' },
  { title: 'REST sends the command', text: 'One HTTP request: POST /api/sessions/{id}/control with {"action": "play"}.' },
  { title: 'The backend runs the simulation', text: 'FastAPI hands the command to the Python engine, which moves the warehouse forward tick by tick.' },
  { title: 'The WebSocket delivers live updates', text: 'Every tick, the backend pushes a frame (robots, orders, stats) down one open WebSocket.' },
  { title: 'sessionReducer updates the screen', text: 'sessionReducer(state, frame) returns the new state, and React redraws the robots, orders and stats.' },
];
const LAST = STEPS.length - 1;
const VIEWS = ['Session', 'Training Lab', 'Layout Studio', 'History'];
const CELL = { '.': '#2b3540', R: '#c9a46f', P: '#8eafe4', S: '#f0c06a' };
const ROBOT = { R1: '#7fd8a6', R2: '#b6a0d5' };
const MAP_CELLS = GRID.flatMap((row, y) => [...row].map((kind, x) => ({ x, y, kind })));

const initialUi = sessionReducer(initialSessionState, snapshotOf(initialSim()));

export default function FlowSlide({ active = true }) {
  const [step, setStep] = useState(0);
  const [engineTick, setEngineTick] = useState(0);
  const [packets, setPackets] = useState([]);
  const [ui, setUi] = useState(initialUi);
  const [reduced, setReduced] = useState(0);
  const stepRef = useRef(0);
  const simRef = useRef(initialSim());
  const uiRef = useRef(initialUi);
  const timersRef = useRef(new Set());
  const seqRef = useRef(0);

  const later = useCallback((fn, ms) => {
    const id = setTimeout(() => { timersRef.current.delete(id); fn(); }, ms);
    timersRef.current.add(id);
  }, []);
  const clearLater = useCallback(() => {
    timersRef.current.forEach(clearTimeout);
    timersRef.current.clear();
  }, []);
  useEffect(() => clearLater, [clearLater]);

  const sendPacket = useCallback((kind, label, ms) => {
    seqRef.current += 1;
    const id = seqRef.current;
    setPackets((list) => [...list, { id, kind, label }]);
    later(() => setPackets((list) => list.filter((p) => p.id !== id)), ms + 120);
  }, [later]);

  const goTo = useCallback((target) => {
    const next = Math.max(0, Math.min(LAST, target));
    if (next === stepRef.current && target !== 0) return;
    if (next < stepRef.current || next === 0) {
      clearLater();
      setPackets([]);
      if (next < 3) { simRef.current = initialSim(); setEngineTick(0); }
      if (next < 5) { uiRef.current = initialUi; setUi(initialUi); setReduced(0); }
    }
    if (next === 2) sendPacket('rest', 'POST /control · play', REST_MS);
    stepRef.current = next;
    setStep(next);
  }, [clearLater, sendPacket]);

  // The engine runs from step 3; frames go on the wire from step 4 and are reduced into the page from step 5.
  const running = active && step >= 3;
  useEffect(() => {
    if (!running) return undefined;
    const id = setInterval(() => {
      const sim = advance(simRef.current);
      simRef.current = sim;
      setEngineTick(sim.tick);
      if (stepRef.current < 4) return;
      const frame = frameOf(sim);
      sendPacket('ws', `frame · t${sim.tick}`, WS_MS);
      if (stepRef.current < 5) return;
      later(() => {
        if (stepRef.current < 5) return;
        uiRef.current = sessionReducer(uiRef.current, frame);
        setUi(uiRef.current);
        setReduced((n) => n + 1);
      }, WS_MS);
    }, TICK_MS);
    return () => clearInterval(id);
  }, [running, sendPacket, later]);

  // Presentation clickers send PageDown / PageUp; keyboards use the arrows or Space.
  useEffect(() => {
    if (!active) return undefined;
    const onKey = (event) => {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      const el = event.target;
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(el?.tagName) || el?.isContentEditable) return;
      if (el?.tagName === 'BUTTON' && (event.key === ' ' || event.key === 'Enter')) return;
      if (['ArrowRight', 'PageDown', ' '].includes(event.key)) { event.preventDefault(); goTo(stepRef.current + 1); }
      else if (['ArrowLeft', 'PageUp'].includes(event.key)) { event.preventDefault(); goTo(stepRef.current - 1); }
      else if (event.key === 'Home') { event.preventDefault(); goTo(0); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [active, goTo]);

  // Step 0 shows everything evenly; after that the current step glows, earlier ones stay lit, later ones dim.
  const mark = (focusAt, onFrom = focusAt) => {
    if (step === 0) return '';
    if (step === focusAt) return ' is-focus';
    return step >= onFrom ? ' is-on' : ' is-dim';
  };
  const live = ui.tick > 0;
  const orders = ui.orders.slice(0, 4);
  const info = STEPS[step];

  return (
    <div className={`p5f s${step}`}>
      <header className="p5f-top">
        <div className="p5f-heading">
          <span className="p5f-kicker">Frontend</span>
          <h2>Connecting the User to the Simulation</h2>
        </div>
        <div className="p5f-nav">
          <button type="button" className="px-btn px-small" onClick={() => goTo(step - 1)} disabled={step === 0}>◀ Back</button>
          <span className="p5f-dots" aria-label={`Step ${step} of ${LAST}`}>
            {STEPS.slice(1).map((s, i) => (
              <button key={s.title} type="button" className={`p5f-dot${step >= i + 1 ? ' is-done' : ''}${step === i + 1 ? ' is-now' : ''}`}
                onClick={() => goTo(i + 1)} title={`${i + 1}. ${s.title}`}>{i + 1}</button>
            ))}
          </span>
          <button type="button" className="px-btn px-small px-primary" onClick={() => goTo(step + 1)} disabled={step === LAST}>Next ▶</button>
          <button type="button" className="px-btn px-small" onClick={() => goTo(0)}>↺ Reset</button>
        </div>
      </header>

      <div className="p5f-board">
        {/* Left: the React app in the browser */}
        <section className="p5f-col p5f-front">
          <div className="p5f-colhead"><b>React frontend</b><span>browser · interaction + visualization</span></div>
          <div className="p5f-app">
            <div className="p5f-app-bar">
              <i /><i /><i />
              <span>RoboWare · Session</span>
              <span className={`p5f-led${live ? ' is-live' : ''}`}>{live ? 'live' : 'paused'}</span>
            </div>
            <div className="p5f-app-body">
              <div className={`p5f-display${mark(5, 6)}`}>
                <svg className="p5f-map" viewBox={`-0.1 -0.1 ${GRID_W + 0.2} ${GRID_H + 0.2}`} preserveAspectRatio="xMidYMid meet" aria-label="Warehouse preview">
                  {MAP_CELLS.map((c) => (
                    <rect key={`${c.x},${c.y}`} x={c.x + 0.05} y={c.y + 0.05} width={0.9} height={0.9} rx={0.08} fill={CELL[c.kind]} />
                  ))}
                  {ui.robots.map((r) => (
                    <g key={r.id} className="p5f-bot" style={{ transform: `translate(${r.x + 0.5}px, ${r.y + 0.5}px)` }}>
                      <circle r="0.4" fill={ROBOT[r.id] ?? '#e7ecf2'} />
                      {r.carrying?.length > 0 && <rect x="-0.2" y="-0.2" width="0.4" height="0.4" fill="#201b13" />}
                    </g>
                  ))}
                </svg>
              </div>
              <div className="p5f-side">
                <button type="button" className={`p5f-play${mark(1, 1)}${step >= 2 ? ' is-pressed' : ''}`} onClick={() => { if (step < 2) goTo(step + 1); }}>
                  {step >= 2 ? '❚❚ Pause' : '▶ Play'}
                  {step === 1 && <span className="p5f-cursor" aria-hidden="true">➜</span>}
                </button>
                <div className={`p5f-stats${mark(5, 6)}`}>
                  <div><span>tick</span><b key={`t${ui.tick}`}>{ui.tick}</b></div>
                  <div><span>delivered</span><b key={`d${ui.stats?.delivered}`}>{ui.stats?.delivered ?? 0}</b></div>
                </div>
                <ul className={`p5f-orders${mark(5, 6)}`}>
                  {orders.map((o) => (
                    <li key={o.id} className={`is-${o.status}`}><span>#{o.id}</span><em>{o.status}</em></li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
          <div className="p5f-views">
            <span>4 views</span>
            {VIEWS.map((v) => <b key={v} className={v === 'Session' ? 'is-here' : ''}>{v}</b>)}
          </div>
        </section>

        {/* Center: the two channels, and the reducer that turns frames into page state */}
        <section className="p5f-wire">
          <div className={`p5f-lane is-rest${mark(2, 2)}`}>
            <div className="p5f-lane-head"><b>REST</b><span>HTTP · sends commands</span></div>
            <div className="p5f-track to-right">
              <i className="p5f-line" />
              {packets.filter((p) => p.kind === 'rest').map((p) => (
                <span key={p.id} className="p5f-packet" style={{ animationDuration: `${REST_MS}ms` }}>{p.label}</span>
              ))}
            </div>
            <code>POST /api/sessions/{'{id}'}/control</code>
          </div>

          <div className={`p5f-lane is-ws${mark(4, 4)}`}>
            <div className="p5f-lane-head"><b>WebSocket</b><span>stays open · live updates</span></div>
            <div className="p5f-track to-left">
              <i className="p5f-line" />
              {packets.filter((p) => p.kind === 'ws').map((p) => (
                <span key={p.id} className="p5f-packet" style={{ animationDuration: `${WS_MS}ms` }}>{p.label}</span>
              ))}
            </div>
            <code>WS /api/sessions/{'{id}'}/stream</code>
          </div>

          <div className={`p5f-reducer${mark(5, 6)}`}>
            <span className="p5f-reducer-out" aria-hidden="true">◀</span>
            <div className="p5f-reducer-box">
              <span className="p5f-drop" aria-hidden="true" />
              <code>sessionReducer(state, msg)</code>
              <small>frame in → new state out → React re-renders</small>
              <span className="p5f-reduced">
                <b key={reduced} className={reduced ? 'is-flash' : ''}>{reduced}</b> frames reduced
              </span>
            </div>
          </div>
        </section>

        {/* Right: the server */}
        <section className="p5f-col p5f-back">
          <div className="p5f-colhead"><b>Python backend</b><span>server · runs the simulation</span></div>
          <div className={`p5f-box is-api${mark(3, 2)}`}>
            <div className="p5f-box-title">FastAPI</div>
            <ul className="p5f-routes">
              <li className={step >= 2 ? 'is-hit' : ''}>POST /sessions/{'{id}'}/control</li>
              <li className={step >= 4 ? 'is-hit' : ''}>WS /sessions/{'{id}'}/stream</li>
            </ul>
          </div>
          <div className={`p5f-vlink${step >= 3 ? ' is-flow' : ''}`} aria-hidden="true"><i /></div>
          <div className={`p5f-box is-engine${mark(3, 3)}`}>
            <div className="p5f-box-title"><span className={`p5f-gear${running ? ' is-spin' : ''}`}>⚙</span>Simulation engine</div>
            <div className="p5f-tick">tick <b>{engineTick}</b></div>
            <ul className="p5f-jobs">
              <li>robots route with A* / Q-learning</li>
              <li>orders picked and delivered</li>
              <li>stats measured every tick</li>
            </ul>
          </div>
        </section>
      </div>

      <footer className="p5f-caption" aria-live="polite">
        <span className="p5f-step">{step === 0 ? 'overview' : `${step} / ${LAST}`}</span>
        <div>
          <b>{info.title}</b>
          <span>{info.text}</span>
        </div>
      </footer>
      {step === LAST && (
        <p className="p5f-point">
          <b>React</b> handles interaction and visualization · <b>Python</b> runs the warehouse ·
          <b> REST</b> sends commands · <b>WebSocket</b> delivers live updates · <b>the reducer</b> turns them into the screen
        </p>
      )}
    </div>
  );
}
