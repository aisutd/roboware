import { useEffect, useRef, useState } from 'react';

export const SPEEDS = [
  { id: 0.5, label: '½×', ms: 2600 },
  { id: 1, label: '1×', ms: 1500 },
  { id: 2, label: '2×', ms: 800 },
  { id: 4, label: '4×', ms: 380 },
];

// Calls onTick every `ms` while `running`; the interval is cleared on pause, on change and on unmount.
export function useTicker(running, ms, onTick) {
  const cb = useRef(onTick);
  useEffect(() => { cb.current = onTick; });
  useEffect(() => {
    if (!running) return undefined;
    const id = setInterval(() => cb.current(), ms);
    return () => clearInterval(id);
  }, [running, ms]);
}

// Width of an element, kept up to date with a ResizeObserver (disconnected on unmount).
export function useWidth(fallback = 600) {
  const ref = useRef(null);
  const [width, setWidth] = useState(fallback);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(([entry]) => setWidth(Math.floor(entry.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, width];
}

// Width and height of an element (for sizing the board to the space left on screen).
export function useSize(fallback = [600, 400]) {
  const ref = useRef(null);
  const [size, setSize] = useState(fallback);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(([entry]) => setSize([Math.floor(entry.contentRect.width), Math.floor(entry.contentRect.height)]));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, size];
}

export const pad = (n, w = 3) => String(n).padStart(w, '0');
