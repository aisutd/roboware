import { useMemo } from 'react';
import { DEFAULT_HP, createTrainer, findPath, greedyAction, hybridMap, planTrip, tableRow } from './core';
import { Arrow, Bot, Flag, FloorGrid } from './FloorGrid';
import { RunButton } from './RunButton';
import { DecisionTape, TripLayer } from './TripLayer';
import { useDrive } from './useDrive';

const MARGIN = 0.5; // the simulator's default hybrid_margin

// The start whose hybrid trip shows the most back-and-forth: it arrives, and Q and A* each choose plenty.
function bestStart(layout, table, dest) {
  let best = null;
  for (let y = 0; y < layout.height; y++) for (let x = 0; x < layout.width; x++) {
    if (!layout.driveable(x, y) || (x === dest[0] && y === dest[1])) continue;
    const trip = planTrip({ layout, mode: 'hybrid', table, start: [x, y], dest, margin: MARGIN });
    if (!trip.arrived) continue;
    const q = trip.moves.filter((m) => m.source === 'q').length;
    const a = trip.moves.length - q;
    let switches = 0;
    for (let i = 1; i < trip.moves.length; i++) if (trip.moves[i].source !== trip.moves[i - 1].source) switches++;
    const score = Math.min(q, a) * 2 + switches;
    if (!best || score > best.score) best = { start: [x, y], trip, score };
  }
  return best;
}

// Hybrid with an already-trained model (the server's real one; a pre-trained browser table if the server
// has none). The map shows who decides on each cell; RUN drives a trip where Q and A* take turns.
export function HybridPanel({ layout, dest, realTable }) {
  const table = useMemo(() => {
    if (realTable) return realTable;
    if (realTable === undefined) return null; // still loading the real model
    const t = createTrainer(layout, dest, DEFAULT_HP, 11);
    t.run(3000);
    return t.q;
  }, [layout, dest, realTable]);
  const map = useMemo(() => (table ? hybridMap(layout, table, dest, MARGIN) : null), [layout, table, dest]);
  const pick = useMemo(() => (table ? bestStart(layout, table, dest) : null), [layout, table, dest]);
  const { drive, moving, start: startDrive } = useDrive();

  const run = () => {
    if (!pick) return;
    const optimal = (findPath(layout, pick.start, dest)?.length ?? 1) - 1;
    startDrive({ ...pick.trip, start: pick.start, optimal });
  };

  const tiles = [];
  if (map) {
    for (let y = 0; y < layout.height; y++) for (let x = 0; x < layout.width; x++) {
      const who = map.cells[layout.index(x, y)];
      if (!who) continue;
      const row = tableRow(table, layout.index(x, y));
      tiles.push(
        <g key={`${x},${y}`}>
          <rect x={x + 0.05} y={y + 0.05} width={0.9} height={0.9} fill={who === 'q' ? '#2f9e62' : '#a8792f'} opacity={who === 'q' ? 0.9 : 0.55} />
          {who === 'q' && <Arrow x={x} y={y} action={greedyAction(row)} color="#0c1a12" opacity={0.85} />}
        </g>,
      );
    }
  }
  const qSteps = drive ? drive.moves.slice(0, drive.k).filter((s) => s.source === 'q').length : 0;

  return (
    <div className="p2-simple">
      <RunButton onRun={run} running={moving} />
      <div className="p2-mapwrap">
        <FloorGrid layout={layout} label="Hybrid decision map">
          {tiles}
          {!drive && pick && <Bot x={pick.start[0]} y={pick.start[1]} color="#8eafe4" />}
          <Flag x={dest[0]} y={dest[1]} />
          <TripLayer drive={drive} />
        </FloorGrid>
        {!table && <div className="p2-overlay-msg">Loading the trained model…</div>}
      </div>
      <div className="p2-hybrid-foot">
        <span className="p2-chip p2-chip-q">Q {qSteps}</span>
        <DecisionTape drive={drive} empty="" />
        <span className="p2-chip p2-chip-a">A* {drive ? drive.k - qSteps : 0}</span>
      </div>
    </div>
  );
}
