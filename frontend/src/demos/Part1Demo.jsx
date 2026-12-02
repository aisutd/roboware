import './part1.css';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { cellKey, cellsOnLine, coordLabel, pickFaces } from '../lib/grid';
import { BoardDefs, MouthBars, T, Tile, TileLayer } from './part1/Board';
import OrderStrip from './part1/OrderStrip';
import { WorldOverview } from './part1/WorldOverview';
import { assignProducts, cellsOf, checkWorld, destinations, exteriorLayers, fingerprint, reachLayers } from './part1/world';

const BRUSHES = [
  { kind: 'aisle', label: 'Floor' },
  { kind: 'rack', label: 'Rack' },
  { kind: 'charger', label: 'Charger' },
  { kind: 'packing', label: 'Packing' },
  { kind: 'unload', label: 'Unload' },
  { kind: 'shipping', label: 'Drop-off' },
  { kind: 'void', label: 'No floor' },
];
const KIND_LABEL = { aisle: 'floor', rack: 'rack', charger: 'charger', packing: 'packing', unload: 'unload bay', shipping: 'drop-off', void: 'no floor', dock: 'dock' };
const reducedMotion = () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

function Stat({ value, label, tone }) {
  return (
    <div className={`p1-stat${tone ? ` is-${tone}` : ''}`}>
      <span key={value} className="demo-big p1-pop">{value}</span>
      <span className="demo-label">{label}</span>
    </div>
  );
}

function FingerprintChip({ hash, server }) {
  const bytes = hash ? hash.match(/../g).map((h) => parseInt(h, 16)) : [];
  const same = hash && hash === server;
  return (
    <div className="demo-card p1-fp">
      <div className="p1-fp-head">
        <span className="demo-label">Fingerprint · SHA-256</span>
        {hash && <span className={`p1-badge ${same ? 'is-ok' : 'is-warn'}`}>{same ? '= server' : 'new floor'}</span>}
      </div>
      <div key={hash} className="p1-fp-bits p1-flash" aria-hidden="true">
        {bytes.map((b, i) => <span key={i} style={{ background: `hsl(${(b * 1.41) | 0} ${45 + (b % 4) * 10}% ${38 + (b % 5) * 7}%)` }} />)}
      </div>
      <code className="p1-fp-hex">{hash ? `${hash.slice(0, 8)} ${hash.slice(8, 16)} …` : '—'}</code>
      <div className={`p1-fp-model ${same ? 'is-ok' : 'is-warn'}`}>{same ? 'model ✓ fits' : 'model ✗ retrain'}</div>
    </div>
  );
}

// Part 1 has two tabs: a simple overview (map, live stats, editor, products) and the hands-on floor editor.
const TABS = [['overview', 'Overview'], ['editor', 'Floor editor']];

export default function Part1Demo() {
  const [tab, setTab] = useState('overview');
  return (
    <div className="p1-wrap">
      <div className="p1-tabs" role="tablist">
        {TABS.map(([id, label], i) => (
          <button key={id} type="button" role="tab" aria-selected={tab === id} aria-pressed={tab === id} className="px-btn px-small px-toggle" onClick={() => setTab(id)}>
            <span className="px-led" /><b className="p1-tabnum">{i + 1}</b>{label}
          </button>
        ))}
      </div>
      <div className="p1-pane">
        {tab === 'overview' ? <WorldOverview onOpenEditor={() => setTab('editor')} /> : <FloorEditor />}
      </div>
    </div>
  );
}

function FloorEditor() {
  const [server, setServer] = useState(null);
  const [error, setError] = useState(false);
  const [cells, setCells] = useState(null);
  const [products, setProducts] = useState([]);
  const [brush, setBrush] = useState('rack');
  const [hover, setHover] = useState(null);
  const [wave, setWave] = useState(null);
  const [hash, setHash] = useState(null);
  const [loadId, setLoadId] = useState(0);
  const svgRef = useRef(null);
  const paintRef = useRef(null);
  const timerRef = useRef(null);

  useEffect(() => {
    const ctrl = new AbortController();
    fetch('/api/layouts/default', { signal: ctrl.signal })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(r.status))))
      .then((data) => { setServer(data); setCells(data.cells.map((row) => [...row])); setProducts(data.products); setError(false); })
      .catch((e) => { if (e.name !== 'AbortError') setError(true); });
    return () => ctrl.abort();
  }, [loadId]);

  useEffect(() => {
    if (!cells) return undefined;
    let alive = true;
    fingerprint(cells).then((h) => { if (alive) setHash(h); });
    return () => { alive = false; };
  }, [cells]);

  useEffect(() => () => clearTimeout(timerRef.current), []);

  const world = useMemo(() => {
    if (!cells) return null;
    const faces = pickFaces(cells);
    return { faces, check: checkWorld(cells, products), dests: destinations(cells, products), racks: cellsOf(cells, 'rack').length, chargers: cellsOf(cells, 'charger') };
  }, [cells, products]);

  const stopWave = () => { clearTimeout(timerRef.current); setWave(null); };

  const runWave = useCallback((kind) => {
    if (!cells) return;
    clearTimeout(timerRef.current);
    const start = cellsOf(cells, 'charger')[0];
    const { layers, seen } = kind === 'outside' ? exteriorLayers(cells) : reachLayers(cells, start);
    const step = reducedMotion() ? 0 : kind === 'outside' ? 55 : 45;
    const id = Date.now();
    setWave({ kind, layers, seen, id, step, start, done: false });
    timerRef.current = setTimeout(() => setWave((w) => (w && w.id === id ? { ...w, done: true } : w)), layers.length * step + 350);
  }, [cells]);

  const paint = useCallback((points) => {
    setCells((prev) => {
      let next = prev;
      for (const [x, y] of points) {
        if (prev[y]?.[x] === undefined || next[y][x] === brush) continue;
        if (next === prev) next = prev.map((row) => row);
        next[y] = next[y] === prev[y] ? [...prev[y]] : next[y];
        next[y][x] = brush;
      }
      return next;
    });
  }, [brush]);

  const reset = useCallback(() => {
    if (!server) return;
    clearTimeout(timerRef.current);
    setWave(null);
    setCells(server.cells.map((row) => [...row]));
    setProducts(server.products);
  }, [server]);

  const restock = useCallback(() => { if (cells) setProducts(assignProducts(cells, 24)); }, [cells]);

  // Presenter keys: 1-7 brushes, F outside, R reach, P place stock, 0 reset.
  useEffect(() => {
    const onKey = (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey || /INPUT|TEXTAREA|SELECT/.test(e.target?.tagName)) return;
      if (e.key === 'f' || e.key === 'F') runWave('outside');
      else if (e.key === 'r' || e.key === 'R') runWave('reach');
      else if (e.key === 'p' || e.key === 'P') restock();
      else if (e.key === '0') reset();
      else if (e.key === 'Escape') { clearTimeout(timerRef.current); setWave(null); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [runWave, restock, reset]);

  if (error) {
    return (
      <div className="demo-loading p1-offline">
        <span>Server offline</span>
        <button type="button" className="px-btn px-small" onClick={() => setLoadId((n) => n + 1)}>Retry</button>
      </div>
    );
  }
  if (!cells || !world) return <div className="demo-loading">Loading the warehouse…</div>;

  const w = cells[0].length;
  const h = cells.length;
  const cellAt = (e) => {
    const svg = svgRef.current;
    const pt = svg.createSVGPoint();
    pt.x = e.clientX; pt.y = e.clientY;
    const p = pt.matrixTransform(svg.getScreenCTM().inverse());
    return [Math.floor(p.x / T), Math.floor(p.y / T)];
  };
  const inside = ([x, y]) => x >= 0 && y >= 0 && x < w && y < h;
  const onDown = (e) => {
    if (e.button !== 0) return;
    const c = cellAt(e);
    if (!inside(c)) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    paintRef.current = c;
    stopWave();
    paint([c]);
  };
  const onMove = (e) => {
    const c = cellAt(e);
    const key = inside(c) ? cellKey(c[0], c[1]) : null;
    if (key !== hover) setHover(key);
    if (!paintRef.current) return;
    const clamped = [Math.min(w - 1, Math.max(0, c[0])), Math.min(h - 1, Math.max(0, c[1]))];
    paint(cellsOnLine(paintRef.current, clamped));
    paintRef.current = clamped;
  };
  const onUp = () => { paintRef.current = null; };

  const { check } = world;
  const facesSet = new Set(world.faces.map(([x, y]) => cellKey(x, y)));
  const misplaced = new Set(check.misplaced.map(([x, y]) => cellKey(x, y)));
  const stranded = [...check.bays, ...check.zones].filter((z) => z.side === null).flatMap((z) => z.cells);
  const unreached = wave?.kind === 'reach' && wave.done ? world.dests.filter(([x, y]) => !wave.seen.has(cellKey(x, y))) : [];
  const stocked = products.filter((p) => facesSet.has(cellKey(p.face[0], p.face[1]))).length;
  const [hx, hy] = hover ? hover.split(',').map(Number) : [];
  const verdict = wave?.done && (wave.kind === 'reach'
    ? (unreached.length ? { tone: 'bad', text: `${unreached.length} cut off` } : { tone: 'ok', text: `${world.dests.length}/${world.dests.length} reached` })
    : { tone: 'blue', text: `${wave.seen.size} outside` });

  return (
    <div className="p1">
      <section className="demo-card p1-map">
        <div className="p1-palette" role="toolbar" aria-label="Paint">
          {/* Brushes are click-only: the number keys switch between the six presentations. */}
          {BRUSHES.map((b) => (
            <button key={b.kind} type="button" className="p1-brush" aria-pressed={brush === b.kind} onClick={() => setBrush(b.kind)} title={b.label}>
              <svg viewBox={`0 0 ${T} ${T}`} aria-hidden="true"><Tile kind={b.kind} /></svg>
              <span>{b.label}</span>
            </button>
          ))}
        </div>

        <div className={`p1-board${wave ? ` is-wave-${wave.kind}` : ''}`}>
          <svg
            ref={svgRef}
            viewBox={`${-T} ${-T} ${(w + 2) * T} ${(h + 2) * T}`}
            className="p1-svg"
            onPointerDown={onDown}
            onPointerMove={onMove}
            onPointerUp={onUp}
            onPointerCancel={onUp}
            onPointerLeave={() => setHover(null)}
            role="img"
            aria-label="Warehouse floor, paintable"
          >
            <BoardDefs />
            <rect className="p1-outside" x={-T + 1} y={-T + 1} width={(w + 2) * T - 2} height={(h + 2) * T - 2} />
            <TileLayer cells={cells} />

            {world.faces.map(([x, y]) => <rect key={`f${x},${y}`} className="p1-face" x={x * T + 1} y={y * T + 1} width={T - 2} height={T - 2} />)}

            {products.map((p) => {
              const [x, y] = p.face;
              const bad = misplaced.has(cellKey(x, y));
              return <rect key={p.sku} className={`p1-box${bad ? ' is-bad' : ''}`} x={x * T + 5} y={y * T + 5} width={4} height={4} />;
            })}

            <MouthBars zones={check.bays} color="#f0c06a" />
            <MouthBars zones={check.zones} color="#37d27a" />

            {stranded.map(([x, y]) => (
              <g key={`s${x},${y}`} className="p1-stranded">
                <rect x={x * T} y={y * T} width={T} height={T} fill="url(#p1-bad)" opacity={0.8} />
                <rect x={x * T + 0.5} y={y * T + 0.5} width={T - 1} height={T - 1} fill="rgb(255 143 143 / 18%)" stroke="#ff8f8f" strokeWidth={1.4} />
              </g>
            ))}

            {wave && (
              <g key={wave.id} className={`p1-wave is-${wave.kind}`}>
                {wave.layers.flatMap((layer, d) => layer.map(([x, y]) => (
                  <rect key={`${x},${y}`} x={x * T} y={y * T} width={T} height={T} style={{ animationDelay: `${d * wave.step}ms` }} />
                )))}
                {wave.kind === 'reach' && wave.layers.flatMap((layer, d) => layer.map(([x, y]) => (
                  <text key={`t${x},${y}`} x={x * T + T / 2} y={y * T + T / 2 + 2} style={{ animationDelay: `${d * wave.step}ms` }}>{d}</text>
                )))}
                {wave.kind === 'reach' && wave.start && <rect className="p1-origin" x={wave.start[0] * T - 1} y={wave.start[1] * T - 1} width={T + 2} height={T + 2} />}
              </g>
            )}

            {unreached.map(([x, y]) => (
              <g key={`u${x},${y}`} className="p1-unreached">
                <rect x={x * T + 0.75} y={y * T + 0.75} width={T - 1.5} height={T - 1.5} />
                <path d={`M${x * T + 4} ${y * T + 4}l6 6m0 -6l-6 6`} />
              </g>
            ))}

            {hover && <rect className="p1-hover" x={hx * T} y={hy * T} width={T} height={T} />}
          </svg>

          <div className="p1-chips">
            {hover && <span className="p1-chip"><b className="p1-num">{coordLabel(hx, hy)}</b> {KIND_LABEL[cells[hy][hx]]}{facesSet.has(hover) ? ' · pick face' : ''}</span>}
            {verdict && <span key={wave.id} className={`p1-chip p1-verdict is-${verdict.tone}`}>{verdict.text}</span>}
          </div>
        </div>

        <div className="p1-actions">
          <button type="button" className="px-btn px-small p1-btn-blue" onClick={() => runWave('outside')}>Flood outside <kbd>F</kbd></button>
          <button type="button" className="px-btn px-small px-primary" onClick={() => runWave('reach')} disabled={!world.chargers.length}>BFS from charger <kbd>R</kbd></button>
          <button type="button" className="px-btn px-small" onClick={restock}>Place stock <kbd>P</kbd></button>
          <span className="p1-spacer" />
          <span className="p1-legend"><i className="lg-face" />pick face</span>
          <span className="p1-legend"><i className="lg-box" />stock</span>
          <span className="p1-legend"><i className="lg-mouth" />mouth</span>
          <button type="button" className="px-btn px-small" onClick={reset}>Reset <kbd>0</kbd></button>
        </div>
      </section>

      <aside className="p1-side">
        <div className="p1-stats">
          <Stat value={world.racks} label="racks" />
          <Stat value={world.faces.length} label="pick faces" tone="amber" />
          <Stat value={world.dests.length} label="destinations" tone="green" />
          <Stat value={`${stocked}/${products.length}`} label="stocked" tone={stocked < products.length ? 'red' : 'blue'} />
        </div>

        <FingerprintChip hash={hash} server={server.fingerprint} />

        <div className={`demo-card p1-rules${check.ok ? ' is-ok' : ' is-bad'}`}>
          <div className="p1-fp-head">
            <span className="demo-label">Validate · 8 rules</span>
            <span className={`p1-badge ${check.ok ? 'is-ok' : 'is-bad'}`}>{check.ok ? 'valid' : 'rejected'}</span>
          </div>
          <ul>
            {check.rules.map((r) => (
              <li key={r.id} className={r.ok ? 'is-ok' : 'is-bad'}>
                <span className="p1-led" />{r.label}
                {!r.ok && r.cells?.length > 0 && <b className="p1-num">{r.cells.length}</b>}
              </li>
            ))}
          </ul>
        </div>
      </aside>

      <OrderStrip skus={products.map((p) => p.sku)} />
    </div>
  );
}
