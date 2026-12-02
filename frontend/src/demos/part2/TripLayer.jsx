import { Bot } from './FloorGrid';

const SOURCE_COLOR = { q: '#37d27a', astar: '#f0c06a' };

// A driven trip so far: the trail coloured by who chose each step, and the robot at its head.
export function TripLayer({ drive }) {
  if (!drive) return null;
  const shown = drive.moves.slice(0, drive.k);
  const cells = [drive.start, ...shown.map((m) => m.cell)];
  const head = cells[cells.length - 1];
  const last = shown[shown.length - 1];
  return (
    <g className="p2-trip">
      {shown.map((m, i) => {
        const [x0, y0] = cells[i]; const [x1, y1] = m.cell;
        return <line key={i} x1={x0 + 0.5} y1={y0 + 0.5} x2={x1 + 0.5} y2={y1 + 0.5} stroke={SOURCE_COLOR[m.source]} strokeWidth={0.22} strokeLinecap="round" />;
      })}
      {drive.fallback && drive.k > 0 && shown.some((m) => m.source === 'astar') && (
        <g transform={`translate(${drive.fallback.at[0] + 0.5} ${drive.fallback.at[1] + 0.5})`}>
          <circle r={0.36} fill="none" stroke="#ff8f8f" strokeWidth={0.08} className="p2-pulse" />
        </g>
      )}
      <Bot x={head[0]} y={head[1]} color={last ? SOURCE_COLOR[last.source] : '#8eafe4'} className="p2-bot-drive" />
    </g>
  );
}

// The trip as a strip of squares, one per step, coloured by who chose it.
export function DecisionTape({ drive, empty }) {
  if (!drive) return <div className="p2-tape p2-tape-empty">{empty}</div>;
  return (
    <div className="p2-tape" aria-label="who chose each step">
      {drive.moves.map((m, i) => (
        <span key={i} className={`p2-tape-cell p2-tape-${m.source}${i < drive.k ? ' is-on' : ''}`} />
      ))}
    </div>
  );
}
