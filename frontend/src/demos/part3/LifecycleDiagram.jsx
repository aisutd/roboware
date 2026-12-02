import { BANDS, EDGES, GROUP, NODES, NODE_H, NODE_W, PILLS, PILL_W, WORK, edgeKey } from './lifecycleEdges';
import { STATES } from './lifecycle';

// The robot state machine as three lanes fed by a hub; the geometry lives in lifecycleEdges.js.
export function LifecycleDiagram({ life }) {
  const active = life.edge ? edgeKey(life.edge) : null;
  return (
    <svg className="p3-fsm" viewBox="0 0 1000 392" role="img" aria-label="Robot state machine">
      <defs>
        <marker id="p3-arrow" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
          <path d="M0 0 L8 4 L0 8 z" className="p3-arrowhead" />
        </marker>
        <marker id="p3-arrow-on" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
          <path d="M0 0 L8 4 L0 8 z" className="p3-arrowhead is-on" />
        </marker>
      </defs>
      {BANDS.map((b) => (
        <g key={b.name} className="p3-band">
          <rect x="190" y={b.y} width="800" height={b.h} rx="6" />
          <text x="980" y={b.y + 15} textAnchor="end">{b.name}</text>
        </g>
      ))}
      {EDGES.map((e) => {
        const on = e.key === active;
        return (
          <g key={e.key} className={`p3-edge${e.dash ? ' is-dash' : ''}${on ? ' is-on' : ''}`}>
            <path d={e.d} markerEnd={`url(#${on ? 'p3-arrow-on' : 'p3-arrow'})`} />
            {e.label && <text className="p3-edge-label" x={e.label[1]} y={e.label[2]} textAnchor="middle">{e.label[0]}</text>}
          </g>
        );
      })}
      {PILLS.map((p) => (
        <g key={p.key} className={`p3-pill${p.key === active ? ' is-on' : ''}`} transform={`translate(${p.x - PILL_W / 2} ${p.y - 13})`}>
          <rect width={PILL_W} height="26" rx="13" />
          <text x={PILL_W / 2} y="17" textAnchor="middle">{p.text}</text>
        </g>
      ))}
      {STATES.map((s) => {
        const [x, y] = NODES[s];
        const on = life.status === s;
        return (
          <g key={s} className={`p3-node g-${GROUP[s] ?? 'order'}${on ? ' is-on' : ''}${WORK.has(s) ? ' is-work' : ''}`} transform={`translate(${x - NODE_W / 2} ${y - NODE_H / 2})`}>
            <rect width={NODE_W} height={NODE_H} rx="4" />
            <text x={NODE_W / 2} y={NODE_H / 2 + 4} textAnchor="middle">{s}</text>
          </g>
        );
      })}
    </svg>
  );
}
