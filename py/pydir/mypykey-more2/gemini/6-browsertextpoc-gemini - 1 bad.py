# -*- coding: utf-8 -*-
# PoC: Fetch visible text exposed via UIA from the active Chrome or Edge window.
# Usage:
#   python fetch_active_browser_page_uia.py chrome
#   python fetch_active_browser_page_uia.py msedge
#   python fetch_active_browser_page_uia.py chrome --out chrome_chat.txt

import argparse
import ctypes
from ctypes import wintypes
import os
import sys
import time

if os.name != "nt":
    raise SystemExit("Windows-only.")

try:
    import comtypes
    import uiautomation as auto
except ImportError as exc:
    raise SystemExit(f"Install uiautomation & comtypes first: {exc}")

user32 = ctypes.windll.user32
kernel32 = ctypes.windll.kernel32
WNDENUMPROC = ctypes.WINFUNCTYPE(wintypes.BOOL, wintypes.HWND, ctypes.c_ssize_t)

BROWSER_EXES = {
    "chrome": "chrome.exe",
    "msedge": "msedge.exe",
}


def get_proc_name(hwnd: int) -> str:
    pid = wintypes.DWORD()
    user32.GetWindowThreadProcessId(hwnd, ctypes.byref(pid))
    if not pid.value:
        return ""
    h = kernel32.OpenProcess(0x1000, False, pid.value)  # PROCESS_QUERY_LIMITED_INFORMATION
    if not h:
        return ""
    try:
        buf = ctypes.create_unicode_buffer(32768)
        sz = wintypes.DWORD(32768)
        if kernel32.QueryFullProcessImageNameW(h, 0, buf, ctypes.byref(sz)):
            return os.path.basename(buf.value).lower()
    finally:
        kernel32.CloseHandle(h)
    return ""


def get_win_title(hwnd: int) -> str:
    buf = ctypes.create_unicode_buffer(512)
    user32.GetWindowTextW(hwnd, buf, len(buf))
    return buf.value


def is_onscreen(hwnd: int) -> bool:
    if not user32.IsWindowVisible(hwnd):
        return False
    rect = wintypes.RECT()
    if not user32.GetWindowRect(hwnd, ctypes.byref(rect)):
        return False
    return (
        rect.left > -30000 and rect.top > -30000
        and (rect.right - rect.left) >= 50 and (rect.bottom - rect.top) >= 50
    )


def find_browser_hwnd(target_key: str) -> int:
    wanted_exe = BROWSER_EXES[target_key]
    fg = user32.GetForegroundWindow()
    if fg and is_onscreen(fg) and get_proc_name(fg) == wanted_exe:
        return int(fg)

    candidates = []

    @WNDENUMPROC
    def cb(hwnd, _):
        if is_onscreen(hwnd) and get_proc_name(hwnd) == wanted_exe:
            candidates.append(int(hwnd))
        return True

    user32.EnumWindows(cb, 0)
    return candidates[0] if candidates else 0


def safe_get(fn, default=""):
    try:
        val = fn()
        return default if val is None else val
    except Exception:
        return default


def extract_element_text(ctrl) -> str:
    # Prefer TextPattern on document/text containers if available, capped cleanly.
    tp = safe_get(ctrl.GetTextPattern, None)
    if tp is not None:
        try:
            txt = tp.DocumentRange.GetText(200000) or ""
            if txt.strip():
                return txt
        except Exception:
            pass

    vp = safe_get(ctrl.GetValuePattern, None)
    if vp is not None:
        val = safe_get(lambda: vp.Value, "")
        if str(val).strip():
            return str(val)

    name = safe_get(lambda: ctrl.Name, "")
    return str(name) if name else ""


def collect_uia_text(hwnd: int, max_depth: int = 22, max_nodes: int = 4000):
    root = auto.ControlFromHandle(hwnd)
    if not root:
        raise RuntimeError("Could not create UIA root control from HWND.")

    lines = []
    seen = set()
    stack = [(root, 0)]
    visited = 0
    truncated = False

    while stack:
        ctrl, depth = stack.pop()
        if visited >= max_nodes:
            truncated = True
            break
        visited += 1

        ctype = str(safe_get(lambda: ctrl.ControlTypeName, ""))
        raw = extract_element_text(ctrl).replace("\r\n", "\n").strip()

        if raw and ctype not in ("PaneControl", "WindowControl", "GroupControl"):
            # Skip huge duplicate container dumps when leaf/text items already carry text.
            if len(raw) <= 12000 and raw not in seen:
                seen.add(raw)
                lines.append(f"[{ctype}] {raw}")

        if depth < max_depth:
            children = safe_get(ctrl.GetChildren, []) or []
            for ch in reversed(children):
                stack.append((ch, depth + 1))

    return "\n".join(lines), visited, truncated


def main():
    parser = argparse.ArgumentParser(description="PoC UIA text fetcher for active Chrome/Edge page.")
    parser.add_argument("browser", choices=["chrome", "msedge"], help="Target browser")
    parser.add_argument("--out", default="browser_uia_dump.txt", help="Output file path")
    parser.add_argument("--max-depth", type=int, default=22)
    parser.add_argument("--max-nodes", type=int, default=4000)
    args = parser.parse_args()

    comtypes.CoInitialize()
    try:
        hwnd = find_browser_hwnd(args.browser)
        if not hwnd:
            print(f"No visible {BROWSER_EXES[args.browser]} window found.")
            sys.exit(2)

        title = get_win_title(hwnd)
        print(f"Target HWND: 0x{hwnd:X} | Title: {title!r}")
        t0 = time.perf_counter()
        content, visited, truncated = collect_uia_text(
            hwnd, max_depth=args.max_depth, max_nodes=args.max_nodes
        )
        elapsed = time.perf_counter() - t0

        out_path = os.path.abspath(args.out)
        with open(out_path, "w", encoding="utf-8", newline="") as f:
            f.write(f"HWND: 0x{hwnd:X}\nTitle: {title}\nNodes visited: {visited}\nTruncated: {truncated}\nElapsed: {elapsed:.2f}s\n\n")
            f.write(content)

        print(f"Visited {visited} nodes in {elapsed:.2f}s (truncated={truncated}) -> {out_path}")
        print(f"Collected {len(content)} chars across {len(content.splitlines())} lines.")
    finally:
        try:
            comtypes.CoUninitialize()
        except Exception:
            pass


if __name__ == "__main__":
    main()