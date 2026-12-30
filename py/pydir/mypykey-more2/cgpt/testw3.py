# wincmp3_diag.py
# Diagnostic inventory for Compare It! (wincmp3.exe)
# Usage:
#   python wincmp3_diag.py
#   python wincmp3_diag.py clip          # also try Ctrl+A / Ctrl+C on main windows
#   python wincmp3_diag.py --out diag.txt

import argparse
import ctypes
import os
import sys
from ctypes import wintypes

if os.name != "nt":
    raise SystemExit("Windows only")

# ---------- Win32 setup ----------
user32 = ctypes.WinDLL("user32", use_last_error=True)
kernel32 = ctypes.WinDLL("kernel32", use_last_error=True)

WNDENUMPROC = ctypes.WINFUNCTYPE(wintypes.BOOL, wintypes.HWND, wintypes.LPARAM)

user32.EnumWindows.argtypes = [WNDENUMPROC, wintypes.LPARAM]
user32.EnumChildWindows.argtypes = [wintypes.HWND, WNDENUMPROC, wintypes.LPARAM]
user32.GetWindowThreadProcessId.argtypes = [wintypes.HWND, ctypes.POINTER(wintypes.DWORD)]
user32.GetClassNameW.argtypes = [wintypes.HWND, wintypes.LPWSTR, ctypes.c_int]
user32.GetWindowTextW.argtypes = [wintypes.HWND, wintypes.LPWSTR, ctypes.c_int]
user32.IsWindowVisible.argtypes = [wintypes.HWND]
user32.GetParent.argtypes = [wintypes.HWND]
user32.GetWindowRect.argtypes = [wintypes.HWND, ctypes.POINTER(wintypes.RECT)]
user32.GetWindow.argtypes = [wintypes.HWND, wintypes.UINT]
user32.GetWindowLongW.argtypes = [wintypes.HWND, ctypes.c_int]

PROCESS_QUERY_LIMITED_INFORMATION = 0x1000
kernel32.OpenProcess.argtypes = [wintypes.DWORD, wintypes.BOOL, wintypes.DWORD]
kernel32.QueryFullProcessImageNameW.argtypes = [
    wintypes.HANDLE, wintypes.DWORD, wintypes.LPWSTR, ctypes.POINTER(wintypes.DWORD)
]
kernel32.CloseHandle.argtypes = [wintypes.HANDLE]

def get_pid(hwnd):
    pid = wintypes.DWORD()
    user32.GetWindowThreadProcessId(hwnd, ctypes.byref(pid))
    return pid.value

def get_class(hwnd):
    buf = ctypes.create_unicode_buffer(256)
    n = user32.GetClassNameW(hwnd, buf, 256)
    return buf.value if n else ""

def get_title(hwnd):
    buf = ctypes.create_unicode_buffer(512)
    user32.GetWindowTextW(hwnd, buf, 512)
    return buf.value

def get_rect(hwnd):
    r = wintypes.RECT()
    if user32.GetWindowRect(hwnd, ctypes.byref(r)):
        return (r.left, r.top, r.right, r.bottom)
    return None

def get_process_image(pid):
    if not pid:
        return ""
    h = kernel32.OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, False, pid)
    if not h:
        return ""
    try:
        size = wintypes.DWORD(32768)
        buf = ctypes.create_unicode_buffer(size.value)
        if kernel32.QueryFullProcessImageNameW(h, 0, buf, ctypes.byref(size)):
            return buf.value
    finally:
        kernel32.CloseHandle(h)
    return ""

def is_target_process(pid, wanted="wincmp3.exe"):
    image = get_process_image(pid).casefold()
    return wanted.casefold() in image or os.path.basename(image) == wanted.casefold()

# ---------- Window enumeration ----------
def collect_windows():
    top = []
    children = {}

    @WNDENUMPROC
    def top_cb(hwnd, _):
        if not user32.IsWindowVisible(hwnd):
            return True
        pid = get_pid(hwnd)
        if not pid or not is_target_process(pid):
            return True
        top.append({
            "hwnd": int(hwnd),
            "pid": pid,
            "class": get_class(hwnd),
            "title": get_title(hwnd),
            "rect": get_rect(hwnd),
            "parent": int(user32.GetParent(hwnd) or 0),
            "image": get_process_image(pid),
        })
        return True

    user32.EnumWindows(top_cb, 0)

    def collect_children(parent_hwnd):
        kids = []
        @WNDENUMPROC
        def child_cb(hwnd, _):
            kids.append({
                "hwnd": int(hwnd),
                "pid": get_pid(hwnd),
                "class": get_class(hwnd),
                "title": get_title(hwnd),
                "rect": get_rect(hwnd),
                "parent": int(user32.GetParent(hwnd) or 0),
                "visible": bool(user32.IsWindowVisible(hwnd)),
            })
            return True
        user32.EnumChildWindows(parent_hwnd, child_cb, 0)
        return kids

    for w in top:
        children[w["hwnd"]] = collect_children(w["hwnd"])

    return top, children

# ---------- UIA / MSAA probes (reuse logic style from your main script) ----------
def probe_uia(hwnd):
    try:
        import uiautomation as auto
    except ImportError:
        return "UIA package not installed"
    try:
        ctrl = auto.ControlFromHandle(hwnd)
        if not ctrl:
            return "UIA: no control"
        # Very shallow dump
        lines = [f"Name={ctrl.Name!r} Class={ctrl.ClassName!r} Type={ctrl.ControlTypeName}"]
        try:
            kids = ctrl.GetChildren()
            lines.append(f"Direct children: {len(kids)}")
            for i, c in enumerate(kids[:8]):
                lines.append(f"  [{i}] {c.ControlTypeName} Name={c.Name!r}")
        except Exception as e:
            lines.append(f"Children error: {e}")
        return "\n".join(lines)
    except Exception as e:
        return f"UIA error: {e}"

def probe_msaa(hwnd):
    # Minimal MSAA probe (same idea as your script)
    try:
        oleacc = ctypes.WinDLL("oleacc")
        ole32 = ctypes.WinDLL("ole32")
        # Simplified: just report success/failure of AccessibleObjectFromWindow
        IID = ctypes.c_byte * 16
        # (full MSAA code omitted for brevity – use your existing fetch_msaa_tree if you want depth)
        return "MSAA: probe skipped in this minimal version (use main script's MSAA path)"
    except Exception as e:
        return f"MSAA error: {e}"

# ---------- Main ----------
def main():
    parser = argparse.ArgumentParser(description="WinCmp3 window diagnostic")
    parser.add_argument("clip", nargs="?", help="add 'clip' to also try clipboard")
    parser.add_argument("--out", default="wincmp3_diag.txt")
    args = parser.parse_args()

    print("=== WinCmp3 diagnostic ===")
    tops, kids = collect_windows()

    lines = []
    lines.append(f"Top-level windows: {len(tops)}")
    for w in tops:
        r = w["rect"]
        size = f"{r[2]-r[0]}x{r[3]-r[1]}" if r else "?"
        lines.append(
            f"TOP  HWND=0x{w['hwnd']:X} PID={w['pid']} CLASS={w['class']!r} "
            f"TITLE={w['title']!r} RECT={r} SIZE={size}"
        )
        for c in kids.get(w["hwnd"], [])[:30]:
            lines.append(
                f"  CHILD HWND=0x{c['hwnd']:X} CLASS={c['class']!r} "
                f"TITLE={c['title']!r} VIS={c['visible']} RECT={c['rect']}"
            )
        # Probe the substantial ones
        if r and (r[2]-r[0]) > 200 and (r[3]-r[1]) > 150:
            lines.append(f"  -- UIA probe --\n{probe_uia(w['hwnd'])}")

    text = "\n".join(lines)
    print(text)
    with open(args.out, "w", encoding="utf-8") as f:
        f.write(text)
    print(f"\nWrote {args.out}")

    if args.clip and args.clip.casefold() == "clip":
        print("\n[CLIP] Clipboard test not fully implemented in this minimal diag.")
        print("Run your main script with 'clip' on the promising HWNDs instead.")

if __name__ == "__main__":
    main()