import { useState } from 'react';
import { RobotPet } from '../../components/RobotPet';
import { sameCell } from './engine';
import { SPEEDS, pad, useTicker, useWidth } from './shared';
import { TRAFFIC_ROWS, createTraffic, stepTraffic } from './traffic';
import { Transport } from './Transport';

const SEED = 42;
const STRIP = 36;
const hue = (h) => `hsl(${parseInt(h.slice(0, 4), 16) % 360} 62% 58%)`;

function MiniBoard({ run, cell, glide, tone }) {
  const { world } = run;
  return (
    <div className={`p3-board p3-mini is-${tone}`} style={{ width: TRAFFIC_ROWS[0].length * cell, height: TRAFFIC_ROWS.length * cell, '--cell': `${cell}px`, '--glide': `${glide}ms` }}>
      {TRAFFIC_ROWS.map((row, y) => [...row].map((ch, x) => (
        <div key={`${x},${y}`} className={ch === '#' ? 'p3-wall' : 'p3-floor'} style={{ left: x * cell, top: y * cell, width: cell, height: cell }} />
      )))}
      {world.robots.map((r) => (
        <div key={`t${r.id}`} className="p3-target is-small" style={{ left: r.target[0] * cell, top: r.target[1] * cell, width: cell, height: cell, '--c': r.color }} />
      ))}
      {world.robots.map((r) => (
        <div key={r.id} className={`p3-robot${r.yielding ? ' is-waiting' : ''}`}
          style={{ width: cell, height: cell, transform: `translate(${r.pos[0] * cell}px, ${r.pos[1] * cell}px)`, '--c': r.color }}>
          <RobotPet robot={{ id: r.id, color: r.color, status: sameCell(r.pos, r.target) ? 'idle' : 'to_pick', order_id: 'demo', battery: 90, yielding: r.yielding, heading: r.heading }} tick={world.tick} />
        </div>
      ))}
    </div>
  );
}

export default function SeedTab() {
  const [seedB, setSeedB] = useState(SEED);
  const [runs, setRuns] = useState(() => ({ a: createTraffic(SEED), b: createTraffic(SEED) }));
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(2);
  const [wrapRef, width] = useWidth(900);
  const ms = SPEEDS.find((s) => s.id === speed).ms;
  const step = () => setRuns((r) => ({ a: stepTraffic(r.a), b: stepTraffic(r.b) }));
  useTicker(playing, ms, step);
  const restart = (b = seedB) => { setRuns({ a: createTraffic(SEED), b: createTraffic(b) }); };
  const changeSeed = (b) => { setSeedB(b); restart(b); };

  const { a, b } = runs;
  const n = a.trace.length;
  const firstDiff = a.trace.findIndex((h, i) => h !== b.trace[i]);
  const startDiffers = JSON.stringify(a.world.robots.map((r) => r.pos)) !== JSON.stringify(b.world.robots.map((r) => r.pos)) && n === 0;
  const diverged = firstDiff >= 0 || startDiffers;
  const cell = Math.max(18, Math.min(36, Math.floor((width - 40) / 2 / TRAFFIC_ROWS[0].length)));
  const glide = Math.round(Math.min(ms * 0.55, 500));
  const from = Math.max(0, n - STRIP);
  const cols = Array.from({ length: STRIP }, (_, i) => from + i);
  const fp = (run) => (run.trace.length ? run.trace[run.trace.length - 1] : '--------');

  return (
    <div className="p3-seed">
      <div className="p3-seedtop">
        <div className="demo-card p3-seedstat">
          <span className="demo-label">tick</span>
          <span className="demo-big">{pad(n)}</span>
        </div>
        <div className={`p3-verdict ${n === 0 && !diverged ? 'is-idle' : diverged ? 'is-bad' : 'is-good'}`}>
          {n === 0 && !diverged && 'press play: two runs, one seed'}
          {n > 0 && !diverged && <>IDENTICAL · {n}/{n} ticks</>}
          {diverged && <>DIVERGED {firstDiff >= 0 ? `at tick ${firstDiff + 1}` : 'from tick 0'}</>}
        </div>
        <div className="demo-controls">
          <button type="button" className="px-btn px-small px-toggle" aria-pressed={seedB === SEED} onClick={() => changeSeed(SEED)}>
            <span className="px-led" />B: seed {SEED}
          </button>
          <button type="button" className="px-btn px-small px-toggle" aria-pressed={seedB !== SEED} onClick={() => changeSeed(SEED + 1)}>
            <span className="px-led" />B: seed {SEED + 1}
          </button>
        </div>
      </div>

      <div className="p3-twins" ref={wrapRef}>
        {[['A', a, SEED], ['B', b, seedB]].map(([name, run, seed]) => (
          <div key={name} className="demo-card p3-twin">
            <div className="p3-twinhead">
              <span className="p3-runname">RUN {name}</span>
              <span className="p3-seedchip">seed <b>{seed}</b></span>
              <span className="p3-fp" style={{ '--h': run.trace.length ? hue(fp(run)) : 'var(--ink-3)' }}><i />{fp(run)}</span>
              <span className="p3-jobs"><b>{run.jobs}</b> jobs</span>
            </div>
            <MiniBoard run={run} cell={cell} glide={glide} tone={diverged && name === 'B' ? 'bad' : 'good'} />
          </div>
        ))}
      </div>

      <div className="demo-card p3-trace">
        <div className="demo-label">state fingerprint per tick</div>
        <div className="p3-tracegrid" style={{ '--cols': STRIP }}>
          <span className="p3-trlabel">A</span>
          {cols.map((i) => <i key={`a${i}`} className={i < n ? 'on' : ''} style={i < n ? { background: hue(a.trace[i]) } : undefined} />)}
          <span className="p3-trlabel">B</span>
          {cols.map((i) => <i key={`b${i}`} className={i < n ? 'on' : ''} style={i < n ? { background: hue(b.trace[i]) } : undefined} />)}
          <span className="p3-trlabel">=</span>
          {cols.map((i) => (
            <b key={`m${i}`} className={i < n ? (a.trace[i] === b.trace[i] ? 'ok' : 'no') : ''}>{i < n ? (a.trace[i] === b.trace[i] ? '✓' : '✗') : ''}</b>
          ))}
        </div>
        <Transport playing={playing} onToggle={() => setPlaying((p) => !p)} onStep={step}
          onReset={() => { setPlaying(false); restart(); }} speed={speed} onSpeed={setSpeed} />
      </div>
    </div>
  );
}
