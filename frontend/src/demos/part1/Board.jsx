import { memo } from 'react';
import { CHARGER_SPRITE, DOCK_SPRITE, PACKING_SPRITE, RACK_SPRITES } from '../../lib/floorArt';

export const T = 14; // one cell = 14 SVG units, the size of the pixel sprites

const STATION = { charger: CHARGER_SPRITE, packing: PACKING_SPRITE, dock: DOCK_SPRITE };
const BASE = { aisle: '#232a32', rack: '#1d242b', charger: '#2c2818', packing: '#1f2a38', dock: '#1d2e26', unload: '#3a2e17', shipping: '#173226' };

function Sprite({ layers }) {
  return layers.map((l, i) => <path key={i} d={l.d} fill={l.fill} className={l.className} />);
}

// One floor tile, drawn at (0, 0); the parent translates it.
export function Tile({ kind, variant = 0 }) {
  if (kind === 'void') return <rect className="p1-void" x={0.5} y={0.5} width={T - 1} height={T - 1} />;
  return (
    <>
      <rect width={T} height={T} fill={BASE[kind] ?? BASE.aisle} />
      {kind === 'aisle' && <path d="M0 0h1v1h-1zM13 13h1v1h-1z" fill="#2f3842" />}
      {kind === 'unload' && <rect width={T} height={T} fill="url(#p1-hazard)" />}
      {kind === 'shipping' && <rect width={T} height={T} fill="url(#p1-ship)" />}
      {kind === 'rack' && <Sprite layers={RACK_SPRITES[variant % RACK_SPRITES.length]} />}
      {STATION[kind] && <Sprite layers={STATION[kind]} />}
      <rect width={T} height={T} fill="none" stroke="#0f1318" strokeWidth={0.35} />
    </>
  );
}

export function BoardDefs() {
  return (
    <defs>
      <pattern id="p1-hazard" width={4} height={4} patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
        <rect width={2} height={4} fill="#c9963f" opacity={0.55} />
      </pattern>
      <pattern id="p1-ship" width={4} height={4} patternUnits="userSpaceOnUse" patternTransform="rotate(-45)">
        <rect width={2} height={4} fill="#37d27a" opacity={0.4} />
      </pattern>
      <pattern id="p1-bad" width={3} height={3} patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
        <rect width={1.2} height={3} fill="#ff8f8f" />
      </pattern>
    </defs>
  );
}

// The static tiles only redraw when the floor changes.
export const TileLayer = memo(function TileLayer({ cells }) {
  return cells.map((row, y) => row.map((kind, x) => (
    <g key={`${x},${y}`} transform={`translate(${x * T} ${y * T})`}>
      <Tile kind={kind} variant={x * 7 + y * 3} />
    </g>
  )));
});

// A bright bar on the outside edge of each zone's mouth: where trucks dock or parcels leave.
export function MouthBars({ zones, color }) {
  const bars = [];
  zones.forEach((z) => {
    if (!z.side) return;
    z.mouth.forEach(([x, y]) => {
      const r = { up: [x * T, y * T - 2, T, 2], down: [x * T, (y + 1) * T, T, 2], left: [x * T - 2, y * T, 2, T], right: [(x + 1) * T, y * T, 2, T] }[z.side];
      bars.push(<rect key={`${x},${y}`} className="p1-mouth" x={r[0]} y={r[1]} width={r[2]} height={r[3]} fill={color} />);
    });
  });
  return bars;
}
