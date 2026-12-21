"""Absolute finger position from the touchpad, for use with the 3D-printed map on top of it.

Linux reads evdev events. Windows reads raw HID reports from precision touchpads. Everywhere else,
and whenever no touchpad is found, the app follows the mouse pointer instead.
"""

from __future__ import annotations

import ctypes
import sys
import threading
from typing import Callable, Optional

# Called with x and y in 0..1 and whether a finger is on the pad.
OnTouch = Callable[[float, float, bool], None]


class TouchpadError(RuntimeError):
    pass


def start(on_touch: OnTouch, device_path: Optional[str] = None) -> None:
    """Report touches from a background thread until the app exits."""
    if sys.platform.startswith("linux"):
        device = _find_evdev(device_path)
        threading.Thread(target=_read_evdev, args=(device, on_touch), daemon=True).start()
    elif sys.platform == "win32":
        _start_windows(on_touch)
    else:
        raise TouchpadError("Direct touchpad input works on Linux and Windows only.")


# Linux -----------------------------------------------------------------------------------------

def _find_evdev(path: Optional[str]):
    try:
        from evdev import InputDevice, ecodes, list_devices
    except ImportError as exc:
        raise TouchpadError("Install the 'evdev' package to read the touchpad.") from exc

    def is_touchpad(device) -> bool:
        capabilities = device.capabilities(absinfo=False)
        axes, keys = capabilities.get(ecodes.EV_ABS, []), capabilities.get(ecodes.EV_KEY, [])
        return ecodes.ABS_X in axes and ecodes.ABS_Y in axes and ecodes.BTN_TOOL_FINGER in keys

    try:
        found = [InputDevice(path)] if path else [InputDevice(item) for item in list_devices()]
    except OSError as exc:
        raise TouchpadError(f"Could not open {path or '/dev/input'}: {exc}") from exc
    pads = [device for device in found if is_touchpad(device)]
    if not pads:
        raise TouchpadError("No touchpad found. Check access to /dev/input/event* or use --device.")
    if len(pads) > 1:
        names = ", ".join(f"{pad.path} ({pad.name})" for pad in pads)
        raise TouchpadError(f"Several touchpads found: {names}. Choose one with --device.")
    return pads[0]


def _read_evdev(device, on_touch: OnTouch) -> None:
    from evdev import ecodes

    axis_x, axis_y = device.absinfo(ecodes.ABS_X), device.absinfo(ecodes.ABS_Y)
    x, y, touching = axis_x.value, axis_y.value, False
    try:
        for event in device.read_loop():
            if event.type == ecodes.EV_ABS and event.code == ecodes.ABS_X:
                x = event.value
            elif event.type == ecodes.EV_ABS and event.code == ecodes.ABS_Y:
                y = event.value
            elif event.type == ecodes.EV_KEY and event.code == ecodes.BTN_TOUCH:
                touching = event.value != 0
            elif event.type == ecodes.EV_SYN and event.code == ecodes.SYN_REPORT:
                on_touch(_ratio(x, axis_x.min, axis_x.max), _ratio(y, axis_y.min, axis_y.max), touching)
    except OSError as exc:
        print(f"Touchpad disconnected: {exc}", file=sys.stderr)
        on_touch(0.5, 0.5, False)


def _ratio(value: int, low: int, high: int) -> float:
    return min(1.0, max(0.0, (value - low) / max(1, high - low)))


# Windows ---------------------------------------------------------------------------------------

_GENERIC, _DIGITIZER, _TOUCHPAD = 0x01, 0x0D, 0x05
_AXIS_X, _AXIS_Y, _TIP = 0x30, 0x31, 0x42
_HIDP_OK = 0x00110000


class _RawInputDevice(ctypes.Structure):
    _fields_ = [("page", ctypes.c_ushort), ("usage", ctypes.c_ushort),
                ("flags", ctypes.c_uint32), ("window", ctypes.c_void_p)]


class _RawInputDeviceEntry(ctypes.Structure):
    _fields_ = [("handle", ctypes.c_void_p), ("type", ctypes.c_uint32)]


class _RawInputHeader(ctypes.Structure):
    _fields_ = [("type", ctypes.c_uint32), ("size", ctypes.c_uint32),
                ("device", ctypes.c_void_p), ("wparam", ctypes.c_size_t)]


class _HidCaps(ctypes.Structure):
    _fields_ = [("usage", ctypes.c_ushort), ("page", ctypes.c_ushort), ("lengths", ctypes.c_ushort * 3),
                ("reserved", ctypes.c_ushort * 17), ("nodes", ctypes.c_ushort),
                ("input_buttons", ctypes.c_ushort), ("input_values", ctypes.c_ushort),
                ("rest", ctypes.c_ushort * 7)]


class _HidValueCaps(ctypes.Structure):
    _fields_ = [("page", ctypes.c_ushort), ("report", ctypes.c_ubyte), ("alias", ctypes.c_ubyte),
                ("bits", ctypes.c_ushort), ("collection", ctypes.c_ushort),
                ("link_usage", ctypes.c_ushort), ("link_page", ctypes.c_ushort),
                ("flags", ctypes.c_ubyte * 6), ("bit_size", ctypes.c_ushort), ("count", ctypes.c_ushort),
                ("reserved", ctypes.c_ushort * 5), ("unit_exponent", ctypes.c_uint32), ("unit", ctypes.c_uint32),
                ("low", ctypes.c_int32), ("high", ctypes.c_int32),
                ("physical_low", ctypes.c_int32), ("physical_high", ctypes.c_int32),
                ("usage", ctypes.c_ushort), ("usage_rest", ctypes.c_ushort * 7)]


def _start_windows(on_touch: OnTouch) -> None:
    ready: list[object] = []
    started = threading.Event()

    def run() -> None:
        try:
            reader = _WindowsTouchpad(on_touch)
        except (TouchpadError, OSError) as exc:
            ready.append(exc)
            started.set()
            return
        started.set()
        reader.loop()

    threading.Thread(target=run, daemon=True).start()
    started.wait(timeout=5)
    if ready:
        raise TouchpadError(str(ready[0]))


class _WindowsTouchpad:
    """Receives WM_INPUT on a hidden window; must live on the thread that runs loop()."""

    def __init__(self, on_touch: OnTouch) -> None:
        from ctypes import wintypes

        self.on_touch = on_touch
        self.pads: dict[int, tuple[object, list[tuple[int, _HidValueCaps, _HidValueCaps]]]] = {}
        self.user32 = ctypes.WinDLL("user32", use_last_error=True)
        self.hid = ctypes.WinDLL("hid")
        self.user32.GetRawInputDeviceInfoW.argtypes = [
            ctypes.c_void_p, ctypes.c_uint, ctypes.c_void_p, ctypes.POINTER(ctypes.c_uint)]
        self.user32.GetRawInputData.argtypes = [
            ctypes.c_void_p, ctypes.c_uint, ctypes.c_void_p, ctypes.POINTER(ctypes.c_uint), ctypes.c_uint]
        self.user32.DefWindowProcW.argtypes = [ctypes.c_void_p, ctypes.c_uint, ctypes.c_size_t, ctypes.c_ssize_t]
        self.user32.DefWindowProcW.restype = ctypes.c_ssize_t
        self.user32.CreateWindowExW.argtypes = [
            wintypes.DWORD, wintypes.LPCWSTR, wintypes.LPCWSTR, wintypes.DWORD, *[ctypes.c_int] * 4,
            ctypes.c_void_p, ctypes.c_void_p, ctypes.c_void_p, ctypes.c_void_p]
        self.user32.CreateWindowExW.restype = ctypes.c_void_p

        if not self._touchpad_present():
            raise TouchpadError("No precision touchpad found on this PC.")
        self._create_window()
        request = _RawInputDevice(_DIGITIZER, _TOUCHPAD, 0x100, self.window)    # RIDEV_INPUTSINK
        if not self.user32.RegisterRawInputDevices(ctypes.byref(request), 1, ctypes.sizeof(request)):
            raise TouchpadError(f"Windows refused touchpad access (error {ctypes.get_last_error()}).")

    def _touchpad_present(self) -> bool:
        count, size = ctypes.c_uint(0), ctypes.sizeof(_RawInputDeviceEntry)
        self.user32.GetRawInputDeviceList(None, ctypes.byref(count), size)
        entries = (_RawInputDeviceEntry * max(1, count.value))()
        found = self.user32.GetRawInputDeviceList(entries, ctypes.byref(count), size)
        for entry in entries[:max(0, found)]:
            if entry.type != 2:                     # RIM_TYPEHID
                continue
            info = (ctypes.c_uint32 * 8)(32)        # RID_DEVICE_INFO, usage page and usage at byte 20
            length = ctypes.c_uint(32)
            self.user32.GetRawInputDeviceInfoW(entry.handle, 0x2000000B, info, ctypes.byref(length))
            if info[5] == (_TOUCHPAD << 16 | _DIGITIZER):
                return True
        return False

    def _create_window(self) -> None:
        procedure = ctypes.WINFUNCTYPE(
            ctypes.c_ssize_t, ctypes.c_void_p, ctypes.c_uint, ctypes.c_size_t, ctypes.c_ssize_t)

        class WindowClass(ctypes.Structure):
            _fields_ = [("style", ctypes.c_uint), ("procedure", procedure), ("class_extra", ctypes.c_int),
                        ("window_extra", ctypes.c_int), ("instance", ctypes.c_void_p), ("icon", ctypes.c_void_p),
                        ("cursor", ctypes.c_void_p), ("background", ctypes.c_void_p),
                        ("menu", ctypes.c_wchar_p), ("name", ctypes.c_wchar_p)]

        def on_message(window, message, wparam, lparam):
            if message == 0x00FF:                   # WM_INPUT
                self._on_input(lparam)
            return self.user32.DefWindowProcW(window, message, wparam, lparam)

        self._class = WindowClass(procedure=procedure(on_message), name="TerraGrooveTouchpad")  # keep alive
        self.user32.RegisterClassW(ctypes.byref(self._class))
        message_only = ctypes.c_void_p(-3)
        self.window = self.user32.CreateWindowExW(
            0, "TerraGrooveTouchpad", None, 0, 0, 0, 0, 0, message_only, None, None, None)
        if not self.window:
            raise TouchpadError(f"Could not listen to the touchpad (error {ctypes.get_last_error()}).")

    def loop(self) -> None:
        from ctypes import wintypes

        message = wintypes.MSG()
        while self.user32.GetMessageW(ctypes.byref(message), None, 0, 0) > 0:
            self.user32.DispatchMessageW(ctypes.byref(message))

    def _describe(self, device: int):
        """Preparsed report data plus the X/Y ranges of each finger slot."""
        if device not in self.pads:
            size = ctypes.c_uint(0)
            self.user32.GetRawInputDeviceInfoW(device, 0x20000005, None, ctypes.byref(size))
            parsed = ctypes.create_string_buffer(size.value)
            self.user32.GetRawInputDeviceInfoW(device, 0x20000005, parsed, ctypes.byref(size))
            caps = _HidCaps()
            self.hid.HidP_GetCaps(parsed, ctypes.byref(caps))
            count = ctypes.c_ushort(caps.input_values)
            values = (_HidValueCaps * max(1, count.value))()
            self.hid.HidP_GetValueCaps(0, values, ctypes.byref(count), parsed)
            axes: dict[int, dict[int, _HidValueCaps]] = {}
            for value in values[:count.value]:
                if value.page == _GENERIC and value.usage in (_AXIS_X, _AXIS_Y):
                    axes.setdefault(value.collection, {})[value.usage] = value
            fingers = [(slot, pair[_AXIS_X], pair[_AXIS_Y]) for slot, pair in sorted(axes.items()) if len(pair) == 2]
            self.pads[device] = (parsed, fingers)
        return self.pads[device]

    def _on_input(self, handle: int) -> None:
        size, header = ctypes.c_uint(0), ctypes.sizeof(_RawInputHeader)
        self.user32.GetRawInputData(handle, 0x10000003, None, ctypes.byref(size), header)
        if size.value <= header + 8:
            return
        raw = ctypes.create_string_buffer(size.value)
        self.user32.GetRawInputData(handle, 0x10000003, raw, ctypes.byref(size), header)
        device = _RawInputHeader.from_buffer(raw).device
        length, count = (ctypes.c_uint32 * 2).from_buffer(raw, header)
        parsed, fingers = self._describe(device)
        for index in range(count):
            begin = header + 8 + index * length
            self._on_report(parsed, fingers, raw.raw[begin:begin + length])

    def _on_report(self, parsed, fingers, report: bytes) -> None:
        for slot, axis_x, axis_y in fingers:
            usages, count = (ctypes.c_ushort * 8)(), ctypes.c_uint32(8)
            status = self.hid.HidP_GetUsages(
                0, _DIGITIZER, slot, usages, ctypes.byref(count), parsed, report, len(report))
            if status != _HIDP_OK or _TIP not in usages[:count.value]:
                continue
            x, y = ctypes.c_uint32(), ctypes.c_uint32()
            self.hid.HidP_GetUsageValue(0, _GENERIC, slot, _AXIS_X, ctypes.byref(x), parsed, report, len(report))
            self.hid.HidP_GetUsageValue(0, _GENERIC, slot, _AXIS_Y, ctypes.byref(y), parsed, report, len(report))
            self.on_touch(_ratio(x.value, axis_x.low, axis_x.high), _ratio(y.value, axis_y.low, axis_y.high), True)
            return
        self.on_touch(0.5, 0.5, False)
