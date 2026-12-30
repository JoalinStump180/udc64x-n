# Windows content retrieval test (process-first):
#   python scintilla_fetcher_improved.py some.exe
#       Maximum-effort retrieval: native controls + UIA + MSAA/IAccessible.
#   python scintilla_fetcher_improved.py some.exe clip
#       Same, but permit clipboard fallback after direct retrieval fails.
#   --hwnd:  fetch an explicitly selected control.
#   --all:   retain scan of supported Scintilla/Edit/RichEdit controls.
#
# Clipboard access is strictly opt-in: the exact positional token "clip"
# enables it. Without that token, clipboard APIs are never called.
#
# Requirements: Windows 10/11, Python 3.x. No third-party packages required
# (optional: `uiautomation` for UIA trees, `psutil` for process tree walk).
# Tip: match Python bitness (32/64-bit) to the target process and run
# elevated if the target runs as Administrator.

import argparse
import ctypes
from ctypes import wintypes
import os
import platform
import sys
import time

if os.name != "nt":
    raise SystemExit("This script is Windows-only.")

# ---------------------------------------------------------------------------
# Win32 / COM constants
# ---------------------------------------------------------------------------

PROCESS_VM_OPERATION = 0x0008
PROCESS_VM_READ = 0x0010
PROCESS_VM_WRITE = 0x0020
PROCESS_QUERY_LIMITED_INFORMATION = 0x1000

MEM_COMMIT = 0x1000
MEM_RESERVE = 0x2000
MEM_RELEASE = 0x8000
PAGE_READWRITE = 0x04

SMTO_ABORTIFHUNG = 0x0002
SMTO_BLOCK = 0x0001

WM_GETTEXT = 0x000D
WM_GETTEXTLENGTH = 0x000E
EM_GETTEXTEX = 0x045E

SCI_GETLENGTH = 2006
SCI_GETCODEPAGE = 2137
SCI_GETTEXT = 2182

GT_USECRLF = 1

CF_UNICODETEXT = 13
OBJID_CLIENT = -4
CHILDID_SELF = 0
VT_I4 = 3
VT_BSTR = 8
GMEM_MOVEABLE = 0x0002
GA_ROOT = 2
KEYEVENTF_KEYUP = 0x0002
VK_CONTROL = 0x11
VK_A = 0x41
VK_C = 0x43

COINIT_APARTMENTTHREADED = 0x2
RPC_E_CHANGED_MODE = 0x80010106

MAX_TEXT_BYTES = 64 * 1024 * 1024
SEND_TIMEOUT_MS = 2500

MY_PID = os.getpid()
CONSOLE_PROCESSES = {
    "cmd.exe", "bash.exe", "powershell.exe", "pwsh.exe",
    "conhost.exe", "windowsterminal.exe", "wt.exe",
    "mintty.exe", "git-bash.exe",
}
CONSOLE_CLASSES = {
    "consolewindowclass",
    "cascadia_hosting_window_class",
    "pseudoconsolewindow",
}

kernel32 = ctypes.WinDLL("kernel32", use_last_error=True)
user32 = ctypes.WinDLL("user32", use_last_error=True)
oleacc = ctypes.WinDLL("oleacc", use_last_error=True)
oleaut32 = ctypes.WinDLL("oleaut32", use_last_error=True)
ole32 = ctypes.WinDLL("ole32", use_last_error=True)

kernel32.OpenProcess.argtypes = [wintypes.DWORD, wintypes.BOOL, wintypes.DWORD]
kernel32.OpenProcess.restype = wintypes.HANDLE
kernel32.CloseHandle.argtypes = [wintypes.HANDLE]
kernel32.CloseHandle.restype = wintypes.BOOL
kernel32.VirtualAllocEx.argtypes = [
    wintypes.HANDLE, ctypes.c_void_p, ctypes.c_size_t, wintypes.DWORD, wintypes.DWORD
]
kernel32.VirtualAllocEx.restype = ctypes.c_void_p
kernel32.VirtualFreeEx.argtypes = [
    wintypes.HANDLE, ctypes.c_void_p, ctypes.c_size_t, wintypes.DWORD
]
kernel32.VirtualFreeEx.restype = wintypes.BOOL
kernel32.ReadProcessMemory.argtypes = [
    wintypes.HANDLE, ctypes.c_void_p, ctypes.c_void_p, ctypes.c_size_t, ctypes.POINTER(ctypes.c_size_t)
]
kernel32.ReadProcessMemory.restype = wintypes.BOOL
kernel32.WriteProcessMemory.argtypes = [
    wintypes.HANDLE, ctypes.c_void_p, ctypes.c_void_p, ctypes.c_size_t, ctypes.POINTER(ctypes.c_size_t)
]
kernel32.WriteProcessMemory.restype = wintypes.BOOL
kernel32.GlobalAlloc.argtypes = [wintypes.UINT, ctypes.c_size_t]
kernel32.GlobalAlloc.restype = wintypes.HGLOBAL
kernel32.GlobalLock.argtypes = [wintypes.HGLOBAL]
kernel32.GlobalLock.restype = ctypes.c_void_p
kernel32.GlobalUnlock.argtypes = [wintypes.HGLOBAL]
kernel32.GlobalUnlock.restype = wintypes.BOOL
kernel32.GlobalFree.argtypes = [wintypes.HGLOBAL]
kernel32.GlobalFree.restype = wintypes.HGLOBAL
kernel32.GetACP.argtypes = []
kernel32.GetACP.restype = wintypes.UINT
kernel32.QueryFullProcessImageNameW.argtypes = [
    wintypes.HANDLE, wintypes.DWORD, wintypes.LPWSTR, ctypes.POINTER(wintypes.DWORD)
]
kernel32.QueryFullProcessImageNameW.restype = wintypes.BOOL

user32.OpenClipboard.argtypes = [wintypes.HWND]
user32.OpenClipboard.restype = wintypes.BOOL
user32.CloseClipboard.argtypes = []
user32.CloseClipboard.restype = wintypes.BOOL
user32.EmptyClipboard.argtypes = []
user32.EmptyClipboard.restype = wintypes.BOOL
user32.GetClipboardData.argtypes = [wintypes.UINT]
user32.GetClipboardData.restype = wintypes.HANDLE
user32.SetClipboardData.argtypes = [wintypes.UINT, wintypes.HANDLE]
user32.SetClipboardData.restype = wintypes.HANDLE
user32.IsClipboardFormatAvailable.argtypes = [wintypes.UINT]
user32.IsClipboardFormatAvailable.restype = wintypes.BOOL
user32.GetClipboardSequenceNumber.argtypes = []
user32.GetClipboardSequenceNumber.restype = wintypes.DWORD
user32.SetForegroundWindow.argtypes = [wintypes.HWND]
user32.SetForegroundWindow.restype = wintypes.BOOL
user32.GetAncestor.argtypes = [wintypes.HWND, wintypes.UINT]
user32.GetAncestor.restype = wintypes.HWND
user32.keybd_event.argtypes = [wintypes.BYTE, wintypes.BYTE, wintypes.DWORD, ctypes.c_size_t]
user32.IsWindow.argtypes = [wintypes.HWND]
user32.IsWindow.restype = wintypes.BOOL
user32.IsWindowVisible.argtypes = [wintypes.HWND]
user32.IsWindowVisible.restype = wintypes.BOOL
user32.GetWindowThreadProcessId.argtypes = [wintypes.HWND, ctypes.POINTER(wintypes.DWORD)]
user32.GetWindowThreadProcessId.restype = wintypes.DWORD
user32.GetClassNameW.argtypes = [wintypes.HWND, wintypes.LPWSTR, ctypes.c_int]
user32.GetClassNameW.restype = ctypes.c_int
user32.GetWindowTextW.argtypes = [wintypes.HWND, wintypes.LPWSTR, ctypes.c_int]
user32.GetWindowTextW.restype = ctypes.c_int
user32.SendMessageTimeoutW.argtypes = [
    wintypes.HWND, wintypes.UINT, ctypes.c_size_t, ctypes.c_ssize_t,
    wintypes.UINT, wintypes.UINT, ctypes.POINTER(ctypes.c_size_t)
]
user32.SendMessageTimeoutW.restype = ctypes.c_ssize_t

WNDENUMPROC = ctypes.WINFUNCTYPE(wintypes.BOOL, wintypes.HWND, ctypes.c_ssize_t)
user32.EnumWindows.argtypes = [WNDENUMPROC, ctypes.c_ssize_t]
user32.EnumWindows.restype = wintypes.BOOL
user32.EnumChildWindows.argtypes = [wintypes.HWND, WNDENUMPROC, ctypes.c_ssize_t]
user32.EnumChildWindows.restype = wintypes.BOOL
user32.GetParent.argtypes = [wintypes.HWND]
user32.GetParent.restype = wintypes.HWND
user32.GetWindowRect.argtypes = [wintypes.HWND, ctypes.POINTER(wintypes.RECT)]
user32.GetWindowRect.restype = wintypes.BOOL


class GUID(ctypes.Structure):
    _fields_ = [
        ("Data1", wintypes.DWORD),
        ("Data2", wintypes.WORD),
        ("Data3", wintypes.WORD),
        ("Data4", ctypes.c_ubyte * 8),
    ]


IID_IAccessible_value = GUID(
    0x618736E0, 0x3C3D, 0x11CF,
    (ctypes.c_ubyte * 8)(0x81, 0x0C, 0x00, 0xAA, 0x00, 0x38, 0x9B, 0x71),
)


class _VARIANT_UNION(ctypes.Union):
    _fields_ = [
        ("lVal", ctypes.c_long),
        ("llVal", ctypes.c_longlong),
        ("ptr", ctypes.c_void_p),
        ("bstrVal", ctypes.c_void_p),
        ("byref", ctypes.c_void_p),
    ]


class VARIANT(ctypes.Structure):
    _anonymous_ = ("value",)
    _fields_ = [
        ("vt", wintypes.WORD),
        ("wReserved1", wintypes.WORD),
        ("wReserved2", wintypes.WORD),
        ("wReserved3", wintypes.WORD),
        ("value", _VARIANT_UNION),
    ]


class GETTEXTEX(ctypes.Structure):
    _fields_ = [
        ("cb", wintypes.DWORD),
        ("flags", wintypes.DWORD),
        ("codepage", wintypes.UINT),
        ("lpDefaultChar", ctypes.c_void_p),
        ("lpUsedDefChar", ctypes.c_void_p),
    ]


oleacc.AccessibleObjectFromWindow.argtypes = [
    wintypes.HWND, wintypes.DWORD, ctypes.POINTER(GUID), ctypes.POINTER(ctypes.c_void_p)
]
oleacc.AccessibleObjectFromWindow.restype = ctypes.c_long
oleaut32.VariantClear.argtypes = [ctypes.POINTER(VARIANT)]
oleaut32.VariantClear.restype = ctypes.c_long
oleaut32.SysFreeString.argtypes = [ctypes.c_void_p]
oleaut32.SysFreeString.restype = None
ole32.CoInitializeEx.argtypes = [ctypes.c_void_p, wintypes.DWORD]
ole32.CoInitializeEx.restype = ctypes.c_long
ole32.CoUninitialize.argtypes = []
ole32.CoUninitialize.restype = None

_MSAA_ROLE_NAMES = {
    0x01: "TITLEBAR", 0x02: "MENUBAR", 0x03: "SCROLLBAR", 0x04: "GRIP",
    0x07: "CARET", 0x08: "ALERT", 0x09: "WINDOW", 0x0A: "CLIENT",
    0x0B: "MENUPOPUP", 0x0C: "MENUITEM", 0x0D: "TOOLTIP", 0x0E: "APPLICATION",
    0x0F: "DOCUMENT", 0x10: "PANE", 0x12: "DIALOG", 0x16: "TOOLBAR",
    0x17: "STATUSBAR", 0x18: "TABLE", 0x1D: "CELL", 0x1E: "LINK",
    0x21: "LIST", 0x22: "LISTITEM", 0x23: "OUTLINE", 0x24: "OUTLINEITEM",
    0x28: "GRAPHIC", 0x29: "STATICTEXT", 0x2A: "TEXT", 0x2B: "PUSHBUTTON",
    0x2C: "CHECKBUTTON", 0x2E: "COMBOBOX", 0x2F: "DROPLIST", 0x30: "PROGRESSBAR",
}

# ---------------------------------------------------------------------------
# Basic Win32 & process helpers
# ---------------------------------------------------------------------------

def winerror(message):
    err = ctypes.get_last_error()
    return f"{message} (WinError {err}: {ctypes.FormatError(err).strip()})"


def get_class_name(hwnd):
    buf = ctypes.create_unicode_buffer(256)
    n = user32.GetClassNameW(hwnd, buf, len(buf))
    return buf.value if n else ""


def get_window_title(hwnd):
    buf = ctypes.create_unicode_buffer(1024)
    user32.GetWindowTextW(hwnd, buf, len(buf))
    return buf.value


def get_pid(hwnd):
    pid = wintypes.DWORD()
    user32.GetWindowThreadProcessId(hwnd, ctypes.byref(pid))
    return pid.value


def get_process_info(pid):
    if not pid:
        return "", ""
    try:
        import psutil
        proc = psutil.Process(pid)
        name = (proc.name() or "").lower()
        try:
            image = proc.exe() or ""
        except Exception:
            image = ""
        if image:
            return image, os.path.basename(image).lower()
        if name:
            return name, name
    except Exception:
        pass

    handle = kernel32.OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, False, pid)
    if not handle:
        return "", ""
    try:
        size = wintypes.DWORD(32768)
        buf = ctypes.create_unicode_buffer(size.value)
        if kernel32.QueryFullProcessImageNameW(handle, 0, buf, ctypes.byref(size)):
            image = buf.value
            return image, os.path.basename(image).lower()
    finally:
        kernel32.CloseHandle(handle)
    return "", ""


def get_process_image(pid):
    return get_process_info(pid)[0]


def is_excluded_process(pid, class_name="", basename=""):
    if pid and pid == MY_PID:
        return True, "self PID"
    cls = (class_name or "").casefold()
    if cls in CONSOLE_CLASSES:
        return True, f"console window class: {class_name}"
    if not basename:
        _image, basename = get_process_info(pid)
    if basename in CONSOLE_PROCESSES:
        return True, f"excluded process: {basename}"
    return False, ""


def classify_control(class_name):
    c = (class_name or "").lower()
    if c == "scintilla" or c.startswith("scintilla"):
        return "scintilla"
    if "richedit" in c or c.startswith("riched"):
        return "richedit"
    if c == "edit":
        return "edit"
    return "unknown"


def _window_rect(hwnd):
    rect = wintypes.RECT()
    if user32.GetWindowRect(hwnd, ctypes.byref(rect)):
        return (rect.left, rect.top, rect.right, rect.bottom)
    return None


def _window_is_onscreen(rect):
    if not rect:
        return False
    left, top, right, bottom = rect
    return (
        left > -30000 and top > -30000 and right > -30000 and bottom > -30000
        and (right - left) >= 8 and (bottom - top) >= 8
    )


def safe_filename(value):
    cleaned = "".join(ch if ch.isalnum() or ch in " .-_" else "_" for ch in value)
    cleaned = cleaned.strip(" ._")
    return cleaned[:70] or "editor"


# ---------------------------------------------------------------------------
# Window & control enumeration
# ---------------------------------------------------------------------------

def enumerate_supported_controls():
    found = {}
    skipped = set()
    process_cache = {}

    def proc_info(pid):
        if pid not in process_cache:
            process_cache[pid] = get_process_info(pid)
        return process_cache[pid]

    def inspect(hwnd):
        if not hwnd or not user32.IsWindowVisible(hwnd):
            return
        pid = get_pid(hwnd)
        if not pid:
            return
        image, basename = proc_info(pid)
        class_name = get_class_name(hwnd)
        excluded, reason = is_excluded_process(pid, class_name, basename)
        if excluded:
            skipped.add((pid, basename or reason))
            return
        if not image:
            skipped.add((pid, "process path/name unavailable"))
            return
        kind = classify_control(class_name)
        if kind != "unknown":
            found[int(hwnd)] = {
                "hwnd": hwnd,
                "pid": pid,
                "image": image,
                "process_name": basename,
                "class_name": class_name,
                "title": get_window_title(hwnd),
                "kind": kind,
            }

    @WNDENUMPROC
    def child_cb(hwnd, _lparam):
        inspect(hwnd)
        return True

    @WNDENUMPROC
    def top_cb(hwnd, _lparam):
        if not hwnd or not user32.IsWindowVisible(hwnd):
            return True
        pid = get_pid(hwnd)
        if not pid:
            return True
        image, basename = proc_info(pid)
        cls = get_class_name(hwnd)
        excluded, reason = is_excluded_process(pid, cls, basename)
        if excluded:
            skipped.add((pid, basename or reason))
            return True
        if not image:
            skipped.add((pid, "process path/name unavailable"))
            return True
        inspect(hwnd)
        user32.EnumChildWindows(hwnd, child_cb, 0)
        return True

    user32.EnumWindows(top_cb, 0)
    return list(found.values()), sorted(skipped)


def _target_processes(target_exe):
    wanted = os.path.basename(target_exe).casefold()
    found = {}
    try:
        import psutil
        roots = []
        for proc in psutil.process_iter(["pid", "name", "exe", "ppid"]):
            try:
                name = (proc.info.get("name") or "").casefold()
                image = (proc.info.get("exe") or "").casefold()
                if name == wanted or wanted in name or wanted in image:
                    roots.append(proc)
                    found[proc.pid] = {
                        "pid": proc.pid,
                        "parent_pid": proc.info.get("ppid"),
                        "image": proc.info.get("exe") or "",
                        "process_name": name,
                        "process_role": "target",
                    }
            except (psutil.NoSuchProcess, psutil.AccessDenied):
                continue
        for root in roots:
            try:
                for child in root.children(recursive=True):
                    try:
                        if child.pid not in found:
                            found[child.pid] = {
                                "pid": child.pid,
                                "parent_pid": child.ppid(),
                                "image": child.exe() or "",
                                "process_name": (child.name() or "").casefold(),
                                "process_role": "descendant",
                            }
                    except (psutil.NoSuchProcess, psutil.AccessDenied):
                        pass
            except (psutil.NoSuchProcess, psutil.AccessDenied):
                pass
    except Exception:
        pass
    return found


def enumerate_target_top_windows(target_exe):
    process_map = _target_processes(target_exe)
    wanted = os.path.basename(target_exe).casefold()
    unique = {}

    @WNDENUMPROC
    def callback(hwnd, _lparam):
        if not hwnd or not user32.IsWindowVisible(hwnd):
            return True
        pid = get_pid(hwnd)
        if not pid:
            return True
        image, basename = get_process_info(pid)
        role = "target"
        if pid in process_map:
            proc = process_map[pid]
            image = image or proc.get("image", "")
            basename = basename or proc.get("process_name", "")
            role = proc.get("process_role", "descendant")
        elif not basename or not (
            basename == wanted or wanted in basename or wanted in image.casefold()
        ):
            return True

        cls = get_class_name(hwnd)
        excluded, _ = is_excluded_process(pid, cls, basename)
        if excluded:
            return True

        unique[int(hwnd)] = {
            "hwnd": hwnd,
            "pid": pid,
            "image": image,
            "process_name": basename,
            "class_name": cls,
            "title": get_window_title(hwnd),
            "kind": classify_control(cls),
            "process_role": role,
            "parent_hwnd": int(user32.GetParent(hwnd) or 0),
            "rect": _window_rect(hwnd),
        }
        return True

    user32.EnumWindows(callback, 0)
    return list(unique.values())


def enumerate_visible_top_windows(limit=80):
    found = []

    @WNDENUMPROC
    def callback(hwnd, _lparam):
        if not user32.IsWindowVisible(hwnd):
            return True
        rect = _window_rect(hwnd)
        if not _window_is_onscreen(rect):
            return True
        pid = get_pid(hwnd)
        image, basename = get_process_info(pid)
        title = get_window_title(hwnd)
        cls = get_class_name(hwnd)
        if title or cls:
            found.append({
                "hwnd": int(hwnd), "pid": pid, "image": image,
                "process_name": basename, "title": title,
                "class_name": cls, "rect": rect,
            })
        return len(found) < limit

    user32.EnumWindows(callback, 0)
    return found


def print_visible_window_inventory(target_exe):
    print("\nVisible top-level window inventory (diagnostic only):")
    items = enumerate_visible_top_windows()
    if not items:
        print("  (none found)")
        return
    wanted = os.path.basename(target_exe).casefold()
    for item in items:
        name = (item.get("process_name") or "").casefold()
        marker = " [TARGET NAME]" if wanted and (
            name == wanted or wanted in name or wanted in (item.get("image") or "").casefold()
        ) else ""
        print(
            f"  PID {item['pid']} | HWND 0x{item['hwnd']:X} | "
            f"{item['class_name']} | {item['title']!r} | "
            f"{item['image'] or item['process_name']} | rect={item['rect']}{marker}"
        )


def enumerate_window_descendants(hwnd, max_windows=3000):
    found = []

    @WNDENUMPROC
    def callback(child, _lparam):
        if len(found) >= max_windows:
            return False
        pid = get_pid(child)
        image, basename = get_process_info(pid)
        found.append({
            "hwnd": int(child),
            "pid": pid,
            "image": image,
            "process_name": basename,
            "class_name": get_class_name(child),
            "title": get_window_title(child),
            "visible": bool(user32.IsWindowVisible(child)),
            "parent_hwnd": int(user32.GetParent(child) or 0),
            "rect": _window_rect(child),
        })
        return True

    user32.EnumChildWindows(hwnd, callback, 0)
    return found


def print_candidate_list(controls):
    print("Discovered controls:")
    for idx, info in enumerate(controls, 1):
        print(
            f"  [{idx}] {info['process_name']} | PID {info['pid']} | "
            f"HWND 0x{int(info['hwnd']):X} | {info['class_name']} | {info['title']!r}"
        )


# ---------------------------------------------------------------------------
# Direct Win32 / Scintilla / RichEdit retrieval
# ---------------------------------------------------------------------------

def send_message(hwnd, msg, wparam=0, lparam=0):
    result = ctypes.c_size_t()
    ok = user32.SendMessageTimeoutW(
        hwnd, msg, wparam, lparam,
        SMTO_ABORTIFHUNG | SMTO_BLOCK,
        SEND_TIMEOUT_MS,
        ctypes.byref(result),
    )
    if not ok:
        raise RuntimeError(f"SendMessageTimeout failed for 0x{msg:04X}")
    return result.value


def open_target_process(pid):
    access = (
        PROCESS_VM_OPERATION | PROCESS_VM_READ | PROCESS_VM_WRITE
        | PROCESS_QUERY_LIMITED_INFORMATION
    )
    handle = kernel32.OpenProcess(access, False, pid)
    if not handle:
        raise RuntimeError(winerror(f"OpenProcess failed for PID {pid}"))
    return handle


class RemoteMemory:
    def __init__(self, process, size):
        if size <= 0 or size > MAX_TEXT_BYTES + 1024 * 1024:
            raise ValueError(f"Refusing unreasonable remote allocation: {size}")
        self.process = process
        self.size = size
        self.address = kernel32.VirtualAllocEx(
            process, None, size, MEM_COMMIT | MEM_RESERVE, PAGE_READWRITE
        )
        if not self.address:
            raise RuntimeError(winerror(f"VirtualAllocEx({size}) failed"))

    def write(self, data):
        if len(data) > self.size:
            raise ValueError("Remote write exceeds allocation.")
        src = ctypes.create_string_buffer(data, len(data))
        written = ctypes.c_size_t()
        ok = kernel32.WriteProcessMemory(
            self.process, self.address, src, len(data), ctypes.byref(written)
        )
        if not ok or written.value != len(data):
            raise RuntimeError(winerror("WriteProcessMemory failed"))

    def read(self, size=None):
        if size is None:
            size = self.size
        if size > self.size:
            raise ValueError("Remote read exceeds allocation.")
        dst = ctypes.create_string_buffer(size)
        read = ctypes.c_size_t()
        ok = kernel32.ReadProcessMemory(
            self.process, self.address, dst, size, ctypes.byref(read)
        )
        if not ok:
            raise RuntimeError(winerror("ReadProcessMemory failed"))
        return dst.raw[:read.value]

    def close(self):
        if self.address:
            kernel32.VirtualFreeEx(self.process, self.address, 0, MEM_RELEASE)
            self.address = None


def decode_scintilla(data, codepage):
    if codepage == 65001:
        encoding = "utf-8"
    elif codepage == 0:
        encoding = f"cp{kernel32.GetACP()}"
    else:
        encoding = f"cp{codepage}"
    try:
        return data.decode(encoding, errors="replace"), encoding
    except LookupError:
        return data.decode("utf-8", errors="replace"), "utf-8 (fallback)"


def fetch_scintilla(hwnd, process):
    length = send_message(hwnd, SCI_GETLENGTH)
    codepage = send_message(hwnd, SCI_GETCODEPAGE)
    if length > MAX_TEXT_BYTES - 1:
        raise RuntimeError(f"Scintilla document too large: {length} bytes")
    remote = RemoteMemory(process, length + 1)
    try:
        send_message(hwnd, SCI_GETTEXT, length + 1, remote.address)
        raw = remote.read(length + 1)
    finally:
        remote.close()
    raw = raw.split(b"\x00", 1)[0]
    text, encoding = decode_scintilla(raw, codepage)
    return text, f"SCI_GETTEXT (cp={codepage}; {encoding})"


def fetch_win32_edit(hwnd, process):
    length = send_message(hwnd, WM_GETTEXTLENGTH)
    capacity_chars = min(max(length + 1, 2), MAX_TEXT_BYTES // 2)
    remote = RemoteMemory(process, capacity_chars * 2)
    try:
        copied = send_message(hwnd, WM_GETTEXT, capacity_chars, remote.address)
        raw = remote.read(capacity_chars * 2)
    finally:
        remote.close()
    return raw[:copied * 2].decode("utf-16-le", errors="replace"), "WM_GETTEXT"


def fetch_richedit(hwnd, process):
    length = send_message(hwnd, WM_GETTEXTLENGTH)
    capacity_bytes = min(max((length + 1) * 2, 4), MAX_TEXT_BYTES)
    text_mem = RemoteMemory(process, capacity_bytes)
    struct_mem = RemoteMemory(process, ctypes.sizeof(GETTEXTEX))
    try:
        gt = GETTEXTEX(
            cb=capacity_bytes,
            flags=GT_USECRLF,
            codepage=1200,
            lpDefaultChar=None,
            lpUsedDefChar=None,
        )
        local_struct = ctypes.create_string_buffer(
            ctypes.string_at(ctypes.byref(gt), ctypes.sizeof(gt))
        )
        written = ctypes.c_size_t()
        ok = kernel32.WriteProcessMemory(
            process, struct_mem.address, local_struct, ctypes.sizeof(gt), ctypes.byref(written)
        )
        if not ok or written.value != ctypes.sizeof(gt):
            raise RuntimeError(winerror("Writing GETTEXTEX failed"))
        copied = send_message(hwnd, EM_GETTEXTEX, struct_mem.address, text_mem.address)
        raw = text_mem.read(capacity_bytes)
    finally:
        struct_mem.close()
        text_mem.close()
    return raw[:copied * 2].decode("utf-16-le", errors="replace"), "EM_GETTEXTEX (UTF-16)"


def fetch_text(hwnd, info=None):
    class_name = info["class_name"] if info else get_class_name(hwnd)
    pid = info["pid"] if info else get_pid(hwnd)
    kind = classify_control(class_name)

    excluded, reason = is_excluded_process(pid, class_name)
    if excluded:
        raise RuntimeError(f"Excluded target: {reason}")
    if kind == "unknown":
        raise RuntimeError("Control is not Scintilla, Edit, or RichEdit.")

    process = open_target_process(pid)
    try:
        if kind == "scintilla":
            return fetch_scintilla(hwnd, process)
        if kind == "richedit":
            return fetch_richedit(hwnd, process)
        return fetch_win32_edit(hwnd, process)
    finally:
        kernel32.CloseHandle(process)


# ---------------------------------------------------------------------------
# MSAA / IAccessible retrieval
# ---------------------------------------------------------------------------

def _com_vtable_method(ptr, slot, restype, argtypes):
    vtable = ctypes.cast(ptr, ctypes.POINTER(ctypes.POINTER(ctypes.c_void_p))).contents
    return ctypes.WINFUNCTYPE(restype, ctypes.c_void_p, *argtypes)(vtable[slot])


def _msaa_bstr_text(bstr):
    if not bstr:
        return ""
    try:
        return ctypes.wstring_at(bstr)
    finally:
        oleaut32.SysFreeString(bstr)


def _msaa_get_string(accessible, slot, child_id):
    child = VARIANT(vt=VT_I4)
    child.lVal = int(child_id)
    result = ctypes.c_void_p()
    fn = _com_vtable_method(
        accessible, slot, ctypes.c_long,
        [ctypes.POINTER(VARIANT), ctypes.POINTER(ctypes.c_void_p)]
    )
    if fn(accessible, ctypes.byref(child), ctypes.byref(result)) < 0:
        return ""
    return _msaa_bstr_text(result.value)


def _msaa_get_role(accessible, child_id):
    child = VARIANT(vt=VT_I4)
    child.lVal = int(child_id)
    result = VARIANT()
    fn = _com_vtable_method(
        accessible, 13, ctypes.c_long,
        [ctypes.POINTER(VARIANT), ctypes.POINTER(VARIANT)]
    )
    if fn(accessible, ctypes.byref(child), ctypes.byref(result)) < 0:
        return ""
    try:
        if result.vt == VT_I4:
            return _MSAA_ROLE_NAMES.get(result.lVal, f"ROLE_{result.lVal}")
        if result.vt == VT_BSTR and result.bstrVal:
            return ctypes.wstring_at(result.bstrVal)
        return f"VT_{result.vt}"
    finally:
        oleaut32.VariantClear(ctypes.byref(result))


def _msaa_release(ptr):
    if ptr:
        _com_vtable_method(ptr, 2, ctypes.c_ulong, [])(ptr)


def _msaa_collect_object(accessible, lines, stats, depth=0, path="0", seen=None):
    if not accessible or depth > 12 or stats["nodes"] >= 3000:
        return
    if seen is None:
        seen = set()
    address = int(accessible)
    if address in seen:
        return
    seen.add(address)
    stats["nodes"] += 1

    get_count = _com_vtable_method(
        accessible, 8, ctypes.c_long, [ctypes.POINTER(wintypes.LONG)]
    )
    child_count = wintypes.LONG(0)
    if get_count(accessible, ctypes.byref(child_count)) < 0:
        stats["errors"] += 1
        child_count.value = 0

    count = max(0, min(int(child_count.value), 1000))
    get_child = _com_vtable_method(
        accessible, 9, ctypes.c_long, [VARIANT, ctypes.POINTER(ctypes.c_void_p)]
    )

    for child_id in range(1, count + 1):
        name = _msaa_get_string(accessible, 10, child_id)
        value = _msaa_get_string(accessible, 11, child_id)
        desc = _msaa_get_string(accessible, 12, child_id)
        role = _msaa_get_role(accessible, child_id)

        bits = []
        if name:
            bits.append("name=" + repr(name[:1000]))
        if value:
            bits.append("value=" + repr(value[:1000]))
        if desc:
            bits.append("description=" + repr(desc[:500]))
        if role:
            bits.append("role=" + role)

        if bits:
            lines.append("  " * depth + f"[{path}.{child_id}] " + " | ".join(bits))
            stats["text_chars"] += len(name) + len(value) + len(desc)
            if name or value or desc:
                stats["text_nodes"] += 1

        child_var = VARIANT(vt=VT_I4)
        child_var.lVal = child_id
        child_ptr = ctypes.c_void_p()
        try:
            hr = get_child(accessible, child_var, ctypes.byref(child_ptr))
        except Exception:
            hr = -1
        if hr >= 0 and child_ptr.value:
            try:
                _msaa_collect_object(
                    child_ptr.value, lines, stats, depth + 1, f"{path}.{child_id}", seen
                )
            finally:
                _msaa_release(child_ptr.value)


def fetch_msaa_tree(hwnd):
    initialized = False
    hr_init = ole32.CoInitializeEx(None, COINIT_APARTMENTTHREADED)
    if hr_init in (0, 1):
        initialized = True
    elif hr_init != RPC_E_CHANGED_MODE and hr_init < 0:
        raise RuntimeError(f"CoInitializeEx failed: 0x{hr_init & 0xFFFFFFFF:08X}")

    accessible = ctypes.c_void_p()
    try:
        hr = oleacc.AccessibleObjectFromWindow(
            hwnd, OBJID_CLIENT, ctypes.byref(IID_IAccessible_value), ctypes.byref(accessible)
        )
        if hr < 0 or not accessible.value:
            raise RuntimeError(f"AccessibleObjectFromWindow failed: 0x{hr & 0xFFFFFFFF:08X}")

        lines = []
        stats = {"nodes": 0, "text_nodes": 0, "text_chars": 0, "errors": 0}
        root_name = _msaa_get_string(accessible.value, 10, CHILDID_SELF)
        root_value = _msaa_get_string(accessible.value, 11, CHILDID_SELF)
        root_role = _msaa_get_role(accessible.value, CHILDID_SELF)
        lines.append(
            f"[ROOT] role={root_role} name={root_name[:1000]!r} value={root_value[:1000]!r}"
        )
        stats["text_chars"] += len(root_name) + len(root_value)
        _msaa_collect_object(accessible.value, lines, stats)
        return "\n".join(lines), stats
    finally:
        if accessible.value:
            _msaa_release(accessible.value)
        if initialized:
            ole32.CoUninitialize()


# ---------------------------------------------------------------------------
# UI Automation retrieval (optional dependency: uiautomation)
# ---------------------------------------------------------------------------

def _uia_safe_attr(control, name, default=""):
    try:
        value = getattr(control, name, default)
        if callable(value):
            value = value()
        return default if value is None else value
    except Exception:
        return default


def _extract_pattern_text(pattern):
    if not pattern:
        return ""
    for attr in ("Value", "Name", "Description", "HelpText", "CurrentValue"):
        try:
            value = getattr(pattern, attr, None)
            if value is not None and str(value).strip():
                return str(value)
        except Exception:
            pass
    try:
        doc_range = pattern.DocumentRange
        value = doc_range.GetText(-1)
        if value and value.strip():
            return value
    except Exception:
        pass
    return ""


def fetch_uia_tree(hwnd, max_depth=18, max_nodes=12000):
    try:
        import uiautomation as auto
    except Exception as exc:
        raise RuntimeError(
            "UI Automation backend unavailable; install with: "
            f"py -m pip install uiautomation ({exc})"
        )

    root = auto.ControlFromHandle(hwnd)
    if not root:
        raise RuntimeError("UIA could not create a control from this HWND")

    lines = []
    stats = {
        "nodes": 0, "with_text": 0, "errors": 0, "truncated": False,
        "control_nodes": 0, "content_nodes": 0, "content_chars": 0, "pattern_chars": 0,
    }
    seen = set()
    stack = [(root, 0, "0")]
    pattern_getters = (
        "GetValuePattern", "GetTextPattern", "GetLegacyIAccessiblePattern",
        "GetSelectionPattern", "GetSelectionItemPattern", "GetGridPattern",
        "GetTablePattern", "GetItemContainerPattern", "GetVirtualizedItemPattern",
        "GetScrollItemPattern", "GetExpandCollapsePattern", "GetInvokePattern",
    )

    while stack:
        control, depth, path = stack.pop()
        if stats["nodes"] >= max_nodes:
            stats["truncated"] = True
            break
        stats["nodes"] += 1

        ctype = str(_uia_safe_attr(control, "ControlTypeName", "Unknown"))
        name = str(_uia_safe_attr(control, "Name", "") or "")
        attrs = {
            "AutomationId": _uia_safe_attr(control, "AutomationId", ""),
            "ClassName": _uia_safe_attr(control, "ClassName", ""),
            "FrameworkId": _uia_safe_attr(control, "FrameworkId", ""),
            "LocalizedControlType": _uia_safe_attr(control, "LocalizedControlType", ""),
            "IsControlElement": _uia_safe_attr(control, "IsControlElement", ""),
            "IsContentElement": _uia_safe_attr(control, "IsContentElement", ""),
        }
        if str(attrs["IsControlElement"]).casefold() == "true":
            stats["control_nodes"] += 1
        if str(attrs["IsContentElement"]).casefold() == "true":
            stats["content_nodes"] += 1

        values = []
        supported = []
        for method_name in pattern_getters:
            try:
                getter = getattr(control, method_name, None)
                if callable(getter):
                    pattern = getter()
                    if pattern:
                        supported.append(method_name.replace("Get", "").replace("Pattern", ""))
                        val = _extract_pattern_text(pattern)
                        if val and val not in values:
                            values.append(val)
            except Exception:
                pass

        fields = []
        clean_name = name.replace("\x00", "").strip()
        if clean_name:
            stats["content_chars"] += len(clean_name)
        for val in values:
            trimmed = str(val).replace("\x00", "").strip()
            stats["pattern_chars"] += len(trimmed)
            stats["content_chars"] += len(trimmed)
        for item in [clean_name] + values:
            cleaned = str(item).replace("\x00", "").strip()
            if cleaned and cleaned not in fields:
                fields.append(cleaned)

        meta = [f"{k}={v!r}" for k, v in attrs.items() if v not in ("", None)]
        if supported:
            meta.append("Patterns=" + ",".join(supported))
        if fields or meta:
            combined = " | ".join(fields + meta)
            key = (path, ctype, combined)
            if key not in seen:
                seen.add(key)
                lines.append(f"[{path}] [{ctype}] {combined}")
                if fields:
                    stats["with_text"] += 1

        if depth < max_depth:
            try:
                children = control.GetChildren()
            except Exception:
                children = []
                stats["errors"] += 1
            for idx in range(len(children) - 1, -1, -1):
                stack.append((children[idx], depth + 1, f"{path}.{idx}"))

    return "\n".join(lines), stats


# ---------------------------------------------------------------------------
# Opt-in clipboard fallback
# ---------------------------------------------------------------------------

def _open_clipboard():
    for _ in range(20):
        if user32.OpenClipboard(None):
            return
        time.sleep(0.05)
    raise RuntimeError("Could not open clipboard (busy).")


def _read_clipboard_text():
    _open_clipboard()
    try:
        if not user32.IsClipboardFormatAvailable(CF_UNICODETEXT):
            return None
        handle = user32.GetClipboardData(CF_UNICODETEXT)
        if not handle:
            return None
        ptr = kernel32.GlobalLock(handle)
        if not ptr:
            return None
        try:
            return ctypes.wstring_at(ptr)
        finally:
            kernel32.GlobalUnlock(handle)
    finally:
        user32.CloseClipboard()


def _write_clipboard_text(value):
    encoded = (value + "\x00").encode("utf-16-le")
    handle = kernel32.GlobalAlloc(GMEM_MOVEABLE, len(encoded))
    if not handle:
        raise RuntimeError(winerror("GlobalAlloc failed"))
    ptr = kernel32.GlobalLock(handle)
    if not ptr:
        kernel32.GlobalFree(handle)
        raise RuntimeError(winerror("GlobalLock failed"))
    try:
        ctypes.memmove(ptr, encoded, len(encoded))
    finally:
        kernel32.GlobalUnlock(handle)

    _open_clipboard()
    try:
        if not user32.EmptyClipboard():
            raise RuntimeError("EmptyClipboard failed")
        if not user32.SetClipboardData(CF_UNICODETEXT, handle):
            raise RuntimeError("SetClipboardData failed")
        handle = None
    finally:
        user32.CloseClipboard()
        if handle:
            kernel32.GlobalFree(handle)


def _send_ctrl_key(vk):
    user32.keybd_event(VK_CONTROL, 0, 0, 0)
    user32.keybd_event(vk, 0, 0, 0)
    user32.keybd_event(vk, 0, KEYEVENTF_KEYUP, 0)
    user32.keybd_event(VK_CONTROL, 0, KEYEVENTF_KEYUP, 0)


def fetch_via_clipboard(hwnd):
    original = _read_clipboard_text()
    try:
        root_hwnd = user32.GetAncestor(hwnd, GA_ROOT) or hwnd
        user32.SetForegroundWindow(root_hwnd)
        time.sleep(0.15)
        _send_ctrl_key(VK_A)
        time.sleep(0.05)
        seq_before = user32.GetClipboardSequenceNumber()
        _send_ctrl_key(VK_C)
        time.sleep(0.20)
        seq_after = user32.GetClipboardSequenceNumber()
        if seq_after == seq_before:
            raise RuntimeError("Clipboard sequence unchanged; Ctrl+C published no new data.")
        copied = _read_clipboard_text()
        if copied is None:
            raise RuntimeError("Clipboard updated without CF_UNICODETEXT.")
        return copied, "clipboard fallback (Ctrl+A/Ctrl+C)"
    finally:
        if original is not None:
            try:
                _write_clipboard_text(original)
            except Exception:
                pass


# ---------------------------------------------------------------------------
# Main runner
# ---------------------------------------------------------------------------

def run_maximum_target(target_exe, output_path, clip_fallback=False):
    windows = enumerate_target_top_windows(target_exe)
    if not windows:
        print(f"No visible top-level windows found for target: {target_exe}")
        print_visible_window_inventory(target_exe)
        return 2

    if not any(_window_is_onscreen(w.get("rect")) for w in windows):
        print("\n[DIAG] Matched target windows appear minimized/off-screen.")
        print_visible_window_inventory(target_exe)

    target_pids = {w["pid"] for w in windows}
    controls, _skipped = enumerate_supported_controls()
    controls = [c for c in controls if c["pid"] in target_pids]

    sections = []
    successes = 0
    failures = 0

    for idx, info in enumerate(controls, 1):
        print(f"\n[NATIVE {idx}/{len(controls)}] HWND 0x{int(info['hwnd']):X} {info['class_name']}")
        try:
            val, method = fetch_text(info["hwnd"], info)
            sections.append(
                f"===== NATIVE {idx} =====\nHWND: 0x{int(info['hwnd']):X}\nMETHOD: {method}\n\n{val}"
            )
            successes += 1
            print(f"[PASS] {method}; {len(val)} chars")
        except Exception as exc:
            failures += 1
            print(f"[FAIL] {type(exc).__name__}: {exc}")

    uia_available = True
    uia_useful = False
    for idx, info in enumerate(windows, 1):
        hwnd = info["hwnd"]
        print(f"\n[UIA {idx}/{len(windows)}] HWND 0x{int(hwnd):X} {info['title']!r}")
        try:
            val, stats = fetch_uia_tree(hwnd)
            sections.append(
                f"===== UIA WINDOW {idx} =====\nHWND: 0x{int(hwnd):X}\nTITLE: {info['title']}\n"
                f"NODES: {stats['nodes']} | TEXT_NODES: {stats['with_text']} | "
                f"CONTENT_CHARS: {stats['content_chars']} | PATTERN_CHARS: {stats['pattern_chars']}\n\n{val}"
            )
            if stats["content_chars"] > 100 and (stats["with_text"] > 2 or stats["pattern_chars"] > 0):
                uia_useful = True
            if val:
                successes += 1
            print(f"[PASS] nodes={stats['nodes']}, text_nodes={stats['with_text']}, chars={len(val)}")
        except Exception as exc:
            if "UI Automation backend unavailable" in str(exc):
                uia_available = False
            failures += 1
            print(f"[UIA FAIL] {type(exc).__name__}: {exc}")

    msaa_useful = False
    msaa_candidates = [
        w for w in windows
        if _window_is_onscreen(w.get("rect"))
        and "dummy" not in (w.get("title") or "").casefold()
    ]
    for idx, info in enumerate(msaa_candidates, 1):
        print(f"\n[MSAA {idx}/{len(msaa_candidates)}] HWND 0x{int(info['hwnd']):X} {info['title']!r}")
        try:
            val, stats = fetch_msaa_tree(info["hwnd"])
            sections.append(
                f"===== MSAA WINDOW {idx} =====\nHWND: 0x{int(info['hwnd']):X}\nTITLE: {info['title']}\n"
                f"NODES: {stats['nodes']} | TEXT_NODES: {stats['text_nodes']} | TEXT_CHARS: {stats['text_chars']}\n\n{val}"
            )
            if stats["text_chars"] > 100 and stats["text_nodes"] > 2:
                msaa_useful = True
            if val:
                successes += 1
            print(f"[PASS] nodes={stats['nodes']}, text_nodes={stats['text_nodes']}, chars={stats['text_chars']}")
        except Exception as exc:
            failures += 1
            print(f"[MSAA FAIL] {type(exc).__name__}: {exc}")

    if clip_fallback and not uia_useful and not msaa_useful:
        candidates = [
            w for w in windows
            if _window_is_onscreen(w.get("rect"))
            and "dummy" not in (w.get("title") or "").casefold()
        ]
        candidates.sort(key=lambda x: not bool((x.get("title") or "").strip()))
        print("\n[CLIP] UIA/MSAA sparse; trying opt-in clipboard fallback.")
        for idx, info in enumerate(candidates, 1):
            print(f"[CLIP {idx}/{len(candidates)}] HWND 0x{int(info['hwnd']):X} {info['title']!r}")
            try:
                val, method = fetch_via_clipboard(info["hwnd"])
                if val and val.strip():
                    sections.append(
                        f"===== CLIPBOARD {idx} =====\nHWND: 0x{int(info['hwnd']):X}\nMETHOD: {method}\n\n{val}"
                    )
                    successes += 1
                    print(f"[PASS] {method}; {len(val)} chars")
                    break
                print("[EMPTY] No text copied.")
            except Exception as exc:
                failures += 1
                print(f"[CLIP FAIL] {type(exc).__name__}: {exc}")

    if sections:
        with open(output_path, "w", encoding="utf-8", newline="") as f:
            f.write("\n\n".join(sections))
        print(f"\nSaved output to: {os.path.abspath(output_path)}")

    print(f"\nSummary: windows={len(windows)}, native={len(controls)}, ok={successes}, fail={failures}")
    if not uia_available:
        print("Tip: install `uiautomation` (`py -m pip install uiautomation`) for full UIA tree inspection.")
    return 0 if sections else 1


def main():
    argv = list(sys.argv[1:])
    clip_fallback = any(tok.casefold() == "clip" for tok in argv)
    argv = [tok for tok in argv if tok.casefold() != "clip"]

    parser = argparse.ArgumentParser(description="Process-first Windows text & accessibility probe.")
    parser.add_argument("target_exe", nargs="?", help="Target executable name (e.g. BaiduNetdisk.exe)")
    parser.add_argument("--hwnd", type=lambda s: int(s, 0), help="Explicit HWND (hex or decimal)")
    parser.add_argument("--all", action="store_true", help="Scan all supported native controls")
    parser.add_argument("--out", default="fetched_text.txt", help="Output UTF-8 file path")
    args = parser.parse_args(argv)

    if not args.target_exe and not args.all and args.hwnd is None:
        parser.error("Provide a target executable, --hwnd, or --all.")

    print(f"Python {platform.python_version()} ({ctypes.sizeof(ctypes.c_void_p) * 8}-bit) | PID {MY_PID} | clip={clip_fallback}")

    if args.hwnd is not None:
        if not user32.IsWindow(args.hwnd):
            print(f"Invalid HWND: 0x{args.hwnd:X}")
            raise SystemExit(2)
        val, method = fetch_text(args.hwnd)
        with open(args.out, "w", encoding="utf-8", newline="") as f:
            f.write(val)
        print(f"Fetched via {method} ({len(val)} chars) -> {os.path.abspath(args.out)}")
        return

    if args.all:
        controls, _ = enumerate_supported_controls()
        out_chunks = []
        for c in controls:
            try:
                val, method = fetch_text(c["hwnd"], c)
                out_chunks.append(f"[{c['process_name']} 0x{int(c['hwnd']):X} | {method}]\n{val}")
            except Exception as exc:
                out_chunks.append(f"[{c['process_name']} 0x{int(c['hwnd']):X} | ERR: {exc}]")
        with open(args.out, "w", encoding="utf-8", newline="") as f:
            f.write("\n\n".join(out_chunks))
        print(f"Scanned {len(controls)} controls -> {os.path.abspath(args.out)}")
        return

    raise SystemExit(run_maximum_target(args.target_exe, args.out, clip_fallback))


if __name__ == "__main__":
    main()