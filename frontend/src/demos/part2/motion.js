import { useSyncExternalStore } from 'react';

const QUERY = '(prefers-reduced-motion: reduce)';
const subscribe = (cb) => {
  const mq = window.matchMedia?.(QUERY);
  mq?.addEventListener?.('change', cb);
  return () => mq?.removeEventListener?.('change', cb);
};
const get = () => Boolean(window.matchMedia?.(QUERY).matches);

// True when the viewer asked the OS for less motion.
export const usePrefersReducedMotion = () => useSyncExternalStore(subscribe, get, () => false);
