import { memo, useCallback } from 'react';

const TILE = {
  aisle: '#1d242c', packing: '#2e2546', shipping: '#1c3431', charger: '#33301b', unload: '#262a36', dock: '#1c3431',
};
const GAP = 0.08;

// The static floor: aisles, racks (raised blocks), special zones and destination pips.
const Floor = memo(function Floor({ layout, showDestinations }) {
  const tiles = [];
  for (let y = 0; y < layout.height; y++) for (let x = 0; x < layout.width; x++) {
    const kind = layout.cells[y][x];
    if (kind === 'void') continue;
    if (kind === 'rack') {
      tiles.push(
        <g key={`${x},${y}`}>
          <rect x={x + GAP / 2} y={y + GAP / 2} width={1 - GAP} height={1 - GAP} fill="#4a3b2c" />
          <rect x={x + GAP / 2} y={y + GAP / 2} width={1 - GAP} height={0.16} fill="#6b5640" />
          <rect x={x + 0.2} y={y + 0.42} width={0.6} height={0.1} fill="#33281d" />
          <rect x={x + 0.2} y={y + 0.68} width={0.6} height={0.1} fill="#33281d" />
        </g>,
      );
    } else {
      tiles.push(<rect key={`${x},${y}`} x={x + GAP / 2} y={y + GAP / 2} width={1 - GAP} height={1 - GAP} fill={TILE[kind] ?? TILE.aisle} />);
    }
  }
  return (
    <g>
      {tiles}
      {showDestinations && layout.destinations.map(([x, y]) => (
        <rect key={`d${x},${y}`} x={x + 0.42} y={y + 0.42} width={0.16} height={0.16} fill="#8eafe4" opacity={0.55} />
      ))}
    </g>
  );
});

// A floor plan in cell units (1 unit = 1 cell); overlays go in as children in the same units.
export function FloorGrid({ layout, children, onCell, onHover, showDestinations = true, className = '', label }) {
  const toCell = useCallback((e) => {
    const svg = e.currentTarget;
    const r = svg.getBoundingClientRect();
    const x = Math.floor(((e.clientX - r.left) / r.width) * layout.width);
    const y = Math.floor(((e.clientY - r.top) / r.height) * layout.height);
    return x >= 0 && y >= 0 && x < layout.width && y < layout.height ? [x, y] : null;
  }, [layout]);
  return (
    <svg
      className={`p2-floor ${className}`}
      viewBox={`-0.1 -0.1 ${layout.width + 0.2} ${layout.height + 0.2}`}
      role="img"
      aria-label={label}
      onClick={onCell ? (e) => { const c = toCell(e); if (c && layout.driveable(...c)) onCell(c); } : undefined}
      onMouseMove={onHover ? (e) => onHover(toCell(e)) : undefined}
      onMouseLeave={onHover ? () => onHover(null) : undefined}
    >
      <Floor layout={layout} showDestinations={showDestinations} />
      {children}
    </svg>
  );
}

// 10x10 pixel robot, drawn in cell units at (x, y).
const BOT = [
  '....BB....',
  '....BB....',
  '.BBBBBBBB.',
  '.BEEBBEEB.',
  '.BEEBBEEB.',
  '.BBBBBBBB.',
  '..BBBBBB..',
  '.TTTTTTTT.',
  '.TTTTTTTT.',
  '..T.TT.T..',
];
const botPath = (ch) => BOT.flatMap((row, y) => [...row].map((p, x) => (p === ch ? `M${x} ${y}h1v1h-1z` : ''))).join('');
const BODY = botPath('B'); const EYES = botPath('E'); const TREAD = botPath('T');

export function Bot({ x, y, color = '#7fd8a6', className = '' }) {
  return (
    <g className={`p2-bot ${className}`} style={{ transform: `translate(${x + 0.1}px, ${y + 0.08}px)` }}>
      <g transform="scale(0.08)">
        <path d={BODY} fill={color} />
        <path d={EYES} fill="#10161c" />
        <path d={TREAD} fill="#2b333c" />
      </g>
    </g>
  );
}

// A goal flag in cell units.
export function Flag({ x, y, color = '#ff8f8f' }) {
  return (
    <g className="p2-flag" transform={`translate(${x} ${y})`}>
      <rect x={0.28} y={0.14} width={0.08} height={0.74} fill="#c9d3de" />
      <path d="M0.36 0.14h0.42v0.12h-0.06v0.12h0.06v0.12h-0.42z" fill={color} />
      <rect x={0.16} y={0.84} width={0.34} height={0.08} fill="#c9d3de" />
    </g>
  );
}

// Policy arrow (action 0..3 = up, down, left, right) centred in cell (x, y).
const ROT = [0, 180, 270, 90];
export function Arrow({ x, y, action, color = '#e7ecf2', opacity = 1 }) {
  return (
    <path
      d="M0 -0.3 L0.22 -0.04 L0.08 -0.04 L0.08 0.28 L-0.08 0.28 L-0.08 -0.04 L-0.22 -0.04 Z"
      transform={`translate(${x + 0.5} ${y + 0.5}) rotate(${ROT[action]})`}
      fill={color}
      opacity={opacity}
    />
  );
}

// A path drawn through cell centres.
export function PathLine({ cells, color, className = '', width = 0.16 }) {
  if (!cells || cells.length < 2) return null;
  const d = cells.map(([x, y], i) => `${i ? 'L' : 'M'}${x + 0.5} ${y + 0.5}`).join(' ');
  return <path className={`p2-path ${className}`} d={d} fill="none" stroke={color} strokeWidth={width} strokeLinejoin="round" strokeLinecap="round" pathLength={1} />;
}
