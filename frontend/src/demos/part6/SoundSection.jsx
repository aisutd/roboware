import { useEffect, useRef, useState } from 'react';
import { sound } from '../../lib/sound';
import { SFX_RULES } from '../../lib/sfxGate';
import { ROBOT_COLORS } from '../../lib/pet';
import { robotVoice } from '../../lib/robotNames';
import { burstEvents, runGate } from './helpers';

const NAMES = Object.keys(SFX_RULES);
const PRIORITY_COLOR = ['#6f7d8c', '#8eafe4', '#7fd8a6', '#37d27a', '#f0c06a', '#ff8f8f'];
const SPEEDS = [1, 4, 10];
const EVENTS = burstEvents();
const SPAN = EVENTS.at(-1).t + 200;
const LANES = SPEEDS.map((speed) => ({ speed, events: runGate(EVENTS, speed) }));
// Wall clock for scheduling (read only in event handlers and timers).
const clock = () => performance.now();
const WAVE_COLOR = { square: '#f0c06a', triangle: '#7fd8a6', sawtooth: '#ff8f8f', sine: '#8eafe4' };

// Every tone the real engine schedules is recorded by wrapping sound.tone for as long as this view is open.
function useSoundTap() {
  const listeners = useRef(new Set());
  const analyser = useRef(null);
  const restore = useRef(null);
  useEffect(() => () => restore.current?.(), []);
  const ready = async () => {
    sound.unlock();
    const ctx = sound.ctx;
    if (!ctx) return false;
    if (ctx.state !== 'running') await ctx.resume().catch(() => {});
    if (!restore.current) {
      const wasEnabled = sound.sfxEnabled;
      if (!wasEnabled) sound.setSfxEnabled(true);
      const original = Object.getPrototypeOf(sound).tone;
      sound.tone = function tapped(...args) {
        const [midi, start, length, volume, type = 'square'] = args;
        listeners.current.forEach((fn) => fn({ midi: midi + this.shift, start, length, volume, type }));
        return original.apply(this, args);
      };
      const node = ctx.createAnalyser();
      node.fftSize = 1024;
      sound.master.connect(node);
      analyser.current = node;
      restore.current = () => {
        delete sound.tone;
        try { sound.master.disconnect(node); } catch { /* already gone */ }
        if (!wasEnabled) sound.setSfxEnabled(false);
        analyser.current = null;
      };
    }
    return ctx.state === 'running';
  };
  // Plays one effect and reports the notes it made (none means the gate dropped it).
  const play = (name, pitch = 0) => {
    const notes = [];
    const fn = (n) => notes.push(n);
    listeners.current.add(fn);
    sound.play(name, pitch);
    listeners.current.delete(fn);
    return notes;
  };
  return { ready, play, analyser };
}

export function SoundSection() {
  const tap = useSoundTap();
  const [flash, setFlash] = useState({}); // name -> 'hit' | 'gated'
  const [last, setLast] = useState(null); // { name, notes, at }
  const [lane, setLane] = useState(null); // { speed, results: {id: bool}, t0 }
  const [head, setHead] = useState(0);
  const timers = useRef(new Set());
  const canvas = useRef(null);
  const raf = useRef(0);

  const later = (fn, ms) => { const id = setTimeout(() => { timers.current.delete(id); fn(); }, ms); timers.current.add(id); return id; };
  useEffect(() => {
    const pending = timers.current;
    return () => { pending.forEach(clearTimeout); cancelAnimationFrame(raf.current); };
  }, []);

  // Oscilloscope: the master output, drawn as fat pixels.
  const startScope = () => {
    if (raf.current) return;
    const draw = () => {
      raf.current = requestAnimationFrame(draw);
      const node = tap.analyser.current;
      const el = canvas.current;
      if (!node || !el) return;
      const g = el.getContext('2d');
      const data = new Uint8Array(node.fftSize);
      node.getByteTimeDomainData(data);
      g.clearRect(0, 0, el.width, el.height);
      const px = 4;
      const cols = Math.floor(el.width / px);
      let peak = 0;
      for (let i = 0; i < data.length; i += 1) peak = Math.max(peak, Math.abs(data[i] - 128) / 128);
      const gain = 0.42 / Math.max(peak, 0.06); // auto-gain so quiet blips still fill the screen
      for (let c = 0; c < cols; c += 1) {
        const v = (data[Math.floor((c / cols) * data.length)] - 128) / 128;
        const y = Math.round((el.height / 2 - v * gain * el.height) / px) * px;
        g.fillStyle = Math.abs(v) > 0.02 ? '#f0c06a' : 'rgb(240 192 106 / 30%)';
        g.fillRect(c * px, Math.max(0, Math.min(el.height - px, y)), px - 1, px - 1);
      }
      el.dataset.peak = peak.toFixed(2);
    };
    draw();
  };

  const hit = async (name, pitch = 0, key = name) => {
    if (!(await tap.ready())) return;
    startScope();
    const notes = tap.play(name, pitch);
    setFlash((f) => ({ ...f, [key]: notes.length ? 'hit' : 'gated' }));
    later(() => setFlash((f) => ({ ...f, [key]: null })), 420);
    if (notes.length) setLast({ name, notes, pitch, at: clock() });
  };

  const playLane = async (speed) => {
    if (!(await tap.ready())) return;
    startScope();
    timers.current.forEach(clearTimeout);
    timers.current.clear();
    const t0 = clock();
    setLane({ speed, results: {}, t0 });
    for (const e of EVENTS) {
      later(() => {
        const notes = tap.play(e.name);
        setLane((l) => (l && l.t0 === t0 ? { ...l, results: { ...l.results, [e.id]: notes.length > 0 } } : l));
      }, e.t / speed);
    }
    const tickHead = () => {
      const p = Math.min(1, ((clock() - t0) * speed) / SPAN);
      setHead(p);
      if (p < 1) later(tickHead, 30);
    };
    tickHead();
  };

  return (
    <div className="p6-sound">
      <div className="p6-sound-top">
        <div className="demo-card p6-board">
          <div className="demo-label">sound.play(name) · synthesised, no audio files</div>
          <div className="p6-pads">
            {NAMES.map((name) => {
              const [priority, cooldown] = SFX_RULES[name];
              return (
                <button key={name} type="button" className={`p6-pad is-${flash[name] ?? 'rest'}`} style={{ '--pc': PRIORITY_COLOR[priority] }} onClick={() => hit(name)}>
                  <span className="p6-pad-name">{name}</span>
                  <span className="p6-pad-meta"><span className="p6-pips">{Array.from({ length: 5 }, (_, i) => <i key={i} className={i < priority ? 'on' : ''} />)}</span>{cooldown}ms</span>
                  {flash[name] === 'gated' && <span className="p6-pad-tag">gated</span>}
                </button>
              );
            })}
          </div>
          <div className="demo-label p6-voices-label">robot voices · chatter + robotVoice(id) semitones</div>
          <div className="p6-voices">
            {ROBOT_COLORS.map((color, i) => {
              const id = `R${i + 1}`;
              const key = `voice-${id}`;
              return (
                <button key={id} type="button" className={`p6-voice is-${flash[key] ?? 'rest'}`} style={{ '--robot': color }} onClick={() => hit('chatter', robotVoice(id), key)}>
                  {id}<small>{robotVoice(id) >= 0 ? '+' : ''}{robotVoice(id)}</small>
                </button>
              );
            })}
          </div>
        </div>

        <div className="demo-card p6-scope-card">
          <div className="demo-label">master output</div>
          <canvas ref={canvas} className="p6-scope" width="440" height="110" />
          <div className="demo-label">notes of “{last?.name ?? '—'}”</div>
          <PianoRoll last={last} />
        </div>
      </div>

      <div className="demo-card p6-gate">
        <div className="p6-gate-head">
          <div className="demo-label">sfx gate · same 30 events · cooldown · 2 voices · 180 ms shadow</div>
          <div className="p6-legend">
            {PRIORITY_COLOR.map((c, i) => <span key={c} className="p6-chip"><i style={{ background: c }} />P{i}</span>)}
            <span className="p6-chip"><i className="p6-empty" />dropped</span>
          </div>
        </div>
        <div className="p6-names" aria-hidden="true">
          <div className="p6-names-track">
            {EVENTS.map((e) => <span key={e.id} style={{ left: `calc(${(e.t / SPAN) * 100}% - 2px)`, '--pc': PRIORITY_COLOR[SFX_RULES[e.name][0]] }}>{e.name}</span>)}
          </div>
        </div>
        {LANES.map(({ speed, events }) => {
          const active = lane?.speed === speed ? lane : null;
          const passed = events.filter((e) => e.allowed).length;
          return (
            <div key={speed} className={`p6-lane ${active ? 'is-active' : ''}`}>
              <button type="button" className={`px-btn px-small ${speed === 10 ? 'px-primary' : ''}`} onClick={() => playLane(speed)}>▶ {speed}×</button>
              <svg className="p6-lane-track" viewBox={`0 0 ${SPAN} 40`} preserveAspectRatio="none" aria-hidden="true">
                <line x1="0" x2={SPAN} y1="20" y2="20" className="p6-lane-line" />
                {active && <rect className="p6-lane-head" x={head * SPAN - 15} y="0" width="30" height="40" />}
              </svg>
              <div className="p6-lane-dots">
                {events.map((e) => {
                  const live = active ? active.results[e.id] : undefined;
                  const allowed = live ?? e.allowed;
                  const pending = active && live === undefined;
                  return (
                    <span key={e.id} title={e.name} className={`p6-dot ${allowed ? 'is-on' : 'is-off'} ${pending ? 'is-pending' : ''}`}
                      style={{ left: `${(e.t / SPAN) * 100}%`, '--pc': PRIORITY_COLOR[SFX_RULES[e.name][0]] }} />
                  );
                })}
              </div>
              <div className="p6-lane-score"><b>{passed}</b>/{events.length}</div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// The notes the engine just scheduled, as pixel blocks: time across, pitch up, colour = waveform.
function PianoRoll({ last }) {
  const W = 440;
  const H = 96;
  if (!last) return <div className="p6-roll p6-roll-empty">tap a pad</div>;
  const t0 = Math.min(...last.notes.map((n) => n.start));
  const end = Math.max(...last.notes.map((n) => n.start + n.length)) - t0;
  const span = Math.max(0.3, end);
  const lo = 40;
  const hi = 104;
  return (
    <svg className="p6-roll" key={last.at} viewBox={`0 0 ${W} ${H}`} shapeRendering="crispEdges" aria-label="Notes">
      {[48, 60, 72, 84, 96].map((m) => <line key={m} className="p6-roll-c" x1="0" x2={W} y1={H - ((m - lo) / (hi - lo)) * H} y2={H - ((m - lo) / (hi - lo)) * H} />)}
      {last.notes.map((n, i) => {
        const x = ((n.start - t0) / span) * (W - 8);
        const w = Math.max(5, (n.length / span) * (W - 8));
        const y = H - ((n.midi - lo) / (hi - lo)) * H;
        return <rect key={i} className="p6-roll-note" style={{ animationDelay: `${(n.start - t0) * 1000}ms` }} x={x} y={Math.max(0, y - 4)} width={w} height="7" fill={WAVE_COLOR[n.type] ?? '#ccc'} />;
      })}
      <text className="p6-roll-t" x={W - 4} y="10" textAnchor="end">{Math.round(span * 1000)} ms</text>
    </svg>
  );
}
