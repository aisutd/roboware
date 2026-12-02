// Client-side replica of the backend's per-subscriber frame queue (backend/app/sessions.py).
// SessionManager.subscribe() makes asyncio.Queue(maxsize=QUEUE_SIZE); _send() does:
//   if queue.full(): queue.get_nowait()   # drop the oldest frame for slow clients
//   queue.put_nowait(message)
// so the simulation never waits on a slow browser.
export const QUEUE_SIZE = 8;

export function createFrameQueue(size = QUEUE_SIZE) {
  const items = [];
  return {
    size,
    // Mirrors _send(): returns the dropped (oldest) item, or null when there was room.
    offer(item) {
      let dropped = null;
      if (items.length >= size) dropped = items.shift();
      items.push(item);
      return dropped;
    },
    // Mirrors _pump(): the next frame to deliver is the oldest one still queued.
    take() {
      return items.length ? items.shift() : null;
    },
    clear() {
      items.length = 0;
    },
    get length() {
      return items.length;
    },
    snapshot() {
      return items.slice();
    },
  };
}
