# -*- coding: utf-8 -*-
# PoC: Cycle active browser tabs (e.g. via Ctrl+Tab) and save each tab's
# UIA text to its own UTF-8 file with higher traversal/text limits.
# Usage:
#   python fetch_tabs_max_text.py msedge --tabs 3 --outdir v:\udc64x\tab_dumps
#   python fetch_tabs_max_text.py chrome --tabs 3

import argparse
import ctypes
from ctypes import wintypes
import os
import re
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

VK_CONTROL = 0x11
VK_TAB = 0x09
KEYEVENTF_KEYUP = 0x0002


def get_proc_name(hwnd: int) -> str:
    pid = wintypes.DWORD()
    user32.GetWindowThreadProcessId(hwnd, ctypes.byref(pid))
    if not pid.value:
        return ""
    h = kernel32.OpenProcess(0x1000, False, pid.value)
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


def send_ctrl_tab():
    user32.keybd_event(VK_CONTROL, 0, 0, 0)
    user32.keybd_event(VK_TAB, 0, 0, 0)
    user32.keybd_event(VK_TAB, 0, KEYEVENTF_KEYUP, 0)
    user32.keybd_event(VK_CONTROL, 0, KEYEVENTF_KEYUP, 0)


def slugify(text: str, max_len: int = 45) -> str:
    cleaned = re.sub(r'[\\/:*?"<>|\u200b]+', "_", text).strip(" ._")
    cleaned = re.sub(r"\s+", "_", cleaned)
    return (cleaned[:max_len] or "tab")


def extract_element_text(ctrl) -> str:
    chunks = []

    tp = safe_get(lambda: ctrl.GetTextPattern(), None)
    if tp is not None:
        try:
            doc_range = safe_get(lambda: tp.DocumentRange, None)
            if doc_range is not None:
                # -1 requests all available text in the range rather than a fixed cap.
                txt = doc_range.GetText(-1) or ""
                if txt.strip():
                    chunks.append(txt)
        except Exception:
            pass

    vp = safe_get(lambda: ctrl.GetValuePattern(), None)
    if vp is not None:
        val = safe_get(lambda: vp.Value, "")
        if str(val).strip():
            chunks.append(str(val))

    name = safe_get(lambda: ctrl.Name, "")
    if str(name).strip():
        chunks.append(str(name))

    return "\n".join(chunks)


def collect_tab_text(hwnd: int, max_depth: int = 35, max_nodes: int = 25000):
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

        if raw and ctype not in ("WindowControl",):
            # Keep larger blocks too, while deduplicating identical strings.
            if len(raw) <= 250000 and raw not in seen:
                seen.add(raw)
                lines.append(f"[{ctype}] {raw}")

        if depth < max_depth:
            children = safe_get(lambda: ctrl.GetChildren(), []) or []
            for ch in reversed(children):
                stack.append((ch, depth + 1))

    return "\n".join(lines), visited, truncated


def main():
    parser = argparse.ArgumentParser(description="Dump each browser tab to its own file.")
    parser.add_argument("browser", choices=["chrome", "msedge"], help="Target browser")
    parser.add_argument("--tabs", type=int, default=3, help="Number of tabs to cycle & dump")
    parser.add_argument("--outdir", default="tab_dumps", help="Output folder")
    parser.add_argument("--delay", type=float, default=0.6, help="Wait seconds after Ctrl+Tab")
    parser.add_argument("--max-depth", type=int, default=35)
    parser.add_argument("--max-nodes", type=int, default=25000)
    args = parser.parse_args()

    os.makedirs(args.outdir, exist_ok=True)
    comtypes.CoInitialize()
    try:
        hwnd = find_browser_hwnd(args.browser)
        if not hwnd:
            print(f"No visible {BROWSER_EXES[args.browser]} window found.")
            sys.exit(2)

        user32.SetForegroundWindow(hwnd)
        time.sleep(0.25)

        for idx in range(1, max(1, args.tabs) + 1):
            if idx > 1:
                send_ctrl_tab()
                time.sleep(args.delay)

            title = get_win_title(hwnd)
            print(f"[TAB {idx}/{args.tabs}] HWND=0x{hwnd:X} | Title={title!r}")
            t0 = time.perf_counter()
            content, visited, truncated = collect_tab_text(
                hwnd, max_depth=args.max_depth, max_nodes=args.max_nodes
            )
            elapsed = time.perf_counter() - t0

            fname = f"tab_{idx:02d}_{slugify(title)}.txt"
            out_path = os.path.abspath(os.path.join(args.outdir, fname))
            with open(out_path, "w", encoding="utf-8", newline="") as f:
                f.write(
                    f"Tab Index: {idx}\nHWND: 0x{hwnd:X}\nTitle: {title}\n"
                    f"Nodes visited: {visited}\nTruncated: {truncated}\nElapsed: {elapsed:.2f}s\n\n"
                )
                f.write(content)

            print(
                f"  -> {out_path} ({len(content)} chars, {visited} nodes, "
                f"truncated={truncated}, {elapsed:.2f}s)"
            )
    finally:
        try:
            comtypes.CoUninitialize()
        except Exception:
            pass


if __name__ == "__main__":
    main()