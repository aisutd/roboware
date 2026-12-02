import { useState } from 'react';
import { RobotPet } from '../../components/RobotPet';
import { ROBOT_COLORS } from '../../lib/pet';
import { CRITICAL_BATTERY, DISPATCH_MIN_BATTERY, LOW_BATTERY } from './engine';
import { LifecycleDiagram } from './LifecycleDiagram';
import { LifecycleScene } from './LifecycleScene';
import { TRAVEL, drain, initialLife, stepLife } from './lifecycle';
import { SPEEDS, pad, useTicker } from './shared';
import { Transport } from './Transport';

function Battery({ value }) {
  const tone = value < CRITICAL_BATTERY ? 'crit' : value < LOW_BATTERY ? 'low' : value < DISPATCH_MIN_BATTERY ? 'mid' : 'ok';
  return (
    <div className={`p3-battery is-${tone}`}>
      <div className="p3-batfill" style={{ height: `${value}%` }} />
      {[[DISPATCH_MIN_BATTERY, 'no new jobs'], [LOW_BATTERY, 'go charge'], [CRITICAL_BATTERY, 'top priority']].map(([v, label]) => (
        <div key={v} className={`p3-batmark${value < v ? ' is-crossed' : ''}`} style={{ bottom: `${v}%` }}>
          <b>{v}</b><span>{label}</span>
        </div>
      ))}
    </div>
  );
}

export default function LifecycleTab() {
  const [life, setLife] = useState(() => initialLife());
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(2);
  const ms = SPEEDS.find((s) => s.id === speed).ms;
  const step = () => setLife((s) => stepLife(s));
  useTicker(playing, ms, step);
  const robot = {
    id: 'R1', color: ROBOT_COLORS[0], status: life.status, battery: life.battery, order_id: life.job ? 'job' : null,
    carrying: life.carrying ? [{ sku: 'x' }] : [], heading: 0,
  };

  return (
    <div className="p3-life">
      <section className="demo-card p3-fsmcard">
        <div className="p3-stagehead">
          <div className="p3-tick"><span className="demo-label">tick</span><span className="demo-big">{pad(life.tick)}</span></div>
          <div className="p3-statebig">
            <span className="demo-label">status · 14 states</span>
            <span className={`p3-statename${TRAVEL.has(life.status) ? ' is-travel' : ''}`}>{life.status}</span>
          </div>
        </div>
        <LifecycleDiagram life={life} />
        <LifecycleScene life={life} ms={ms} />
        <Transport playing={playing} onToggle={() => setPlaying((p) => !p)} onStep={step}
          onReset={() => { setPlaying(false); setLife(initialLife()); }} speed={speed} onSpeed={setSpeed}>
          <button type="button" className="px-btn px-small px-danger" onClick={() => setLife((s) => drain(s))}>Drain −15%</button>
        </Transport>
      </section>

      <aside className="demo-card p3-lifeside">
        <div className="p3-lifebot">
          <div className="p3-bigpet"><RobotPet robot={robot} tick={life.tick} /></div>
          <div className="p3-batnum">
            <span className="demo-label">battery</span>
            <span className="demo-big">{life.battery.toFixed(0)}<small>%</small></span>
          </div>
        </div>
        <div className="p3-lifemid">
          <Battery value={life.battery} />
          <div className="p3-flags">
            <span className={`p3-flag${life.job ? ' is-on' : ''}`}>{life.job ? `${life.job} job` : 'no job'}</span>
            <span className={`p3-flag${life.carrying ? ' is-on' : ''}`}>carrying</span>
            <span className={`p3-flag is-warn${life.chargeAfter ? ' is-on' : ''}`}>charge after task</span>
            <span className={`p3-flag is-bad${life.critical ? ' is-on' : ''}`}>top priority</span>
          </div>
        </div>
        <ol className="p3-events">
          {life.events.map((e) => <li key={`${e.tick}-${e.text}`} className={`is-${e.tone}`}><b>{pad(e.tick)}</b>{e.text}</li>)}
        </ol>
      </aside>
    </div>
  );
}
