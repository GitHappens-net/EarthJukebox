from __future__ import annotations

import threading
import urllib.error
import urllib.request
from pathlib import Path
from typing import Callable, TypeVar

PACKAGE = Path(__file__).resolve().parent
DATA = PACKAGE / "data"     # filled by the app itself and safe to delete
T = TypeVar("T")


class LayerError(Exception):
    """A problem worth showing to the user."""


class Offline(LayerError):
    """The server could not be reached."""


def download(url: str, timeout: float = 25.0) -> bytes:
    request = urllib.request.Request(url, headers={"User-Agent": "TerraGroove"})
    try:
        with urllib.request.urlopen(request, timeout=timeout) as response:
            return response.read()
    except (urllib.error.URLError, TimeoutError, OSError) as exc:
        raise Offline("The data could not be downloaded. Check your internet connection and try again.") from exc


def save(path: Path, raw: bytes) -> None:
    """Write through a temporary file, so an interrupted download never leaves half a file."""
    path.parent.mkdir(parents=True, exist_ok=True)
    partial = path.with_name(f"{path.name}.{threading.get_ident()}.part")
    partial.write_bytes(raw)
    partial.replace(path)


def fetch(path: Path, url: str, parse: Callable[[bytes], T], timeout: float = 25.0) -> T:
    """Parse the saved copy, or download it first. Only files that parse are saved."""
    if path.is_file():
        try:
            return parse(path.read_bytes())
        except Exception:       # damaged copy: replace it
            pass
    raw = download(url, timeout)
    result = parse(raw)
    save(path, raw)
    return result
