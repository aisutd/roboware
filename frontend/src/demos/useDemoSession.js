// A real session for a presentation slide: start it on demand, stop it when asked, when the slide unmounts
// or when the page closes. Used by the Part 1 overview and the Part 6 living map.
import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../services/api';

// keepalive (or a beacon) lets the stop request outlive the page.
function stopRemote(id) {
  const url = `/api/sessions/${id}/control`;
  const body = JSON.stringify({ action: 'stop', speed: null });
  const beacon = () => navigator.sendBeacon?.(url, new Blob([body], { type: 'application/json' }));
  try {
    fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body, keepalive: true }).catch(beacon);
  } catch {
    beacon();
  }
}

export function useDemoSession(body) {
  const [sessionId, setSessionId] = useState(null);
  const [phase, setPhase] = useState('idle'); // idle | starting | live | stopped | error
  const [error, setError] = useState(null);
  const liveRef = useRef(null);
  const bodyRef = useRef(body);

  useEffect(() => {
    const onHide = () => { if (liveRef.current) stopRemote(liveRef.current); };
    window.addEventListener('pagehide', onHide);
    return () => {
      window.removeEventListener('pagehide', onHide);
      onHide();
      liveRef.current = null;
    };
  }, []);

  const start = useCallback(async () => {
    if (liveRef.current) stopRemote(liveRef.current);
    liveRef.current = null;
    setPhase('starting');
    setError(null);
    try {
      const created = await api.createSession(bodyRef.current);
      liveRef.current = created.id;
      setSessionId(created.id);
      await api.controlSession(created.id, 'play', null);
      setPhase('live');
    } catch (err) {
      setError(err.message);
      setPhase('error');
    }
  }, []);

  const stop = useCallback(() => {
    if (liveRef.current) stopRemote(liveRef.current);
    liveRef.current = null;
    setPhase('stopped');
  }, []);

  return { sessionId, phase, error, start, stop };
}
