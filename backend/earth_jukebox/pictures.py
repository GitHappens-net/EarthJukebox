"""Pictures as a secondary source: sound follows brightness and colour, not measured values."""

from __future__ import annotations

import json
from functools import lru_cache
from pathlib import Path

import cv2
import numpy as np

from backend.earth_jukebox.encoding import b64, jpeg_data_url
from backend.earth_jukebox.nasa import local_detail
from backend.earth_jukebox.storage import DATA, PACKAGE, LayerError, fetch

# A fixed version of the repository that holds the original images.
SOURCE = ("https://raw.githubusercontent.com/GitHappens-net/EarthJukebox/747d985/"
          "backend/earth_jukebox/datasets/images/")
COLORS = ("Black", "White", "Red", "Orange", "Yellow", "Green", "Blue", "Purple")
DISPLAY_SIDE, GRID_SIDE = 1260, 630
LINE_FILTER = 7         # median filter that removes thin borders, grid lines and hatching
CALM, BUSY = 0.02, 0.18


@lru_cache(maxsize=1)
def catalog() -> dict[str, dict]:
    return json.loads((PACKAGE / "pictures.json").read_text(encoding="utf-8"))


def fit(image: np.ndarray, side: int) -> np.ndarray:
    scale = side / max(image.shape[:2])
    if scale >= 1.0:
        return image
    size = (max(1, round(image.shape[1] * scale)), max(1, round(image.shape[0] * scale)))
    return cv2.resize(image, size, interpolation=cv2.INTER_AREA)


def classify_colors(bgr: np.ndarray, size: int = 15) -> np.ndarray:
    """Index into COLORS for the most common colour around each pixel."""
    hue, saturation, value = (channel.astype(int) for channel in cv2.split(cv2.cvtColor(bgr, cv2.COLOR_BGR2HSV)))
    gray = (saturation < 40) | (value < 45)
    names = np.select(
        [gray & (value < 90), gray, (hue < 9) | (hue >= 165), hue < 23, hue < 33, hue < 88, hue < 128],
        [0, 1, 2, 3, 4, 5, 6], default=7,
    )
    votes = [cv2.blur((names == index).astype(np.float32), (size, size)) for index in range(len(COLORS))]
    return np.argmax(np.stack(votes), axis=0).astype(np.uint8)


def analyze(bgr: np.ndarray) -> dict[str, object]:
    grid = cv2.medianBlur(fit(bgr, GRID_SIDE), LINE_FILTER)
    brightness = cv2.cvtColor(grid, cv2.COLOR_BGR2GRAY)
    cells = np.maximum(brightness, 1)       # 0 is reserved for "no data"
    levels = np.arange(256) / 255.0
    detail = local_detail(levels[cells], cells > 0, CALM, BUSY)
    return {
        "kind": "picture",
        "image": jpeg_data_url(fit(bgr, DISPLAY_SIDE)),
        "width": grid.shape[1],
        "height": grid.shape[0],
        "cells": b64(cells),
        "detail": b64(np.round(detail * 255).astype(np.uint8)),
        "values": [round(level * 100) for level in levels.tolist()],
        "levels": [round(level, 4) for level in levels.tolist()],
        "colors": b64(classify_colors(grid)),
        "colorNames": list(COLORS),
    }


def read(raw: bytes) -> np.ndarray:
    try:
        image = cv2.imdecode(np.frombuffer(raw, np.uint8), cv2.IMREAD_COLOR)
    except cv2.error:           # an empty file
        image = None
    if image is None or min(image.shape[:2]) < 16:
        raise LayerError("This is not a picture the app can read.")
    return image


def load(name: str) -> dict[str, object]:
    if name not in catalog():
        raise LayerError("That picture is not in the collection.")
    return {"id": name, **analyze(fetch(DATA / "pictures" / name, SOURCE + name, read, 60))}


def load_file(path: Path) -> dict[str, object]:
    try:
        raw = path.read_bytes()
    except OSError as exc:
        raise LayerError(f"Could not open {path.name}.") from exc
    return {"id": "own-picture", "title": path.stem, **analyze(read(raw))}
