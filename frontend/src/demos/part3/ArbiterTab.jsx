import { useReducer, useState } from 'react';
import { RobotPet } from '../../components/RobotPet';
import { compareTuples, makeWorld, sameCell, stateKey, stepWorld } from './engine';
import { SCENARIOS } from './scenarios';
import { SPEEDS, pad, useSize, useTicker } from './shared';
import { Transport } from './Transport';

const REASON = { 'head-on': 'HEAD-ON', claimed: 'CLAIMED', stayer: 'BLOCKED', fixpoint: 'CHAIN' };
// The two cases shown on stage (the others stay in scenarios.js for the engine tests).
const CASES = [
  { id: 'detour', name: 'Deadlock', icon: '↻' },
  { id: 'head-on', name: 'Head-on collision', icon: '→ ←' },
];

const ZERO = { 'head-on': 0, claimed: 0, stayer: 0, fixpoint: 0, detour: 0, sidestep: 0 };

// Adds up what the tick being committed decided: refusals by reason, and robots that ran out of patience.
function tally(counts, d) {
  const next = { ...counts };
  for (const r of Object.values(d.reasons)) next[r.why] += 1;
  for (const [id, src] of Object.entries(d.sources)) if (d.waitBefore[id] > d.patience[id] && next[src] !== undefined) next[src] += 1;
  return next;
}

function load(scenarioId, equal) {
  const s = SCENARIOS.find((x) => x.id === scenarioId);
  const world = makeWorld(s.rows, s.robots);
  const { next, decision } = stepWorld(world, { equalPatience: equal });
  return { scenarioId, equal, world, next, decision, seen: { [stateKey(world)]: 0 }, loopAt: null, runs: 0, counts: ZERO };
}

function reducer(state, action) {
  if (action.type === 'load') return { ...load(action.scenarioId ?? state.scenarioId, action.equal ?? state.equal), runs: state.runs + 1 };
  // step: commit the decided tick, then decide the next one.
  const world = state.next;
  const { next, decision } = stepWorld(world, { equalPatience: state.equal });
  const key = stateKey(world);
  const loopAt = state.loopAt ?? (key in state.seen ? state.seen[key] : null);
  return { ...state, world, next, decision, seen: { ...state.seen, [key]: world.tick }, loopAt, counts: tally(state.counts, state.decision) };
}

const isHome = (r) => r.target && sameCell(r.pos, r.target);

// Timings inside one tick of `ms`: glide, then the plan arrows, then the verdicts in priority order.
function timeline(ms, decision) {
  const glide = Math.min(ms * 0.3, 480);
  const plan = glide + 60;
  const resolve = plan + Math.min(ms * 0.12, 260);
  const rounds = Math.max(0, ...Object.values(decision.reasons).map((r) => r.round));
  const steps = Math.max(1, decision.order.length + rounds);
  const stagger = Math.min((ms * 0.9 - resolve) / steps, 260);
  const verdictAt = (id) => {
    const reason = decision.reasons[id];
    if (reason?.why === 'fixpoint') return resolve + (decision.order.length - 1 + reason.round) * stagger;
    return resolve + decision.order.indexOf(id) * stagger;
  };
  return { glide, plan, resolve, stagger, verdictAt, end: resolve + steps * stagger };
}

function Arrow({ from, to, cell, verdict, delays }) {
  const dx = to[0] - from[0];
  const dy = to[1] - from[1];
  // Keep to the right like traffic, so two arrows on the same edge (a head-on) sit side by side.
  const cx = (from[0] + 0.5 - dy * 0.17) * cell;
  const cy = (from[1] + 0.5 + dx * 0.17) * cell;
  const x1 = cx + dx * cell * 0.3;
  const y1 = cy + dy * cell * 0.3;
  const x2 = cx + dx * cell * 0.7;
  const y2 = cy + dy * cell * 0.7;
  const head = cell * 0.16;
  const px = -dy;
  const py = dx;
  const tip = `${x2 + dx * head},${y2 + dy * head} ${x2 + px * head},${y2 + py * head} ${x2 - px * head},${y2 - py * head}`;
  const body = (cls, style) => (
    <g className={`p3-arrow ${cls}`} style={style}>
      <line x1={x1} y1={y1} x2={x2} y2={y2} />
      <polygon points={tip} />
    </g>
  );
  const at = (ms) => `${Math.round(ms)}ms`;
  return (
    <g>
      {body('is-pending is-temp', { animationDelay: `${at(delays.plan)}, ${at(delays.first)}` })}
      {verdict !== 'refused' && body(verdict === 'chain' ? 'is-ok is-temp' : 'is-ok', { animationDelay: verdict === 'chain' ? `${at(delays.first)}, ${at(delays.final)}` : at(delays.first) })}
      {verdict !== 'ok' && body('is-no', { animationDelay: at(delays.final) })}
    </g>
  );
}

function Badge({ x, y, cell, kind, label, side = 1, delay, hideAt }) {
  const r = cell * 0.17;
  const style = { animationDelay: hideAt != null ? `${Math.round(delay)}ms, ${Math.round(hideAt)}ms` : `${Math.round(delay)}ms` };
  return (
    <g transform={`translate(${x} ${y})`}><g className={`p3-badge is-${kind}${hideAt != null ? ' is-temp' : ''}`} style={style}>
      <rect x={-r} y={-r} width={r * 2} height={r * 2} rx={2} />
      {kind === 'ok'
        ? <path d={`M${-r * 0.5} 0 L${-r * 0.12} ${r * 0.42} L${r * 0.55} ${-r * 0.45}`} />
        : <path d={`M${-r * 0.45} ${-r * 0.45} L${r * 0.45} ${r * 0.45} M${r * 0.45} ${-r * 0.45} L${-r * 0.45} ${r * 0.45}`} />}
      {label && (
        <g transform={`translate(0 ${side > 0 ? r + 10 : -r - 10})`}>
          <rect className="p3-badge-pill" x={-label.length * 3.6 - 5} y={-8} width={label.length * 7.2 + 10} height={16} rx={2} />
          <text y={4} textAnchor="middle">{label}</text>
        </g>
      )}
    </g></g>
  );
}

function Board({ state, ms, box, ranks }) {
  const { world, next, decision } = state;
  const { layout } = world;
  const cell = Math.max(28, Math.min(150, Math.floor(box[0] / layout.width), Math.floor(box[1] / layout.height)));
  const W = layout.width * cell;
  const H = layout.height * cell;
  const t = timeline(ms, decision);
  const nextById = Object.fromEntries(next.robots.map((r) => [r.id, r]));
  return (
    <div className="p3-board" style={{ width: W, height: H, '--cell': `${cell}px`, '--glide': `${Math.round(t.glide)}ms` }}>
      {layout.rows.map((row, y) => [...row].map((ch, x) => (
        <div key={`${x},${y}`} className={ch === '#' ? 'p3-wall' : 'p3-floor'} style={{ left: x * cell, top: y * cell, width: cell, height: cell }} />
      )))}
      {world.robots.map((r) => r.target && (
        <div key={`t${r.id}`} className={`p3-target${isHome(r) ? ' is-home' : ''}`}
          style={{ left: r.target[0] * cell, top: r.target[1] * cell, width: cell, height: cell, '--c': r.color }}>
          <span>{r.id}</span>
        </div>
      ))}
      <svg className="p3-overlay" width={W} height={H} key={`o${state.runs}-${decision.tick}`}>
        {world.robots.map((r) => {
          if (isHome(r)) return null;
          const n = nextById[r.id];
          const detour = n.detour.length > 1;
          const pts = [r.pos, ...(detour ? n.detour : n.path)].filter((c, i, a) => i === 0 || !sameCell(c, a[i - 1]));
          if (pts.length < 2) return null;
          return (
            <polyline key={`p${r.id}`} className={`p3-path${detour ? ' is-detour' : ''}`} style={{ '--c': r.color, animationDelay: `${Math.round(t.plan)}ms` }}
              points={pts.map(([x, y]) => `${(x + 0.5) * cell},${(y + 0.5) * cell}`).join(' ')} />
          );
        })}
        {Object.entries(decision.intents).map(([id, to]) => {
          const r = world.robots.find((x) => x.id === id);
          const reason = decision.reasons[id];
          const verdict = !reason ? 'ok' : reason.why === 'fixpoint' ? 'chain' : 'refused';
          const first = verdict === 'chain' ? t.resolve + decision.order.indexOf(id) * t.stagger : t.verdictAt(id);
          const final = t.verdictAt(id);
          const ddx = to[0] - r.pos[0];
          const ddy = to[1] - r.pos[1];
          const bx = (r.pos[0] + 0.5 + ddx * 0.5 - ddy * 0.17) * cell;
          const by = (r.pos[1] + 0.5 + ddy * 0.5 + ddx * 0.17) * cell;
          const side = ddx !== 0 ? ddx : -ddy;
          return (
            <g key={`a${id}`}>
              <Arrow from={r.pos} to={to} cell={cell} verdict={verdict} delays={{ plan: t.plan, first, final }} />
              {verdict === 'ok' && <Badge x={bx} y={by} cell={cell} kind="ok" delay={first} />}
              {verdict === 'chain' && <Badge x={bx} y={by} cell={cell} kind="ok" delay={first} hideAt={final} />}
              {verdict !== 'ok' && <Badge x={bx} y={by} cell={cell} kind="no" label={REASON[reason.why]} side={side} delay={final} />}
            </g>
          );
        })}
      </svg>
      {world.robots.map((r) => {
        const home = isHome(r);
        const patience = decision.patience[r.id];
        const source = decision.sources[r.id];
        const gaveUp = decision.waitBefore[r.id] > patience;
        const giveUp = !gaveUp ? null : source === 'detour' ? 'DETOUR' : source === 'sidestep' ? 'SIDESTEP' : 'BOXED IN';
        const pips = Math.min(patience + 1, 14);
        return (
          <div key={r.id} className={`p3-robot${home ? ' is-home' : ''}${r.yielding ? ' is-waiting' : ''}`}
            style={{ width: cell, height: cell, transform: `translate(${r.pos[0] * cell}px, ${r.pos[1] * cell}px)`, '--c': r.color }}>
            <RobotPet robot={{ id: r.id, color: r.color, status: home ? 'idle' : 'to_pick', order_id: 'demo', battery: r.battery, yielding: r.yielding, heading: r.heading }} tick={world.tick} />
            <span className="p3-rank" title="priority rank">
              {ranks[r.id] + 1}
              {r.rush && <i className="is-rush">R</i>}
              {r.loaded && <i className="is-loaded">▣</i>}
            </span>
            {!home && (
              <span className="p3-pips" aria-label={`waited ${r.wait} of patience ${patience}`}>
                {Array.from({ length: pips }, (_, i) => (
                  <i key={i} className={`${i < r.wait ? 'on' : ''}${i === pips - 1 ? ' last' : ''}`} />
                ))}
              </span>
            )}
            {giveUp && <span key={`g${decision.tick}`} className="p3-giveup" style={{ animationDelay: `${Math.round(t.plan)}ms` }}>{giveUp}</span>}
          </div>
        );
      })}
    </div>
  );
}

// The arbiter's priority queue as one compact row of robot chips: rank, wait/patience and this tick's verdict.
function Queue({ state, ms, ranks }) {
  const { world, decision } = state;
  const t = timeline(ms, decision);
  const sorted = [...world.robots].sort((a, b) => ranks[a.id] - ranks[b.id]);
  return (
    <div className="p3-qstrip" key={`q${state.runs}-${decision.tick}`}>
      {sorted.map((r) => {
        const intent = decision.intents[r.id];
        const reason = decision.reasons[r.id];
        const home = isHome(r);
        const p = decision.patience[r.id];
        return (
          <div key={r.id} className="p3-qchip" style={{ '--c': r.color }}>
            <span className="p3-qrank">{ranks[r.id] + 1}</span>
            <span className="p3-qname"><i />{r.id}{r.loaded && <b className="t-load">LOADED</b>}{r.rush && <b className="t-rush">RUSH</b>}</span>
            <span className="p3-qwait" title="wait / patience"><b>{r.wait}</b>/{p}</span>
            <span className="p3-qverdict">
              {home && <em className="v-home">HOME</em>}
              {!home && !intent && <em className="v-none">—</em>}
              {intent && !reason && <em className="v-ok" style={{ animationDelay: `${Math.round(t.verdictAt(r.id))}ms` }}>✓ MOVE</em>}
              {intent && reason && <em className="v-no" style={{ animationDelay: `${Math.round(t.verdictAt(r.id))}ms` }}>✗ {REASON[reason.why]}</em>}
            </span>
          </div>
        );
      })}
    </div>
  );
}

export default function ArbiterTab() {
  const [state, dispatch] = useReducer(reducer, null, () => load('detour', false));
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [wrapRef, box] = useSize([900, 520]);
  const ms = SPEEDS.find((s) => s.id === speed).ms;
  const done = state.world.robots.every(isHome);
  const ranks = Object.fromEntries(Object.entries(state.decision.priority)
    .sort((a, b) => compareTuples(a[1], b[1])).map(([id], i) => [id, i]));
  useTicker(playing && !done, ms, () => dispatch({ type: 'step' }));
  const pick = (scenarioId) => { setPlaying(false); dispatch({ type: 'load', scenarioId }); };
  const staggered = !state.equal;

  return (
    <div className="p3-arbiter">
      <div className="p3-topbar">
        <nav className="p3-cases" aria-label="Case">
          {CASES.map((c) => (
            <button key={c.id} type="button" className={`p3-case${c.id === state.scenarioId ? ' is-on' : ''}`} aria-pressed={c.id === state.scenarioId} onClick={() => pick(c.id)}>
              <span className="p3-case-icon">{c.icon}</span>{c.name}
            </button>
          ))}
        </nav>
        <div className="p3-tick"><span className="demo-label">tick</span><span className="demo-big">{pad(state.world.tick)}</span></div>
        <Transport playing={playing && !done} onToggle={() => setPlaying((p) => !p)} onStep={() => dispatch({ type: 'step' })}
          onReset={() => { setPlaying(false); dispatch({ type: 'load' }); }} speed={speed} onSpeed={setSpeed} disabled={done} />
        <button type="button" className={`p3-stagger${staggered ? ' is-on' : ''}`} aria-pressed={staggered}
          onClick={() => { setPlaying(false); dispatch({ type: 'load', equal: staggered }); }}>
          <span className="p3-stagger-switch" aria-hidden="true"><i /></span>
          <span className="p3-stagger-copy">
            <b>Staggered patience</b>
            <small>{staggered ? 'patience = 3 + 2·(n−1−rank)' : 'same patience for everyone'}</small>
          </span>
          <span className="p3-stagger-state">{staggered ? 'ON' : 'OFF'}</span>
        </button>
      </div>

      <div className="p3-infobar">
        <Queue state={state} ms={ms} ranks={ranks} />
        <div className="p3-mini-counts">
          {[['head-on', 'head-on', 'no'], ['claimed', 'claimed', 'no'], ['stayer', 'blocked', 'no'], ['detour', 'detours', 'amber'], ['sidestep', 'sidesteps', 'amber']].map(([k, label, tone]) => (
            <span key={k} className={`p3-mini is-${tone}${state.counts[k] ? ' is-hit' : ''}`}><b>{state.counts[k]}</b>{label}</span>
          ))}
        </div>
      </div>

      <section className="p3-stage">
        <div className="p3-boardwrap" ref={wrapRef}>
          <div className="p3-boardfit">
            <Board key={`${state.scenarioId}-${state.runs}`} state={state} ms={ms} box={box} ranks={ranks} />
          </div>
          {done && <div className="p3-banner is-good">ALL HOME · {state.world.tick} ticks</div>}
          {!done && state.loopAt != null && <div className="p3-banner is-bad">LIVELOCK · same state as tick {state.loopAt}</div>}
        </div>
      </section>
    </div>
  );
}
