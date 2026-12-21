"""NASA data layers from GIBS, turned back into measured values.

NASA's Global Imagery Browse Services (GIBS) publish each layer as an image plus a colormap that
lists the value range behind every colour. Images are requested without blending, so each pixel
matches a colormap entry exactly and can be read as data.
"""

from __future__ import annotations

import json
import re
import urllib.parse
import xml.etree.ElementTree as ET
from dataclasses import dataclass
from functools import lru_cache

import cv2
import numpy as np

from backend.earth_jukebox import projection
from backend.earth_jukebox.encoding import b64, png_data_url
from backend.earth_jukebox.storage import DATA, PACKAGE, LayerError, Offline, download, fetch

MAPS = DATA / "maps"
GIBS = "https://gibs.earthdata.nasa.gov"
SOURCE_W, SOURCE_H = 1440, 720
DISPLAY_W, DISPLAY_H = projection.GRID_W * 2, projection.GRID_H * 2
MIN_COVERAGE = 0.05                             # GIBS answers missing dates with an empty image


@dataclass(frozen=True)
class Layer:
    id: str
    title: str
    source: str
    layer: str
    colormap: str
    tiles: str
    unit: str
    factor: float
    offset: float
    decimals: int
    low: float
    high: float
    curve: str
    detail: list[float]   # local spread that counts as calmest and busiest
    words: list[str]
    summary: str

    def normalize(self, values: np.ndarray) -> np.ndarray:
        """Scale values to 0..1 on a fixed range, so different months stay comparable."""
        scaled = np.clip((values - self.low) / (self.high - self.low), 0.0, 1.0)
        return np.sqrt(scaled) if self.curve == "sqrt" else scaled


@dataclass(frozen=True)
class Colormap:
    keys: np.ndarray      # sorted 24-bit colours
    values: np.ndarray    # value for each colour, in display units
    bounds: np.ndarray    # -1 "at most", 0 measured, 1 "at least"


LAYERS: dict[str, Layer] = {
    item["id"]: Layer(**item)
    for item in json.loads((PACKAGE / "layers.json").read_text(encoding="utf-8"))
}


# Downloading -----------------------------------------------------------------------------------

def image_url(layer: Layer, month: str) -> str:
    query = urllib.parse.urlencode({
        "SERVICE": "WMS", "REQUEST": "GetMap", "VERSION": "1.3.0", "LAYERS": layer.layer,
        "STYLES": "", "FORMAT": "image/png", "TRANSPARENT": "true", "CRS": "EPSG:4326",
        "BBOX": "-90,-180,90,180", "WIDTH": SOURCE_W, "HEIGHT": SOURCE_H, "TIME": f"{month}-01",
    })
    return f"{GIBS}/wms/epsg4326/best/wms.cgi?{query}"


def saved_months(layer: Layer) -> list[str]:
    return sorted(path.stem.rsplit("_", 1)[1] for path in MAPS.glob(f"{layer.id}_*.png"))


@lru_cache(maxsize=None)
def latest_month(layer_id: str) -> str:
    """The newest month with a usable map, downloading it if needed."""
    layer = LAYERS[layer_id]
    try:
        for month in reversed(available_months(layer)[-4:]):
            try:
                read_source(layer, month)
                return month
            except Offline:
                raise
            except LayerError:      # listed by NASA, but still empty
                continue
    except Offline:
        pass
    saved = saved_months(layer)
    if not saved:
        raise Offline("There is no saved data on this computer yet. Connect to the internet and try again.")
    return saved[-1]


def month_index(month: str) -> int:
    year, number = month.split("-")
    return int(year) * 12 + int(number) - 1


def parse_months(domain: str) -> list[str]:
    """List the months whose first day falls inside a GIBS time domain."""
    months: set[str] = set()
    for part in domain.split(","):
        start, _, rest = part.strip().partition("/")
        end = rest.partition("/")[0] or start
        if not re.match(r"\d{4}-\d\d-\d\d", start):
            continue
        first = month_index(start[:7]) + (0 if start[8:10] == "01" else 1)
        months.update(f"{m // 12}-{m % 12 + 1:02d}" for m in range(first, month_index(end[:7]) + 1))
    return sorted(months)


_months: dict[str, list[str]] = {}


def available_months(layer: Layer) -> list[str]:
    """Months NASA offers, or the saved ones when offline."""
    if layer.id not in _months:
        url = f"{GIBS}/wmts/epsg4326/best/1.0.0/{layer.layer}/default/{layer.tiles}/all/all.xml"
        try:
            match = re.search(rb"<Domain>([^<]+)</Domain>", download(url, timeout=8.0))
        except LayerError:
            match = None
        months = parse_months(match.group(1).decode()) if match else []
        if not months:      # do not remember the failure, so it recovers when back online
            return saved_months(layer)
        _months[layer.id] = months
    return _months[layer.id]


def read_source(layer: Layer, month: str) -> np.ndarray:
    """Return the RGBA world image for a month from the saved copies or from NASA."""
    if not re.fullmatch(r"\d{4}-(0[1-9]|1[0-2])", month):
        raise LayerError("Choose a month such as 2026-07.")
    return fetch(MAPS / f"{layer.id}_{month}.png", image_url(layer, month), read_map)


def read_map(raw: bytes) -> np.ndarray:
    image = cv2.imdecode(np.frombuffer(raw, np.uint8), cv2.IMREAD_UNCHANGED)
    if image is None or image.ndim != 3 or image.shape[2] != 4:
        raise LayerError("NASA returned something that is not a map. Try another month.")
    if np.count_nonzero(image[:, :, 3]) < MIN_COVERAGE * image[:, :, 3].size:
        raise LayerError("NASA has no map for this month. Try the month before or after.")
    return cv2.cvtColor(image, cv2.COLOR_BGRA2RGBA)


# Decoding --------------------------------------------------------------------------------------

def parse_colormap(xml: str, factor: float = 1.0, offset: float = 0.0) -> Colormap:
    found: dict[int, list[tuple[float, int]]] = {}
    for entry in ET.fromstring(xml).iter("ColorMapEntry"):
        if entry.get("nodata") == "true" or entry.get("transparent") == "true":
            continue
        low, _, high = entry.get("value", "").strip("[]()").partition(",")
        high = high or low
        if "INF" in low:
            value, bound = float(high), -1
        elif "INF" in high:
            value, bound = float(low), 1
        else:
            value, bound = (float(low) + float(high)) / 2, 0
        red, green, blue = (int(part) for part in entry.get("rgb", "").split(","))
        found.setdefault(red << 16 | green << 8 | blue, []).append((value * factor + offset, bound))
    keys = np.array(sorted(found), dtype=np.int64)
    if not 0 < len(keys) <= 255:
        raise ValueError("Unexpected number of colours in the NASA colormap")
    values = np.array([np.mean([value for value, _ in found[key]]) for key in keys.tolist()])
    bounds = np.array([found[key][0][1] if len(found[key]) == 1 else 0 for key in keys.tolist()])
    return Colormap(keys, values, bounds)


@lru_cache(maxsize=None)
def load_colormap(layer_id: str) -> Colormap:
    item = LAYERS[layer_id]
    name = f"{item.colormap}.xml"
    return fetch(DATA / "colormaps" / name, f"{GIBS}/colormaps/v1.3/{name}",
                 lambda raw: parse_colormap(raw.decode("utf-8"), item.factor, item.offset))


def decode(rgba: np.ndarray, colormap: Colormap) -> np.ndarray:
    """Turn colours into cells: 0 means no data, otherwise 1 + colormap position."""
    packed = (rgba[..., 0].astype(np.int64) << 16) | (rgba[..., 1].astype(np.int64) << 8) | rgba[..., 2]
    position = np.minimum(np.searchsorted(colormap.keys, packed), len(colormap.keys) - 1)
    known = (colormap.keys[position] == packed) & (rgba[..., 3] > 0)
    return np.where(known, position + 1, 0).astype(np.uint8)


def local_detail(level: np.ndarray, valid: np.ndarray, calm: float, busy: float, size: int = 15) -> np.ndarray:
    """How much the value varies around each cell (0..1), ignoring cells without data."""
    mask = valid.astype(np.float32)
    data = np.where(valid, level, 0.0).astype(np.float32)
    box = lambda image: cv2.blur(image, (size, size), borderType=cv2.BORDER_REPLICATE)  # noqa: E731
    weight = np.maximum(box(mask), 1e-6)
    mean = box(data) / weight
    spread = np.sqrt(np.maximum(box(data * data) / weight - mean * mean, 0.0))
    return np.where(valid, np.clip((spread - calm) / (busy - calm), 0.0, 1.0), 0.0)


def color_scale(layer: Layer, colormap: Colormap, steps: int = 24) -> list[str]:
    """Colours along the layer's low..high range, for the legend."""
    wanted = np.linspace(0.0, 1.0, steps)
    wanted = wanted ** 2 if layer.curve == "sqrt" else wanted
    nearest = [int(np.argmin(np.abs(colormap.values - (layer.low + w * (layer.high - layer.low))))) for w in wanted]
    return [f"#{int(colormap.keys[i]):06x}" for i in nearest]


def load(layer_id: str, month: str | None = None) -> dict[str, object]:
    """Everything the UI needs to draw and play one layer for one month."""
    if layer_id not in LAYERS:
        raise LayerError("This data layer does not exist.")
    layer = LAYERS[layer_id]
    month = month or latest_month(layer.id)
    colormap = load_colormap(layer.id)
    source = read_source(layer, month)
    cells = projection.warp(decode(source, colormap))
    levels = np.concatenate([[0.0], layer.normalize(colormap.values)])
    detail = local_detail(levels[cells], cells > 0, *layer.detail)
    return {
        "kind": "data",
        "id": layer.id,
        "month": month,
        "image": png_data_url(projection.warp(source, DISPLAY_W, DISPLAY_H)),
        "width": projection.GRID_W,
        "height": projection.GRID_H,
        "cells": b64(cells),
        "detail": b64(np.round(detail * 255).astype(np.uint8)),
        "values": [0.0, *(round(float(value), 4) for value in colormap.values)],
        "bounds": [0, *(int(bound) for bound in colormap.bounds)],
        "levels": [round(float(level), 4) for level in levels],
        "scale": color_scale(layer, colormap),
    }
