import { useEffect, useState } from 'react';
import { DEFAULT_HP, bucketed, createTrainer, findPath, greedyAction, margin, planTrip, tableRow } from './core';
import { Arrow, Bot, Flag, FloorGrid } from './FloorGrid';
import { usePrefersReducedMotion } from './motion';
import { RunButton } from './RunButton';
import { DecisionTape, TripLayer } from './TripLayer';
import { useDrive } from './useDrive';

const EPISODES = 1800; // enough for a clean policy on this floor
const PER_FRAME = 9; // ≈ 3–4 s of visible training at 60 fps
const FRAME_BUDGET_MS = 12;
const START = [1, 8];

const learned = (row) => row[0] !== 0 || row[1] !== 0 || row[2] !== 0 || row[3] !== 0;
const green = (t) => `rgb(${Math.round(18 + 109 * t)} ${Math.round(46 + 170 * t)} ${Math.round(40 + 126 * t)})`;

// Value heatmap (max Q per cell) and greedy arrows for one destination's table.
export function ValueLayer({ layout, table, dest, arrows = true }) {
  if (!table) return null;
  const vals = [];
  let lo = Infinity; let hi = -Infinity;
  for (let y = 0; y < layout.height; y++) for (let x = 0; x < layout.width; x++) {
    if (!layout.driveable(x, y) || (x === dest[0] && y === dest[1])) continue;
    const row = tableRow(table, layout.index(x, y));
    if (!learned(row)) continue;
    const v = Math.max(...row);
    vals.push([x, y, v, row]);
    lo = Math.min(lo, v); hi = Math.max(hi, v);
  }
  return (
    <g>
      {vals.map(([x, y, v]) => (
        <rect key={`v${x},${y}`} x={x + 0.04} y={y + 0.04} width={0.92} height={0.92} fill={green(hi > lo ? (v - lo) / (hi - lo) : 1)} />
      ))}
      {arrows && vals.map(([x, y, v, row]) => (
        <Arrow key={`a${x},${y}`} x={x} y={y} action={greedyAction(row)}
          color={(hi > lo ? (v - lo) / (hi - lo) : 1) > 0.45 ? '#0d1a14' : '#bfe8cf'} opacity={Math.min(0.95, 0.4 + margin(row) / 2)} />
      ))}
    </g>
  );
}

function Spark({ values, max }) {
  const pts = bucketed(values, 240);
  if (pts.length < 2) return <div className="p2-spark p2-spark-empty" />;
  const w = 800; const h = 90;
  const d = pts.map((v, i) => `${(i / (pts.length - 1)) * w},${h - (Math.min(v, max) / max) * (h - 4) - 2}`).join(' ');
  return (
    <svg className="p2-spark" viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" aria-label="steps per episode">
      <polyline points={`0,${h} ${d} ${w},${h}`} fill="rgb(55 210 122 / 14%)" stroke="none" />
      <polyline points={d} fill="none" stroke="#37d27a" strokeWidth={2} vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

// RUN wipes the Q-table, trains it live (heatmap and arrows fill in, steps per episode fall), then the
// robot drives the learned policy (Q-only) to the goal.
export function LearnPanel({ layout, dest }) {
  const reduced = usePrefersReducedMotion();
  const [trainer, setTrainer] = useState(null);
  const [, setTick] = useState(0);
  const { drive, moving, start: startDrive, clear } = useDrive();
  const training = Boolean(trainer) && trainer.episode < EPISODES;

  const driveTrained = (t) => {
    const trip = planTrip({ layout, mode: 'q_only', table: t.q, start: START, dest });
    startDrive({ ...trip, start: START, optimal: (findPath(layout, START, dest)?.length ?? 1) - 1 });
  };

  useEffect(() => {
    if (!trainer || trainer.episode >= EPISODES) return undefined;
    let raf;
    const frame = () => {
      const t0 = performance.now();
      let done = 0;
      while (done < PER_FRAME && trainer.episode < EPISODES && performance.now() - t0 < FRAME_BUDGET_MS) { trainer.run(1); done++; }
      setTick((t) => t + 1);
      if (trainer.episode >= EPISODES) { driveTrained(trainer); return; }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
    // driveTrained is a fresh function each render; the loop only needs to restart when the trainer changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trainer]);

  const run = () => {
    clear();
    const t = createTrainer(layout, dest, DEFAULT_HP, Date.now() % 100000);
    if (reduced) { t.run(EPISODES); driveTrained(t); }
    setTrainer(t);
  };

  return (
    <div className="p2-simple">
      <RunButton onRun={run} running={training || moving} />
      <div className="p2-learn">
        <div className="p2-mapwrap">
          <FloorGrid layout={layout} label="Q-learning value map">
            <ValueLayer layout={layout} table={trainer?.q} dest={dest} />
            {!drive && <Bot x={START[0]} y={START[1]} color="#8eafe4" />}
            <Flag x={dest[0]} y={dest[1]} />
            <TripLayer drive={drive} />
          </FloorGrid>
        </div>
        <div className="p2-learn-side">
          <div className="p2-bignum"><span className="p2-num p2-num-xxl p2-green">{trainer?.episode ?? 0}</span><span className="p2-tag">episodes</span></div>
          <Spark values={trainer?.steps ?? []} max={DEFAULT_HP.maxSteps} />
          <DecisionTape drive={drive} empty="" />
        </div>
      </div>
    </div>
  );
}
