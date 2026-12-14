# jcxcliplog2.py — clipboard paste logger (factored out from jcxkeylog2.py)
# Python 3.9+ 64-bit
import pyperclip
import platform
import threading
import time
import re
import argparse
from pynput import keyboard
from pynput.keyboard import Key, KeyCode
from datetime import datetime
from pathlib import Path

# Platform-specific imports for window title
if platform.system() == "Windows":
    import win32gui
elif platform.system() == "Linux":
    from Xlib import display, X

# Global state
buffer = []
buffer_lock = threading.Lock()
file_lock = threading.Lock()
running = True
last_window_title = None
current_window_title = None

# Clipboard tracking
last_clipboard_content = None
last_clipboard_check_time = 0

CTRL_CHARS = {
    "\x16": "Ctrl+V",  # Ctrl+V
    "\x03": "Ctrl+C",  # Ctrl+C
}


def _script_log_dir() -> Path:
    """Return (and create if needed) the log directory next to this script."""
    script = Path(__file__).resolve()
    log_dir = script.parent / f"{script.name}_output"
    log_dir.mkdir(parents=True, exist_ok=True)
    return log_dir


def get_log_filepath() -> str:
    """Daily clipboard log path."""
    #return str(_script_log_dir() / f"clipfile---{datetime.now().strftime('%Y%m%d')}.txt")
    return str(_script_log_dir() / f"clipfile---.txt")


def get_active_window_title() -> str:
    """Retrieve the title of the currently active window."""
    try:
        if platform.system() == "Windows":
            hwnd = win32gui.GetForegroundWindow()
            return win32gui.GetWindowText(hwnd) or "Unknown"
        elif platform.system() == "Linux":
            d = display.Display()
            window = d.get_input_focus().focus
            name = window.get_wm_name()
            d.close()
            return name or "Unknown"
        else:
            return "Unsupported OS"
    except Exception as e:
        return f"Error: {e}"


def truncate_outermost_brackets_by_lines(
    text,
    max_lines=10,
    keep_first_lines=7,
    keep_last_lines=3,
    non_function_max_lines=20,
    non_function_keep_first_lines=14,
    non_function_keep_last_lines=6,
    print_console=False,
):
    """
    Truncate long pasted content (functions + ordinary text) so logs stay readable.
    Simplified version of the original helper.
    """
    if not text:
        return ""

    cleaned_text = "".join(
        ch for ch in text if ch in ("\n", "\r", "\t") or (32 <= ord(ch) != 127)
    )
    lines = [rl.replace("\xa0", " ") for rl in cleaned_text.splitlines()]
    n = len(lines)
    if n == 0:
        return ""

    # Cap extremely long pastes
    if n >= 500:
        lines = lines[:500]
        n = 500

    function_ranges = []
    py_pattern = re.compile(r"^[ \t]*(?:async[ \t]+)?def[ \t]+([A-Za-z_]\w*)[ \t]*\(")
    js_pattern = re.compile(
        r"^[ \t]*(?:async[ \t]+|export[ \t]+|const[ \t]+|let[ \t]+|var[ \t]+)*"
        r"(?:function[ \t]+)?([A-Za-z_$][\w$]*)[ \t]*[:=]?[ \t]*\(?"
    )

    for start, line in enumerate(lines):
        match_line = re.sub(r"[ \t]+/(?:APASTE|A\.C\.O\.P\.Y)/.*$", "", line)
        py_match = py_pattern.match(match_line)
        js_match = js_pattern.match(match_line) and (
            "{" in line or (start + 1 < n and "{" in lines[start + 1])
        )
        if not py_match and not js_match:
            continue

        if py_match:
            leading = line[: len(line) - len(line.lstrip(" \t"))]
            indent = len(leading.expandtabs(8))
            end = n
            for j in range(start + 1, n):
                candidate = lines[j]
                if not candidate.strip():
                    continue
                cand_leading = candidate[: len(candidate) - len(candidate.lstrip(" \t"))]
                if len(cand_leading.expandtabs(8)) <= indent:
                    end = j
                    break
        else:
            depth = 0
            seen_open = False
            end = n
            for j in range(start, n):
                line_no_strings = re.sub(r"//.*|/\*[\s\S]*?\*/|[\"'].*?[\"']", "", lines[j])
                for ch in line_no_strings:
                    if ch == "{":
                        depth += 1
                        seen_open = True
                    elif ch == "}":
                        depth -= 1
                if seen_open and depth <= 0:
                    end = j + 1
                    break
        function_ranges.append((start, end))

    function_ranges.sort()
    filtered = []
    for start, end in function_ranges:
        if filtered and start < filtered[-1][1]:
            continue
        filtered.append((start, end))

    function_ranges = [(s, e, i) for i, (s, e) in enumerate(filtered, 1)]

    entries = []
    covered = set()

    def add_line(idx, content, kind="normal"):
        entries.append((idx, content, kind))

    def process_function(start, end, num):
        covered.update(range(start, end))
        local = list(range(start, end))
        non_empty = [i for i in local if lines[i].strip()]
        if len(non_empty) <= max_lines:
            for i in local:
                add_line(i, f"[{num}..{i - start + 1}] {lines[i]}")
            return
        first = non_empty[:keep_first_lines]
        last = non_empty[-keep_last_lines:] if keep_last_lines else []
        kept = set(first + last)
        first_omitted = next(i for i in non_empty if i not in kept)
        omitted = sum(1 for i in non_empty if i not in kept)
        for i in local:
            prefix = f"[{num}..{i - start + 1}] "
            if i in kept:
                add_line(i, prefix + lines[i])
            elif i == first_omitted:
                add_line(i, prefix + f"... truncated lines: {omitted} ...", "marker")

    for s, e, num in function_ranges:
        process_function(s, e, num)

    ordinary = [i for i in range(n) if i not in covered]
    regions = []
    for idx in ordinary:
        if not regions or idx != regions[-1][-1] + 1:
            regions.append([idx])
        else:
            regions[-1].append(idx)

    for region in regions:
        non_empty = [i for i in region if lines[i].strip()]
        if len(non_empty) <= non_function_max_lines:
            for i in region:
                add_line(i, f"[{i + 1:4d}] {lines[i]}")
            continue
        first = non_empty[:non_function_keep_first_lines]
        last = non_empty[-non_function_keep_last_lines:] if non_function_keep_last_lines else []
        kept = set(first + last)
        first_omitted = next(i for i in non_empty if i not in kept)
        omitted = sum(1 for i in non_empty if i not in kept)
        for i in region:
            if i in kept:
                add_line(i, f"[{i + 1:4d}] {lines[i]}")
            elif i == first_omitted:
                add_line(i, f"[{i + 1:4d}] ... truncated lines: {omitted} ...", "marker")
            elif not lines[i].strip():
                add_line(i, f"[{i + 1:4d}] {lines[i]}")

    entries.sort(key=lambda e: e[0])
    return "\n".join(content for _, content, _ in entries)


def flush_buffer_to_file():
    """Write buffered paste/copy content to the daily log and clear the buffer.
    Returns True if anything was written, False otherwise.
    """
    timestamp = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    with buffer_lock:
        if not buffer:
            return False
        try:
            content = "".join(buffer)
            processed = truncate_outermost_brackets_by_lines(
                content,
                max_lines=10,
                keep_first_lines=7,
                keep_last_lines=3,
                non_function_max_lines=30,
                non_function_keep_first_lines=17,
                non_function_keep_last_lines=12,
            )
            with file_lock:
                with open(get_log_filepath(), "a", encoding="utf-8") as f:
                    for line in processed.splitlines():
                        f.write(f"{timestamp} {last_window_title} @ CLIPASTE: {line}         \n")
            buffer.clear()
            return True
        except Exception as e:
            print(f"Error writing clipboard buffer: {e}")
            return False


def poll_window_changes(interval=0.5, log_window_always=False, suppress_window=False):
    """Flush buffer when the active window changes.
    Window title line is written only if content was flushed, or if --log-window is set.
    --no-window suppresses the bare Window: line entirely.
    """
    global last_window_title
    while running:
        try:
            title = get_active_window_title()
            if title != last_window_title and title != "Unsupported OS":
                wrote = flush_buffer_to_file()
                last_window_title = title
                if 1:
                    if not suppress_window and (wrote or log_window_always):
                        ts = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
                        with file_lock:
                            with open(get_log_filepath(), "a", encoding="utf-8") as f:
                                #f.write(f"[{ts}] Window: {title}\n")
                                f.write(f"\n")
        except Exception as e:
            print(f"Error polling window: {e}")
        time.sleep(interval)


def on_press(key):
    """Capture Ctrl+V or Ctrl+C and log the current clipboard contents."""
    global last_window_title, current_window_title, last_clipboard_content

    try:
        with buffer_lock:
            if isinstance(key, KeyCode) and key.char in CTRL_CHARS:
                name = CTRL_CHARS[key.char]
                if name == "Ctrl+V" or name == "Ctrl+C":
                    current_window_title = get_active_window_title()
                    last_window_title = current_window_title
                    try:
                        time.sleep(0.05)
                        current_clip = pyperclip.paste()
                        text = (current_clip or "").strip()
                        if not text:
                            return

                        # Safety limits
                        if len(text) > 100000:
                            text = text[:100000] + "\n[TRUNCATED: Text too large]"

                        lines = text.splitlines()
                        if len(lines) >= 10:
                            lines = lines[:10]

                        sanitized = []
                        for line in lines:
                            if len(line) > 2000:
                                line = line[:2000] + " ... [LINE TRUNCATED]"
                            sanitized.append(line)

                        max_len = max((len(line) for line in sanitized), default=0)
                        marker = " /A.C.O.P.Y/" if name == "Ctrl+C" else " /APASTE/"
                        to_add = "\n".join(
                            line.ljust(max_len) + marker for line in sanitized
                        )
                        buffer.append(to_add)
                        last_clipboard_content = text
                    except Exception as paste_err:
                        buffer.append(f"[CLIPBOARD_ERROR: {str(paste_err)[:60]}]")
    except Exception as e:
        try:
            buffer.append(f"[ERROR:{str(e)[:50]}]")
        except Exception:
            pass


def parse_args():
    p = argparse.ArgumentParser(description="Clipboard copy/paste logger")
    p.add_argument(
        "--log-window",
        action="store_true",
        help="Log window title changes even when no copy/paste occurred",
    )
    p.add_argument(
        "--no-window",
        action="store_true",
        help="Never write bare 'Window:' lines (title still appears on CLIP lines)",
    )
    return p.parse_args()


def main():
    args = parse_args()
    print("Clipboard logger started. Ctrl+V and Ctrl+C will be logged.")
    print(f"Log file: {get_log_filepath()}")
    if args.no_window:
        print("Window title lines: suppressed")
    elif args.log_window:
        print("Window title lines: always")
    else:
        print("Window title lines: only when copy/paste occurred")

    poller = threading.Thread(
        target=poll_window_changes,
        args=(0.5, args.log_window, args.no_window),
        daemon=True,
    )
    poller.start()

    with keyboard.Listener(on_press=on_press) as listener:
        try:
            listener.join()
        except KeyboardInterrupt:
            pass
        finally:
            global running
            running = False
            flush_buffer_to_file()
            print("Stopped. Final flush done.")


if __name__ == "__main__":
    main()
