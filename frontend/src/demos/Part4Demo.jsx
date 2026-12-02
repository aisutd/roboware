// Part 4 live demo: a network-ops view of one real session streaming over the WebSocket.
import './part4.css';
import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../services/api';
import { streamUrl } from '../services/sessionStream';
import { createFrameQueue, QUEUE_SIZE } from './part4/frameQueue';
import { formatBytes, measureRates } from './part4/rates';

// Mirrors backend/app/sessions.py.
const MAX_FPS = 20;
const TICK_SECONDS_1X = 0.6;
const SPEEDS = [1, 2, 5, 10, 'max'];
const DRAIN_STEPS = [Infinity, 20, 10, 5, 2, 1];
const LANE_MS = 8000;
const HISTORY = 60;
const STATES = ['created', 'running', 'paused', 'finished'];

const SESSION_BODY = {
  layout_id: 'default',
  robot_count: 4,
  routing_mode: 'astar',
  stop: { type: 'manual', value: null },
  orders: { rate_per_100: 6, rush_fraction: 0.1, seed: 42, size_weights: [50, 30, 20] },
};

const CELL_COLORS = {
  aisle: '#1b222a', rack: '#4a3f33', packing: '#2d4a6e', dock: '#2d4a6e', shipping: '#1f5a3d',
  charger: '#6b5321', unload: '#3a2f4f',
};

const encoder = new TextEncoder();
const speedLabel = (s) => (s === 'max' ? 'MAX' : `${s}×`);
const expectedFps = (s) => (s === 'max' ? MAX_FPS : Math.min(MAX_FPS, s / TICK_SECONDS_1X));
const reducedMotion = () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

// Fire-and-forget stop that survives page unload (keepalive), with sendBeacon as a fallback.
function stopSession(id) {
  const url = `/api/sessions/${id}/control`;
  const body = JSON.stringify({ action: 'stop', speed: null });
  try {
    fetch(url, { method: 'POST', keepalive: true, headers: { 'Content-Type': 'application/json' }, body }).catch(() => {});
  } catch {
    navigator.sendBeacon?.(url, new Blob([body], { type: 'application/json' }));
  }
}

const EMPTY_VIEW = {
  fps: 0, tps: 0, bytesPerFrame: 0, bytesPerSec: 0, frames: 0, bytes: 0, history: [],
  queue: [], dropped: 0, lastDrop: null, delivered: 0, latestTick: 0, clientTick: 0,
};

export default function Part4Demo() {
  const [phase, setPhase] = useState('idle'); // idle | connecting | live | ended
  const [session, setSession] = useState(null);
  const [error, setError] = useState(null);
  const [view, setView] = useState(EMPTY_VIEW);
  const [drainIdx, setDrainIdx] = useState(0);
  const [pings, setPings] = useState({ health: [], layouts: [], session: [] });
  const [busy, setBusy] = useState(false);

  const ownedRef = useRef(null); // the one session this demo created and must stop
  const wsRef = useRef(null);
  const samplesRef = useRef([]);
  const packetsRef = useRef([]);
  const queueRef = useRef(createFrameQueue(QUEUE_SIZE));
  const countersRef = useRef({ frames: 0, bytes: 0, dropped: 0, delivered: 0, lastDrop: null, latestTick: 0, clientTick: 0 });
  const historyRef = useRef([]);
  const layoutRef = useRef(null);
  const clientFrameRef = useRef(null);
  const drainRef = useRef(DRAIN_STEPS[0]);
  const laneRef = useRef(null);
  const mapRef = useRef(null);

  const deliverOne = useCallback(() => {
    const item = queueRef.current.take();
    if (!item) return;
    clientFrameRef.current = item.frame;
    countersRef.current.delivered += 1;
    countersRef.current.clientTick = item.tick;
  }, []);

  const closeSocket = useCallback(() => {
    const ws = wsRef.current;
    wsRef.current = null;
    if (ws) {
      ws.onmessage = null;
      ws.onclose = null;
      ws.close();
    }
  }, []);

  const releaseOwned = useCallback(() => {
    const id = ownedRef.current;
    ownedRef.current = null;
    if (id) stopSession(id);
  }, []);

  const onMessage = useCallback((event) => {
    const bytes = encoder.encode(event.data).length;
    let msg;
    try {
      msg = JSON.parse(event.data);
    } catch {
      return;
    }
    if (msg.type === 'error') {
      setError(msg.message);
      return;
    }
    if (msg.type !== 'frame' && msg.type !== 'snapshot') return;
    const t = performance.now();
    const tick = msg.tick ?? 0;
    if (msg.type === 'snapshot') layoutRef.current = msg.layout;
    const samples = samplesRef.current;
    samples.push({ t, tick, bytes });
    while (samples.length && t - samples[0].t > 3000) samples.shift();
    const packet = { t, bytes, kind: msg.type, dropped: false };
    const packets = packetsRef.current;
    packets.push(packet);
    while (packets.length && t - packets[0].t > LANE_MS + 500) packets.shift();
    const c = countersRef.current;
    c.frames += 1;
    c.bytes += bytes;
    c.latestTick = tick;
    // Same policy as SessionManager._send(): full queue -> drop the oldest, then enqueue.
    const dropped = queueRef.current.offer({ tick, frame: msg, packet });
    if (dropped) {
      dropped.packet.dropped = true;
      c.dropped += 1;
      c.lastDrop = dropped.tick;
    }
    if (drainRef.current === Infinity) deliverOne();
    if (msg.session) setSession((prev) => (
      prev && prev.status === msg.session.status && prev.speed === msg.session.speed ? prev : msg.session));
    if (msg.finished || msg.session?.status === 'finished') {
      if (ownedRef.current === msg.session?.id) ownedRef.current = null;
      setPhase('ended');
    }
  }, [deliverOne]);

  const connect = useCallback(async () => {
    setBusy(true);
    setError(null);
    setPhase('connecting');
    try {
      closeSocket();
      releaseOwned();
      samplesRef.current = [];
      packetsRef.current = [];
      historyRef.current = [];
      queueRef.current.clear();
      clientFrameRef.current = null;
      layoutRef.current = null;
      countersRef.current = { frames: 0, bytes: 0, dropped: 0, delivered: 0, lastDrop: null, latestTick: 0, clientTick: 0 };
      const created = await api.createSession({ ...SESSION_BODY, name: 'Part 4 demo · WebSocket' });
      ownedRef.current = created.id;
      setSession(created);
      const played = await api.controlSession(created.id, 'play', null);
      setSession(played);
      const ws = new WebSocket(streamUrl(created.id));
      wsRef.current = ws;
      ws.onopen = () => setPhase('live');
      ws.onmessage = onMessage;
      ws.onclose = (e) => {
        if (wsRef.current !== ws) return;
        wsRef.current = null;
        setPhase('ended');
        if (e.code === 4404) setError(e.reason || 'Session is no longer live.');
      };
    } catch (e) {
      setError(e.message);
      setPhase('idle');
    } finally {
      setBusy(false);
    }
  }, [closeSocket, releaseOwned, onMessage]);

  const control = useCallback(async (action, speed = null) => {
    const id = ownedRef.current;
    if (!id) return;
    setError(null);
    try {
      const state = await api.controlSession(id, action, speed);
      setSession(state);
      if (action === 'stop') {
        ownedRef.current = null;
        setPhase('ended');
        setTimeout(closeSocket, 400); // let the final forced frame arrive first
      }
    } catch (e) {
      setError(e.message);
    }
  }, [closeSocket]);

  // Teardown: tab switch (unmount) and page unload both stop the session this demo created.
  useEffect(() => {
    const onHide = () => releaseOwned();
    window.addEventListener('pagehide', onHide);
    window.addEventListener('beforeunload', onHide);
    return () => {
      window.removeEventListener('pagehide', onHide);
      window.removeEventListener('beforeunload', onHide);
      closeSocket();
      releaseOwned();
    };
  }, [closeSocket, releaseOwned]);

  // The simulated slow client drains its queue at a fixed rate (or instantly when unthrottled).
  useEffect(() => {
    const rate = DRAIN_STEPS[drainIdx];
    drainRef.current = rate;
    if (rate === Infinity) {
      while (queueRef.current.length) deliverOne();
      return undefined;
    }
    const id = setInterval(deliverOne, 1000 / rate);
    return () => clearInterval(id);
  }, [drainIdx, deliverOne]);

  // Gauges refresh at 10 Hz from the refs.
  useEffect(() => {
    let n = 0;
    const id = setInterval(() => {
      const now = performance.now();
      const r = measureRates(samplesRef.current, now);
      n += 1;
      if (n % 5 === 0 && (ownedRef.current || wsRef.current)) {
        historyRef.current = [...historyRef.current, r.fps].slice(-HISTORY);
      }
      const c = countersRef.current;
      setView({
        ...r, frames: c.frames, bytes: c.bytes, history: historyRef.current,
        queue: queueRef.current.snapshot().map((x) => x.tick),
        dropped: c.dropped, lastDrop: c.lastDrop, delivered: c.delivered, latestTick: c.latestTick, clientTick: c.clientTick,
      });
    }, 100);
    return () => clearInterval(id);
  }, []);

  // REST latency pings, every 2 s.
  useEffect(() => {
    let alive = true;
    const ping = async (url) => {
      const t0 = performance.now();
      try {
        const res = await fetch(url, { cache: 'no-store' });
        const text = await res.text();
        return { ms: performance.now() - t0, ok: res.ok, status: res.status, bytes: encoder.encode(text).length };
      } catch {
        return { ms: performance.now() - t0, ok: false, status: 0, bytes: 0 };
      }
    };
    const round = async () => {
      const health = await ping('/api/health');
      const layouts = await ping('/api/layouts');
      const id = ownedRef.current;
      const sess = id ? await ping(`/api/sessions/${id}`) : null;
      if (!alive) return;
      setPings((p) => ({
        health: [...p.health, health].slice(-18),
        layouts: [...p.layouts, layouts].slice(-18),
        session: sess ? [...p.session, sess].slice(-18) : p.session,
      }));
    };
    round();
    const id = setInterval(round, 2000);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, []);

  // Canvas loop: packet lane + mini-map.
  useEffect(() => {
    let raf = 0;
    let last = 0;
    const calm = reducedMotion();
    const draw = (time) => {
      raf = requestAnimationFrame(draw);
      if (calm && time - last < 500) return;
      last = time;
      drawLane(laneRef.current, packetsRef.current, performance.now());
      drawMap(mapRef.current, layoutRef.current, clientFrameRef.current);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, []);

  const live = phase === 'live' && session && session.status !== 'finished';
  const status = session?.status ?? (phase === 'idle' ? null : 'created');
  const speed = session?.speed ?? 1;
  const fpsPct = Math.min(1, view.fps / 25);
  const atCap = view.fps >= MAX_FPS - 1.5;
  const ticksPerFrame = view.fps > 0 ? view.tps / view.fps : 0;
  const drain = DRAIN_STEPS[drainIdx];
  const lag = Math.max(0, view.latestTick - view.clientTick);

  return (
    <div className="p4">
      <section className="p4-bar demo-card">
        <button type="button" className="px-btn px-small px-primary p4-connect" onClick={connect} disabled={busy}>
          {phase === 'idle' ? 'Connect' : busy ? 'Connecting…' : 'Reconnect'}
        </button>
        <div className="p4-link">
          <span className={`p4-led p4-led-${live ? (status === 'paused' ? 'amber' : 'green') : phase === 'connecting' ? 'amber' : 'off'}`} />
          <span className="p4-link-text">
            <span className="p4-mono">WS</span> {session?.id ?? 'offline'}
          </span>
        </div>
        <div className="p4-group" role="group" aria-label="Speed">
          {SPEEDS.map((s) => (
            <button key={s} type="button" className="px-btn px-small px-toggle" aria-pressed={speed === s}
              disabled={!live} onClick={() => control('set_speed', s)}>
              {speedLabel(s)}
            </button>
          ))}
        </div>
        <div className="p4-group">
          {status === 'running' ? (
            <button type="button" className="px-btn px-small" disabled={!live} onClick={() => control('pause')}>Pause</button>
          ) : (
            <button type="button" className="px-btn px-small" disabled={!live} onClick={() => control('play')}>Play</button>
          )}
          <button type="button" className="px-btn px-small" disabled={!live || status === 'running'} onClick={() => control('step')}>Step</button>
          <button type="button" className="px-btn px-small px-danger" disabled={!live} onClick={() => control('stop')}>Stop</button>
        </div>
        <ol className="p4-fsm" aria-label="Session state">
          {STATES.map((s) => (
            <li key={s} className={status === s ? 'is-on' : ''}>{s}</li>
          ))}
        </ol>
      </section>

      {error && <div className="p4-error" role="status">{error}</div>}

      <div className="p4-grid">
        <section className="demo-card p4-card">
          <div className="demo-label">WebSocket frames</div>
          <FpsGauge pct={fpsPct} fps={view.fps} atCap={atCap} />
          <Sparkline values={view.history} />
          <div className="p4-stats">
            <Stat label="ticks / s" value={view.tps >= 100 ? Math.round(view.tps) : view.tps.toFixed(1)} tone="blue" />
            <Stat label="ticks / frame" value={ticksPerFrame ? ticksPerFrame.toFixed(ticksPerFrame >= 10 ? 0 : 1) : '–'} tone="amber" />
            <Stat label="bytes / frame" value={view.bytesPerFrame ? formatBytes(view.bytesPerFrame) : '–'} />
            <Stat label="throughput" value={view.bytesPerSec ? `${formatBytes(view.bytesPerSec)}/s` : '–'} />
          </div>
          <div className="p4-expect">
            <span>{speed === 'max' ? 'ceiling' : 'expected'}</span>
            <b className="p4-mono">{live ? `${expectedFps(speed).toFixed(1)} fps` : '–'}</b>
            <span className="p4-dim">MAX_FPS {MAX_FPS}</span>
          </div>
        </section>

        <section className="demo-card p4-card">
          <div className="demo-label">Backpressure · queue of {QUEUE_SIZE} · drop oldest</div>
          <QueueView queue={view.queue} dropped={view.dropped} lastDrop={view.lastDrop} />
          <label className="p4-slider">
            <span className="p4-slider-head">
              <span>client speed</span>
              <b className={`p4-mono ${drain === Infinity ? 'p4-green' : 'p4-red'}`}>
                {drain === Infinity ? 'fast' : `${drain} fps`}
              </b>
            </span>
            <input type="range" min={0} max={DRAIN_STEPS.length - 1} step={1} value={drainIdx}
              onChange={(e) => setDrainIdx(Number(e.target.value))} aria-label="Slow client drain rate" />
            <span className="p4-slider-ends"><span>fast</span><span>slow</span></span>
          </label>
          <div className="p4-stats p4-stats-3">
            <Stat label="delivered" value={view.delivered} tone="green" />
            <Stat label="dropped" value={view.dropped} tone={view.dropped ? 'red' : undefined} />
            <Stat label="client lag" value={`${lag} t`} tone={lag > 200 ? 'red' : lag > 20 ? 'amber' : 'green'} />
          </div>
          <div className="p4-ticks">
            <span>server tick <b className="p4-mono">{view.latestTick}</b></span>
            <span>client tick <b className="p4-mono">{view.clientTick}</b></span>
          </div>
        </section>

        <section className="demo-card p4-card p4-card-right">
          <div className="demo-label">Client view · live robots</div>
          <canvas ref={mapRef} className="p4-map" width={320} height={200} aria-label="Robot positions from frames" />
          <div className="demo-label p4-rest-label">REST · latency</div>
          <PingRow label="GET /health" samples={pings.health} />
          <PingRow label="GET /layouts" samples={pings.layouts} />
          <PingRow label="GET /sessions/{id}" samples={pings.session} />
        </section>
      </div>

      <section className="demo-card p4-lane-card">
        <div className="p4-lane-head">
          <span className="demo-label">Packet lane · block height = bytes</span>
          <span className="p4-legend">
            <i className="p4-key p4-key-snap" />snapshot
            <i className="p4-key p4-key-frame" />frame
            <i className="p4-key p4-key-drop" />dropped
          </span>
          <span className="p4-totals p4-mono">{view.frames} frames · {formatBytes(view.bytes)}</span>
        </div>
        <canvas ref={laneRef} className="p4-lane" width={1100} height={130} aria-label="Frames arriving over time" />
      </section>
    </div>
  );
}

function Stat({ label, value, tone }) {
  return (
    <div className="p4-stat">
      <span className={`p4-stat-v p4-mono ${tone ? `p4-${tone}` : ''}`}>{value}</span>
      <span className="p4-stat-l">{label}</span>
    </div>
  );
}

function FpsGauge({ pct, fps, atCap }) {
  // Semicircle 0..25 fps with the MAX_FPS cap marked at 20.
  const r = 70;
  const arc = (p) => {
    const a = Math.PI * (1 - p);
    return [90 + r * Math.cos(a), 88 - r * Math.sin(a)];
  };
  const [ex, ey] = arc(pct);
  const [cx1, cy1] = arc(MAX_FPS / 25);
  const [cx2, cy2] = [90 + (r + 12) * Math.cos(Math.PI * (1 - MAX_FPS / 25)), 88 - (r + 12) * Math.sin(Math.PI * (1 - MAX_FPS / 25))];
  return (
    <div className={`p4-gauge ${atCap ? 'is-cap' : ''}`}>
      <svg viewBox="0 0 180 100" aria-hidden="true">
        <path d={`M20 88 A${r} ${r} 0 0 1 160 88`} className="p4-gauge-track" />
        {pct > 0.002 && <path d={`M20 88 A${r} ${r} 0 0 1 ${ex.toFixed(2)} ${ey.toFixed(2)}`} className="p4-gauge-fill" />}
        <line x1={cx1} y1={cy1} x2={cx2} y2={cy2} className="p4-gauge-cap" />
        <text x={cx2 + 3} y={cy2 - 2} className="p4-gauge-cap-t">20</text>
      </svg>
      <div className="p4-gauge-read">
        <span className="p4-gauge-num p4-mono">{fps.toFixed(fps >= 10 ? 0 : 1)}</span>
        <span className="p4-gauge-unit">fps</span>
      </div>
      {atCap && <span className="p4-cap-badge">MAX_FPS</span>}
    </div>
  );
}

function Sparkline({ values }) {
  const w = 300;
  const h = 44;
  const y = (v) => h - 2 - (Math.min(v, 25) / 25) * (h - 4);
  const pts = values.map((v, i) => `${(i / (HISTORY - 1)) * w},${y(v).toFixed(1)}`).join(' ');
  return (
    <svg className="p4-spark" viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" aria-hidden="true">
      <line x1="0" x2={w} y1={y(MAX_FPS)} y2={y(MAX_FPS)} className="p4-spark-cap" />
      {values.length > 1 && <polyline points={pts} className="p4-spark-line" />}
    </svg>
  );
}

function QueueView({ queue, dropped, lastDrop }) {
  const slots = Array.from({ length: QUEUE_SIZE }, (_, i) => queue[i] ?? null);
  const full = queue.length >= QUEUE_SIZE;
  return (
    <div className="p4-queue-wrap">
      <div className="p4-queue">
        <span className="p4-end">SIM</span>
        <span className="p4-arrow">▶</span>
        <div className={`p4-slots ${full ? 'is-full' : ''}`}>
          {slots.map((tick, i) => (
            <span key={i} className={`p4-slot ${tick != null ? 'is-on' : ''} ${i === 0 && full ? 'is-oldest' : ''}`}>
              {tick != null ? tick : ''}
            </span>
          ))}
        </div>
        <span className="p4-arrow">▶</span>
        <span className="p4-end">WS</span>
      </div>
      <div className="p4-queue-axis"><span>oldest</span><span>newest</span></div>
      <div className="p4-drop-bin">
        {dropped > 0 ? (
          <span key={Math.floor(dropped / 4)} className="p4-drop">✕ dropped tick {lastDrop}</span>
        ) : (
          <span className="p4-dim">no drops</span>
        )}
      </div>
    </div>
  );
}

function PingRow({ label, samples }) {
  const lastSample = samples.at(-1);
  return (
    <div className="p4-ping">
      <span className="p4-ping-l p4-mono">{label}</span>
      <span className="p4-ping-bars">
        {samples.map((s, i) => (
          <i key={i} className={s.ok ? (s.ms > 120 ? 'is-slow' : '') : 'is-bad'}
            style={{ height: `${Math.max(8, Math.min(100, (Math.log10(1 + s.ms) / Math.log10(301)) * 100))}%` }} />
        ))}
      </span>
      <span className="p4-ping-v p4-mono">
        {lastSample ? (lastSample.ok ? `${Math.round(lastSample.ms)} ms` : `ERR ${lastSample.status}`) : '–'}
      </span>
    </div>
  );
}

function fitCanvas(canvas) {
  const dpr = window.devicePixelRatio || 1;
  const w = Math.round(canvas.clientWidth * dpr);
  const h = Math.round(canvas.clientHeight * dpr);
  if (w && h && (canvas.width !== w || canvas.height !== h)) {
    canvas.width = w;
    canvas.height = h;
  }
  return dpr;
}

function drawLane(canvas, packets, now) {
  if (!canvas) return;
  const dpr = fitCanvas(canvas);
  const ctx = canvas.getContext('2d');
  const W = canvas.width;
  const H = canvas.height;
  ctx.clearRect(0, 0, W, H);
  ctx.fillStyle = 'rgba(255,255,255,0.05)';
  for (let s = 0; s <= LANE_MS / 1000; s += 1) {
    const x = W - (s * 1000 / LANE_MS) * W;
    ctx.fillRect(Math.round(x), 0, 1 * dpr, H);
  }
  const frames = packets.filter((p) => p.kind === 'frame');
  const scale = Math.max(1, ...frames.map((p) => p.bytes)) * 1.15;
  const base = H - 4 * dpr;
  const bw = Math.max(3, 5 * dpr);
  for (const p of packets) {
    const x = W - ((now - p.t) / LANE_MS) * W;
    if (x < -bw) continue;
    const snap = p.kind === 'snapshot';
    const h = snap ? base - 2 * dpr : Math.max(3 * dpr, (p.bytes / scale) * (base - 6 * dpr));
    ctx.fillStyle = snap ? '#f0c06a' : p.dropped ? '#ff8f8f' : '#8eafe4';
    ctx.globalAlpha = p.dropped ? 0.85 : 1;
    ctx.fillRect(x - bw, base - h, bw, h);
    if (snap) {
      ctx.globalAlpha = 1;
      ctx.font = `${10 * dpr}px "Pixelify Sans", monospace`;
      ctx.fillText('SNAPSHOT', x + 3 * dpr, 12 * dpr);
    }
  }
  ctx.globalAlpha = 1;
  ctx.fillStyle = 'rgba(127,216,166,0.9)';
  ctx.fillRect(W - 2 * dpr, 0, 2 * dpr, H);
  ctx.fillStyle = 'rgba(255,255,255,0.12)';
  ctx.fillRect(0, base, W, 1 * dpr);
}

function drawMap(canvas, layout, frame) {
  if (!canvas) return;
  const dpr = fitCanvas(canvas);
  const ctx = canvas.getContext('2d');
  const W = canvas.width;
  const H = canvas.height;
  ctx.clearRect(0, 0, W, H);
  if (!layout) {
    ctx.fillStyle = 'rgba(152,165,181,0.5)';
    ctx.font = `${12 * dpr}px "Pixelify Sans", monospace`;
    ctx.textAlign = 'center';
    ctx.fillText('no stream', W / 2, H / 2);
    ctx.textAlign = 'left';
    return;
  }
  const cell = Math.floor(Math.min(W / layout.width, H / layout.height));
  const ox = Math.floor((W - cell * layout.width) / 2);
  const oy = Math.floor((H - cell * layout.height) / 2);
  layout.cells.forEach((row, y) => row.forEach((type, x) => {
    const color = CELL_COLORS[type];
    if (!color) return;
    ctx.fillStyle = color;
    ctx.fillRect(ox + x * cell, oy + y * cell, cell - 1, cell - 1);
  }));
  for (const r of frame?.robots ?? []) {
    const cx = ox + r.x * cell + cell / 2;
    const cy = oy + r.y * cell + cell / 2;
    ctx.fillStyle = r.color || '#7fd8a6';
    ctx.globalAlpha = 0.25;
    ctx.beginPath();
    ctx.arc(cx, cy, cell * 0.62, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.beginPath();
    ctx.arc(cx, cy, cell * 0.34, 0, Math.PI * 2);
    ctx.fill();
  }
  if (frame) {
    ctx.fillStyle = 'rgba(231,236,242,0.75)';
    ctx.font = `${10 * dpr}px "RW Digits", "Pixelify Sans", monospace`;
    ctx.fillText(`tick ${frame.tick}`, 6 * dpr, H - 6 * dpr);
  }
}
