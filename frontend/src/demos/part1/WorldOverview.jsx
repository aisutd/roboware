// Part 1 overview slide: a simple visual of the warehouse world, in four panels.
//   1. The warehouse map (the app's real map; robots appear once a live run starts).
//   2. Live stats: aisles, racks, charging stations, packing desks, robots and orders.
//   3. The editor that changes the layout and its contents (opens the Floor editor tab).
//   4. Product inventory: stock per product, units ordered, and stock going out and coming back in.
import './overview.css';
import { useEffect, useMemo, useReducer, useState } from 'react';
import { PixelIcon } from '../../components/PixelIcon';
import { WarehouseMapCanvas } from '../../components/WarehouseMapCanvas';
import { connectSessionStream, initialSessionState, sessionReducer } from '../../services/sessionStream';
import { useDemoSession } from '../useDemoSession';

const SESSION_BODY = {
  layout_id: 'default',
  robot_count: 5,
  routing_mode: 'astar',
  stop: { type: 'manual', value: null },
  orders: { rate_per_100: 14, rush_fraction: 0.1, seed: 11, size_weights: [50, 30, 20] },
};

// The app's stream reducer, plus running totals per product: units ordered (each order counted once), and
// stock going out (picked) or coming back in (restocked), from the change in stock between frames.
const initialOverview = { session: initialSessionState, moves: { ordered: {}, out: {}, in: {}, seen: {} } };

function overviewReducer(state, message) {
  if (message.type === 'reset') return initialOverview;
  const session = sessionReducer(state.session, message);
  if (message.type !== 'frame') return { ...state, session };
  const prev = state.moves;
  const moves = { ordered: { ...prev.ordered }, out: { ...prev.out }, in: { ...prev.in }, seen: { ...prev.seen } };
  for (const order of session.orders) {
    if (moves.seen[order.id]) continue;
    moves.seen[order.id] = true;
    for (const item of order.items ?? []) moves.ordered[item.sku] = (moves.ordered[item.sku] ?? 0) + item.qty;
  }
  for (const [sku, qty] of Object.entries(session.stock)) {
    const diff = qty - (state.session.stock[sku] ?? qty);
    if (diff < 0) moves.out[sku] = (moves.out[sku] ?? 0) - diff;
    if (diff > 0) moves.in[sku] = (moves.in[sku] ?? 0) + diff;
  }
  return { session, moves };
}

// Squares the editor can paint, in the same colours as the editor's brushes.
const KINDS = [
  { kind: 'aisle', label: 'Floor', color: '#3a4652' },
  { kind: 'rack', label: 'Rack', color: '#c9a46f' },
  { kind: 'charger', label: 'Charger', color: '#37d27a' },
  { kind: 'packing', label: 'Packing', color: '#8eafe4' },
  { kind: 'unload', label: 'Unload bay', color: '#b6a0d5' },
  { kind: 'shipping', label: 'Drop-off', color: '#b98f45' },
  { kind: 'void', label: 'No floor', color: 'transparent' },
];

export function WorldOverview({ onOpenEditor }) {
  const [base, setBase] = useState(null);
  const [loadError, setLoadError] = useState(null);
  const { sessionId, phase, error, start, stop } = useDemoSession(SESSION_BODY);
  const [{ session: state, moves }, dispatch] = useReducer(overviewReducer, initialOverview);

  useEffect(() => {
    if (!sessionId) return undefined;
    dispatch({ type: 'reset' });
    const client = connectSessionStream(sessionId, dispatch);
    return () => client.close();
  }, [sessionId]);

  // The built-in warehouse as saved: the map and the product list before anything runs.
  useEffect(() => {
    let alive = true;
    fetch('/api/layouts/default')
      .then((r) => { if (!r.ok) throw new Error(`layout ${r.status}`); return r.json(); })
      .then((data) => { if (alive) setBase(data); })
      .catch((e) => { if (alive) setLoadError(e.message); });
    return () => { alive = false; };
  }, []);

  const run = () => start();

  const live = phase === 'live' && Boolean(state.layout);
  const layout = state.layout ?? base;
  const products = base?.products ?? [];
  const stock = live ? state.stock : Object.fromEntries(products.map((p) => [p.sku, p.stock]));

  const counts = useMemo(() => {
    const n = {};
    for (const row of layout?.cells ?? []) for (const kind of row) n[kind] = (n[kind] ?? 0) + 1;
    return n;
  }, [layout]);
  const charging = state.robots.filter((r) => r.status === 'charging').length;
  const packing = state.stations.filter((s) => s.occupant).length;
  const working = state.robots.filter((r) => r.status !== 'idle').length;
  const openOrders = state.orders.filter((o) => o.status !== 'delivered').length;
  const m = moves;
  const rows = [...products].sort((a, b) => (m.ordered[b.sku] ?? 0) - (m.ordered[a.sku] ?? 0) || a.sku.localeCompare(b.sku));

  const STATS = [
    { icon: 'floor', label: 'Aisle squares', value: counts.aisle ?? 0 },
    { icon: 'rack', label: 'Racks', value: counts.rack ?? 0, sub: `${products.length} products` },
    { icon: 'bolt', label: 'Charging stations', value: live ? `${charging}/${counts.charger ?? 0}` : counts.charger ?? 0, sub: live ? 'in use' : null, tone: 'green' },
    { icon: 'box', label: 'Packing desks', value: live ? `${packing}/${counts.packing ?? 0}` : counts.packing ?? 0, sub: live ? 'in use' : null, tone: 'blue' },
    { icon: 'robot', label: 'Robots', value: live ? `${working}/${state.robots.length}` : '–', sub: live ? 'working' : 'start a run' },
    { icon: 'ticket', label: 'Orders', value: live ? openOrders : '–', sub: live ? `${state.stats?.delivered ?? 0} delivered` : 'start a run', tone: 'amber' },
  ];

  return (
    <div className="p1o">
      <header className="p1o-top">
        <div className="p1o-heading">
          <span className="p1o-kicker">The warehouse world</span>
          <h2>One floor, its stations and its stock</h2>
        </div>
        <div className="p1o-run">
          {phase === 'live'
            ? <button type="button" className="px-btn px-small" onClick={stop}>■ Stop</button>
            : <button type="button" className="px-btn px-small px-primary" onClick={run} disabled={phase === 'starting' || !base}>▶ Run live</button>}
          <span className={`p1o-status${live ? ' is-live' : ''}`}><i />{live ? `live · tick ${state.tick}` : phase === 'starting' ? 'starting' : 'layout only'}</span>
          {(error || loadError) && <span className="p1o-error">{error || loadError}</span>}
        </div>
      </header>

      <div className="p1o-board">
        <section className="p1o-panel p1o-map">
          <h3><b>1</b>Warehouse map</h3>
          <div className="p1o-mapbox">
            {layout ? (
              <WarehouseMapCanvas layout={layout} robots={state.robots} stations={state.stations} stock={stock}
                flashToken={state.tick} robotCheers={state.robotCheers} receiving={live ? state.receiving : null}
                shipments={live ? state.shipments : null} paused={!live} overlay minimap={false} wheelZoom={false} />
            ) : <div className="p1o-wait">Loading the warehouse…</div>}
          </div>
          <div className="p1o-legend">
            {KINDS.filter((k) => k.kind !== 'void').map((k) => (
              <span key={k.kind}><i style={{ background: k.color }} />{k.label} <b>{counts[k.kind] ?? 0}</b></span>
            ))}
          </div>
        </section>

        <section className="p1o-panel p1o-stats">
          <h3><b>2</b>Live stats</h3>
          <div className="p1o-tiles">
            {STATS.map((s) => (
              <div key={s.label} className={`p1o-tile${s.tone ? ` is-${s.tone}` : ''}`}>
                <span className="p1o-tile-head"><PixelIcon name={s.icon} />{s.label}</span>
                <b key={String(s.value)}>{s.value}</b>
                {s.sub && <small>{s.sub}</small>}
              </div>
            ))}
          </div>
        </section>

        <section className="p1o-panel p1o-editor">
          <h3><b>3</b>The editor</h3>
          <p>Paint the floor square by square to change the layout. Products are placed on the rack faces, and the floor is checked before it can run.</p>
          <div className="p1o-brushes">
            {KINDS.map((k) => <span key={k.kind}><i className={k.kind === 'void' ? 'is-void' : ''} style={{ background: k.color }} />{k.label}</span>)}
          </div>
          <button type="button" className="px-btn px-small px-primary p1o-open" onClick={onOpenEditor}>Open the floor editor →</button>
        </section>

        <section className="p1o-panel p1o-products">
          <h3><b>4</b>Products &amp; orders</h3>
          <div className="p1o-table" role="table" aria-label="Product inventory">
            <div className="p1o-row p1o-row-head" role="row">
              <span role="columnheader">Product</span><span role="columnheader">Stock</span>
              <span role="columnheader">Ordered</span><span role="columnheader">Out</span><span role="columnheader">In</span>
            </div>
            {rows.map((p) => {
              const qty = stock[p.sku] ?? p.stock;
              const low = qty <= Math.max(1, Math.floor(p.capacity / 4));
              return (
                <div key={p.sku} className="p1o-row" role="row">
                  <span className="p1o-name" role="cell">{p.name}<em>{p.sku}</em></span>
                  <span className="p1o-stock" role="cell">
                    <span className="p1o-bar"><i className={low ? 'is-low' : ''} style={{ width: `${Math.min(100, (qty / p.capacity) * 100)}%` }} /></span>
                    <b>{qty}/{p.capacity}</b>
                  </span>
                  <span className="p1o-n" role="cell">{m.ordered[p.sku] ?? 0}</span>
                  <span className="p1o-n is-out" role="cell">{m.out[p.sku] ? `−${m.out[p.sku]}` : '0'}</span>
                  <span className="p1o-n is-in" role="cell">{m.in[p.sku] ? `+${m.in[p.sku]}` : '0'}</span>
                </div>
              );
            })}
          </div>
        </section>
      </div>
    </div>
  );
}
