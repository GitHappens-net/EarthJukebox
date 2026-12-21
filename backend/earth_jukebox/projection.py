"""The map projection of the 3D-printed tactile map.

Fitting the print's outline ("3D files/World Map.jpg") against Natural Earth coastlines gives a
Gall stereographic projection centred near 9 degrees east (IoU 0.93). Drawing every NASA layer in
this projection makes the screen, the sound and the print agree on where each place is.
"""

from __future__ import annotations

import math

import numpy as np

# Size of the grid that is sampled for sound (same 1.8 aspect ratio as the print).
GRID_W, GRID_H = 630, 350

_CENTER_X, _SCALE_X = 310.58, 136.63 * math.sqrt(0.5)
_CENTER_Y, _SCALE_Y = 217.69, 132.94 * (1.0 + math.sqrt(0.5))
_CENTER_LON = 9.19


def to_xy(lon, lat):
    """Longitude/latitude in degrees to map position, as fractions of width and height."""
    x = _CENTER_X + _SCALE_X * np.radians(np.asarray(lon, dtype=float) - _CENTER_LON)
    y = _CENTER_Y - _SCALE_Y * np.tan(np.radians(np.asarray(lat, dtype=float)) / 2)
    return x / GRID_W, y / GRID_H


def to_lonlat(x, y):
    """Map position (fractions) to longitude/latitude in degrees."""
    lon = np.degrees((np.asarray(x, dtype=float) * GRID_W - _CENTER_X) / _SCALE_X) + _CENTER_LON
    lat = np.degrees(2 * np.arctan((_CENTER_Y - np.asarray(y, dtype=float) * GRID_H) / _SCALE_Y))
    return (lon + 180.0) % 360.0 - 180.0, lat


def warp(global_image: np.ndarray, width: int = GRID_W, height: int = GRID_H) -> np.ndarray:
    """Resample a plate carree world image (-180..180, 90..-90) without blending colours."""
    src_h, src_w = global_image.shape[:2]
    lon, _ = to_lonlat((np.arange(width) + 0.5) / width, 0.5)
    _, lat = to_lonlat(0.5, (np.arange(height) + 0.5) / height)
    cols = ((lon + 180.0) / 360.0 * src_w).astype(int) % src_w
    rows = np.clip(((90.0 - lat) / 180.0 * src_h).astype(int), 0, src_h - 1)
    return global_image[rows[:, None], cols[None, :]]


def parameters() -> dict[str, float]:
    """The same projection for the UI, as fractions of the map's width and height."""
    return {
        "centerX": _CENTER_X / GRID_W, "scaleX": _SCALE_X / GRID_W, "centerLon": _CENTER_LON,
        "centerY": _CENTER_Y / GRID_H, "scaleY": _SCALE_Y / GRID_H,
    }
