import { useEffect, useRef, useState } from 'react';
import { RobotPet } from '../../components/RobotPet';
import { SpeechBubble } from '../../components/RobotBubbles';
import { BUBBLE_TICKS, chatterFrom } from '../../lib/chatter';
import { ROBOT_COLORS, petMood } from '../../lib/pet';
import { ROBOT_NAMES } from '../../lib/robotNames';
import { TICK_SECONDS } from '../../lib/pixelArt';
import { crew } from './helpers';

// One robot per state the backend can send; the face and pose come from the real petMood/botTask.
const STATES = [
  { label: 'idle', robot: { status: 'idle', order_id: 'O7' }, event: 'order_assigned' },
  { label: 'travelling', robot: { status: 'to_pick', heading: 0 }, event: 'order_assigned' },
  { label: 'picking', robot: { status: 'picking' }, event: 'picked' },
  { label: 'carrying', robot: { status: 'to_pack', heading: 90, package_id: 'P3' }, event: 'packed' },
  { label: 'packing', robot: { status: 'packing' }, event: 'packed' },
  { label: 'lifting', robot: { status: 'loading' }, event: 'pallet_loaded' },
  { label: 'charging', robot: { status: 'charging' }, event: 'charged' },
  { label: 'low battery', robot: { status: 'to_charger', battery: 14, heading: 180 }, event: 'to_charger' },
  { label: 'yielding', robot: { status: 'to_pick', yielding: true }, event: 'fallback' },
  { label: 'cheering', robot: { status: 'to_dock', heading: 270 }, cheer: true, event: 'delivered' },
  { label: 'asleep', robot: { status: 'idle' } },
].map((s, i) => ({ ...s, robot: { id: `R${i + 1}`, x: i, y: 0, battery: 80, color: ROBOT_COLORS[i % ROBOT_COLORS.length], ...s.robot } }));
const ROBOTS = STATES.map((s) => s.robot);
const SEEDS = ['session-1', 'demo-day', 'warehouse-7', 'night-shift', 'RoboWare'];

// The event schedule: which cards report their moment on a given tick (a fixed pattern, not random).
const eventsAt = (tick) => STATES.filter((s, i) => s.event && (tick + i * 2) % 4 === 0).map((s) => ({ type: s.event, robot: s.robot.id }));

export function PetsSection() {
  const [live, setLive] = useState(true);
  const [sim, setSim] = useState({ tick: 0, chatter: {}, log: [] });
  const [seedIndex, setSeedIndex] = useState(0);
  const simRef = useRef(sim);

  useEffect(() => {
    if (!live) return undefined;
    const timer = setInterval(() => {
      const prev = simRef.current;
      const tick = prev.tick + 1;
      const events = eventsAt(tick);
      const { chatter } = chatterFrom({ previous: prev.chatter, events, prevRobots: ROBOTS, robots: ROBOTS, tick });
      const lines = events.map((e) => ({ tick, robot: e.robot, type: e.type, said: chatter[e.robot]?.tick === tick ? chatter[e.robot].text : null }));
      const next = { tick, chatter, log: [...lines.reverse(), ...prev.log].slice(0, 6) };
      simRef.current = next;
      setSim(next);
    }, TICK_SECONDS * 1000);
    return () => clearInterval(timer);
  }, [live]);

  const rewind = () => { const zero = { tick: 0, chatter: {}, log: [] }; simRef.current = zero; setSim(zero); };
  const seed = SEEDS[seedIndex];
  const team = crew(seed);
  const talking = Object.values(sim.chatter).filter((c) => sim.tick - c.tick < BUBBLE_TICKS).length;

  return (
    <div className="p6-pets">
      <div className="p6-pets-left">
        <div className="demo-controls">
          <button type="button" className="px-btn px-small px-toggle" aria-pressed={live} onClick={() => setLive((v) => !v)}><span className="px-led" />live chatter</button>
          <button type="button" className="px-btn px-small" onClick={rewind}>rewind to tick 0</button>
          <span className="p6-pill">tick <b>{sim.tick}</b></span>
          <span className="p6-pill">talking <b>{talking}</b>/2</span>
          <span className="p6-pill p6-dim">hash(id : tick : kind) % 100 &lt; chance</span>
        </div>
        <div className="p6-pet-grid">
          {STATES.map((s) => {
            const c = sim.chatter[s.robot.id];
            const speaking = c && sim.tick - c.tick < BUBBLE_TICKS;
            const mood = petMood(s.robot, s.cheer ? { tick: 0 } : null, 0);
            return (
              <div key={s.robot.id} className={`p6-pet-card ${speaking ? 'is-speaking' : ''}`} style={{ '--robot': s.robot.color }}>
                <div className="p6-pet">
                  {speaking && <SpeechBubble chatter={c} />}
                  <RobotPet robot={s.robot} cheer={s.cheer ? { tick: 0 } : null} tick={0} />
                </div>
                <div className="p6-pet-state">{s.label}</div>
                <div className="p6-pet-mood">{s.robot.id} · {mood}</div>
              </div>
            );
          })}
          <div className="p6-pet-card p6-log">
            <div className="demo-label">events → speech</div>
            {sim.log.length === 0 && <div className="p6-dim">waiting…</div>}
            {sim.log.map((l) => (
              <div key={`${l.tick}-${l.robot}`} className={`p6-log-line ${l.said ? 'is-said' : ''}`}>
                <span className="p6-num">t{l.tick}</span> {l.robot} <span className="p6-dim">{l.type}</span> {l.said ? `“${l.said}”` : '·'}
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="demo-card p6-crew">
        <div className="p6-crew-head">
          <div className="demo-label">names · seed “{seed}”</div>
          <button type="button" className="px-btn px-small px-primary" onClick={() => setSeedIndex((i) => (i + 1) % SEEDS.length)}>new session</button>
        </div>
        <NameRing team={team} />
        <div className="p6-formula">start + 7(n−1) mod 40 · <b>gcd(7, 40) = 1</b></div>
        <div className="p6-crew-list">
          {team.map((r, i) => (
            <div key={r.id} className="p6-crew-row" style={{ '--robot': ROBOT_COLORS[i] }}>
              <span className="p6-crew-pet"><RobotPet robot={{ id: r.id, status: 'idle', order_id: 'x', battery: 90, color: ROBOT_COLORS[i] }} tick={0} /></span>
              <span className="p6-crew-id">{r.id}</span>
              <span className="p6-crew-name">{r.name}</span>
              <span className="p6-crew-slot">#{r.index}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

// The 40 names as a ring; the crew's picks are lit and joined in robot order (jumps of 7).
function NameRing({ team }) {
  const R = 100;
  const at = (i) => {
    const a = (i / ROBOT_NAMES.length) * Math.PI * 2 - Math.PI / 2;
    return [Math.cos(a) * R, Math.sin(a) * R];
  };
  const picked = new Map(team.map((r, i) => [r.index, i]));
  const chord = team.map((r) => at(r.index).map((v) => v.toFixed(1)).join(',')).join(' ');
  return (
    <svg className="p6-ring" viewBox="-150 -128 300 256" aria-label="Name ring">
      <polyline className="p6-ring-chord" points={chord} />
      {ROBOT_NAMES.map((name, i) => {
        const [x, y] = at(i);
        const n = picked.get(i);
        const on = n !== undefined;
        const [lx, ly] = [x * 1.2, y * 1.16];
        return (
          <g key={name}>
            <rect className={`p6-ring-dot ${on ? 'is-on' : ''}`} x={x - (on ? 5 : 3)} y={y - (on ? 5 : 3)} width={on ? 10 : 6} height={on ? 10 : 6}
              style={on ? { fill: ROBOT_COLORS[n] } : undefined} />
            {on && <text className="p6-ring-label" x={lx} y={ly + 3} textAnchor={Math.abs(lx) < 12 ? 'middle' : lx > 0 ? 'start' : 'end'} style={{ fill: ROBOT_COLORS[n] }}>{name}</text>}
            {on && <text className="p6-ring-n" x={x} y={y + 2.6} textAnchor="middle">{n + 1}</text>}
          </g>
        );
      })}
      <text className="p6-ring-mid" x="0" y="-4" textAnchor="middle">40</text>
      <text className="p6-ring-mid-sub" x="0" y="12" textAnchor="middle">names</text>
    </svg>
  );
}
