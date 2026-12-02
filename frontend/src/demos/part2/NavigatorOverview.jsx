// Part 2 overview: visuals only (the speaker explains). Two views, as in the speaker's design:
//   Search & learning: a policy grid (an arrow in every cell, a robot stepping to the goal), A* and Q-learning
//                      cards, and the model's size for the real built-in floor.
//   Routing & validation: the three routing modes, the fallback guards and the acceptance targets.
import './navigator.css';
import { useEffect, useMemo, useState } from 'react';
import { DEFAULT_HYPERPARAMETERS } from '../../lib/hyperparameters';

// A small floor like the speaker's: # = rack. Goal G and robot R as in the design.
const GRID = [
  '..........',
  '..##..##..',
  '..##..##..',
  '..........',
  '..##..##..',
  '..........',
];
const W = GRID[0].length;
const H = GRID.length;
const GOAL = [8, 1];
const START = [0, 5];
const MOVES = [[0, -1, '↑'], [1, 0, '→'], [0, 1, '↓'], [-1, 0, '←']];
const open = (x, y) => GRID[y]?.[x] === '.';

// A converged policy: every cell points to the neighbour closest to the goal (breadth-first distances).
function buildPolicy() {
  const dist = new Map([[`${GOAL[0]},${GOAL[1]}`, 0]]);
  const queue = [GOAL];
  while (queue.length) {
    const [x, y] = queue.shift();
    for (const [dx, dy] of MOVES) {
      const n = [x + dx, y + dy];
      if (!open(...n) || dist.has(`${n[0]},${n[1]}`)) continue;
      dist.set(`${n[0]},${n[1]}`, dist.get(`${x},${y}`) + 1);
      queue.push(n);
    }
  }
  const arrow = new Map();
  for (let y = 0; y < H; y += 1) {
    for (let x = 0; x < W; x += 1) {
      if (!open(x, y) || (x === GOAL[0] && y === GOAL[1])) continue;
      let best = null;
      for (const [dx, dy, glyph] of MOVES) {
        const d = dist.get(`${x + dx},${y + dy}`);
        if (d !== undefined && (!best || d < best.d)) best = { d, dx, dy, glyph };
      }
      if (best) arrow.set(`${x},${y}`, best);
    }
  }
  const route = [START];
  let at = START;
  while (at[0] !== GOAL[0] || at[1] !== GOAL[1]) {
    const a = arrow.get(`${at[0]},${at[1]}`);
    at = [at[0] + a.dx, at[1] + a.dy];
    route.push(at);
  }
  return { arrow, route };
}
const POLICY = buildPolicy();

function PolicyGrid({ step, everyCell, mode = 'policy' }) {
  const onRoute = new Map(POLICY.route.slice(0, -1).map(([x, y], i) => [`${x},${y}`, i]));
  const robot = POLICY.route[Math.min(step, POLICY.route.length - 1)];
  return (
    <div className={`p2o-grid is-${mode}`} style={{ gridTemplateColumns: `repeat(${W}, 1fr)` }}>
      {GRID.flatMap((row, y) => [...row].map((c, x) => {
        const key = `${x},${y}`;
        const isGoal = x === GOAL[0] && y === GOAL[1];
        const isRobot = x === robot[0] && y === robot[1];
        const i = onRoute.get(key);
        const route = i !== undefined;
        const passed = route && i < step;
        const a = POLICY.arrow.get(key);
        const showArrow = mode === 'policy' && a && (route || everyCell) && !isRobot;
        const cls = ['p2o-cell', c === '#' ? 'is-rack' : '', route ? 'is-route' : '', passed ? 'is-passed' : '', isGoal ? 'is-goal' : ''].join(' ');
        return (
          <span key={key} className={cls}>
            {showArrow && <i className={route ? '' : 'is-faint'}>{a.glyph}</i>}
            {mode === 'path' && route && !isRobot && <b className="p2o-dot" />}
            {isGoal && !isRobot && 'G'}
            {isRobot && <span className="p2o-robot">R</span>}
          </span>
        );
      }))}
    </div>
  );
}

const MODES = [
  { id: 'astar', label: 'A*', kicker: 'Exact search', title: 'Follow the A* path' },
  { id: 'q_only', label: 'Q-only', kicker: 'Greedy policy', title: 'Take the best Q move' },
  { id: 'hybrid', label: 'Hybrid', kicker: 'Confidence gate', title: 'Q only when it clearly leads' },
];
const GUARDS = [['Untrained', 'no Q-table for the goal'], ['Wall', 'best move hits a rack'], ['Loop', 'same cell a 3rd time']];
const TARGETS = [['<10%', 'fallback · trained model'], ['≥30%', 'fallback · undertrained model'], ['≥85%', 'of A* throughput kept']];
const HYBRID_MARGIN = 0.5; // backend SimulationConfig.hybrid_margin default
// Two Q rows for the hybrid gate: one clear leader, one too close to call.
const GATES = [
  { values: [1.2, 4.6, 0.3, 2.1], verdict: 'Q move' },
  { values: [3.3, 3.5, 0.4, 1.1], verdict: 'A* step' },
];

function HybridGate() {
  const [i, setI] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setI((n) => (n + 1) % GATES.length), 2600);
    return () => clearInterval(t);
  }, []);
  const { values, verdict } = GATES[i];
  const sorted = [...values].sort((a, b) => b - a);
  const lead = sorted[0] - sorted[1];
  const max = Math.max(...values);
  return (
    <div className="p2o-gate" key={i}>
      {MOVES.map(([, , glyph], k) => (
        <div key={glyph} className={`p2o-bar${values[k] === max ? ' is-best' : ''}`}>
          <span>{glyph}</span>
          <i style={{ width: `${(values[k] / 5) * 100}%` }} />
          <b>{values[k].toFixed(1)}</b>
        </div>
      ))}
      <div className={`p2o-verdict ${lead >= HYBRID_MARGIN ? 'is-q' : 'is-astar'}`}>
        lead <b>{lead.toFixed(1)}</b> {lead >= HYBRID_MARGIN ? '≥' : '<'} 0.5 → <strong>{verdict}</strong>
      </div>
    </div>
  );
}

function ModeVisual({ mode }) {
  if (mode === 'astar') return <PolicyGrid step={0} mode="path" />;
  if (mode === 'q_only') {
    return (
      <div className="p2o-qonly">
        <PolicyGrid step={0} everyCell={false} />
        <div className="p2o-guards">
          {GUARDS.map(([name, note]) => <span key={name}><b>{name}</b><small>{note}</small></span>)}
          <em>→ A* for the rest of the trip</em>
        </div>
      </div>
    );
  }
  return <HybridGate />;
}

export function NavigatorOverview() {
  const [view, setView] = useState('learn');
  const [step, setStep] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [everyCell, setEveryCell] = useState(true);
  const [mode, setMode] = useState('hybrid');
  const [floor, setFloor] = useState(null);
  const last = POLICY.route.length - 1;

  useEffect(() => {
    let alive = true;
    fetch('/api/layouts/default').then((r) => (r.ok ? r.json() : null)).then((d) => { if (alive && d) setFloor(d); }).catch(() => {});
    return () => { alive = false; };
  }, []);

  useEffect(() => {
    if (!playing) return undefined;
    const t = setInterval(() => setStep((s) => {
      if (s >= last) { setPlaying(false); return s; }
      return s + 1;
    }), 380);
    return () => clearInterval(t);
  }, [playing, last]);

  const hp = DEFAULT_HYPERPARAMETERS;
  const size = useMemo(() => {
    if (!floor) return null;
    const tables = floor.destinations.length;
    return { tables, cells: floor.width * floor.height, w: floor.width, h: floor.height, q: tables * floor.width * floor.height * 4 };
  }, [floor]);

  return (
    <div className="p2o">
      <div className="p2o-switch" role="tablist">
        {[['learn', 'Search & learning'], ['route', 'Routing & validation']].map(([id, label]) => (
          <button key={id} type="button" role="tab" aria-selected={view === id} className={view === id ? 'is-on' : ''} onClick={() => setView(id)}>{label}</button>
        ))}
      </div>

      {view === 'learn' ? (
        <div className="p2o-learn">
          <section className="p2o-card p2o-policy">
            <span className="p2o-kicker">Goal-conditioned navigation</span>
            <h3>A policy for every destination</h3>
            <PolicyGrid step={step} everyCell={everyCell} />
            <div className="p2o-keys"><span><i className="k-robot" />Robot</span><span><i className="k-rack" />Rack</span><span><i className="k-goal" />Goal</span></div>
            <div className="p2o-controls">
              <button type="button" className="px-btn px-small px-primary" onClick={() => { if (step >= last) setStep(0); setPlaying((p) => !p); }}>{playing ? '❚❚ Pause' : '▶ Play'}</button>
              <button type="button" className="px-btn px-small" onClick={() => { setPlaying(false); setStep((s) => Math.min(last, s + 1)); }} disabled={step >= last}>Step</button>
              <button type="button" className="px-btn px-small" onClick={() => { setPlaying(false); setStep(0); }}>Reset</button>
              <button type="button" className="px-btn px-small px-toggle" aria-pressed={everyCell} onClick={() => setEveryCell((v) => !v)}><span className="px-led" />Every cell</button>
              <span className="p2o-count">move <b>{step}</b> / {last}</span>
            </div>
          </section>

          <div className="p2o-side">
            <section className="p2o-card">
              <span className="p2o-kicker">Classical search</span>
              <h3>A* · shortest route</h3>
              <code className="p2o-formula">f = g + h</code>
              <code className="p2o-formula is-small">h = |Δx| + |Δy|</code>
            </section>
            <section className="p2o-card">
              <span className="p2o-kicker">Reinforcement learning</span>
              <h3>Q-learning · which move pays</h3>
              <div className="p2o-rewards"><span className="is-neg">−1 <small>per step</small></span><span className="is-pos">+{hp.goal_reward} <small>on arrival</small></span></div>
              <code className="p2o-formula is-small">Q(s,a) ← Q(s,a) + α [r + γ·max Q(s′,a′) − Q(s,a)]</code>
              <div className="p2o-chips"><span>α {hp.learning_rate}</span><span>γ {hp.discount_factor}</span><span>ε {hp.exploration_rate}</span></div>
            </section>
          </div>

          <div className="p2o-numbers">
            <div><b>{size ? size.tables : '–'}</b><span>Q-tables · one per destination</span></div>
            <div><b>{size ? size.q.toLocaleString('en-US') : '–'}</b><span>Q-values{size ? ` · ${size.tables} × ${size.cells} cells × 4 moves` : ''}</span></div>
            <div><b>{hp.episodes_per_destination.toLocaleString('en-US')}</b><span>episodes per goal · ≤ {hp.max_steps} steps</span></div>
          </div>
        </div>
      ) : (
        <div className="p2o-route">
          <section className="p2o-card p2o-modes">
            <span className="p2o-kicker">Choose a routing mode</span>
            <h3>Learned moves, guarded execution</h3>
            <div className="p2o-modebar">
              {MODES.map((m) => (
                <button key={m.id} type="button" className={mode === m.id ? 'is-on' : ''} aria-pressed={mode === m.id} onClick={() => setMode(m.id)}>{m.label}</button>
              ))}
            </div>
            {MODES.filter((m) => m.id === mode).map((m) => (
              <div key={m.id} className="p2o-mode">
                <span className="p2o-kicker">{m.kicker}</span>
                <h4>{m.title}</h4>
                <ModeVisual mode={m.id} />
              </div>
            ))}
          </section>

          <section className="p2o-card p2o-targets">
            <span className="p2o-kicker">Acceptance targets</span>
            <h3>Same workload, compared</h3>
            <div className="p2o-chips"><span>4 robots</span><span>2,000 ticks</span><span>same seed</span></div>
            {TARGETS.map(([n, label]) => <div key={n} className="p2o-target"><b>{n}</b><span>{label}</span></div>)}
          </section>
        </div>
      )}
    </div>
  );
}
