from app.simulation.grid import default_layout
from app.tests.conftest import train_model


def _copy(client, name="Copy"):
    data = default_layout().to_dict()
    created = client.post("/api/layouts", json={"name": name, "width": data["width"], "height": data["height"], "cells": data["cells"]})
    assert created.status_code == 201
    return created.json()["id"]


def test_delete_layout_removes_it_and_its_models(client):
    layout_id = _copy(client)
    model = client.post("/api/models", json={"name": "Mine", "layout_id": layout_id}).json()
    other = client.post("/api/models", json={"name": "Default one", "layout_id": "default"}).json()

    assert client.delete(f"/api/layouts/{layout_id}").status_code == 204

    assert client.get(f"/api/layouts/{layout_id}").status_code == 404
    assert layout_id not in [l["id"] for l in client.get("/api/layouts").json()]
    assert client.get(f"/api/models/{model['id']}").status_code == 404
    assert client.get(f"/api/models/{other['id']}").status_code == 200


def test_delete_missing_layout_is_404(client):
    assert client.delete("/api/layouts/lay_nope").status_code == 404


def test_built_in_layout_cannot_be_deleted(client):
    assert client.delete("/api/layouts/default").status_code == 403
    assert client.get("/api/layouts/default").status_code == 200


def test_layout_in_a_live_session_cannot_be_deleted(client):
    layout_id = _copy(client)
    model_id = train_model(client, layout_id)["id"]
    session = client.post("/api/sessions", json={"layout_id": layout_id, "model_id": model_id, "robot_count": 1,
                                                 "stop": {"type": "ticks", "value": 50}})
    assert session.status_code in (200, 201)
    r = client.delete(f"/api/layouts/{layout_id}")
    assert r.status_code == 409
    assert client.get(f"/api/layouts/{layout_id}").status_code == 200
