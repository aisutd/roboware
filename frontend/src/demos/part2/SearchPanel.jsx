import { useEffect, useMemo, useState } from 'react';
import { astarTrace, bfsTrace, snapToDestination, traceState } from './core';
import { Bot, Flag, FloorGrid, PathLine } from './FloorGrid';
import { usePrefersReducedMotion } from './motion';
import { RunButton } from './RunButton';

const EXPANSIONS_PER_SECOND = 22;
const START = [0, 10];

// Colour ramp for a value t in [0, 1]: dark → bright in the planner's colour.
const ramp = (rgbA, rgbB, t) => `rgb(${rgbA.map((a, i) => Math.round(a + (rgbB[i] - a) * t)).join(' ')})`;
const AMBER = [[92, 64, 26], [240, 192, 106]];
const BLUE = [[34, 52, 88], [142, 175, 228]];

function SearchFloor({ layout, trace, state, upto, kind, start, goal }) {
  const colours = kind === 'astar' ? AMBER : BLUE;
  const stroke = kind === 'astar' ? '#f0c06a' : '#8eafe4';
  let maxG = 1;
  for (let i = 0; i < state.status.length; i++) if (state.status[i]) maxG = Math.max(maxG, state.g[i]);
  const cells = [];
  const current = trace.steps[Math.min(upto, trace.steps.length) - 1]?.cell;
  for (let y = 0; y < layout.height; y++) for (let x = 0; x < layout.width; x++) {
    const i = layout.index(x, y);
    const s = state.status[i];
    if (!s) continue;
    const fill = ramp(colours[0], colours[1], 1 - (state.g[i] / maxG) * 0.7);
    cells.push(s === 2
      ? <rect key={i} x={x + 0.06} y={y + 0.06} width={0.88} height={0.88} fill={fill} opacity={0.78} />
      : <rect key={i} x={x + 0.1} y={y + 0.1} width={0.8} height={0.8} fill="none" stroke={stroke} strokeWidth={0.09} strokeDasharray="0.2 0.1" />);
  }
  return (
    <FloorGrid layout={layout} showDestinations={false} label={`${kind} search`}>
      {cells}
      {current && !state.done && <rect x={current[0] + 0.02} y={current[1] + 0.02} width={0.96} height={0.96} fill="none" stroke="#fff" strokeWidth={0.08} />}
      {state.done && <PathLine cells={trace.path} color={kind === 'astar' ? '#fff3d6' : '#e3ecff'} className="p2-path-draw" />}
      <Flag x={goal[0]} y={goal[1]} />
      <Bot x={start[0]} y={start[1]} color={stroke} />
    </FloorGrid>
  );
}

// A* and BFS race to the same goal on the real floor; RUN restarts both from zero.
export function SearchPanel({ layout }) {
  const reduced = usePrefersReducedMotion();
  const goal = useMemo(() => snapToDestination(layout, [21, 6]), [layout]);
  const astar = useMemo(() => astarTrace(layout, START, goal), [layout, goal]);
  const bfs = useMemo(() => bfsTrace(layout, START, goal), [layout, goal]);
  const total = Math.max(astar.steps.length, bfs.steps.length);
  const [upto, setUpto] = useState(0);
  const [runId, setRunId] = useState(0);
  const aState = useMemo(() => traceState(layout, astar, upto), [layout, astar, upto]);
  const bState = useMemo(() => traceState(layout, bfs, upto), [layout, bfs, upto]);
  const running = runId > 0 && upto < total;

  useEffect(() => {
    if (!runId) return undefined;
    let raf; let last = performance.now(); let acc = 0;
    const tick = (now) => {
      acc += ((now - last) / 1000) * EXPANSIONS_PER_SECOND; last = now;
      const n = Math.floor(acc);
      if (n) { acc -= n; setUpto((u) => Math.min(total, u + n)); }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [runId, total]);

  const run = () => { setUpto(reduced ? total : 0); setRunId((r) => r + 1); };

  return (
    <div className="p2-simple">
      <RunButton onRun={run} running={running} />
      <div className="p2-duel">
        {[['astar', 'A*', astar, aState], ['bfs', 'BFS', bfs, bState]].map(([kind, name, trace, state]) => (
          <div key={kind} className={`p2-side p2-side-${kind}`}>
            <div className="p2-side-head">
              <span className="p2-side-name">{name}</span>
              <span className="p2-explored"><b className="p2-num p2-num-xl">{state.closed}</b> explored</span>
            </div>
            <SearchFloor layout={layout} trace={trace} state={state} upto={upto} kind={kind} start={START} goal={goal} />
          </div>
        ))}
      </div>
    </div>
  );
}
