// The run the opening screen starts: the built-in warehouse with 4 robots, regular ("Steady") order
// traffic and no end. Same defaults as the New Session dialog's presets.
export const OPENING_SESSION = {
  name: '',
  layout_id: 'default',
  model_id: null, // the server picks the warehouse's own trained model
  routing_mode: 'astar',
  robot_count: 4,
  orders: { rate_per_100: 6, rush_fraction: 0.1, seed: 42, size_weights: [50, 30, 20] },
  stop: { type: 'manual', value: null },
  online_learning: false,
};

const STORE_KEY = 'roboware.openingSession';

function readStored() {
  try { return localStorage.getItem(STORE_KEY); } catch { return null; }
}
function writeStored(id) {
  try {
    if (id) localStorage.setItem(STORE_KEY, id);
    else localStorage.removeItem(STORE_KEY);
  } catch { /* storage unavailable: the pagehide stop still covers the normal case */ }
}

// Stops an opening run without waiting for the answer; keepalive lets it finish while the page unloads.
export function stopOpeningRun(id) {
  if (!id) return;
  try {
    fetch(`/api/sessions/${id}/control`, {
      method: 'POST', keepalive: true, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'stop', speed: null }),
    }).catch(() => {});
  } catch { /* nothing more to do */ }
}

let unloadHooked = false;
let current = null;

// The endless run belongs to this page: closing or refreshing the page stops it, so refresh → RUN never
// leaves old warehouses running in the background.
function trackOpeningRun(id) {
  current = id;
  writeStored(id);
  if (unloadHooked || typeof window === 'undefined') return;
  unloadHooked = true;
  window.addEventListener('pagehide', () => {
    if (!current) return;
    stopOpeningRun(current);
    writeStored(null);
    current = null;
  });
}

// Creates the session and presses Play. Resolves to the new session's id. A run left over from an earlier
// page (if its stop never reached the server) is stopped first.
export async function startOpeningRun(api) {
  const leftover = readStored();
  if (leftover) {
    stopOpeningRun(leftover);
    writeStored(null);
  }
  const session = await api.createSession(OPENING_SESSION);
  await api.controlSession(session.id, 'play');
  trackOpeningRun(session.id);
  return session.id;
}
