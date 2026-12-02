// Part 5 live demo: the five-press "Request → Update" slide (part5/FlowSlide.jsx), the real stream reducer fed by
// a real session, and the real Layout Studio history.
import './part5.css';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../services/api';
import { connectSessionStream, initialSessionState, sessionReducer } from '../services/sessionStream';
import { emptyLayoutHistory, layoutHistoryReducer } from '../lib/layoutHistory';
import { cellsOnLine, trimVoid, withGhostRing } from '../lib/grid';
import { SLICES, changedSlices, digest, messageChip, ratePerSecond, replay, shouldDrop, sparkPoints } from './part5/pipeline';
import { START_CELLS, scriptActions } from './part5/editorScript';
import FlowSlide from './part5/FlowSlide';

const SESSION_BODY = {
  layout_id: 'default',
  robot_count: 4,
  routing_mode: 'astar',
  stop: { type: 'manual', value: null },
  orders: { rate_per_100: 6, rush_fraction: 0.1, seed: 42, size_weights: [50, 30, 20] },
};
const SPEEDS = [[1, '1×'], [5, '5×'], ['max', 'MAX']];
const MAX_CHIPS = 28;
const HISTORY = 120;

// Stop the session this demo created. keepalive lets the request outlive the page (unload, tab switch).
function stopRemote(id, keepalive = false) {
  const url = `/api/sessions/${id}/control`;
  const body = JSON.stringify({ action: 'stop', speed: null });
  const beacon = () => navigator.sendBeacon?.(url, new Blob([body], { type: 'application/json' }));
  try {
    return fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body, keepalive }).catch(() => { if (keepalive) beacon(); });
  } catch {
    beacon();
    return Promise.resolve();
  }
}

const freshMeta = () => ({ seq: 0, received: 0, reduced: 0, dropped: 0, times: [], chips: [], changes: {}, last: [], history: [], lastMsg: null });

function StreamDemo() {
  const [phase, setPhase] = useState('idle');
  const [error, setError] = useState(null);
  const [sessionId, setSessionId] = useState(null);
  const [speed, setSpeed] = useState(1);
  const [lossy, setLossy] = useState(false);
  const [view, setView] = useState(() => ({ state: initialSessionState, meta: freshMeta(), rate: 0 }));
  const [check, setCheck] = useState(null);

  const stateRef = useRef(initialSessionState);
  const metaRef = useRef(freshMeta());
  const lossyRef = useRef(false);
  const clientRef = useRef(null);
  const sessionRef = useRef(null);
  const runRef = useRef(0);
  const mountedRef = useRef(true);
  const rafRef = useRef(0);

  const flush = useCallback(() => {
    rafRef.current = 0;
    const meta = metaRef.current;
    setView({ state: stateRef.current, meta: { ...meta, chips: [...meta.chips] }, rate: ratePerSecond(meta.times, performance.now()) });
  }, []);
  const schedule = useCallback(() => {
    if (!rafRef.current) rafRef.current = requestAnimationFrame(flush);
  }, [flush]);

  const onMessage = useCallback((msg) => {
    const meta = metaRef.current;
    meta.seq += 1;
    meta.received += 1;
    const now = performance.now();
    meta.times.push(now);
    while (meta.times.length && now - meta.times[0] > 3000) meta.times.shift();
    const chip = { ...messageChip(msg), id: meta.seq, lane: meta.seq % 4 };
    if (shouldDrop(msg, meta.seq, lossyRef.current ? 'lossy' : 'all')) {
      meta.dropped += 1;
      meta.chips.push({ ...chip, dropped: true });
    } else {
      const prev = stateRef.current;
      const next = sessionReducer(prev, msg);
      const changed = changedSlices(prev, next);
      changed.forEach((key) => { meta.changes[key] = (meta.changes[key] ?? 0) + 1; });
      meta.last = changed;
      meta.reduced += 1;
      meta.lastMsg = msg;
      meta.history.push({ msg, state: next });
      if (meta.history.length > HISTORY) meta.history.shift();
      stateRef.current = next;
      meta.chips.push(chip);
    }
    if (meta.chips.length > MAX_CHIPS) meta.chips.splice(0, meta.chips.length - MAX_CHIPS);
    schedule();
  }, [schedule]);

  const teardown = useCallback((keepalive) => {
    runRef.current += 1;
    clientRef.current?.close();
    clientRef.current = null;
    const id = sessionRef.current;
    sessionRef.current = null;
    return id ? stopRemote(id, keepalive) : Promise.resolve();
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    const onHide = () => { teardown(true); };
    window.addEventListener('pagehide', onHide);
    return () => {
      mountedRef.current = false;
      window.removeEventListener('pagehide', onHide);
      cancelAnimationFrame(rafRef.current);
      rafRef.current = 0;
      teardown(true);
    };
  }, [teardown]);

  const connect = async () => {
    if (phase === 'starting' || phase === 'live') return;
    stateRef.current = initialSessionState;
    metaRef.current = freshMeta();
    setCheck(null);
    setError(null);
    setSpeed(1);
    flush();
    setPhase('starting');
    const run = ++runRef.current;
    try {
      const created = await api.createSession(SESSION_BODY);
      if (run !== runRef.current || !mountedRef.current) { stopRemote(created.id, true); return; }
      sessionRef.current = created.id;
      setSessionId(created.id);
      await api.controlSession(created.id, 'play', null);
      if (run !== runRef.current || !mountedRef.current) return;
      clientRef.current = connectSessionStream(created.id, onMessage);
      setPhase('live');
    } catch (err) {
      if (run !== runRef.current) return;
      setError(err.message);
      setPhase('error');
      teardown(false);
    }
  };

  const stop = async () => {
    setPhase('stopping');
    await teardown(false);
    if (!mountedRef.current) return;
    metaRef.current.times = [];
    flush();
    setPhase('stopped');
  };

  const changeSpeed = async (value) => {
    setSpeed(value);
    if (!sessionRef.current) return;
    try { await api.controlSession(sessionRef.current, 'set_speed', value); } catch (err) { setError(err.message); }
  };

  const toggleLossy = () => { lossyRef.current = !lossyRef.current; setLossy(lossyRef.current); };

  const runReplay = () => {
    const { history } = metaRef.current;
    if (history.length < 2) return;
    const replayed = replay(sessionReducer, history[0].state, history.slice(1).map((h) => h.msg));
    const live = digest(JSON.stringify(stateRef.current));
    const again = digest(JSON.stringify(replayed));
    setCheck({ count: history.length - 1, live, again, ok: live === again, at: metaRef.current.reduced });
  };

  const { state, meta, rate } = view;
  const live = phase === 'live';
  const status = error ? 'error' : phase;

  return (
    <div className="p5-stream">
      <div className="p5-bar demo-controls">
        <button type="button" className="px-btn px-small px-primary" onClick={connect} disabled={phase === 'starting' || live || phase === 'stopping'}>
          ▶ Connect
        </button>
        <button type="button" className="px-btn px-small" onClick={stop} disabled={!live && phase !== 'starting'}>■ Stop</button>
        <span className="p5-sep" />
        <span className="p5-bar-label">speed</span>
        {SPEEDS.map(([value, label]) => (
          <button key={label} type="button" className="px-btn px-small px-toggle" aria-pressed={speed === value} onClick={() => changeSpeed(value)} disabled={!live}>
            <span className="px-led" />{label}
          </button>
        ))}
        <span className="p5-sep" />
        <button type="button" className="px-btn px-small px-toggle" aria-pressed={lossy} onClick={toggleLossy}>
          <span className="px-led" />Drop 2/3 frames
        </button>
        <span className={`p5-status is-${status}`}>
          <i />{status === 'idle' ? 'offline' : status}
          {sessionId && <code>{sessionId}</code>}
          {error && <em>{error}</em>}
        </span>
      </div>

      <section className="p5-pipe">
        <div className="demo-card p5-lane">
          <div className="demo-label">WebSocket · /stream</div>
          <div className="p5-track">
            {meta.chips.map((chip) => (
              <span key={chip.id} className={`p5-chip t-${chip.type}${chip.dropped ? ' is-dropped' : ''}`} style={{ '--lane': chip.lane }}>
                {chip.type === 'frame' ? chip.label : chip.type}
                {chip.events > 0 && <b>+{chip.events}</b>}
              </span>
            ))}
            {!meta.received && <span className="p5-track-empty">waiting for messages</span>}
          </div>
          <FullPicture msg={meta.lastMsg} />
          <div className="p5-lane-foot">
            <span><b className="p5-num">{rate}</b> msg/s</span>
            <span><b className="p5-num">{meta.received}</b> in</span>
            <span className={meta.dropped ? 'is-red' : ''}><b className="p5-num">{meta.dropped}</b> dropped</span>
          </div>
        </div>

        <div className="p5-arrow" aria-hidden="true"><span /></div>

        <div className="demo-card p5-reducer">
          <div className="demo-label">pure reducer</div>
          <div className="p5-fn">sessionReducer<span>(state, msg)</span></div>
          <div className="p5-core">
            <span key={meta.reduced} className="p5-core-flash" />
            <span className="p5-num p5-core-n">{meta.reduced}</span>
            <span className="p5-core-cap">reduced</span>
          </div>
          <ul className="p5-pure">
            <li>no timers</li><li>no random</li><li>no I/O</li>
          </ul>
        </div>

        <div className="p5-arrow" aria-hidden="true"><span /></div>

        <div className="demo-card p5-slices">
          <div className="demo-label">state slices <span className="p5-key"><i className="on" />new ref <i />same ref</span></div>
          <div className="p5-tiles">
            {SLICES.map((slice) => {
              const value = state[slice.key];
              const hit = meta.last.includes(slice.key);
              const n = meta.changes[slice.key] ?? 0;
              const shown = slice.summary(value);
              return (
                <div key={slice.key} className={`p5-tile${hit ? ' is-hit' : ''}`}>
                  {n > 0 && <span key={n} className="p5-tile-flash" />}
                  <span className="p5-tile-name">{slice.label}</span>
                  <span className="p5-num p5-tile-val">{shown}</span>
                  {slice.cap ? (
                    <span className="p5-mini"><i style={{ width: `${Math.min(100, (shown / slice.cap) * 100)}%` }} /></span>
                  ) : <span className="p5-tile-n">{n}×</span>}
                </div>
              );
            })}
          </div>
        </div>
      </section>

      <section className="p5-bottom">
        <div className="demo-card p5-mapcard">
          <div className="demo-label">UI = f(state)</div>
          <LiveMap layout={state.layout} robots={state.robots} />
          <div className="p5-map-foot">
            <span>tick <b className="p5-num">{state.tick}</b></span>
            <span>robots <b className="p5-num">{state.robots.length}</b></span>
            <span>delivered <b className="p5-num">{state.stats?.delivered ?? 0}</b></span>
          </div>
        </div>

        <div className="demo-card p5-caps">
          <div className="demo-label">bounded memory</div>
          <CapBar label="recentEvents" value={state.recentEvents.length} cap={50} tone="blue" />
          <CapBar label="metricSamples" value={state.metricSamples.length} cap={100} tone="green" note="every ≥10 ticks" />
          <div className="p5-vs">
            <div><span className="p5-num p5-vs-n">{meta.received}</span><span>messages in</span></div>
            <div className="p5-vs-arrow">→</div>
            <div><span className="p5-num p5-vs-n is-amber">{state.recentEvents.length + state.metricSamples.length}</span><span>items kept</span></div>
          </div>
          <div className="p5-events">
            {state.recentEvents.slice(0, 7).map((event, i) => (
              <span key={i} className={`p5-ev ev-${event.type}`}>{event.type}{event.robot ? ` ${event.robot}` : ''}</span>
            ))}
          </div>
        </div>

        <div className="demo-card p5-purity">
          <div className="demo-label">same msgs → same state</div>
          <button type="button" className="px-btn px-small px-primary" onClick={runReplay} disabled={meta.history.length < 2}>⟲ Replay last {Math.max(0, meta.history.length - 1)}</button>
          <div className={`p5-hashes${check ? (check.ok ? ' is-ok' : ' is-bad') : ''}`}>
            <div><span>live</span><code>{check?.live ?? '········'}</code></div>
            <div className="p5-eq">{check ? (check.ok ? '=' : '≠') : '?'}</div>
            <div><span>replay</span><code>{check?.again ?? '········'}</code></div>
          </div>
          <div className="p5-check">{check ? (check.ok ? `✓ identical · ${check.count} msgs` : '✕ differs') : 'press replay'}</div>
          <div className="demo-label p5-spark-label">metricSamples · delivered</div>
          <svg className="p5-spark" viewBox="0 0 200 48" preserveAspectRatio="none">
            <polyline points={sparkPoints(state.metricSamples, 'delivered', 200, 44)} />
          </svg>
          {state.metricSamples.length < 2 && <span className="p5-spark-wait">sampled every ≥10 ticks</span>}
        </div>
      </section>
    </div>
  );
}

// The keys of the newest message: every frame carries the whole picture.
function FullPicture({ msg }) {
  const parts = msg && (msg.type === 'frame' || msg.type === 'snapshot')
    ? [['robots', msg.robots?.length], ['orders', msg.orders?.length], ['stock', msg.stock && Object.keys(msg.stock).length],
      ['stations', msg.stations?.length], ['stats', msg.stats && Object.keys(msg.stats).length], ['events', msg.events?.length]]
    : [];
  return (
    <div className="p5-full">
      <span className="p5-full-tag">full picture</span>
      {parts.length ? parts.map(([k, v]) => <span key={k} className="p5-key-pill">{k}<b>{v ?? '–'}</b></span>) : <span className="p5-dim">no frame yet</span>}
    </div>
  );
}

function CapBar({ label, value, cap, tone, note }) {
  const full = value >= cap;
  return (
    <div className={`p5-cap tone-${tone}${full ? ' is-full' : ''}`}>
      <div className="p5-cap-head">
        <span>{label}</span>
        <span className="p5-num">{value}<em>/{cap}</em></span>
      </div>
      <div className="p5-cap-bar">
        {Array.from({ length: 20 }, (_, i) => <i key={i} className={i < Math.round((value / cap) * 20) ? 'on' : ''} />)}
      </div>
      <div className="p5-cap-note">{full ? 'CAPPED · oldest dropped' : note ?? 'newest first'}</div>
    </div>
  );
}

const CELL_COLOR = {
  aisle: '#2b3540', rack: '#c9a46f', packing: '#8eafe4', charger: '#37d27a', dock: '#f0c06a', shipping: '#b98f45', unload: '#b6a0d5',
};

function LiveMap({ layout, robots }) {
  const cells = useMemo(() => {
    if (!layout?.cells) return [];
    const out = [];
    layout.cells.forEach((row, y) => row.forEach((kind, x) => { if (kind !== 'void') out.push({ x, y, kind }); }));
    return out;
  }, [layout]);
  if (!layout?.cells) return <div className="p5-map p5-map-empty">connect to draw</div>;
  const w = layout.cells[0].length;
  const h = layout.cells.length;
  return (
    <svg className="p5-map" viewBox={`-0.2 -0.2 ${w + 0.4} ${h + 0.4}`} preserveAspectRatio="xMidYMid meet">
      {cells.map((c) => <rect key={`${c.x},${c.y}`} x={c.x + 0.06} y={c.y + 0.06} width={0.88} height={0.88} fill={CELL_COLOR[c.kind] ?? '#2b3540'} opacity={c.kind === 'aisle' ? 1 : 0.8} />)}
      {robots.map((r) => (
        <g key={r.id} className="p5-bot" style={{ transform: `translate(${r.x + 0.5}px, ${r.y + 0.5}px)` }}>
          <circle r="0.62" fill="none" stroke={r.color} strokeWidth="0.12" opacity="0.5" />
          <circle r="0.38" fill={r.color} />
        </g>
      ))}
    </svg>
  );
}

// ---------------------------------------------------------------------------------- Layout Studio

const BRUSHES = [['aisle', 'Floor'], ['void', 'Cut'], ['rack', 'Rack'], ['charger', 'Charger'], ['packing', 'Packing']];
const STROKE_HUES = ['#f0c06a', '#8eafe4', '#7fd8a6', '#ff8f8f', '#b6a0d5', '#e6a17d'];
const hue = (stroke) => STROKE_HUES[(stroke - 1) % STROKE_HUES.length];

function EditorDemo() {
  const [hist, setHist] = useState(() => layoutHistoryReducer(emptyLayoutHistory, { type: 'load', cells: START_CELLS }));
  const [log, setLog] = useState([]);
  const [brush, setBrush] = useState('aisle');
  const [cursor, setCursor] = useState(null);
  const [playing, setPlaying] = useState(false);
  const histRef = useRef(hist);
  const strokeRef = useRef(0);
  const drawRef = useRef(null);
  const gridRef = useRef(null);
  const timersRef = useRef([]);

  const clearTimers = () => { timersRef.current.forEach(clearTimeout); timersRef.current = []; };
  useEffect(() => () => { timersRef.current.forEach(clearTimeout); timersRef.current = []; }, []);

  const apply = useCallback((action, name) => {
    const prev = histRef.current;
    const next = layoutHistoryReducer(prev, action);
    histRef.current = next;
    setHist(next);
    if (action.type === 'grow') {
      const changed = next !== prev;
      setLog((rows) => {
        const last = rows[rows.length - 1];
        if (last?.stroke === action.stroke) return [...rows.slice(0, -1), { ...last, marks: [...last.marks, changed] }];
        return [...rows, { stroke: action.stroke, name, brush: action.brush, marks: [changed] }].slice(-9);
      });
    }
  }, []);

  const reset = () => {
    clearTimers();
    setPlaying(false);
    setCursor(null);
    strokeRef.current = 0;
    setLog([]);
    apply({ type: 'load', cells: START_CELLS });
  };

  const playScript = () => {
    reset();
    setPlaying(true);
    let at = 300;
    let stroke = 0;
    scriptActions(() => histRef.current.present).forEach(({ index, name, make }) => {
      if (index !== stroke) { stroke = index; at += 420; }
      timersRef.current.push(setTimeout(() => {
        const action = make();
        setCursor({ x: action.x, y: action.y });
        apply(action, name);
        strokeRef.current = action.stroke;
      }, at));
      at += 110;
    });
    timersRef.current.push(setTimeout(() => { setPlaying(false); setCursor(null); }, at + 300));
  };

  const jump = (target) => {
    let state = histRef.current;
    while (state.past.length > target && state.past.length) state = layoutHistoryReducer(state, { type: 'undo' });
    while (state.past.length < target && state.future.length) state = layoutHistoryReducer(state, { type: 'redo' });
    histRef.current = state;
    setHist(state);
  };

  const paintAt = (event) => {
    const el = document.elementFromPoint(event.clientX, event.clientY)?.closest('[data-cell]');
    if (!el || !gridRef.current?.contains(el) || !drawRef.current) return;
    const point = [Number(el.dataset.x), Number(el.dataset.y)];
    const { last, stroke } = drawRef.current;
    if (last && last[0] === point[0] && last[1] === point[1]) return;
    const line = last ? cellsOnLine(last, point).slice(1) : [point];
    const label = BRUSHES.find(([id]) => id === brush)?.[1].toLowerCase();
    for (const [x, y] of line) apply({ type: 'grow', x, y, brush, stroke }, label);
    drawRef.current.last = point;
    setCursor({ x: point[0], y: point[1] });
  };

  const onPointerDown = (event) => {
    if (playing || event.button !== 0) return;
    event.preventDefault();
    strokeRef.current += 1;
    drawRef.current = { stroke: strokeRef.current, last: null };
    paintAt(event);
    const move = (e) => paintAt(e);
    const up = () => {
      drawRef.current = null;
      setCursor(null);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };

  const trim = () => {
    const trimmed = trimVoid(hist.present);
    if (JSON.stringify(trimmed) !== JSON.stringify(hist.present)) apply({ type: 'replace', cells: trimmed });
  };

  const ring = withGhostRing(hist.present);
  const w = hist.present[0].length;
  const h = hist.present.length;
  const size = Math.max(14, Math.min(50, Math.floor(Math.min(580 / ring[0].length, 520 / ring.length))));
  const entries = [...hist.past, hist.present, ...hist.future];
  const index = hist.past.length;
  const actionsTotal = log.reduce((n, row) => n + row.marks.length, 0);

  return (
    <div className="p5-editor">
      <div className="demo-card p5-canvas">
        <div className="p5-brushes demo-controls">
          {BRUSHES.map(([id, label]) => (
            <button key={id} type="button" className="px-btn px-small px-toggle" aria-pressed={brush === id} onClick={() => setBrush(id)} disabled={playing}>
              <span className={`p5-swatch k-${id}`} />{label}
            </button>
          ))}
          <span className="p5-dims p5-num">{w}<em>×</em>{h}</span>
        </div>
        <div className="p5-grid-wrap">
          <div
            ref={gridRef}
            className={`p5-grid${playing ? ' is-playing' : ''}`}
            style={{ gridTemplateColumns: `repeat(${ring[0].length}, ${size}px)`, gridAutoRows: `${size}px` }}
            onPointerDown={onPointerDown}
          >
            {ring.map((row, y) => row.map((kind, x) => (
              <span
                key={`${x},${y}`}
                data-cell=""
                data-x={x}
                data-y={y}
                className={`p5-cell k-${kind}${cursor && cursor.x === x && cursor.y === y ? ' is-cursor' : ''}`}
              />
            )))}
          </div>
        </div>
        <div className="p5-legend">
          <span><i className="p5-swatch k-ghost" />ghost ring · paint to grow</span>
          <span><i className="p5-swatch k-void" />no floor</span>
          <span className="p5-dim">max 40×40 · trimVoid on save</span>
        </div>
      </div>

      <div className="p5-side">
        <div className="demo-card p5-tl">
          <div className="demo-label">undo timeline · {index} back · {hist.future.length} ahead</div>
          <div className="p5-thumbs">
            {entries.map((cells, i) => (
              <button
                key={i}
                type="button"
                className={`p5-thumb${i === index ? ' is-now' : ''}${i > index ? ' is-future' : ''}`}
                onClick={() => jump(i)}
                disabled={playing}
                title={`step ${i}`}
              >
                <Thumb cells={cells} />
                <span className="p5-num">{i === 0 ? 'start' : `#${i}`}</span>
              </button>
            ))}
          </div>
          <input
            className="p5-scrub"
            type="range"
            min={0}
            max={Math.max(0, entries.length - 1)}
            value={index}
            onChange={(e) => jump(Number(e.target.value))}
            disabled={playing || entries.length < 2}
            aria-label="Scrub history"
          />
          <div className="demo-controls">
            <button type="button" className="px-btn px-small px-primary" onClick={playScript} disabled={playing}>▶ Play script</button>
            <button type="button" className="px-btn px-small" onClick={() => apply({ type: 'undo' })} disabled={playing || !hist.past.length}>↶ Undo</button>
            <button type="button" className="px-btn px-small" onClick={() => apply({ type: 'redo' })} disabled={playing || !hist.future.length}>↷ Redo</button>
            <button type="button" className="px-btn px-small" onClick={trim} disabled={playing}>✂ Trim</button>
            <button type="button" className="px-btn px-small" onClick={reset}>Reset</button>
          </div>
        </div>

        <div className="demo-card p5-strokes">
          <div className="demo-label">grow actions → strokes → undo steps</div>
          <div className="p5-stroke-rows">
            {log.map((row) => (
              <div key={row.stroke} className="p5-stroke" style={{ '--hue': hue(row.stroke) }}>
                <span className="p5-stroke-id p5-num">S{row.stroke}</span>
                <span className="p5-stroke-name">{row.name}</span>
                <span className="p5-marks">{row.marks.map((ok, i) => <i key={i} className={ok ? 'on' : ''} />)}</span>
                <span className="p5-stroke-out">→ 1 step</span>
              </div>
            ))}
            {!log.length && <div className="p5-dim p5-stroke-empty">draw on the grid or play the script</div>}
          </div>
          <div className="p5-totals">
            <div><span className="p5-num">{actionsTotal}</span>actions</div>
            <div><span className="p5-num">{log.length ? log[log.length - 1].stroke : 0}</span>strokes</div>
            <div><span className="p5-num is-amber">{hist.past.length}</span>undo steps</div>
          </div>
        </div>
      </div>
    </div>
  );
}

const THUMB_COLOR = { ...CELL_COLOR, void: 'transparent', aisle: '#55626f' };

function Thumb({ cells }) {
  const w = cells[0].length;
  const h = cells.length;
  return (
    <svg viewBox={`0 0 ${w} ${h}`} width={Math.min(64, w * 7)} height={Math.min(50, h * 7)} preserveAspectRatio="xMidYMid meet">
      {cells.flatMap((row, y) => row.map((kind, x) => (kind === 'void' ? null : (
        <rect key={`${x},${y}`} x={x} y={y} width={0.9} height={0.9} fill={THUMB_COLOR[kind] ?? '#55626f'} />
      ))))}
    </svg>
  );
}

export default function Part5Demo() {
  const [tab, setTab] = useState('flow');
  return (
    <div className="p5">
      <div className="p5-tabs" role="tablist">
        <button type="button" role="tab" aria-selected={tab === 'flow'} className="px-btn px-small px-toggle" aria-pressed={tab === 'flow'} onClick={() => setTab('flow')}>
          <span className="px-led" />Request → Update
        </button>
        <button type="button" role="tab" aria-selected={tab === 'stream'} className="px-btn px-small px-toggle" aria-pressed={tab === 'stream'} onClick={() => setTab('stream')}>
          <span className="px-led" />Live stream → reducer
        </button>
        <button type="button" role="tab" aria-selected={tab === 'editor'} className="px-btn px-small px-toggle" aria-pressed={tab === 'editor'} onClick={() => setTab('editor')}>
          <span className="px-led" />Layout Studio
        </button>
      </div>
      <div className={`p5-pane${tab === 'flow' ? '' : ' is-hidden'}`}><FlowSlide active={tab === 'flow'} /></div>
      <div className={`p5-pane${tab === 'stream' ? '' : ' is-hidden'}`}><StreamDemo /></div>
      <div className={`p5-pane${tab === 'editor' ? '' : ' is-hidden'}`}><EditorDemo /></div>
    </div>
  );
}
