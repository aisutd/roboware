// Part 6 slide: what the user sees in real time, and how they change it. A real session streams into the app's
// own WarehouseMapCanvas, robot faces and van scheduling; every layer and decorative effect has its own switch.
//   1. The live map in 3 layers: CSS grid floor, SVG paths + footprints, robot buttons (explode to see them apart).
//   2. Robot identity at a glance: face, name, battery and status per robot.
//   3. Clean execution and switches: vans never share a door; decorative effects turn off one by one.
import './livingMap.css';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { RobotPet } from '../../components/RobotPet';
import { WarehouseMapCanvas } from '../../components/WarehouseMapCanvas';
import { useSessionSounds } from '../../hooks/useSessionSounds';
import { useSessionStream } from '../../hooks/useSessionStream';
import { batteryColor } from '../../lib/battery';
import { BUBBLE_TICKS } from '../../lib/chatter';
import { findShippingZones } from '../../lib/grid';
import { petMood } from '../../lib/pet';
import { TICK_SECONDS } from '../../lib/pixelArt';
import { robotName } from '../../lib/robotNames';
import { STATUS_TEXT } from '../../lib/robotStatus';
import { DOOR_CLEAR_SECONDS, VAN_SECONDS, vansOverlap } from '../../lib/shipments';
import { sound } from '../../lib/sound';
import { useDemoSession } from '../useDemoSession';

const SESSION_BODY = {
  layout_id: 'default',
  robot_count: 5,
  routing_mode: 'astar',
  stop: { type: 'manual', value: null },
  orders: { rate_per_100: 14, rush_fraction: 0.1, seed: 7, size_weights: [60, 30, 10] },
};

const RICH = { bubbles: true, trails: true, paths: true, vans: true, motion: true, sound: false };
const SIMPLE = { bubbles: false, trails: false, paths: false, vans: false, motion: false, sound: false };
const SWITCHES = [
  { key: 'bubbles', label: 'Speech bubbles', note: 'robots chat about their work' },
  { key: 'trails', label: 'Footprints', note: 'fading trail behind each robot' },
  { key: 'paths', label: 'Planned paths', note: 'dashed route to the next stop' },
  { key: 'vans', label: 'Trucks & vans', note: 'receiving and delivery traffic' },
  { key: 'motion', label: 'Animation', note: 'off = reduced motion' },
  { key: 'sound', label: 'Sound effects', note: 'Web Audio · max 2 voices at once' },
];
const LAYERS = [
  { key: 'robots', label: 'Robots', tech: 'buttons · CSS glide' },
  { key: 'overlay', label: 'Paths & footprints', tech: 'SVG overlay' },
  { key: 'floor', label: 'Floor', tech: 'CSS grid · 56 px tile, 4 px gap' },
];
const MOOD_TEXT = { happy: 'happy', focus: 'focused', tired: 'tired', charge: 'charging', surprised: 'surprised', walk: 'on the move', snooze: 'asleep', idle: 'idle' };
const WINDOW = [-3, 5]; // seconds shown on the door timeline, around "now"

const savedSfx = () => {
  try { return JSON.parse(localStorage.getItem('roboware.audio') ?? '{}').sfx ?? true; } catch { return true; }
};

export function LivingMapSlide() {
  const { sessionId, phase, error, start: startSession, stop } = useDemoSession(SESSION_BODY);
  const [state] = useSessionStream(sessionId);
  const [selected, setSelected] = useState(null);
  const [layers, setLayers] = useState({ floor: true, overlay: true, robots: true });
  const [exploded, setExploded] = useState(false);
  const [fx, setFx] = useState(RICH);
  const vanIds = useRef(new Set());
  const [vanTotal, setVanTotal] = useState(0);
  const [overlaps, setOverlaps] = useState(0);

  // Leaving the slide gives the sound switch back to the user's saved setting (the hook stops the session).
  useEffect(() => () => sound.setSfxEnabled(savedSfx()), []);

  const start = () => {
    vanIds.current = new Set();
    setVanTotal(0);
    setOverlaps(0);
    setSelected(null);
    startSession();
  };

  const live = phase === 'live' && Boolean(state.layout);
  useSessionSounds({
    events: state.events, status: live ? 'running' : 'paused', ready: live && state.connected,
    prefs: { music: false, sfx: fx.sound }, chatter: fx.bubbles ? state.robotChatter : null, tick: state.tick, quietRobotId: selected,
  });

  // Count every van that leaves, and every frame in which two vans would share a door (should stay 0).
  useEffect(() => {
    let added = 0;
    for (const van of state.shipments) {
      if (!vanIds.current.has(van.id)) { vanIds.current.add(van.id); added += 1; }
    }
    if (added) setVanTotal(vanIds.current.size);
    if (vansOverlap(state.shipments)) setOverlaps((n) => n + 1);
  }, [state.shipments]);

  const names = useMemo(() => Object.fromEntries(state.robots.map((r) => [r.id, robotName(r.id, sessionId ?? '')])),
    [state.robots, sessionId]);
  const toggleFx = (key) => setFx((prev) => ({ ...prev, [key]: !prev[key] }));
  const toggleLayer = (key) => setLayers((prev) => ({ ...prev, [key]: !prev[key] }));
  const pick = useCallback((id) => setSelected((cur) => (cur === id ? null : id)), []);
  const preset = fx.bubbles && fx.trails && fx.paths && fx.vans && fx.motion ? 'rich'
    : !fx.bubbles && !fx.trails && !fx.paths && !fx.vans && !fx.motion ? 'simple' : 'custom';

  const mapClass = ['p6l-map', exploded && 'is-exploded', !layers.floor && 'hide-floor', !layers.overlay && 'hide-overlay',
    !layers.robots && 'hide-robots'].filter(Boolean).join(' ');

  return (
    <div className={`p6l${fx.motion ? '' : ' is-calm'}`}>
      <header className="p6l-top">
        <div className="p6l-heading">
          <span className="p6l-kicker">Experience</span>
          <h2>What the user sees, live, and how they change it</h2>
        </div>
        <div className="p6l-run">
          {phase === 'live'
            ? <button type="button" className="px-btn px-small" onClick={stop}>■ Stop</button>
            : <button type="button" className="px-btn px-small px-primary" onClick={start} disabled={phase === 'starting'}>▶ {phase === 'idle' ? 'Run live warehouse' : 'Run again'}</button>}
          <span className={`p6l-status is-${live ? 'live' : phase}`}><i />{live ? `live · tick ${state.tick}` : phase === 'starting' ? 'starting' : error ? 'error' : 'offline'}</span>
          {error && <span className="p6l-error">{error}</span>}
        </div>
      </header>

      <div className="p6l-board">
        {/* 1. The live map, in its three layers */}
        <section className="p6l-panel p6l-mapcard">
          <h3><b>1</b>Live map: three layers</h3>
          <div className={mapClass}>
            {state.layout ? (
              <WarehouseMapCanvas
                layout={state.layout}
                robots={state.robots}
                stations={state.stations}
                stock={state.stock}
                selectedRobotId={selected}
                onSelectRobot={(id) => setSelected(id)}
                layers={{ paths: fx.paths && layers.overlay }}
                flashToken={state.tick}
                robotCheers={state.robotCheers}
                robotChatter={fx.bubbles ? state.robotChatter : null}
                robotReactions={state.robotReactions}
                robotTrails={fx.trails && layers.overlay ? state.robotTrails : null}
                receiving={fx.vans ? state.receiving : null}
                shipments={fx.vans ? state.shipments : null}
                paused={!live}
                robotNames={names}
                routingMode="astar"
                overlay
                minimap={false}
                wheelZoom={false}
              />
            ) : (
              <div className="p6l-empty">
                <button type="button" className="px-btn px-primary" onClick={start} disabled={phase === 'starting'}>▶ Run live warehouse</button>
                <span>Starts a real session on the built-in warehouse</span>
              </div>
            )}
            {exploded && state.layout && (
              <div className="p6l-strata" aria-hidden="true">
                {LAYERS.map((l) => <span key={l.key} className={`p6l-stratum s-${l.key}`}><b>{l.label}</b>{l.tech}</span>)}
              </div>
            )}
          </div>
          <div className="p6l-layerbar">
            {LAYERS.map((l) => (
              <button key={l.key} type="button" className={`p6l-chip s-${l.key}`} aria-pressed={layers[l.key]} onClick={() => toggleLayer(l.key)}>
                <i /><b>{l.label}</b><span>{l.tech}</span>
              </button>
            ))}
            <button type="button" className="px-btn px-small px-toggle p6l-explode" aria-pressed={exploded} onClick={() => setExploded((v) => !v)} disabled={!state.layout}>
              <span className="px-led" />Explode layers
            </button>
          </div>
        </section>

        {/* 2. Who each robot is, at a glance */}
        <section className="p6l-panel p6l-fleet">
          <h3><b>2</b>Robot identity at a glance</h3>
          <div className="p6l-bots">
            {state.robots.map((r) => {
              const mood = petMood(r, state.robotCheers[r.id], state.tick);
              const line = state.robotChatter[r.id];
              const talking = fx.bubbles && line && state.tick - line.tick < BUBBLE_TICKS;
              return (
                <button key={r.id} type="button" className={`p6l-bot${selected === r.id ? ' is-sel' : ''}`} style={{ '--robot': r.color }}
                  aria-pressed={selected === r.id} onClick={() => pick(r.id)}>
                  <span className="p6l-face"><RobotPet robot={r} cheer={state.robotCheers[r.id]} tick={state.tick} /></span>
                  <span className="p6l-bot-main">
                    <span className="p6l-bot-name">{names[r.id]}<em>{r.id}</em></span>
                    <span className="p6l-batt">
                      <span className="p6l-batt-bar"><i style={{ width: `${Math.max(0, Math.min(100, r.battery))}%`, background: batteryColor(r.battery) }} /></span>
                      <b>{Math.round(r.battery)}%</b>
                    </span>
                    <span className="p6l-bot-status">{STATUS_TEXT[r.status] ?? r.status.replaceAll('_', ' ')}</span>
                    {talking && <span className="p6l-said">“{line.text}”</span>}
                  </span>
                  <span className={`p6l-mood m-${mood}`}>{MOOD_TEXT[mood] ?? mood}</span>
                </button>
              );
            })}
            {!state.robots.length && <div className="p6l-wait">The fleet appears here when the warehouse runs.</div>}
          </div>
          <p className="p6l-note">Face = a pure function of the robot’s state. Click a robot to select it on the map.</p>
        </section>

        {/* 3. Clean execution, and the switches */}
        <section className="p6l-panel p6l-logistics">
          <h3><b>3</b>Clean execution &amp; switches</h3>
          <DoorBoard layout={state.layout} shipments={state.shipments} tick={state.tick} />
          <div className="p6l-vanstats">
            <span><b>{vanTotal}</b> vans sent</span>
            <span className={overlaps ? 'is-bad' : 'is-ok'}><b>{overlaps}</b> door overlaps</span>
          </div>

          <div className="p6l-switches">
            <div className="p6l-presets" role="group" aria-label="Preset">
              <button type="button" className="px-btn px-small px-toggle" aria-pressed={preset === 'simple'} onClick={() => setFx((p) => ({ ...SIMPLE, sound: p.sound }))}>Simple</button>
              <button type="button" className="px-btn px-small px-toggle" aria-pressed={preset === 'rich'} onClick={() => setFx((p) => ({ ...RICH, sound: p.sound }))}>Rich</button>
            </div>
            {SWITCHES.map((s) => (
              <button key={s.key} type="button" role="switch" aria-checked={fx[s.key]} className="p6l-switch" onClick={() => toggleFx(s.key)}>
                <span className="p6l-knob" aria-hidden="true"><i /></span>
                <span className="p6l-switch-text"><b>{s.label}</b><small>{s.note}</small></span>
              </button>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}

// Each delivery door as a lane; each van as a bar for the time it holds that door. Bars on one lane never overlap.
function DoorBoard({ layout, shipments, tick }) {
  const doors = useMemo(() => (layout ? findShippingZones(layout.cells).filter((z) => z.side).flatMap((z) => z.mouth) : []), [layout]);
  const now = tick * TICK_SECONDS;
  const span = WINDOW[1] - WINDOW[0];
  const pct = (seconds) => ((seconds - now - WINDOW[0]) / span) * 100;
  return (
    <div className="p6l-doors">
      <div className="p6l-doors-head"><span>Delivery doors</span><span>a van holds its door {DOOR_CLEAR_SECONDS}s</span></div>
      {!doors.length && <div className="p6l-wait">Doors appear when the warehouse runs.</div>}
      <div className="p6l-lanes">
        {doors.map((door, i) => (
          <div key={door.join(',')} className="p6l-lane">
            <span className="p6l-lane-name">D{i + 1}</span>
            <span className="p6l-lane-track">
              {shipments.filter((v) => v.door[0] === door[0] && v.door[1] === door[1]).map((v) => {
                const startAt = v.tick * TICK_SECONDS + v.delay;
                const left = pct(startAt);
                const hold = (DOOR_CLEAR_SECONDS / span) * 100;
                const gone = now > startAt + VAN_SECONDS;
                return (
                  <i key={v.id} className={`p6l-van${v.delay > 0 ? ' is-waited' : ''}${gone ? ' is-gone' : ''}`}
                    style={{ left: `${left}%`, width: `${hold}%` }} title={v.delay > 0 ? `waited ${v.delay}s for a free door` : 'left at once'} />
                );
              })}
            </span>
          </div>
        ))}
        {doors.length > 0 && <span className="p6l-now" style={{ left: `calc(36px + (100% - 36px) * ${(-WINDOW[0] / span).toFixed(3)})` }}><em>now</em></span>}
      </div>
    </div>
  );
}
