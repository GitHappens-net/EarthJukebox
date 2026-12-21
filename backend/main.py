from __future__ import annotations
import argparse
import json
import os
import sys
import threading
from concurrent.futures import ThreadPoolExecutor
from functools import wraps
from pathlib import Path

if sys.platform.startswith("linux"):
    try:
        from PySide6 import QtWebEngineCore  # noqa: F401
    except ImportError:
        pass
    else:
        os.environ.setdefault("QT_API", "pyside6")

# Let sound start from a touch on the pad, which the web view does not count as a click.
AUTOPLAY = "--autoplay-policy=no-user-gesture-required"
for variable in ("WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS", "QTWEBENGINE_CHROMIUM_FLAGS"):
    os.environ[variable] = f"{os.environ.get(variable, '')} {AUTOPLAY}".strip()

import webview  # noqa: E402

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from backend.earth_jukebox import nasa, pictures, places, touchpad  # noqa: E402
from backend.earth_jukebox.encoding import png_data_url  # noqa: E402

UI = ROOT / "frontend" / "dist" / "index.html"

def reports_errors(method):
    """Hand problems to the UI as {"error": message} instead of a Python traceback."""
    @wraps(method)
    def wrapper(*args, **kwargs):
        try:
            return method(*args, **kwargs)
        except nasa.LayerError as exc:
            return {"error": str(exc)}
    return wrapper

class JukeboxAPI:
    """Methods the UI can call. pywebview runs each call in its own thread."""

    def __init__(self) -> None:
        self._window: webview.Window | None = None

    @reports_errors
    def get_catalog(self) -> dict[str, object]:
        """Everything the UI lists. Downloads what is missing, so the first call can take a while."""
        with ThreadPoolExecutor(len(nasa.LAYERS) + 1) as pool:
            place_names = pool.submit(places.load)
            layers = list(pool.map(describe_layer, nasa.LAYERS.values()))
        if not any(layer["month"] for layer in layers):
            raise nasa.LayerError("There is no saved data on this computer yet. Connect to the internet and try again.")
        return {
            "layers": layers,
            "pictures": [
                {"id": name, "title": item["name"], "summary": item["summary"],
                 "meanings": dict(item["color_meanings"])}
                for name, item in pictures.catalog().items()
            ],
            "places": place_names.result(),
            "projection": nasa.projection.parameters(),
        }

    @reports_errors
    def get_months(self, layer_id: str) -> list[str]:
        return nasa.available_months(nasa.LAYERS[layer_id])

    @reports_errors
    def load_layer(self, layer_id: str, month: str | None = None) -> dict[str, object]:
        return nasa.load(layer_id, month)

    @reports_errors
    def load_picture(self, name: str) -> dict[str, object]:
        return pictures.load(name)

    @reports_errors
    def open_picture(self) -> dict[str, object] | None:
        chosen = self._window.create_file_dialog(
            webview.FileDialog.OPEN, file_types=("Pictures (*.png;*.jpg;*.jpeg;*.webp;*.bmp;*.tif;*.tiff)",))
        return pictures.load_file(Path(chosen[0])) if chosen else None

def describe_layer(layer: nasa.Layer) -> dict[str, object]:
    month, thumbnail = None, ""
    try:
        nasa.load_colormap(layer.id)
        month = nasa.latest_month(layer.id)
        thumbnail = png_data_url(nasa.projection.warp(nasa.read_source(layer, month), 162, 90))
    except nasa.LayerError:     # one missing layer must not stop the others
        pass
    return {
        "id": layer.id, "title": layer.title, "summary": layer.summary, "source": layer.source,
        "unit": layer.unit, "decimals": layer.decimals, "low": layer.low, "high": layer.high,
        "curve": layer.curve, "words": layer.words, "month": month, "thumbnail": thumbnail,
    }

class PadStream:
    """Forwards finger positions to the UI, at most 60 times a second and only when they change."""

    def __init__(self) -> None:
        self._state = (0.5, 0.5, False)
        self._changed = threading.Event()

    def update(self, x: float, y: float, touching: bool) -> None:
        state = (x, y, touching) if touching else (*self._state[:2], False)
        if state != self._state:
            self._state = state
            self._changed.set()

    def run(self, window: webview.Window, closed: threading.Event) -> None:
        while not closed.is_set():
            if not self._changed.wait(timeout=0.5):
                continue
            self._changed.clear()
            x, y, touching = self._state
            detail = json.dumps({"x": round(x, 4), "y": round(y, 4), "touching": touching})
            try:
                window.evaluate_js(f"window.dispatchEvent(new CustomEvent('pad-update', {{ detail: {detail} }}))")
            except Exception:       # the window is still loading or is closing
                pass
            closed.wait(1 / 60)

def main() -> int:
    parser = argparse.ArgumentParser(description="Explore NASA Earth data by touch and sound.")
    parser.add_argument(
        "--input", choices=("auto", "touchpad", "browser"), default="auto",
        help="touchpad: finger position on the pad, for the 3D-printed map. browser: the mouse pointer. "
             "auto: touchpad on Linux when there is one, otherwise the pointer.")
    parser.add_argument("--device", help="Linux only: touchpad event device, such as /dev/input/event7")
    parser.add_argument("--dev", action="store_true", help="load the UI from the Vite dev server")
    args = parser.parse_args()

    if not args.dev and not UI.is_file():
        print("The UI is not built yet. Run: npm --prefix frontend run build", file=sys.stderr)
        return 1

    pad = PadStream()
    if args.input == "touchpad" or (args.input == "auto" and sys.platform.startswith("linux")):
        try:
            touchpad.start(pad.update, args.device)
        except touchpad.TouchpadError as exc:
            print(f"Touchpad: {exc}", file=sys.stderr)
            if args.input == "touchpad":
                return 1
            print("Using the mouse pointer instead.", file=sys.stderr)

    api = JukeboxAPI()
    api._window = webview.create_window(
        "TerraGroove", "http://localhost:5173" if args.dev else str(UI), js_api=api,
        width=1280, height=860, min_size=(800, 600))
    closed = threading.Event()
    api._window.events.closed += closed.set
    webview.start(pad.run, args=(api._window, closed), http_server=True)
    closed.set()
    return 0

if __name__ == "__main__":
    raise SystemExit(main())
