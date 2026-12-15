# baidu_clip_fetch.py
# Improved Baidu Netdisk dir/file list fetcher.
#
# Why the old scripts failed:
#   - UIA/MSAA only expose dummy/placeholder names (custom-rendered UI -> not fixable).
#   - Clipboard DOES work, but Baidu puts CF_HDROP (local file paths) or
#     FileGroupDescriptorW (cloud-only file names) on the clipboard, NOT
#     CF_UNICODETEXT. The old code rejected anything but CF_UNICODETEXT.
#
# This script:
#   1. Finds the Baidu Netdisk window (process-first, no foreground guessing).
#   2. Focuses it and clicks into the file-list area so Ctrl+A targets the list.
#   3. Sends Ctrl+A / Ctrl+C, verifies the clipboard sequence actually changed.
#   4. Enumerates ALL clipboard formats, then parses:
#        CF_UNICODETEXT      -> plain text
#        CF_HDROP            -> real local file paths (DragQueryFileW)
#        FileGroupDescriptorW-> names + sizes of cloud-only files
#   5. Optionally dumps a PrintWindow BMP for OCR (--shot) as last resort.
#
# Requirements: Windows 10/11, Python. No third-party packages required.
# Usage:
#   python baidu_clip_fetch.py              # click center, Ctrl+A/Ctrl+C, dump formats
#   python baidu_clip_fetch.py --shot       # also save a BMP screenshot of the window
#   python baidu_clip_fetch.py --out list.txt

import argparse
import ctypes
import os
import sys
import time
from ctypes import wintypes

if os.name != "nt":
    raise SystemExit("This script is Windows-only.")

user32   = ctypes.WinDLL("user32",   use_last_error=True)
kernel32 = ctypes.WinDLL("kernel32", use_last_error=True)
shell32  = ctypes.WinDLL("shell32",  use_last_error=True)
gdi32    = ctypes.WinDLL("gdi32",    use_last_error=True)

CF_UNICODETEXT = 13
CF_HDROP       = 15
GMEM_MOVEABLE  = 0x0002
KEYEVENTF_KEYUP = 0x0002
MOUSEEVENTF_LEFTDOWN = 0x0002
MOUSEEVENTF_LEFTUP   = 0x0004
VK_CONTROL, VK_A, VK_C = 0x11, 0x41, 0x43
GA_ROOT = 2
PW_RENDERFULLCONTENT = 2

user32.EnumWindows.argtypes = [ctypes.c_void_p, ctypes.c_ssize_t]
user32.GetWindowThreadProcessId.argtypes = [wintypes.HWND, ctypes.POINTER(wintypes.DWORD)]
user32.GetWindowTextW.argtypes = [wintypes.HWND, wintypes.LPWSTR, ctypes.c_int]
user32.IsWindowVisible.argtypes = [wintypes.HWND]
user32.SetForegroundWindow.argtypes = [wintypes.HWND]
user32.GetAncestor.argtypes = [wintypes.HWND, wintypes.UINT]
user32.GetWindowRect.argtypes = [wintypes.HWND, ctypes.POINTER(wintypes.RECT)]
user32.SetCursorPos.argtypes = [wintypes.INT, wintypes.INT]
user32.GetCursorPos.argtypes = [ctypes.POINTER(wintypes.POINT)]
user32.mouse_event.argtypes = [wintypes.DWORD, wintypes.DWORD, wintypes.DWORD, wintypes.DWORD, ctypes.c_size_t]
user32.keybd_event.argtypes = [wintypes.BYTE, wintypes.BYTE, wintypes.DWORD, ctypes.c_size_t]
user32.OpenClipboard.argtypes = [wintypes.HWND]
user32.CloseClipboard.argtypes = []
user32.GetClipboardSequenceNumber.argtypes = []
user32.GetClipboardSequenceNumber.restype = wintypes.DWORD
user32.EnumClipboardFormats.argtypes = [wintypes.UINT]
user32.EnumClipboardFormats.restype = wintypes.UINT
user32.GetClipboardFormatNameW.argtypes = [wintypes.UINT, wintypes.LPWSTR, ctypes.c_int]
user32.IsClipboardFormatAvailable.argtypes = [wintypes.UINT]
user32.GetClipboardData.argtypes = [wintypes.UINT]
user32.GetClipboardData.restype = wintypes.HANDLE
user32.RegisterClipboardFormatW.argtypes = [wintypes.LPCWSTR]
user32.RegisterClipboardFormatW.restype = wintypes.UINT
kernel32.GlobalLock.argtypes = [wintypes.HGLOBAL]
kernel32.GlobalLock.restype = ctypes.c_void_p
kernel32.GlobalUnlock.argtypes = [wintypes.HGLOBAL]

shell32.DragQueryFileW.argtypes = [wintypes.HANDLE, wintypes.UINT, wintypes.LPWSTR, wintypes.UINT]
shell32.DragQueryFileW.restype = wintypes.UINT

WNDENUMPROC = ctypes.WINFUNCTYPE(wintypes.BOOL, wintypes.HWND, ctypes.c_ssize_t)
user32.EnumWindows.argtypes = [WNDENUMPROC, ctypes.c_ssize_t]

BUILTIN_FORMATS = {1: "CF_TEXT", 2: "CF_BITMAP", 3: "CF_METAFILEPICT", 7: "CF_OEMTEXT",
                   8: "CF_DIB", 13: "CF_UNICODETEXT", 15: "CF_HDROP", 16: "CF_LOCALE",
                   0x0081: "CF_DSPTEXT", 0x0082: "CF_DSPBITMAP", 0x0083: "CF_DSPMETAFILEPICT",
                   0x008E: "CF_DSPTEXT", 0x008F: "CF_DSPENHMETAFILE"}


# ---------------------------------------------------------------------------
# Window discovery (process-first, like your original scripts)
# ---------------------------------------------------------------------------

def _target_pids():
    """PIDs of BaiduNetdisk.exe + descendants (psutil optional)."""
    pids = set()
    try:
        import psutil
        roots = [p for p in psutil.process_iter(["name"])
                 if "baidunetdisk" in (p.info.get("name") or "").casefold()]
        for r in roots:
            pids.add(r.pid)
            try:
                for c in r.children(recursive=True):
                    pids.add(c.pid)
            except Exception:
                pass
    except Exception:
        pass
    return pids


def find_baidu_windows():
    pids = _target_pids()
    matches = []

    @WNDENUMPROC
    def cb(hwnd, _lp):
        if not user32.IsWindowVisible(hwnd):
            return True
        pid = wintypes.DWORD()
        user32.GetWindowThreadProcessId(hwnd, ctypes.byref(pid))
        buf = ctypes.create_unicode_buffer(1024)
        user32.GetWindowTextW(hwnd, buf, len(buf))
        title = buf.value
        in_pid = pid.value in pids
        in_title = "百度网盘" in title or "baidunetdisk" in title.casefold()
        if (pids and in_pid) or (not pids and in_title):
            if title and "dummy" not in title.casefold():
                matches.append((hwnd, pid.value, title))
        return True

    user32.EnumWindows(cb, 0)
    return matches


# ---------------------------------------------------------------------------
# Focus + click into the list, then Ctrl+A / Ctrl+C
# ---------------------------------------------------------------------------

def _click(x, y):
    old = wintypes.POINT()
    user32.GetCursorPos(ctypes.byref(old))
    user32.SetCursorPos(x, y)
    time.sleep(0.05)
    user32.mouse_event(MOUSEEVENTF_LEFTDOWN, 0, 0, 0, 0)
    time.sleep(0.03)
    user32.mouse_event(MOUSEEVENTF_LEFTUP, 0, 0, 0, 0)
    time.sleep(0.1)
    user32.SetCursorPos(old.x, old.y)


def _ctrl_key(vk):
    user32.keybd_event(VK_CONTROL, 0, 0, 0)
    user32.keybd_event(vk, 0, 0, 0)
    user32.keybd_event(vk, 0, KEYEVENTF_KEYUP, 0)
    user32.keybd_event(VK_CONTROL, 0, KEYEVENTF_KEYUP, 0)


def select_all_and_copy(hwnd):
    root = user32.GetAncestor(hwnd, GA_ROOT) or hwnd
    if not user32.SetForegroundWindow(root):
        raise RuntimeError("Windows refused to activate the Baidu window "
                           "(try running this script with the same elevation as BaiduNetdisk).")
    time.sleep(0.4)
    rect = wintypes.RECT()
    user32.GetWindowRect(root, ctypes.byref(rect))
    # Click near the center-left of the window: that is where the file list is.
    cx = rect.left + (rect.right - rect.left) // 2
    cy = rect.top + (rect.bottom - rect.top) // 2
    _click(cx, cy)
    time.sleep(0.2)

    if not user32.OpenClipboard(None):
        raise RuntimeError("Could not open clipboard before copy.")
    user32.CloseClipboard()
    seq_before = user32.GetClipboardSequenceNumber()

    _ctrl_key(VK_A)
    time.sleep(0.25)
    _ctrl_key(VK_C)
    time.sleep(0.8)

    seq_after = user32.GetClipboardSequenceNumber()
    if seq_after == seq_before:
        raise RuntimeError("Clipboard sequence did not change: Ctrl+C produced nothing. "
                           "The click probably did not land inside the file list.")
    print(f"[OK] Clipboard changed (seq {seq_before} -> {seq_after})")


# ---------------------------------------------------------------------------
# Clipboard parsing: text, HDROP, FileGroupDescriptorW
# ---------------------------------------------------------------------------

def _fmt_name(fmt):
    if fmt in BUILTIN_FORMATS:
        return BUILTIN_FORMATS[fmt]
    buf = ctypes.create_unicode_buffer(256)
    n = user32.GetClipboardFormatNameW(fmt, buf, 256)
    return buf.value if n else f"format_{fmt}"


def _read_text():
    if not user32.IsClipboardFormatAvailable(CF_UNICODETEXT):
        return None
    h = user32.GetClipboardData(CF_UNICODETEXT)
    if not h:
        return None
    p = kernel32.GlobalLock(h)
    try:
        return ctypes.wstring_at(p) if p else None
    finally:
        kernel32.GlobalUnlock(h)


def _read_hdrop():
    if not user32.IsClipboardFormatAvailable(CF_HDROP):
        return None
    h = user32.GetClipboardData(CF_HDROP)
    if not h:
        return None
    count = shell32.DragQueryFileW(h, 0xFFFFFFFF, None, 0)
    paths = []
    for i in range(count):
        n = shell32.DragQueryFileW(h, i, None, 0)
        buf = ctypes.create_unicode_buffer(n + 1)
        shell32.DragQueryFileW(h, i, buf, n + 1)
        paths.append(buf.value)
    return paths


class FILEDESCRIPTORW(ctypes.Structure):
    _fields_ = [
        ("dwFlags", wintypes.DWORD),
        ("clsid", ctypes.c_byte * 16),
        ("sizel", ctypes.c_byte * 8),
        ("pointl", ctypes.c_byte * 8),
        ("dwFileAttributes", wintypes.DWORD),
        ("ftCreationTime", ctypes.c_byte * 8),
        ("ftLastAccessTime", ctypes.c_byte * 8),
        ("ftLastWriteTime", ctypes.c_byte * 8),
        ("nFileSizeHigh", wintypes.DWORD),
        ("nFileSizeLow", wintypes.DWORD),
        ("cFileName", ctypes.c_wchar * 260),
    ]


def _read_fgd():
    """FileGroupDescriptorW: names of cloud-only files (not downloaded locally)."""
    fmt = user32.RegisterClipboardFormatW("FileGroupDescriptorW")
    if not fmt or not user32.IsClipboardFormatAvailable(fmt):
        return None
    h = user32.GetClipboardData(fmt)
    if not h:
        return None
    p = kernel32.GlobalLock(h)
    if not p:
        return None
    try:
        c_items = ctypes.cast(p, ctypes.POINTER(wintypes.DWORD)).contents.value
        desc_size = ctypes.sizeof(FILEDESCRIPTORW)
        base = p + 4
        items = []
        for i in range(min(c_items, 10000)):
            d = FILEDESCRIPTORW.from_address(base + i * desc_size)
            name = d.cFileName.split("\x00", 1)[0]
            size = (d.nFileSizeHigh << 32) | d.nFileSizeLow
            if d.dwFileAttributes & 0x10:  # FILE_ATTRIBUTE_DIRECTORY
                items.append(f"[DIR]  {name}")
            else:
                items.append(f"[FILE] {name}  ({size} bytes)")
        return items
    finally:
        kernel32.GlobalUnlock(h)


def dump_clipboard():
    if not user32.OpenClipboard(None):
        raise RuntimeError("Could not open clipboard.")
    try:
        print("\nClipboard formats present after Ctrl+C:")
        fmt, seen = 0, []
        while True:
            fmt = user32.EnumClipboardFormats(fmt)
            if fmt == 0:
                break
            seen.append(fmt)
            print(f"  0x{fmt:04X}  {_fmt_name(fmt)}")

        text  = _read_text()
        hdrop = _read_hdrop()
        fgd   = _read_fgd()
        return text, hdrop, fgd
    finally:
        user32.CloseClipboard()


# ---------------------------------------------------------------------------
# Optional: window capture to BMP (for OCR as last resort)
# ---------------------------------------------------------------------------

def capture_window_bmp(hwnd, path):
    rect = wintypes.RECT()
    user32.GetWindowRect(hwnd, ctypes.byref(rect))
    w, h = rect.right - rect.left, rect.bottom - rect.top
    hwndDC = user32.GetWindowDC(hwnd)
    memDC = gdi32.CreateCompatibleDC(hwndDC)
    bmp = gdi32.CreateCompatibleBitmap(hwndDC, w, h)
    gdi32.SelectObject(memDC, bmp)
    ok = user32.PrintWindow(hwnd, memDC, PW_RENDERFULLCONTENT)
    if not ok:
        user32.PrintWindow(hwnd, memDC, 0)
    class BITMAPINFOHEADER(ctypes.Structure):
        _fields_ = [("biSize", wintypes.DWORD), ("biWidth", ctypes.c_long), ("biHeight", ctypes.c_long),
                    ("biPlanes", wintypes.WORD), ("biBitCount", wintypes.WORD), ("biCompression", wintypes.DWORD),
                    ("biSizeImage", wintypes.DWORD), ("biXPelsPerMeter", ctypes.c_long),
                    ("biYPelsPerMeter", ctypes.c_long), ("biClrUsed", wintypes.DWORD),
                    ("biClrImportant", wintypes.DWORD)]
    hdr = BITMAPINFOHEADER()
    hdr.biSize = ctypes.sizeof(hdr)
    hdr.biWidth, hdr.biHeight = w, -h   # top-down
    hdr.biPlanes, hdr.biBitCount = 1, 32
    hdr.biCompression = 0               # BI_RGB
    hdr.biSizeImage = w * h * 4
    pixels = ctypes.create_string_buffer(w * h * 4)
    gdi32.GetDIBits(memDC, bmp, 0, h, pixels, ctypes.byref(hdr), 0)
    row = w * 4
    # BGRA -> RGBA
    buf = bytearray(pixels.raw)
    for i in range(0, len(buf), 4):
        buf[i], buf[i + 2] = buf[i + 2], buf[i]
    import struct
    with open(path, "wb") as f:
        f.write(b"BM")
        f.write(struct.pack("<IHHI", 54 + len(buf), 0, 0, 54))
        f.write(struct.pack("<IiiHHIIiiII", 40, w, h, 1, 32, 0, len(buf), 2835, 2835, 0, 0))
        f.write(bytes(buf))
    gdi32.DeleteObject(bmp)
    gdi32.DeleteDC(memDC)
    user32.ReleaseDC(hwnd, hwndDC)
    print(f"[OK] Screenshot saved: {os.path.abspath(path)}")


# ---------------------------------------------------------------------------

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default="baidu_list.txt")
    ap.add_argument("--shot", action="store_true", help="also save a BMP screenshot for OCR")
    args = ap.parse_args()

    windows = find_baidu_windows()
    if not windows:
        raise SystemExit("No visible Baidu Netdisk window found. Open it and make sure it is not minimized.")
    hwnd, pid, title = windows[0]
    print(f"Target window: HWND 0x{int(hwnd):X} | PID {pid} | {title!r}")
    if len(windows) > 1:
        print(f"(note: {len(windows)} windows matched; using the first)")

    select_all_and_copy(hwnd)
    text, hdrop, fgd = dump_clipboard()

    lines = []
    if text:
        print(f"\n[CF_UNICODETEXT] {len(text)} chars")
        lines.append("=== CF_UNICODETEXT ===\n" + text)
    if hdrop:
        print(f"\n[CF_HDROP] {len(hdrop)} local paths")
        lines.append("=== CF_HDROP (local file paths) ===\n" + "\n".join(hdrop))
    if fgd:
        print(f"\n[FileGroupDescriptorW] {len(fgd)} items")
        lines.append("=== FileGroupDescriptorW (cloud file/dir names) ===\n" + "\n".join(fgd))
    if not lines:
        print("\nNothing usable on the clipboard. Dump the format list above and report back.")

    if lines:
        with open(args.out, "w", encoding="utf-8") as f:
            f.write("\n\n".join(lines))
        print(f"\n[OK] Saved: {os.path.abspath(args.out)}")

    if args.shot:
        capture_window_bmp(hwnd, "baidu_window.bmp")
        print("OCR tip: feed baidu_window.bmp to tesseract, or run:")
        print(r'  powershell -c "(Add-Type -AssemblyName System.Runtime.WindowsRuntime; ...)"')


if __name__ == "__main__":
    main()
