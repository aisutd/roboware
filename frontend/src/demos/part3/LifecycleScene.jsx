import { useState } from 'react';
import { RobotPet } from '../../components/RobotPet';
import { PixelIcon } from '../../components/PixelIcon';
import { ROBOT_COLORS } from '../../lib/pet';
import { TRAVEL } from './lifecycle';

// Stations along the floor, as a share of the strip's width.
const STATIONS = [
  { id: 'home', x: 6, icon: 'floor', label: 'Parking' },
  { id: 'charger', x: 20, icon: 'bolt', label: 'Charger' },
  { id: 'shelves', x: 38, icon: 'rack', label: 'Shelves' },
  { id: 'desk', x: 60, icon: 'box', label: 'Pack desk' },
  { id: 'dock', x: 78, icon: 'dropoff', label: 'Dock' },
  { id: 'bay', x: 93, icon: 'truck', label: 'Unload bay' },
];
const X = Object.fromEntries(STATIONS.map((s) => [s.id, s.x]));
const QUEUE_X = 52; // waiting spot beside the busy pack desk

// Where each state happens (travel states: where the robot is heading).
const PLACE = {
  idle: X.home, parking: X.home,
  to_pick: X.shelves, picking: X.shelves, to_pack: X.desk, queued_pack: QUEUE_X, packing: X.desk, to_dock: X.dock,
  to_charger: X.charger, charging: X.charger,
  to_unload: X.bay, loading: X.bay, to_shelf: X.shelves, restocking: X.shelves,
};
const ACTION = {
  picking: 'pick', packing: 'pack', loading: 'load', restocking: 'shelve', charging: 'charge', queued_pack: 'wait',
};

// The same robot, same ticks, as a scene: it drives between the stations during travel states (one step per
// tick, so pausing freezes it mid-aisle) and acts out the work states at the station.
export function LifecycleScene({ life, ms }) {
  // The current leg: where it started and how many ticks it takes. Updated during render when the state changes.
  const [leg, setLeg] = useState({ status: life.status, from: PLACE[life.status], total: life.left, tick: life.tick });
  if (leg.status !== life.status || life.tick < leg.tick) {
    // Where the robot was when the state changed: the tick that ended a travel leg also took one more step,
    // so a finished trip ends at its place and a trip cut short (battery) ends mid-aisle.
    const prevX = leg.status === life.status || life.tick < leg.tick ? PLACE[life.status]
      : TRAVEL.has(leg.status) ? posOf(leg, Math.max(0, (leg.lastLeft ?? 1) - 1)) : PLACE[leg.status];
    setLeg({ status: life.status, from: prevX, total: Number.isFinite(life.left) ? life.left : 1, tick: life.tick });
  } else if (leg.lastLeft !== life.left) {
    setLeg({ ...leg, lastLeft: life.left });
  }
  const x = posOf(leg, life.left);
  const to = PLACE[life.status];
  const heading = to < leg.from ? 180 : 0;
  const action = ACTION[life.status];
  const robot = {
    id: 'R1', color: ROBOT_COLORS[0], status: life.status, battery: life.battery, order_id: life.job ? 'job' : null,
    carrying: life.carrying ? [{ sku: 'x' }] : [], heading,
  };

  return (
    <div className="p3-scene" style={{ '--tick': `${ms}ms` }} aria-label={`Robot is ${life.status.replaceAll('_', ' ')}`}>
      <div className="p3-scene-floor" />
      {STATIONS.map((s) => (
        <div key={s.id} className={`p3-station s-${s.id}${PLACE[life.status] === s.x && !TRAVEL.has(life.status) ? ' is-here' : ''}`} style={{ left: `${s.x}%` }}>
          <span className="p3-station-art"><PixelIcon name={s.icon} /></span>
          <span className="p3-station-label">{s.label}</span>
        </div>
      ))}
      {/* Another robot using the desk is why ours queues. */}
      {life.status === 'queued_pack' && (
        <div className="p3-scene-bot is-other" style={{ left: `${X.desk}%` }}>
          <RobotPet robot={{ id: 'R2', color: '#6b7684', status: 'packing', battery: 80, order_id: 'x', heading: 0 }} tick={life.tick} />
        </div>
      )}
      <div className={`p3-scene-bot${TRAVEL.has(life.status) ? ' is-moving' : ''}`} style={{ left: `${x}%` }}>
        {action && <span key={`${life.status}-${life.tick}`} className={`p3-scene-fx fx-${action}`} />}
        {action === 'wait' && <span className="p3-scene-tag">desk busy</span>}
        {action === 'charge' && <span className="p3-scene-tag is-charge">+5%</span>}
        <RobotPet robot={robot} tick={life.tick} />
        <span className="p3-scene-bat" style={{ '--b': `${life.battery}%` }}><i /></span>
      </div>
    </div>
  );
}

// Position along the leg: from its start to the state's place, one step per tick that has passed.
function posOf(leg, left) {
  const to = PLACE[leg.status];
  if (!TRAVEL.has(leg.status) || !leg.total) return to;
  const done = Math.min(1, Math.max(0, 1 - left / leg.total));
  return leg.from + (to - leg.from) * done;
}
