# test.py
# Windows content retrieval test:
#   python scintilla_fetcher_process_first.py some.exe
#       Maximum-effort retrieval: native text controls + UI Automation tree.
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
        _send_ctrl_key(VK_C)
        time.sleep(0.20)
        copied = _read_clipboard_text()
        if copied is None:
            raise RuntimeError("Target did not place Unicode text on the clipboard")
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


def enumerate_target_top_windows(target_exe):
    """Return visible top-level windows owned by the requested executable."""
    matches = []
    wanted = os.path.basename(target_exe).casefold()

    @WNDENUMPROC
    def callback(hwnd, _lparam):
        if not user32.IsWindowVisible(hwnd):
            return True
        pid = get_pid(hwnd)
        image, basename = get_process_info(pid)
        if not basename:
            return True
        # Exact executable basename is preferred; accepting a path or partial
        # name also makes invocation convenient for versioned/custom names.
        if basename == wanted or wanted in basename or wanted in image.casefold():
            cls = get_class_name(hwnd)
            excluded, _reason = is_excluded_process(pid, cls)
            if not excluded:
                matches.append({
                    "hwnd": hwnd, "pid": pid, "image": image,
                    "process_name": basename, "class_name": cls,
                    "title": get_window_title(hwnd), "kind": classify_control(cls),
                })
        return True

    user32.EnumWindows(callback, 0)
    return matches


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

def _uia_pattern_value(control, method_name):
    """Best-effort read of a UIA pattern without letting one bad pattern abort."""
    try:
        pattern_getter = getattr(control, method_name, None)
        if not callable(pattern_getter):
            return ""
        pattern = pattern_getter()
        if not pattern:
            return ""
        for attr in ("Value", "Name", "Description", "HelpText"):
            try:
                value = getattr(pattern, attr, None)
                if value is not None and str(value).strip():
                    return str(value)
            except Exception:
                pass
        # TextPattern is exposed by uiautomation as GetTextPattern().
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


def fetch_uia_tree(hwnd, max_depth=14, max_nodes=5000):
    """Walk a target window's UIA subtree and collect names/values/text.

    Requires the optional `uiautomation` package. The traversal is bounded to
    avoid hanging on pathological provider trees. Individual provider failures
    are recorded and skipped; a broken node does not abort the whole scan.
    """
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
    stats = {"nodes": 0, "with_text": 0, "errors": 0, "truncated": False}
    seen_text = set()
    stack = [(root, 0, "0")]

    while stack:
        control, depth, path = stack.pop()
        if stats["nodes"] >= max_nodes:
            stats["truncated"] = True
            break
        stats["nodes"] += 1
        try:
            ctype = str(getattr(control, "ControlTypeName", "Unknown"))
        except Exception:
            ctype = "Unknown"
        try:
            name = str(getattr(control, "Name", "") or "")
        except Exception:
            name = ""
            stats["errors"] += 1

        values = []
        for method_name in ("GetValuePattern", "GetTextPattern", "GetLegacyIAccessiblePattern"):
            value = _uia_pattern_value(control, method_name)
            if value and value not in values:
                values.append(value)

        # Name and pattern values often repeat; preserve order but suppress
        # exact duplicates so the resulting text remains readable.
        fields = []
        for value in ([name] + values):
            value = value.replace("\x00", "").strip()
            if value and value not in fields:
                fields.append(value)
        if fields:
            combined = " | ".join(fields)
            dedupe_key = (ctype, combined)
            if dedupe_key not in seen_text:
                seen_text.add(dedupe_key)
                lines.append(f"[{path}] [{ctype}] {combined}")
                stats["with_text"] += 1

        if depth < max_depth:
            try:
                children = control.GetChildren()
            except Exception:
                children = []
                stats["errors"] += 1
            # Reverse to preserve the provider's natural order in the DFS.
            for index in range(len(children) - 1, -1, -1):
                stack.append((children[index], depth + 1, f"{path}.{index}"))

    return "\n".join(lines), stats


def run_maximum_target(target_exe, output_path, clip_fallback=False):
    """Try native editor controls plus a broad UIA walk for every target window."""
    windows = enumerate_target_top_windows(target_exe)
    if not windows:
        print(f"No visible top-level windows found for target: {target_exe}")
        return 2

    target_pids = {item["pid"] for item in windows}
    controls, skipped = enumerate_supported_controls()
    controls = [item for item in controls if item["pid"] in target_pids]

    print(f"Matching top-level windows: {len(windows)}")
    for item in windows:
        print(f"  PID {item['pid']} | HWND 0x{int(item['hwnd']):X} | "
              f"{item['class_name']} | {item['title']!r}")
    print(f"Recognized native text controls: {len(controls)}")

    sections = []
    successes = 0
    failures = 0
    attempted_hwnds = set()

    # First: direct protocol retrieval for known text controls. This keeps
    # Scintilla/Edit/RichEdit behavior and its original decoding intact.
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
            if clip_fallback:
                try:
                    value, method = fetch_via_clipboard(hwnd)
                    sections.append(
                        f"===== CLIPBOARD CONTROL {index} =====\n"
                        f"HWND: 0x{int(hwnd):X}\nMETHOD: {method}\n\n{value}"
                    )
                    successes += 1
                    print(f"[PASS] {method}; {len(value)} characters")
                except Exception as clip_exc:
                    print(f"[CLIP FAIL] {type(clip_exc).__name__}: {clip_exc}")

    # Second: UIA on every top-level window. This is the main broad path for
    # Chromium/Electron/custom controls and file-list interfaces. It is not
    # limited to standard Edit/ListView HWND classes.
    uia_available = True
    for index, info in enumerate(windows, 1):
        hwnd = info["hwnd"]
        print(f"\n[UIA {index}/{len(windows)}] HWND 0x{int(hwnd):X} "
              f"{info['title']!r}")
        try:
            value, stats = fetch_uia_tree(hwnd)
            sections.append(
                f"===== UI AUTOMATION WINDOW {index} =====\n"
                f"HWND: 0x{int(hwnd):X}\nPROCESS: {info['image']}\n"
                f"TITLE: {info['title']}\n"
                f"UIA NODES: {stats['nodes']}\n"
                f"NODES WITH TEXT: {stats['with_text']}\n"
                f"PROVIDER ERRORS: {stats['errors']}\n"
                f"TRUNCATED: {stats['truncated']}\n\n{value}"
            )
            if value:
                successes += 1
            print(f"[PASS] UIA nodes={stats['nodes']}, text nodes="
                  f"{stats['with_text']}, errors={stats['errors']}, "
                  f"truncated={stats['truncated']}, chars={len(value)}")
        except Exception as exc:
            if "UI Automation backend unavailable" in str(exc):
                uia_available = False
            failures += 1
            print(f"[UIA FAIL] {type(exc).__name__}: {exc}")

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
