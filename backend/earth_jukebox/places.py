from __future__ import annotations

import json

import cv2
import numpy as np

from backend.earth_jukebox import projection
from backend.earth_jukebox.encoding import b64, png_data_url
from backend.earth_jukebox.storage import DATA, Offline, download, save

# Natural Earth, public domain
SOURCE = "https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/"
SEAS, COUNTRIES = "ne_50m_geography_marine_polys.geojson", "ne_50m_admin_0_countries.geojson"
CELLS, NAMES, BORDERS = DATA / "places.png", DATA / "places.json", DATA / "borders.png"


def load() -> dict[str, object]:
    """Place name of every map cell, and the border lines. Builds both the first time."""
    if not all(path.is_file() for path in (CELLS, NAMES, BORDERS)):
        try:
            build()
        except Offline:         # the map still works without names
            blank = np.zeros((projection.GRID_H, projection.GRID_W), "<u2")
            return {"names": ["Unnamed place"], "cells": b64(blank), "borders": ""}
    cells = cv2.imdecode(np.frombuffer(CELLS.read_bytes(), np.uint8), cv2.IMREAD_UNCHANGED)
    return {
        "names": json.loads(NAMES.read_text(encoding="utf-8")),
        "cells": b64(cells.astype("<u2")),
        "borders": "data:image/png;base64," + b64(np.frombuffer(BORDERS.read_bytes(), np.uint8)),
    }


def build() -> None:
    seas = json.loads(download(SOURCE + SEAS, 60))["features"]
    countries = json.loads(download(SOURCE + COUNTRIES, 60))["features"]
    names, cells = [""], np.zeros((projection.GRID_H, projection.GRID_W), np.uint16)
    # Large seas first, so the smaller ones inside them stay on top.
    named = [(sea, sea_name(sea["properties"])) for sea in sorted(seas, key=size, reverse=True)]
    named += [(land, land["properties"].get("NAME_EN") or land["properties"]["NAME"]) for land in countries]
    for feature, name in named:
        name = name.title() if name.isupper() else name
        if name not in names:
            names.append(name)
        draw(cells, feature, names.index(name))
    borders = np.zeros((projection.GRID_H * 2, projection.GRID_W * 2, 4), np.uint8)
    for land in countries:
        draw(borders, land, None)
    save(CELLS, cv2.imencode(".png", cells)[1].tobytes())
    save(NAMES, json.dumps(names, ensure_ascii=False).encode("utf-8"))
    save(BORDERS, cv2.imencode(".png", borders)[1].tobytes())


def sea_name(properties: dict) -> str:
    name = properties["name"]       # name_en drops the "North" from "North Atlantic Ocean"
    return name if name.endswith("Ocean") else properties.get("name_en") or name


def rings(feature: dict) -> list[list[np.ndarray]]:
    geometry = feature["geometry"]
    polygons = geometry["coordinates"] if geometry["type"] == "MultiPolygon" else [geometry["coordinates"]]
    return [[np.array(ring, dtype=float)[:, :2] for ring in polygon] for polygon in polygons]


def size(feature: dict) -> float:
    return sum(abs(cv2.contourArea(polygon[0].astype(np.float32))) for polygon in rings(feature))


def draw(canvas: np.ndarray, feature: dict, value: int | None) -> None:
    """Fill (value) or outline (None) a feature; copies at +-360 degrees cover the map's edges."""
    height, width = canvas.shape[:2]
    for polygon in rings(feature):
        for turn in (-360.0, 0.0, 360.0):
            points = []
            for ring in polygon:
                x, y = projection.to_xy(ring[:, 0] + turn, np.clip(ring[:, 1], -89.0, 89.0))
                points.append(np.round(np.stack([x * width, y * height], axis=1) * 16).astype(np.int32))
            if value is None:
                cv2.polylines(canvas, points, True, (255, 255, 255, 255), 1, cv2.LINE_AA, shift=4)
            else:
                cv2.fillPoly(canvas, points, value, shift=4)
