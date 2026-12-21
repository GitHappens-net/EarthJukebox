"""Helpers for sending arrays and images to the UI."""

from __future__ import annotations

import base64

import cv2
import numpy as np


def b64(array: np.ndarray) -> str:
    return base64.b64encode(np.ascontiguousarray(array).tobytes()).decode("ascii")


def _data_url(extension: str, mime: str, image: np.ndarray, options: list[int]) -> str:
    ok, encoded = cv2.imencode(extension, image, options)
    if not ok:
        raise RuntimeError("Could not encode the image")
    return f"data:{mime};base64," + base64.b64encode(encoded.tobytes()).decode("ascii")


def png_data_url(rgba: np.ndarray) -> str:
    return _data_url(".png", "image/png", cv2.cvtColor(rgba, cv2.COLOR_RGBA2BGRA), [])


def jpeg_data_url(bgr: np.ndarray, quality: int = 88) -> str:
    return _data_url(".jpg", "image/jpeg", bgr, [cv2.IMWRITE_JPEG_QUALITY, quality])
