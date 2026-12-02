from fastapi import APIRouter, Depends

from ..errors import Conflict
from ..repository import model_status
from ..schemas import LayoutIn
from ..services import Services, get_services
from ..simulation.grid import Layout, assign_products
from ..simulation.models import Product

router = APIRouter(tags=["layouts"])


def _detail(services: Services, layout_id: str) -> dict:
    row = services.storage.get_layout(layout_id)
    layout = Layout.from_dict(row["layout"])
    return {"id": row["id"], "is_default": row["is_default"], "updated_at": row["updated_at"], **layout.to_dict(),
            "name": row["name"], **model_status(services.storage, layout_id, layout)}


def _build(body: LayoutIn) -> Layout:
    layout = Layout.from_dict({"name": body.name, "width": body.width, "height": body.height, "cells": body.cells})
    if body.products is None:
        layout.products = assign_products(layout)
    else:
        layout.products = [Product(p.sku, p.name, tuple(p.face), p.stock, p.capacity) for p in body.products]
    layout.validate()
    return layout


@router.get("/layouts")
def list_layouts(services: Services = Depends(get_services)):
    # Each layout needs its own trained model before it can run, so the list says where each one stands.
    return [{**row, **model_status(services.storage, row["id"])} for row in services.storage.list_layouts()]


@router.get("/layouts/{layout_id}")
def get_layout(layout_id: str, services: Services = Depends(get_services)):
    return _detail(services, layout_id)


@router.post("/layouts", status_code=201)
def create_layout(body: LayoutIn, services: Services = Depends(get_services)):
    layout = _build(body)
    return _detail(services, services.storage.create_layout(body.name, layout.to_dict()))


@router.delete("/layouts/{layout_id}", status_code=204)
def delete_layout(layout_id: str, services: Services = Depends(get_services)):
    services.storage.get_layout(layout_id)
    if services.sessions is not None and any(
            live.config.layout_id == layout_id and live.status not in ("finished", "interrupted")
            for live in services.sessions.live.values()):
        raise Conflict("A session is running on this warehouse. Stop it before deleting the warehouse.")
    if any(services.training.is_training(row["id"]) for row in services.storage.list_models()
           if row["layout_id"] == layout_id):
        raise Conflict("This warehouse's model is training. Wait for it to finish before deleting the warehouse.")
    services.storage.delete_layout(layout_id)


@router.put("/layouts/{layout_id}")
def update_layout(layout_id: str, body: LayoutIn, services: Services = Depends(get_services)):
    services.storage.get_layout(layout_id)
    layout = _build(body)
    services.storage.update_layout(layout_id, body.name, layout.to_dict())
    return _detail(services, layout_id)
