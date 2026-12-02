import { useEffect, useRef, useState } from 'react';
import { createOrderStream } from './world';

const RATES = [6, 20, 50];
const SEEDS = [42, 7, 2026];
const TAPE = 36;
const TICK_MS = 320;
const EMPTY = { tape: [], orders: [], tick: 0, count: 0 };

// The seeded order generator: one weighted coin per tick, heads prints an order ticket.
export default function OrderStrip({ skus }) {
  const [playing, setPlaying] = useState(true);
  const [rate, setRate] = useState(RATES[0]);
  const [seed, setSeed] = useState(SEEDS[0]);
  const [run, setRun] = useState(EMPTY);
  const streamRef = useRef(null);
  const skusRef = useRef(skus);
  const settingsRef = useRef({ rate, seed });

  useEffect(() => { skusRef.current = skus; }, [skus]);

  useEffect(() => {
    if (!playing) return undefined;
    const id = setInterval(() => {
      if (!streamRef.current) {
        const { seed: s, rate: r } = settingsRef.current;
        streamRef.current = createOrderStream(s, skusRef.current, { ratePer100: r });
      }
      const step = streamRef.current.step();
      setRun((prev) => ({
        tick: step.tick,
        count: prev.count + (step.order ? 1 : 0),
        tape: [...prev.tape, { tick: step.tick, hit: Boolean(step.order), id: step.order?.id }].slice(-TAPE),
        orders: step.order ? [step.order, ...prev.orders].slice(0, 4) : prev.orders,
      }));
    }, TICK_MS);
    return () => clearInterval(id);
  }, [playing]);

  const restart = (next) => {
    settingsRef.current = { ...settingsRef.current, ...next };
    if (next.rate !== undefined) setRate(next.rate);
    if (next.seed !== undefined) setSeed(next.seed);
    streamRef.current = null;
    setRun(EMPTY);
  };

  const pad = Array.from({ length: TAPE - run.tape.length });

  return (
    <section className="demo-card p1-orders" aria-label="Order generator">
      <div className="p1-orders-head">
        <span className="demo-label">Orders · 1 coin / tick</span>
        <div className="demo-controls">
          <button type="button" className="px-btn px-small px-toggle" aria-pressed={playing} onClick={() => setPlaying((p) => !p)}>
            <span className="px-led" />{playing ? 'Running' : 'Paused'}
          </button>
          <span className="p1-seg" role="group" aria-label="Rate">
            {RATES.map((r) => (
              <button key={r} type="button" className="px-btn px-small px-toggle" aria-pressed={rate === r} onClick={() => restart({ rate: r })}>
                p={r}%
              </button>
            ))}
          </span>
          <button type="button" className="px-btn px-small" onClick={() => restart({ seed: SEEDS[(SEEDS.indexOf(seed) + 1) % SEEDS.length] })}>
            seed <b className="p1-num">{seed}</b>
          </button>
          <button type="button" className="px-btn px-small px-primary" onClick={() => restart({})}>Replay</button>
        </div>
      </div>
      <div className="p1-orders-body">
        <div className="p1-counter"><span className="demo-big">{run.tick}</span><span className="demo-label">ticks</span></div>
        <div className="p1-tape" aria-hidden="true">
          {run.tape.map((t) => (
            <span key={t.tick} className={`p1-coin${t.hit ? ' is-hit' : ''}`}>{t.hit ? t.id : ''}</span>
          ))}
          {pad.map((_, i) => <span key={`pad${i}`} className="p1-coin is-empty" />)}
        </div>
        <div className="p1-counter"><span className="demo-big p1-amber">{run.count}</span><span className="demo-label">orders</span></div>
        <div className="p1-tickets">
          {run.orders.map((o) => (
            <div key={`${seed}-${rate}-${o.id}`} className={`p1-ticket${o.rush ? ' is-rush' : ''}`}>
              <div className="p1-ticket-top"><b className="p1-num">#{String(o.id).padStart(3, '0')}</b>{o.rush && <span className="p1-rush">RUSH</span>}</div>
              {o.items.map((it) => <div key={it.sku} className="p1-ticket-line"><span>{it.sku}</span><b className="p1-num">×{it.qty}</b></div>)}
            </div>
          ))}
          {!run.orders.length && <div className="p1-ticket is-ghost">waiting…</div>}
        </div>
      </div>
    </section>
  );
}
