# test.py
# Windows focused-control text retrieval test:
#   1. Scintilla (SCI_GETTEXT)
#   2. Windows Edit (WM_GETTEXT)
#   3. Windows RichEdit (EM_GETTEXTEX)
#
# "Scintilla-based editors" use the same SCI_* protocol; they are not
# a fourth, separate API. The script detects the actual focused control.
#
# Requirements: Windows 10/11, Python. No third-party packages required.
# Discovery filters by owning process before scanning child controls. The
# current test process is excluded by PID; console shells/hosts and console
# window classes are excluded by process name/class, following echtok3's
# process-detection approach.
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
kernel32.GetACP.argtypes = []
kernel32.GetACP.restype = wintypes.UINT
kernel32.QueryFullProcessImageNameW.argtypes = [
    wintypes.HANDLE, wintypes.DWORD, wintypes.LPWSTR,
    ctypes.POINTER(wintypes.DWORD)
]
kernel32.QueryFullProcessImageNameW.restype = wintypes.BOOL

user32.GetForegroundWindow.argtypes = []
user32.GetForegroundWindow.restype = wintypes.HWND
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


class GUITHREADINFO(ctypes.Structure):
    _fields_ = [
        ("cbSize", wintypes.DWORD),
        ("flags", wintypes.DWORD),
        ("hwndActive", wintypes.HWND),
        ("hwndFocus", wintypes.HWND),
        ("hwndCapture", wintypes.HWND),
        ("hwndMenuOwner", wintypes.HWND),
        ("hwndMoveSize", wintypes.HWND),
        ("hwndCaret", wintypes.HWND),
        ("rcCaret", wintypes.RECT),
    ]


user32.GetGUIThreadInfo.argtypes = [wintypes.DWORD, ctypes.POINTER(GUITHREADINFO)]
user32.GetGUIThreadInfo.restype = wintypes.BOOL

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


def get_focused_hwnd():
    """Return the focused child HWND, falling back to the foreground HWND."""
    foreground = user32.GetForegroundWindow()
    if not foreground:
        raise RuntimeError("No foreground window.")

    tid = user32.GetWindowThreadProcessId(foreground, None)
    info = GUITHREADINFO()
    info.cbSize = ctypes.sizeof(info)

    if user32.GetGUIThreadInfo(tid, ctypes.byref(info)) and info.hwndFocus:
        return info.hwndFocus

    return foreground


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


def main():
    parser = argparse.ArgumentParser(
        description=(
            "Fetch text from a focused editor control, or enumerate all visible "
            "supported editor controls with --all. cmd.exe and conhost.exe are excluded."
        )
    )
    parser.add_argument(
        "--hwnd", type=lambda s: int(s, 0),
        help="Optional target control HWND (decimal or 0x-prefixed hex)."
    )
    parser.add_argument(
        "--all", action="store_true",
        help="Enumerate all visible supported editor controls in all open windows."
    )
    parser.add_argument(
        "--out", default="fetched_text.txt",
        help="Output UTF-8 text file in focus mode (default: fetched_text.txt)."
    )
    parser.add_argument(
        "--outdir", default="fetched_editors",
        help="Output directory in --all mode (default: fetched_editors)."
    )
    args = parser.parse_args()

    print("=== Windows editor text retrieval test ===")
    print(f"Python      : {platform.python_version()}")
    print(f"Python bits : {ctypes.sizeof(ctypes.c_void_p) * 8}")
    print("Self PID    :", MY_PID)
    print("Excluded    :", ", ".join(sorted(CONSOLE_PROCESSES)))
    print("Excluded classes:", ", ".join(sorted(CONSOLE_CLASSES)))
    print()

    if args.all:
        controls, skipped = enumerate_supported_controls()
        print(f"Supported controls found: {len(controls)}")
        if skipped:
            print("Skipped processes:")
            for pid, reason in skipped:
                print(f"  PID {pid}: {reason}")
        if not controls:
            print("No visible Scintilla, Edit, or RichEdit controls were found.")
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

    hwnd = args.hwnd or get_focused_hwnd()
    pid = get_pid(hwnd)
    focused_class = get_class_name(hwnd)
    excluded, reason = is_excluded_process(pid, focused_class)
    if excluded:
        image = get_process_image(pid)
        print(f"Refusing target: {image or focused_class} (excluded: {reason})")
        raise SystemExit(2)

    try:
        text, method = fetch_text(hwnd)
    except Exception as exc:
        print(f"\nFETCH FAILED: {type(exc).__name__}: {exc}")
        print(
            "\nDiagnostic note: cross-process message retrieval requires "
            "suitable process permissions and compatible process/Python "
            "bitness. Elevated target applications may require running this "
            "script elevated too."
        )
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
