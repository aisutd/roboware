"""Check the UI, API and live simulation through the frontend origin."""

import json
import sys
from time import monotonic, sleep
from urllib.request import Request, urlopen

from websockets.sync.client import connect


def smoke(origin: str) -> str:
    def api(path, body=None):
        request = Request(
            f"{origin}/api{path}",
            data=None if body is None else json.dumps(body).encode(),
            headers={} if body is None else {"Content-Type": "application/json"},
        )
        with urlopen(request, timeout=5) as response:
            return json.load(response)

    with urlopen(origin, timeout=5) as response:
        assert b'<div id="root">' in response.read(), "Frontend entry page missing"
    assert api("/health")["status"] == "ok", "Backend health check failed"

    model = api("/models", {
        "name": "Compose smoke test",
        "hyperparameters": {"episodes_per_destination": 20},
    })
    job = api(f"/models/{model['id']}/train", {"seed": 1})
    deadline = monotonic() + 30
    while job["status"] not in {"completed", "failed"} and monotonic() < deadline:
        sleep(0.2)
        job = api(f"/training/{job['id']}")
    assert job["status"] == "completed", job

    session = api("/sessions", {
        "model_id": model["id"],
        "routing_mode": "astar",
        "robot_count": 2,
    })
    path = f"/sessions/{session['id']}"
    stream_origin = origin.replace("http", "ws", 1)
    with connect(f"{stream_origin}/api{path}/stream", open_timeout=5) as websocket:
        snapshot = json.loads(websocket.recv(timeout=5))
        assert snapshot["type"] == "snapshot" and len(snapshot["robots"]) == 2
        websocket.send(json.dumps({"type": "control", "action": "step"}))
        frame = json.loads(websocket.recv(timeout=5))
        assert frame["type"] == "frame" and frame["tick"] == 1

    assert api(f"{path}/control", {"action": "stop"})["status"] == "finished"
    return session["id"]


if __name__ == "__main__":
    print(smoke(sys.argv[1].rstrip("/")))
