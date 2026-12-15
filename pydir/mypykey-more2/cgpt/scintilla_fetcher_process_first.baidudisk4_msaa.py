# test.py
# Windows content retrieval test:
#   python scintilla_fetcher_process_first.py some.exe
#       Maximum-effort retrieval: native controls + UIA + MSAA/IAccessible.
#   python scintilla_fetcher_process_first.py some.exe clip
#       Same, but permit clipboard fallback after direct retrieval fails.
#   --hwnd:  fetch an explicitly selected control.
#   --all:   retain legacy scan of supported Scintilla/Edit/RichEdit controls.
#
# Clipboard access is strictly opt-in: the exact positional token "clip"
# enables it. Without that token, clipboard APIs are never called.
#
# Scintilla retrieval uses SCI_GETTEXT with a buffer allocated in the target
# process. Discovery follows echtok3's process-first approach: identify the
# HWND owner PID and executable before selecting/opening the target process.
# cmd.exe, conhost.exe and other console hosts are excluded.
#
# Requirements: Windows 10/11, Python. No third-party packages required.
# Recommendation: use Python with the same bitness (32/64-bit) as the
# target application, especially for custom cross-process message protocols.

import argparse
import ctypes
import os
import platform
import sys
from ctypes import wintypes


if os.name != "nt":
    raise SystemExit("This test is Windows-only.")


# ---------------------------------------------------------------------------
# Win32 constants and declarations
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
WM_COPY = 0x0301

CF_UNICODETEXT = 13
OBJID_CLIENT = -4
CHILDID_SELF = 0
VT_I4 = 3
VT_DISPATCH = 9
GMEM_MOVEABLE = 0x0002
GA_ROOT = 2
KEYEVENTF_KEYUP = 0x0002
VK_CONTROL = 0x11
VK_A = 0x41
VK_C = 0x43

EM_GETTEXTEX = 0x045E

# Scintilla messages
SCI_GETLENGTH = 2006
SCI_GETCODEPAGE = 2137
SCI_GETTEXT = 2182

# RichEdit GETTEXTEX flags
GT_DEFAULT = 0
GT_USECRLF = 1

MAX_TEXT_BYTES = 64 * 1024 * 1024
SEND_TIMEOUT_MS = 2500

# Match echtok3's process-first filtering philosophy.  The current test
# process is excluded by PID (not by the generic name python.exe), so a
# separate Python-based editor is not accidentally rejected.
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

kernel32.OpenProcess.argtypes = [wintypes.DWORD, wintypes.BOOL, wintypes.DWORD]
kernel32.OpenProcess.restype = wintypes.HANDLE

kernel32.CloseHandle.argtypes = [wintypes.HANDLE]
kernel32.CloseHandle.restype = wintypes.BOOL

kernel32.VirtualAllocEx.argtypes = [
    wintypes.HANDLE, ctypes.c_void_p, ctypes.c_size_t,
    wintypes.DWORD, wintypes.DWORD
]
kernel32.VirtualAllocEx.restype = ctypes.c_void_p

kernel32.VirtualFreeEx.argtypes = [
    wintypes.HANDLE, ctypes.c_void_p, ctypes.c_size_t, wintypes.DWORD
]
kernel32.VirtualFreeEx.restype = wintypes.BOOL

kernel32.ReadProcessMemory.argtypes = [
    wintypes.HANDLE, ctypes.c_void_p, ctypes.c_void_p,
    ctypes.c_size_t, ctypes.POINTER(ctypes.c_size_t)
]
kernel32.ReadProcessMemory.restype = wintypes.BOOL

kernel32.WriteProcessMemory.argtypes = [
    wintypes.HANDLE, ctypes.c_void_p, ctypes.c_void_p,
    ctypes.c_size_t, ctypes.POINTER(ctypes.c_size_t)
]
kernel32.WriteProcessMemory.restype = wintypes.BOOL

kernel32.GetCurrentProcess.restype = wintypes.HANDLE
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
    wintypes.HANDLE, wintypes.DWORD, wintypes.LPWSTR,
    ctypes.POINTER(wintypes.DWORD)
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

user32.GetWindowThreadProcessId.argtypes = [
    wintypes.HWND, ctypes.POINTER(wintypes.DWORD)
]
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
user32.GetWindow.argtypes = [wintypes.HWND, wintypes.UINT]
user32.GetWindow.restype = wintypes.HWND
user32.GetWindowLongW.argtypes = [wintypes.HWND, ctypes.c_int]
user32.GetWindowLongW.restype = ctypes.c_long



# MSAA / IAccessible support. This is implemented with the system oleacc.dll
# and COM vtables so the script does not require pywin32 or comtypes.
oleacc = ctypes.WinDLL("oleacc", use_last_error=True)
oleaut32 = ctypes.WinDLL("oleaut32", use_last_error=True)
ole32 = ctypes.WinDLL("ole32", use_last_error=True)

IID_IAccessible = GUID = type(
    "GUID", (ctypes.Structure,),
    {"_fields_": [
        ("Data1", wintypes.DWORD), ("Data2", wintypes.WORD),
        ("Data3", wintypes.WORD), ("Data4", ctypes.c_ubyte * 8)
    ]}
)
IID_IAccessible_value = GUID(
    0x618736E0, 0x3C3D, 0x11CF,
    (ctypes.c_ubyte * 8)(0x81, 0x0C, 0x00, 0xAA, 0x00, 0x38, 0x9B, 0x71)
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

oleacc.AccessibleObjectFromWindow.argtypes = [
    wintypes.HWND, wintypes.DWORD, ctypes.POINTER(GUID),
    ctypes.POINTER(ctypes.c_void_p)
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

COINIT_APARTMENTTHREADED = 0x2
RPC_E_CHANGED_MODE = 0x80010106

_MSAA_ROLE_NAMES = {
    0x01: "TITLEBAR", 0x02: "MENUBAR", 0x03: "SCROLLBAR",
    0x04: "GRIP", 0x05: "SOUND", 0x06: "CURSOR", 0x07: "CARET",
    0x08: "ALERT", 0x09: "WINDOW", 0x0A: "CLIENT",
    0x0B: "MENUPOPUP", 0x0C: "MENUITEM", 0x0D: "TOOLTIP",
    0x0E: "APPLICATION", 0x0F: "DOCUMENT", 0x10: "PANE",
    0x11: "CHART", 0x12: "DIALOG", 0x13: "BORDER",
    0x14: "GROUPING", 0x15: "SEPARATOR", 0x16: "TOOLBAR",
    0x17: "STATUSBAR", 0x18: "TABLE", 0x19: "COLUMNHEADER",
    0x1A: "ROWHEADER", 0x1B: "COLUMN", 0x1C: "ROW",
    0x1D: "CELL", 0x1E: "LINK", 0x1F: "HELPBALLOON",
    0x20: "CHARACTER", 0x21: "LIST", 0x22: "LISTITEM",
    0x23: "OUTLINE", 0x24: "OUTLINEITEM", 0x25: "PAGETAB",
    0x26: "PROPERTY PAGE", 0x27: "INDICATOR", 0x28: "GRAPHIC",
    0x29: "STATICTEXT", 0x2A: "TEXT", 0x2B: "PUSHBUTTON",
    0x2C: "CHECKBUTTON", 0x2D: "RADIOBUTTON", 0x2E: "COMBOBOX",
    0x2F: "DROPLIST", 0x30: "PROGRESSBAR", 0x31: "DIAL",
    0x32: "HOTKEYFIELD", 0x33: "SLIDER", 0x34: "SPINBUTTON",
    0x35: "DIAGRAM", 0x36: "ANIMATION", 0x37: "EQUATION",
    0x38: "BUTTONDROPDOWN", 0x39: "BUTTONMENU",
    0x3A: "BUTTONDROPDOWNGRID", 0x3B: "WHITESPACE",
    0x3C: "PAGETABLIST", 0x3D: "CLOCK", 0x3E: "SPLITBUTTON",
    0x3F: "IPADDRESS", 0x40: "OUTLINEBUTTON",
}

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
    child = VARIANT()
    child.vt = VT_I4
    child.lVal = int(child_id)
    result = ctypes.c_void_p()
    fn = _com_vtable_method(
        accessible, slot, ctypes.c_long,
        [ctypes.POINTER(VARIANT), ctypes.POINTER(ctypes.c_void_p)]
    )
    hr = fn(accessible, ctypes.byref(child), ctypes.byref(result))
    if hr < 0:
        return ""
    return _msaa_bstr_text(result.value)

def _msaa_get_role(accessible, child_id):
    child = VARIANT()
    child.vt = VT_I4
    child.lVal = int(child_id)
    result = VARIANT()
    fn = _com_vtable_method(
        accessible, 13, ctypes.c_long,
        [ctypes.POINTER(VARIANT), ctypes.POINTER(VARIANT)]
    )
    hr = fn(accessible, ctypes.byref(child), ctypes.byref(result))
    if hr < 0:
        return ""
    try:
        if result.vt == VT_I4:
            return _MSAA_ROLE_NAMES.get(result.lVal, "ROLE_%d" % result.lVal)
        if result.vt == 8 and result.bstrVal:
            # VariantClear below owns and frees this BSTR.
            return ctypes.wstring_at(result.bstrVal)
        return "VT_%d" % result.vt
    finally:
        oleaut32.VariantClear(ctypes.byref(result))

def _msaa_release(ptr):
    if ptr:
        fn = _com_vtable_method(ptr, 2, ctypes.c_ulong, [])
        fn(ptr)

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
    hr = get_count(accessible, ctypes.byref(child_count))
    if hr < 0:
        stats["errors"] += 1
        child_count.value = 0
    count = max(0, min(int(child_count.value), 1000))

    for child_id in range(1, count + 1):
        name = _msaa_get_string(accessible, 10, child_id)
        value = _msaa_get_string(accessible, 11, child_id)
        description = _msaa_get_string(accessible, 12, child_id)
        role = _msaa_get_role(accessible, child_id)
        bits = []
        if name:
            bits.append("name=" + repr(name[:1000]))
        if value:
            bits.append("value=" + repr(value[:1000]))
        if description:
            bits.append("description=" + repr(description[:500]))
        if role:
            bits.append("role=" + role)
        if bits:
            lines.append("  " * depth + f"[{path}.{child_id}] " + " | ".join(bits))
            stats["text_chars"] += len(name) + len(value) + len(description)
            if name or value or description:
                stats["text_nodes"] += 1

        # Some providers expose nested IAccessible objects for child IDs.
        child_variant = VARIANT()
        child_variant.vt = VT_I4
        child_variant.lVal = child_id
        child_ptr = ctypes.c_void_p()
        get_child = _com_vtable_method(
            accessible, 9, ctypes.c_long,
            [VARIANT, ctypes.POINTER(ctypes.c_void_p)]
        )
        try:
            child_hr = get_child(accessible, child_variant, ctypes.byref(child_ptr))
        except Exception:
            child_hr = -1
        if child_hr >= 0 and child_ptr.value:
            try:
                _msaa_collect_object(
                    child_ptr.value, lines, stats, depth + 1,
                    f"{path}.{child_id}", seen
                )
            finally:
                _msaa_release(child_ptr.value)

def fetch_msaa_tree(hwnd):
    """Read an HWND's MSAA client object and enumerate IAccessible children."""
    initialized = False
    hr_init = ole32.CoInitializeEx(None, COINIT_APARTMENTTHREADED)
    if hr_init in (0, 1):
        initialized = True
    elif hr_init != RPC_E_CHANGED_MODE and hr_init < 0:
        raise RuntimeError("CoInitializeEx failed: 0x%08X" % (hr_init & 0xFFFFFFFF))

    accessible = ctypes.c_void_p()
    try:
        hr = oleacc.AccessibleObjectFromWindow(
            hwnd, OBJID_CLIENT, ctypes.byref(IID_IAccessible_value),
            ctypes.byref(accessible)
        )
        if hr < 0 or not accessible.value:
            raise RuntimeError("AccessibleObjectFromWindow failed: 0x%08X" %
                               (hr & 0xFFFFFFFF))
        lines = []
        stats = {"nodes": 0, "text_nodes": 0, "text_chars": 0, "errors": 0}
        # Include the root object's own accessible name/role (CHILDID_SELF).
        root_name = _msaa_get_string(accessible.value, 10, CHILDID_SELF)
        root_value = _msaa_get_string(accessible.value, 11, CHILDID_SELF)
        root_role = _msaa_get_role(accessible.value, CHILDID_SELF)
        lines.append(
            "[ROOT] role=%s name=%r value=%r" %
            (root_role, root_name[:1000], root_value[:1000])
        )
        stats["text_chars"] += len(root_name) + len(root_value)
        _msaa_collect_object(accessible.value, lines, stats)
        return "\n".join(lines), stats
    finally:
        if accessible.value:
            _msaa_release(accessible.value)
        if initialized:
            ole32.CoUninitialize()


class GETTEXTEX(ctypes.Structure):
    _fields_ = [
        ("cb", wintypes.DWORD),          # output buffer size in BYTES
        ("flags", wintypes.DWORD),
        ("codepage", wintypes.UINT),     # 1200 = UTF-16LE
        ("lpDefaultChar", ctypes.c_void_p),
        ("lpUsedDefChar", ctypes.c_void_p),
    ]


# ---------------------------------------------------------------------------
# Helpers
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
    """Return (image_path, basename), using psutil then Win32 fallback."""
    if not pid:
        return "", ""

    # Same two-stage strategy used by echtok3: psutil first, then the
    # Windows QueryFullProcessImageNameW API if psutil is unavailable/fails.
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
    """Compatibility helper: return the full executable path if available."""
    return get_process_info(pid)[0]


def is_excluded_process(pid, class_name=""):
    """Exclude this test process, known console processes, and console HWNDs."""
    if pid and pid == MY_PID:
        return True, "this test.py process (self PID)"

    cls = (class_name or "").casefold()
    if cls in CONSOLE_CLASSES:
        return True, f"console window class: {class_name}"

    _image, basename = get_process_info(pid)
    if basename in CONSOLE_PROCESSES:
        return True, f"excluded process: {basename}"

    # If process identity cannot be established, don't silently classify it
    # as cmd/conhost. Keep the failure visible to the caller instead.
    if not basename:
        return False, ""
    return False, ""

def enumerate_supported_controls():
    """Enumerate visible supported controls, filtering owner process first.

    For each top-level window, identify its owning process before walking its
    children. Child controls are checked again because HWND ownership can
    differ in unusual hosted-window arrangements.
    """
    found = {}
    skipped = set()
    process_cache = {}

    def process_info(pid):
        if pid not in process_cache:
            process_cache[pid] = get_process_info(pid)
        return process_cache[pid]

    def inspect(hwnd, expected_pid=None):
        if not hwnd or not user32.IsWindowVisible(hwnd):
            return
        pid = get_pid(hwnd)
        if not pid:
            return

        image, basename = process_info(pid)
        class_name = get_class_name(hwnd)
        excluded, reason = is_excluded_process_cached(
            pid, class_name, image, basename
        )
        if excluded:
            skipped.add((pid, basename or reason))
            return
        if not image:
            skipped.add((pid, "process path/name unavailable; not scanned"))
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

    def is_excluded_process_cached(pid, class_name, image, basename):
        if pid == MY_PID:
            return True, "self PID"
        if (class_name or "").casefold() in CONSOLE_CLASSES:
            return True, "console window class"
        if basename in CONSOLE_PROCESSES:
            return True, f"excluded process: {basename}"
        return False, ""

    @WNDENUMPROC
    def child_callback(hwnd, _lparam):
        inspect(hwnd)
        return True

    @WNDENUMPROC
    def top_callback(hwnd, _lparam):
        if not hwnd or not user32.IsWindowVisible(hwnd):
            return True
        pid = get_pid(hwnd)
        if not pid:
            return True
        image, basename = process_info(pid)
        cls = get_class_name(hwnd)
        excluded, reason = is_excluded_process_cached(pid, cls, image, basename)
        if excluded:
            skipped.add((pid, basename or reason))
            return True
        if not image:
            skipped.add((pid, "process path/name unavailable; not scanned"))
            return True

        # Inspect the top-level HWND itself, then its descendants.
        inspect(hwnd)
        user32.EnumChildWindows(hwnd, child_callback, 0)
        return True

    user32.EnumWindows(top_callback, 0)
    return list(found.values()), sorted(skipped)

def send_message(hwnd, msg, wparam=0, lparam=0):
    """Send a message with a timeout; return its LRESULT."""
    result = ctypes.c_size_t()
    ok = user32.SendMessageTimeoutW(
        hwnd, msg, wparam, lparam,
        SMTO_ABORTIFHUNG | SMTO_BLOCK,
        SEND_TIMEOUT_MS,
        ctypes.byref(result),
    )
    if not ok:
        raise RuntimeError(
            f"SendMessageTimeout failed for message 0x{msg:04X}; "
            "the control may not support it or may be busy."
        )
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
    """Small RAII-style wrapper for memory allocated in the target process."""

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
    # SCI_GETTEXT returns bytes in the document's Scintilla code page.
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


# ---------------------------------------------------------------------------
# Explicit opt-in clipboard fallback
# ---------------------------------------------------------------------------

def _open_clipboard():
    # Clipboard can be temporarily owned by another process. Retry briefly.
    import time
    for _ in range(20):
        if user32.OpenClipboard(None):
            return
        time.sleep(0.05)
    raise RuntimeError("Could not open clipboard (it may be busy).")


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
        raise RuntimeError(winerror("GlobalAlloc for clipboard failed"))
    ptr = kernel32.GlobalLock(handle)
    if not ptr:
        kernel32.GlobalFree(handle)
        raise RuntimeError(winerror("GlobalLock for clipboard failed"))
    try:
        ctypes.memmove(ptr, encoded, len(encoded))
    finally:
        kernel32.GlobalUnlock(handle)

    _open_clipboard()
    try:
        if not user32.EmptyClipboard():
            raise RuntimeError("EmptyClipboard failed")
        if not user32.SetClipboardData(CF_UNICODETEXT, handle):
            raise RuntimeError("SetClipboardData(CF_UNICODETEXT) failed")
        # Ownership transfers to the system after successful SetClipboardData.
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
    """Copy the target control's selected-all text; preserve clipboard text.

    Windows clipboard formats other than CF_UNICODETEXT are not preserved.
    The target editor's selection/focus may change because this is a last resort.
    """
    original = _read_clipboard_text()
    try:
        root_hwnd = user32.GetAncestor(hwnd, GA_ROOT) or hwnd
        if not user32.SetForegroundWindow(root_hwnd):
            raise RuntimeError("Windows refused to activate the target window")
        import time
        time.sleep(0.15)
        _send_ctrl_key(VK_A)
        time.sleep(0.05)
        sequence_before_copy = user32.GetClipboardSequenceNumber()
        _send_ctrl_key(VK_C)
        time.sleep(0.20)
        sequence_after_copy = user32.GetClipboardSequenceNumber()
        if sequence_after_copy == sequence_before_copy:
            raise RuntimeError(
                "Clipboard sequence did not change; Ctrl+C did not publish "
                "a new clipboard payload (stale clipboard text rejected)"
            )
        copied = _read_clipboard_text()
        if copied is None:
            raise RuntimeError("Target updated the clipboard but did not provide CF_UNICODETEXT")
        return copied, "clipboard fallback (Ctrl+A/Ctrl+C)"
    finally:
        # Restore prior text where possible. A non-text original clipboard
        # cannot be faithfully reconstructed by this minimal implementation.
        if original is not None:
            _write_clipboard_text(original)


# ---------------------------------------------------------------------------
# Retrieval methods
# ---------------------------------------------------------------------------

def fetch_scintilla(hwnd, process):
    length = send_message(hwnd, SCI_GETLENGTH)
    codepage = send_message(hwnd, SCI_GETCODEPAGE)

    if length > MAX_TEXT_BYTES - 1:
        raise RuntimeError(f"Scintilla document too large: {length} bytes")

    remote = RemoteMemory(process, length + 1)
    try:
        # SCI_GETTEXT: wParam = output buffer capacity in bytes,
        #              lParam = pointer to output buffer in target process.
        send_message(hwnd, SCI_GETTEXT, length + 1, remote.address)
        raw = remote.read(length + 1)
    finally:
        remote.close()

    raw = raw.split(b"\x00", 1)[0]
    text, encoding = decode_scintilla(raw, codepage)
    return text, f"SCI_GETTEXT (code page {codepage}; decoded as {encoding})"


def fetch_win32_edit(hwnd, process):
    length = send_message(hwnd, WM_GETTEXTLENGTH)
    # WM_GETTEXT uses UTF-16 characters with SendMessageW.
    capacity_chars = min(max(length + 1, 2), MAX_TEXT_BYTES // 2)
    remote = RemoteMemory(process, capacity_chars * 2)
    try:
        copied = send_message(hwnd, WM_GETTEXT, capacity_chars, remote.address)
        raw = remote.read(capacity_chars * 2)
    finally:
        remote.close()

    # copied is the number of UTF-16 code units, excluding the terminator.
    raw = raw[:copied * 2]
    return raw.decode("utf-16-le", errors="replace"), "WM_GETTEXT"


def fetch_richedit(hwnd, process):
    length = send_message(hwnd, WM_GETTEXTLENGTH)
    # A UTF-16 code unit takes two bytes; include the terminating NUL.
    capacity_bytes = min(max((length + 1) * 2, 4), MAX_TEXT_BYTES)
    text_mem = RemoteMemory(process, capacity_bytes)
    struct_mem = RemoteMemory(process, ctypes.sizeof(GETTEXTEX))

    try:
        gt = GETTEXTEX()
        gt.cb = capacity_bytes
        gt.flags = GT_USECRLF
        gt.codepage = 1200  # UTF-16LE
        gt.lpDefaultChar = None
        gt.lpUsedDefChar = None

        local_struct = ctypes.create_string_buffer(ctypes.string_at(
            ctypes.byref(gt), ctypes.sizeof(gt)
        ))
        written = ctypes.c_size_t()
        ok = kernel32.WriteProcessMemory(
            process, struct_mem.address, local_struct, ctypes.sizeof(gt),
            ctypes.byref(written)
        )
        if not ok or written.value != ctypes.sizeof(gt):
            raise RuntimeError(winerror("Writing GETTEXTEX structure failed"))

        # EM_GETTEXTEX: wParam = pointer to GETTEXTEX in target process;
        #               lParam = output buffer pointer in target process.
        copied = send_message(
            hwnd, EM_GETTEXTEX, struct_mem.address, text_mem.address
        )
        raw = text_mem.read(capacity_bytes)
    finally:
        struct_mem.close()
        text_mem.close()

    # EM_GETTEXTEX returns the number of characters copied, excluding NUL.
    raw = raw[:copied * 2]
    return raw.decode("utf-16-le", errors="replace"), "EM_GETTEXTEX (UTF-16)"


def classify_control(class_name):
    c = class_name.lower()

    # Scintilla and Scintilla-derived controls use the same SCI_* protocol.
    if c == "scintilla" or c.startswith("scintilla"):
        return "scintilla"

    # Common standard RichEdit window classes.
    if "richedit" in c or c.startswith("riched"):
        return "richedit"

    if c == "edit":
        return "edit"

    return "unknown"


def fetch_text(hwnd, info=None):
    class_name = info["class_name"] if info else get_class_name(hwnd)
    pid = info["pid"] if info else get_pid(hwnd)
    kind = classify_control(class_name)

    excluded, reason = is_excluded_process(pid, class_name)
    if excluded:
        raise RuntimeError(f"Excluded target: {reason}")

    image = info["image"] if info else get_process_image(pid)
    print(f"HWND       : 0x{int(hwnd):X}")
    print(f"PID        : {pid}")
    print(f"Process    : {image}")
    print(f"Class      : {class_name!r}")
    print(f"Window text: {info['title'] if info else get_window_title(hwnd)!r}")
    print(f"Detected   : {kind}")

    if kind == "unknown":
        raise RuntimeError(
            "This control is not recognized as Scintilla, Edit, or RichEdit. "
            "No generic message was guessed. UI Automation or an application "
            "specific adapter may be needed."
        )

    process = open_target_process(pid)
    try:
        if kind == "scintilla":
            return fetch_scintilla(hwnd, process)
        if kind == "richedit":
            return fetch_richedit(hwnd, process)
        return fetch_win32_edit(hwnd, process)
    finally:
        kernel32.CloseHandle(process)


def safe_filename(value):
    value = "".join(ch if ch.isalnum() or ch in " .-_" else "_" for ch in value)
    value = value.strip(" ._")
    return (value[:70] or "editor")


def _target_processes(target_exe):
    """Find matching processes and their descendants (psutil is optional)."""
    wanted = os.path.basename(target_exe).casefold()
    found = {}
    try:
        import psutil
        roots = []
        for proc in psutil.process_iter(["pid", "name", "exe"]):
            try:
                name = (proc.info.get("name") or "").casefold()
                image = (proc.info.get("exe") or "").casefold()
                if name == wanted or wanted in name or wanted in image:
                    roots.append(proc)
                    found[proc.pid] = {
                        "pid": proc.pid, "parent_pid": proc.ppid(),
                        "image": proc.info.get("exe") or "",
                        "process_name": name, "process_role": "target",
                    }
            except (psutil.NoSuchProcess, psutil.AccessDenied):
                continue
        for root in roots:
            try:
                for child in root.children(recursive=True):
                    try:
                        if child.pid not in found:
                            found[child.pid] = {
                                "pid": child.pid, "parent_pid": child.ppid(),
                                "image": child.exe() or "",
                                "process_name": (child.name() or "").casefold(),
                                "process_role": "descendant",
                            }
                    except (psutil.NoSuchProcess, psutil.AccessDenied):
                        pass
            except (psutil.NoSuchProcess, psutil.AccessDenied):
                pass
    except Exception:
        # Keep the no-third-party-dependency path: top-level HWND matching
        # below will still discover windows belonging to the named executable.
        pass
    return found


def _window_rect(hwnd):
    rect = wintypes.RECT()
    if user32.GetWindowRect(hwnd, ctypes.byref(rect)):
        return (rect.left, rect.top, rect.right, rect.bottom)
    return None


def enumerate_target_top_windows(target_exe):
    """Find target and descendant-process windows, not just exact-PID roots."""
    process_map = _target_processes(target_exe)
    matches = []

    def add_window(hwnd, include_hidden=False):
        if not hwnd or (not include_hidden and not user32.IsWindowVisible(hwnd)):
            return
        pid = get_pid(hwnd)
        if not pid:
            return
        image, basename = get_process_info(pid)
        role = "target"
        if pid in process_map:
            proc = process_map[pid]
            image = image or proc.get("image", "")
            basename = basename or proc.get("process_name", "")
            role = proc.get("process_role", "descendant")
        else:
            wanted = os.path.basename(target_exe).casefold()
            if not basename or not (basename == wanted or wanted in basename
                                    or wanted in image.casefold()):
                return
        cls = get_class_name(hwnd)
        excluded, _reason = is_excluded_process(pid, cls)
        if excluded:
            return
        matches.append({
            "hwnd": hwnd, "pid": pid, "image": image,
            "process_name": basename, "class_name": cls,
            "title": get_window_title(hwnd), "kind": classify_control(cls),
            "process_role": role, "parent_hwnd": int(user32.GetParent(hwnd) or 0),
            "rect": _window_rect(hwnd),
        })

    @WNDENUMPROC
    def callback(hwnd, _lparam):
        add_window(hwnd)
        return True

    user32.EnumWindows(callback, 0)
    # De-duplicate HWNDs and retain a stable enumeration order.
    unique = {}
    for item in matches:
        unique[int(item["hwnd"])] = item
    return list(unique.values())


def enumerate_visible_top_windows(limit=80):
    """Diagnostic inventory of visible, non-minimized top-level windows.

    This is deliberately not used to silently broaden the target process.
    It helps identify hosted/helper processes without assuming a toolkit.
    """
    found = []

    @WNDENUMPROC
    def callback(hwnd, _lparam):
        if not user32.IsWindowVisible(hwnd):
            return True
        rect = _window_rect(hwnd)
        if not rect:
            return True
        left, top, right, bottom = rect
        # Minimized windows commonly report the iconic (-32000, -32000) rect.
        if left <= -30000 or top <= -30000 or right <= -30000 or bottom <= -30000:
            return True
        if (right - left) < 8 or (bottom - top) < 8:
            return True
        pid = get_pid(hwnd)
        image, basename = get_process_info(pid)
        title = get_window_title(hwnd)
        cls = get_class_name(hwnd)
        if title or cls:
            found.append({"hwnd": int(hwnd), "pid": pid, "image": image,
                          "process_name": basename, "title": title,
                          "class_name": cls, "rect": rect})
        return len(found) < limit

    user32.EnumWindows(callback, 0)
    return found


def print_visible_window_inventory(target_exe):
    """Print a compact system-wide window inventory for process mismatch diagnosis."""
    print("\nVisible top-level window inventory (diagnostic only; not auto-targeted):")
    items = enumerate_visible_top_windows()
    if not items:
        print("  (none found)")
        return
    wanted = os.path.basename(target_exe).casefold()
    for item in items:
        name = (item.get("process_name") or "").casefold()
        marker = " [TARGET NAME]" if wanted and (name == wanted or wanted in name
                    or wanted in (item.get("image") or "").casefold()) else ""
        print(f"  PID {item['pid']} | HWND 0x{item['hwnd']:X} | "
              f"{item['class_name']} | {item['title']!r} | "
              f"{item['image'] or item['process_name']} | rect={item['rect']}{marker}")


def enumerate_window_descendants(hwnd, max_windows=3000):
    """Return child HWND metadata for diagnostics; does not assume control type."""
    found = []

    @WNDENUMPROC
    def callback(child, _lparam):
        if len(found) >= max_windows:
            return False
        pid = get_pid(child)
        image, basename = get_process_info(pid)
        found.append({
            "hwnd": int(child), "pid": pid, "image": image,
            "process_name": basename, "class_name": get_class_name(child),
            "title": get_window_title(child),
            "visible": bool(user32.IsWindowVisible(child)),
            "parent_hwnd": int(user32.GetParent(child) or 0),
            "rect": _window_rect(child),
        })
        return True

    user32.EnumChildWindows(hwnd, callback, 0)
    return found


def print_candidate_list(controls):
    print("Discovered editor controls:")
    for index, info in enumerate(controls, 1):
        print(
            f"  [{index}] {info['process_name']} | PID {info['pid']} | "
            f"HWND 0x{int(info['hwnd']):X} | {info['class_name']} | "
            f"{info['title']!r}"
        )



# ---------------------------------------------------------------------------
# Broad UI Automation retrieval (optional dependency: uiautomation)
# ---------------------------------------------------------------------------

def _uia_safe_attr(control, name, default=""):
    try:
        value = getattr(control, name, default)
        if callable(value):
            value = value()
        if value is None:
            return default
        return value
    except Exception:
        return default


def _uia_pattern_value(control, method_name):
    """Read common UIA pattern values without depending on one app toolkit."""
    try:
        getter = getattr(control, method_name, None)
        if not callable(getter):
            return ""
        pattern = getter()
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
    except Exception:
        pass
    return ""


def fetch_uia_tree(hwnd, max_depth=18, max_nodes=12000):
    """Collect generic UIA node metadata, text, and supported-pattern clues."""
    try:
        import uiautomation as auto
    except Exception as exc:
        raise RuntimeError(
            "UI Automation backend unavailable; install with: "
            "py -m pip install uiautomation (" + str(exc) + ")"
        )

    root = auto.ControlFromHandle(hwnd)
    if not root:
        raise RuntimeError("UIA could not create a control from this HWND")

    lines = []
    stats = {"nodes": 0, "with_text": 0, "errors": 0,
             "truncated": False, "control_nodes": 0, "content_nodes": 0,
             "content_chars": 0, "pattern_chars": 0}
    seen_text = set()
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
                        value = _uia_pattern_value(control, method_name)
                        if value and value not in values:
                            values.append(value)
            except Exception:
                # Pattern availability differs by provider; unsupported is normal.
                pass

        fields = []
        clean_name = str(name).replace("\x00", "").strip()
        if clean_name:
            stats["content_chars"] += len(clean_name)
        for value in values:
            stats["pattern_chars"] += len(str(value).strip())
            stats["content_chars"] += len(str(value).strip())
        for value in ([clean_name] + values):
            value = str(value).replace("\x00", "").strip()
            if value and value not in fields:
                fields.append(value)
        meta = [f"{key}={value!r}" for key, value in attrs.items() if value not in ("", None)]
        if supported:
            meta.append("Patterns=" + ",".join(supported))
        if fields or meta:
            combined = " | ".join(fields + meta)
            dedupe_key = (path, ctype, combined)
            if dedupe_key not in seen_text:
                seen_text.add(dedupe_key)
                lines.append(f"[{path}] [{ctype}] {combined}")
                if fields:
                    stats["with_text"] += 1

        if depth < max_depth:
            try:
                children = control.GetChildren()
            except Exception:
                children = []
                stats["errors"] += 1
            for index in range(len(children) - 1, -1, -1):
                stack.append((children[index], depth + 1, f"{path}.{index}"))

    return "\n".join(lines), stats


def _window_is_onscreen(rect):
    if not rect:
        return False
    left, top, right, bottom = rect
    return (left > -30000 and top > -30000 and right > -30000 and bottom > -30000
            and (right - left) >= 8 and (bottom - top) >= 8)


def run_maximum_target(target_exe, output_path, clip_fallback=False):
    """Try native controls, process descendants, UIA, and opt-in clipboard."""
    windows = enumerate_target_top_windows(target_exe)
    if not windows:
        print(f"No visible top-level windows found for target: {target_exe}")
        print("Tip: check the executable name/path and whether the app has visible windows.")
        print_visible_window_inventory(target_exe)
        return 2

    # A process can retain visible-but-minimized HWNDs while its actual UI is
    # hosted by a separately launched helper. Show a compact global inventory
    # so that mismatch is observable, without guessing which process to read.
    if not any(_window_is_onscreen(item.get("rect")) for item in windows):
        print("\n[DIAG] All matched windows appear minimized/off-screen.")
        print_visible_window_inventory(target_exe)

    target_pids = {item["pid"] for item in windows}
    controls, skipped = enumerate_supported_controls()
    controls = [item for item in controls if item["pid"] in target_pids]

    print(f"Matching top-level windows (target + descendants): {len(windows)}")
    for item in windows:
        print(f"  PID {item['pid']} [{item.get('process_role', 'target')}] | "
              f"HWND 0x{int(item['hwnd']):X} | {item['class_name']} | "
              f"{item['title']!r} | rect={item.get('rect')}")
    print(f"Recognized native text controls: {len(controls)}")

    sections = []
    successes = 0
    failures = 0
    attempted_hwnds = set()

    for index, info in enumerate(controls, 1):
        hwnd = info["hwnd"]
        attempted_hwnds.add(int(hwnd))
        print(f"\n[NATIVE {index}/{len(controls)}] HWND 0x{int(hwnd):X} "
              f"{info['class_name']} | {info['title']!r}")
        try:
            value, method = fetch_text(hwnd, info)
            sections.append(
                f"===== NATIVE CONTROL {index} =====\n"
                f"HWND: 0x{int(hwnd):X}\nPROCESS: {info['image']}\n"
                f"CLASS: {info['class_name']}\nMETHOD: {method}\n\n{value}"
            )
            successes += 1
            print(f"[PASS] {method}; {len(value)} characters")
        except Exception as exc:
            failures += 1
            print(f"[FAIL] {type(exc).__name__}: {exc}")

    uia_available = True
    uia_useful = False
    for index, info in enumerate(windows, 1):
        hwnd = info["hwnd"]
        print(f"\n[UIA {index}/{len(windows)}] HWND 0x{int(hwnd):X} "
              f"{info['title']!r}")
        try:
            value, stats = fetch_uia_tree(hwnd)
            child_windows = enumerate_window_descendants(hwnd)
            child_lines = [
                f"HWND=0x{x['hwnd']:X} PID={x['pid']} "
                f"CLASS={x['class_name']!r} TITLE={x['title']!r} "
                f"VISIBLE={x['visible']} RECT={x['rect']}"
                for x in child_windows
            ]
            sections.append(
                f"===== UI AUTOMATION WINDOW {index} =====\n"
                f"HWND: 0x{int(hwnd):X}\nPROCESS: {info['image']}\n"
                f"PROCESS ROLE: {info.get('process_role', 'target')}\n"
                f"TITLE: {info['title']}\n"
                f"UIA NODES: {stats['nodes']}\n"
                f"NODES WITH TEXT: {stats['with_text']}\n"
                f"CONTENT CHARS: {stats['content_chars']}\n"
                f"PATTERN CHARS: {stats['pattern_chars']}\n"
                f"CONTROL ELEMENTS: {stats['control_nodes']}\n"
                f"CONTENT ELEMENTS: {stats['content_nodes']}\n"
                f"PROVIDER ERRORS: {stats['errors']}\n"
                f"TRUNCATED: {stats['truncated']}\n"
                f"CHILD HWND COUNT: {len(child_windows)}\n\n"
                f"--- UIA TREE ---\n{value}\n\n"
                f"--- CHILD HWND TREE ---\n" + "\n".join(child_lines)
            )
            if stats["content_chars"] > 100 and (stats["with_text"] > 2 or stats["pattern_chars"] > 0):
                uia_useful = True
            if value:
                successes += 1
            print(f"[PASS] UIA nodes={stats['nodes']}, text nodes="
                  f"{stats['with_text']}, control={stats['control_nodes']}, "
                  f"content={stats['content_nodes']}, child HWNDs={len(child_windows)}, "
                  f"errors={stats['errors']}, chars={len(value)}")

            # A top-level HWND may expose only a placeholder Pane while a
            # nested/hosted HWND has its own accessibility root. Probe child
            # HWNDs independently as well; this is toolkit-neutral.
            for child_index, child in enumerate(child_windows[:100], 1):
                child_hwnd = child["hwnd"]
                try:
                    child_value, child_stats = fetch_uia_tree(child_hwnd)
                    sections.append(
                        f"===== UI AUTOMATION CHILD WINDOW {index}.{child_index} =====\n"
                        f"HWND: 0x{child_hwnd:X}\nPARENT TOP HWND: 0x{int(hwnd):X}\n"
                        f"PROCESS: {child['image']}\nCLASS: {child['class_name']}\n"
                        f"TITLE: {child['title']}\n"
                        f"UIA NODES: {child_stats['nodes']}\n"
                        f"NODES WITH TEXT: {child_stats['with_text']}\n"
                        f"PROVIDER ERRORS: {child_stats['errors']}\n\n{child_value}"
                    )
                    if child_stats["content_chars"] > 100 and (child_stats["with_text"] > 2 or child_stats["pattern_chars"] > 0):
                        uia_useful = True
                    if child_value:
                        successes += 1
                    print(f"  [CHILD UIA {child_index}] 0x{child_hwnd:X}: "
                          f"nodes={child_stats['nodes']}, text={child_stats['with_text']}, "
                          f"chars={len(child_value)}")
                except Exception as child_exc:
                    failures += 1
                    print(f"  [CHILD UIA {child_index}] 0x{child_hwnd:X} failed: "
                          f"{type(child_exc).__name__}: {child_exc}")
        except Exception as exc:
            if "UI Automation backend unavailable" in str(exc):
                uia_available = False
            failures += 1
            print(f"[UIA FAIL] {type(exc).__name__}: {exc}")

    # MSAA is a separate accessibility path from UIA. Custom Win32/DuiLib
    # windows sometimes expose IAccessible even when their UIA provider is sparse.
    msaa_useful = False
    msaa_candidates = [
        item for item in windows
        if _window_is_onscreen(item.get("rect"))
        and (item.get("rect")[2] - item.get("rect")[0]) >= 64
        and (item.get("rect")[3] - item.get("rect")[1]) >= 64
        and "dummy" not in (item.get("title") or "").casefold()
    ]
    print(f"\n[MSAA] Probing {len(msaa_candidates)} substantial, onscreen target window(s) "
          "through IAccessible.")
    for index, info in enumerate(msaa_candidates, 1):
        hwnd = info["hwnd"]
        print(f"\n[MSAA {index}/{len(msaa_candidates)}] HWND 0x{int(hwnd):X} "
              f"{info['title']!r} | {info['class_name']}")
        try:
            value, stats = fetch_msaa_tree(hwnd)
            sections.append(
                f"===== MSAA / IAccessible WINDOW {index} =====\n"
                f"HWND: 0x{int(hwnd):X}\nPROCESS: {info['image']}\n"
                f"TITLE: {info['title']}\n"
                f"MSAA NODES: {stats['nodes']}\n"
                f"MSAA TEXT NODES: {stats['text_nodes']}\n"
                f"MSAA TEXT CHARS: {stats['text_chars']}\n"
                f"MSAA ERRORS: {stats['errors']}\n\n"
                f"--- IACCESSIBLE TREE ---\n{value}"
            )
            if stats["text_chars"] > 100 and stats["text_nodes"] > 2:
                msaa_useful = True
            if value:
                successes += 1
            print(f"[PASS] nodes={stats['nodes']}, text nodes={stats['text_nodes']}, "
                  f"text chars={stats['text_chars']}, errors={stats['errors']}")
        except Exception as exc:
            failures += 1
            print(f"[MSAA FAIL] {type(exc).__name__}: {exc}")

    # Clipboard is deliberately opt-in. For custom-rendered applications,
    # try titled top-level windows first; dummy/unnamed helper windows last.
    # This is a generic Ctrl+A/Ctrl+C attempt, not a guarantee of file-list
    # semantics, and it may change the application's selection/focus.
    if clip_fallback and not uia_useful and not msaa_useful:
        candidates = [
            item for item in windows
            if _window_is_onscreen(item.get("rect"))
            and (item.get("rect")[2] - item.get("rect")[0]) >= 64
            and (item.get("rect")[3] - item.get("rect")[1]) >= 64
            and "dummy" not in (item.get("title") or "").casefold()
        ]
        candidates.sort(
            key=lambda x: (not bool((x.get("title") or "").strip()),
                           "dummy" in (x.get("title") or "").casefold()),
        )
        print("\n[CLIP] UIA/MSAA exposed little/no useful text; trying opted-in, "
              "non-minimized top-level windows.")
        if not candidates:
            print("[CLIP SKIP] All matched target windows are minimized/off-screen; "
                  "refusing Ctrl+A/Ctrl+C on a hidden window.")
        for index, info in enumerate(candidates, 1):
            hwnd = info["hwnd"]
            print(f"[CLIP {index}/{len(candidates)}] HWND 0x{int(hwnd):X} "
                  f"{info['title']!r}")
            try:
                value, method = fetch_via_clipboard(hwnd)
                if value and value.strip():
                    sections.append(
                        f"===== CLIPBOARD WINDOW {index} =====\n"
                        f"HWND: 0x{int(hwnd):X}\nPROCESS: {info['image']}\n"
                        f"TITLE: {info['title']}\nMETHOD: {method}\n\n{value}"
                    )
                    successes += 1
                    print(f"[PASS] {method}; {len(value)} characters")
                    # A successful copy from a titled main window is normally
                    # enough; avoid repeatedly changing focus/selection.
                    if (info.get("title") or "").strip() and "dummy" not in info["title"].casefold():
                        break
                else:
                    print("[EMPTY] Clipboard produced no text.")
            except Exception as exc:
                failures += 1
                print(f"[CLIP FAIL] {type(exc).__name__}: {exc}")

    if sections:
        with open(output_path, "w", encoding="utf-8", newline="") as f:
            f.write("\n\n".join(sections))
        print(f"\nCombined output: {os.path.abspath(output_path)}")
        print(f"Output characters: {sum(len(x) for x in sections)}")

    print("\n=== Maximum retrieval summary ===")
    print(f"Top-level windows : {len(windows)}")
    print(f"Native controls   : {len(controls)}")
    print(f"Successful results: {successes}")
    print(f"Failed attempts   : {failures}")
    if not uia_available:
        print("UIA dependency   : missing; install: py -m pip install uiautomation")
    if not sections:
        print("No text was retrieved. Try running elevated if the target is elevated.")
        return 1
    return 0

def main():
    # "clip" is intentionally an exact positional token, not an argparse
    # option and not a substring match. Strip it before normal parsing.
    argv = list(sys.argv[1:])
    clip_fallback = any(token.casefold() == "clip" for token in argv)
    argv = [token for token in argv if token.casefold() != "clip"]

    parser = argparse.ArgumentParser(
        description=(
            "Discover and fetch text from a named target process. Clipboard "
            "fallback is enabled only by adding the exact token 'clip'."
        )
    )
    parser.add_argument(
        "target_exe", nargs="?",
        help="Target executable name, e.g. some.exe (case-insensitive)."
    )
    parser.add_argument(
        "--hwnd", type=lambda s: int(s, 0),
        help="Explicit target control HWND (decimal or 0x-prefixed hex)."
    )
    parser.add_argument(
        "--process", dest="process_filter",
        help="Optional case-insensitive substring filter for executable name/path."
    )
    parser.add_argument(
        "--all", action="store_true",
        help="Fetch all visible supported Scintilla, Edit, and RichEdit controls."
    )
    parser.add_argument(
        "--out", default="fetched_text.txt",
        help="Output UTF-8 text file for a single target (default: fetched_text.txt)."
    )
    parser.add_argument(
        "--outdir", default="fetched_editors",
        help="Output directory in --all mode (default: fetched_editors)."
    )
    args = parser.parse_args(argv)
    if not args.target_exe and not args.all and args.hwnd is None:
        parser.error("supply a target executable, e.g. some.exe")

    print("=== Windows editor text retrieval test ===")
    print(f"Python      : {platform.python_version()}")
    print(f"Python bits : {ctypes.sizeof(ctypes.c_void_p) * 8}")
    print("Self PID    :", MY_PID)
    print("Target exe  :", args.target_exe or "(all / explicit HWND mode)")
    print("Discovery   : process/window enumeration (foreground window is NOT used)")
    print("Accessibility: UIA + MSAA/IAccessible (system oleacc.dll; no extra package)")
    print("Clipboard   :", "ENABLED (fallback only)" if clip_fallback else "disabled")
    print("Excluded    :", ", ".join(sorted(CONSOLE_PROCESSES)))
    print("Excluded classes:", ", ".join(sorted(CONSOLE_CLASSES)))
    print()

    # Normal process-first mode now attempts multiple retrieval paths rather
    # than stopping at Scintilla. This is intended for custom-rendered apps
    # such as Baidu Netdisk as well as ordinary editors/file managers.
    if args.target_exe and args.hwnd is None and not args.all:
        code = run_maximum_target(args.target_exe, args.out, clip_fallback)
        raise SystemExit(code)

    # --all deliberately retains the broad diagnostic mode.
    if args.all:
        controls, skipped = enumerate_supported_controls()
        if args.process_filter:
            needle = args.process_filter.casefold()
            controls = [
                item for item in controls
                if needle in item["process_name"].casefold()
                or needle in item["image"].casefold()
            ]
        print(f"Supported controls found: {len(controls)}")
        if skipped:
            print("Skipped processes:")
            for pid, reason in skipped:
                print(f"  PID {pid}: {reason}")
        if not controls:
            print("No matching visible Scintilla, Edit, or RichEdit controls were found.")
            raise SystemExit(2)

        os.makedirs(args.outdir, exist_ok=True)
        successes = 0
        failures = 0
        for index, info in enumerate(controls, 1):
            hwnd = info["hwnd"]
            label = (
                f"{safe_filename(os.path.basename(info['image']))}_"
                f"{safe_filename(info['title'])}_pid{info['pid']}_"
                f"hwnd{int(hwnd):X}"
            )
            output_path = os.path.join(args.outdir, f"{index:02d}_{label}.txt")
            print("\n" + "=" * 72)
            print(f"[{index}/{len(controls)}] {info['image']}")
            try:
                text, method = fetch_text(hwnd, info)
                with open(output_path, "w", encoding="utf-8", newline="") as f:
                    f.write(text)
                successes += 1
                print(f"Method     : {method}")
                print(f"Characters : {len(text)}")
                print(f"Lines      : {len(text.splitlines())}")
                print(f"Output     : {os.path.abspath(output_path)}")
            except Exception as exc:
                failures += 1
                print(f"FETCH FAILED: {type(exc).__name__}: {exc}")
        print("\n=== Summary ===")
        print(f"Fetched : {successes}")
        print(f"Failed  : {failures}")
        print(f"Folder  : {os.path.abspath(args.outdir)}")
        raise SystemExit(1 if failures and not successes else 0)

    # Explicit HWND mode: do not consult foreground/focus state.
    if args.hwnd is not None:
        hwnd = args.hwnd
        if not user32.IsWindow(hwnd):
            print(f"Invalid HWND: 0x{int(hwnd):X}")
            raise SystemExit(2)
        pid = get_pid(hwnd)
        image, basename = get_process_info(pid)
        info = {
            "hwnd": hwnd,
            "pid": pid,
            "image": image,
            "process_name": basename,
            "class_name": get_class_name(hwnd),
            "title": get_window_title(hwnd),
            "kind": classify_control(get_class_name(hwnd)),
        }
        targets = [info]
    else:
        # Normal mode: discover Scintilla controls across all visible windows.
        controls, skipped = enumerate_supported_controls()
        targets = [item for item in controls if item["kind"] == "scintilla"]

        process_needle = args.target_exe or args.process_filter
        if process_needle:
            needle = process_needle.casefold()
            targets = [
                item for item in targets
                if needle in item["process_name"].casefold()
                or needle in item["image"].casefold()
            ]

        # If the target process has no recognized native editor HWND (common
        # with Electron/Chromium/Qt custom-rendered surfaces), retain its
        # top-level windows as clipboard-fallback candidates when explicitly
        # requested. This does not claim generic direct text support.
        if not targets and args.target_exe and clip_fallback:
            targets = enumerate_target_top_windows(args.target_exe)
            if len(targets) == 1:
                print("No recognized native editor control; using target top-level window as clip fallback candidate.")
            elif targets:
                print("No recognized native editor control; matching top-level windows are:")
                print_candidate_list(targets)
                print("Select a specific window with --hwnd 0x... and rerun with 'clip'.")
                raise SystemExit(3)

        if skipped:
            print("Skipped processes (discovery):")
            for pid, reason in skipped:
                print(f"  PID {pid}: {reason}")

        if not targets:
            print("No matching visible Scintilla controls were found for the requested process.")
            if controls:
                print("Other supported controls were found, but default mode only selects Scintilla:")
                print_candidate_list(controls)
            print("Use --all to fetch all supported control types, or --hwnd 0x... to specify a control.")
            raise SystemExit(2)

        if len(targets) > 1:
            print(f"Found {len(targets)} Scintilla controls; refusing to guess which document you mean.")
            print_candidate_list(targets)
            print("Run again with --hwnd 0x... to select the intended Scintilla control.")
            print("You can narrow discovery with --process <name> if several editor applications are running.")
            raise SystemExit(3)

        info = targets[0]
        hwnd = info["hwnd"]

    if info["kind"] != "scintilla" and args.hwnd is None and not clip_fallback:
        print("Internal selection error: automatic mode must select Scintilla.")
        raise SystemExit(2)

    try:
        text, method = fetch_text(hwnd, info)
    except Exception as exc:
        print(f"\nDIRECT FETCH FAILED: {type(exc).__name__}: {exc}")
        if not clip_fallback:
            print("Clipboard fallback is disabled. Add the exact token 'clip' to opt in.")
            print(
                "\nDiagnostic note: cross-process retrieval requires suitable "
                "process permissions and compatible process/Python bitness. "
                "Elevated target applications may require running this script "
                "elevated too."
            )
            raise SystemExit(1)
        print("\nTrying explicitly requested clipboard fallback...")
        try:
            text, method = fetch_via_clipboard(hwnd)
        except Exception as clip_exc:
            print(f"CLIPBOARD FALLBACK FAILED: {type(clip_exc).__name__}: {clip_exc}")
            raise SystemExit(1)

    with open(args.out, "w", encoding="utf-8", newline="") as f:
        f.write(text)

    print(f"\nMethod     : {method}")
    print(f"Characters : {len(text)}")
    print(f"Lines      : {len(text.splitlines())}")
    print(f"Output     : {os.path.abspath(args.out)}")
    print("\n=== First 500 characters ===")
    print(text[:500])
    print("\n=== End of test ===")

if __name__ == "__main__":
    main()
