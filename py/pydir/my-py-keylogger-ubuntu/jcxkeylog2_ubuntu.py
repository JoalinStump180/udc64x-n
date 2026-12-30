# Ubuntu X11 adaptation of jcxkeylog2_exe.py (Python 3.9+)
import pyperclip
import platform
import threading
import time
import re
from pynput import keyboard
from pynput.keyboard import Key, KeyCode
from datetime import datetime
from pathlib import Path
# Ubuntu target: X11/Xorg (not Wayland).
if platform.system() != "Linux":
    raise RuntimeError(f"This adaptation is for Ubuntu/Linux X11, not {platform.system()}")
from Xlib import display, X
import fcntl
import os

# Global variables
buffer = []  # In-memory buffer for keystrokes
cursor_pos = 0
last_window_title = None
current_window_title = None  # Track the last active window title
buffer_lock = threading.Lock()  # Lock for thread-safe buffer access
file_lock = threading.Lock()  # Lock for thread-safe file writes
running = True  # Flag to control polling thread
ctrl_pressed = False



# We'll track the last seen clipboard content to detect real pastes
last_clipboard_content = None
last_clipboard_check_time = 0

#TODO : add code for filelocatorpro: if current window title include "found - Search:" as substring , then override the prefix "ukwrt" as "flwrt"

import sys

_SINGLE_INSTANCE_MUTEX = None       # Windows handle, retained for compatibility
_SINGLE_INSTANCE_LOCK_FILE = None  # Linux lock-file handle; keep open while running

def ensure_single_instance(name="jcxkeylog2_single_instance_mutex"):
    """Prevent a second copy for this user via an advisory Linux file lock."""
    global _SINGLE_INSTANCE_LOCK_FILE
    safe_name = re.sub(r"[^A-Za-z0-9_.-]+", "_", name).strip("_")
    runtime_dir = os.environ.get("XDG_RUNTIME_DIR") or "/tmp"
    lock_path = Path(runtime_dir) / f"{safe_name}.lock"
    _SINGLE_INSTANCE_LOCK_FILE = open(lock_path, "w", encoding="utf-8")
    try:
        fcntl.flock(_SINGLE_INSTANCE_LOCK_FILE.fileno(), fcntl.LOCK_EX | fcntl.LOCK_NB)
    except BlockingIOError:
        print("Another jcxkeylog2_ubuntu.py instance is already running.")
        sys.exit(0)

def _script_log_dir() -> Path:
    """Return (and create if needed) the log directory."""
    if getattr(sys, "frozen", False):
        base_dir = Path(sys.executable).resolve().parent
        dir_name = f"{Path(sys.executable).name}_output"
    else:
        script = Path(__file__).resolve()
        base_dir = script.parent
        dir_name = f"{script.name}_output"
    log_dir = base_dir / dir_name
    log_dir.mkdir(parents=True, exist_ok=True)
    return log_dir
def _script_log_dir2() -> Path:
    """Return (and create if needed) the log directory."""
    script = Path(__file__).resolve()
    log_dir = script.parent / f"{script.name}_output"
    log_dir.mkdir(parents=True, exist_ok=True)   # create if not exists
    return log_dir

def get_log_hash():
    """Returns the path with today's date in YYYYMMDD format."""
    return str(_script_log_dir() / f"hash---{datetime.now().strftime('%Y%m%d')}.txt")

def get_log_filepath():
    """Returns the path with today's date in YYYYMMDD format."""
    return str(_script_log_dir() / f"keyfile---{datetime.now().strftime('%Y%m%d')}.txt")

def get_active_window_title():
    """Return the active top-level X11 window title using EWMH."""
    try:
        d = display.Display()
        try:
            root = d.screen().root
            active_atom = d.intern_atom("_NET_ACTIVE_WINDOW")
            active_prop = root.get_full_property(active_atom, X.AnyPropertyType)
            if active_prop is not None and len(active_prop.value):
                window_id = int(active_prop.value[0])
                window = d.create_resource_object("window", window_id)
                utf8_atom = d.intern_atom("_NET_WM_NAME")
                name_prop = window.get_full_property(utf8_atom, X.AnyPropertyType)
                if name_prop is not None and name_prop.value:
                    value = name_prop.value
                    if isinstance(value, bytes):
                        return value.decode("utf-8", errors="replace")
                    return str(value)
                legacy_name = window.get_wm_name()
                if legacy_name:
                    return legacy_name.decode("utf-8", errors="replace") if isinstance(legacy_name, bytes) else str(legacy_name)

            # Fallback for window managers without the EWMH active-window property.
            focused = d.get_input_focus().focus
            if focused and focused not in (X.NONE, X.PointerRoot):
                legacy_name = focused.get_wm_name()
                if legacy_name:
                    return legacy_name.decode("utf-8", errors="replace") if isinstance(legacy_name, bytes) else str(legacy_name)
            return "Unknown"
        finally:
            d.close()
    except Exception as e:
        return f"Error: {e}"

import re

def truncate_inner_content(text, max_chars=300, keep_first=200, keep_last=100):
    """Truncates content inside {} or () if it exceeds max_chars characters."""
    def replacer(match):
        open_brace = match.group(1)
        inner_text = match.group(2)
        close_brace = match.group(3)
        
        if len(inner_text) > max_chars:
            truncated_inner = inner_text[:keep_first] + f' ...scomitted last {keep_last} char... ' + inner_text[-keep_last:]
            return open_brace + truncated_inner + close_brace
        return match.group(0)

    pattern = re.compile(r'(\{|\()([^}}\)]*)(\}|\))')
    return pattern.sub(replacer, text)
    
      
    
    
#GREEN = "\033[92m"
#RED = "\033[91m"
#RESET = "\033[0m"


import re

GREEN = ""
RED = ""
RESET = ""

 


def truncate_outermost_brackets_by_lines_cgpt(
    text,
    max_lines=10,
    keep_first_lines=7,
    keep_last_lines=3,
    non_function_max_lines=20,
    non_function_keep_first_lines=14,
    non_function_keep_last_lines=6,
    print_console=True,
):
    """
    Truncate detected Python/JavaScript functions and ordinary text.

    Function lines:
        [3..1] first line of the third detected function
        [3..2] second line of the third detected function

    Function and ordinary-text truncation use separate limits.

    Retained lines are green in console output.
    Truncation markers are red in console output.
    Returned text contains no ANSI color codes.
    """

    lines = text.splitlines()
    if not lines:
        return ""

    n = len(lines)
    if len(lines) >= 500:
        lines = lines[:500]

    # ---------------------------------------------------------
    # 1. Detect function ranges.
    #    Each range is (start_line, end_line_exclusive, number).
    # ---------------------------------------------------------
    function_ranges = []

    py_pattern = re.compile(
        r"^([ \t]*)(?:async[ \t]+)?def[ \t]+"
        r"([A-Za-z_]\w*)[ \t]*\("
    )

    js_pattern = re.compile(
        r"^[ \t]*(?:async[ \t]+)?function"
        r"(?:[ \t]+\*?)?[ \t]+([A-Za-z_$][\w$]*)[ \t]*\("
    )

    for start, line in enumerate(lines):
        py_match = py_pattern.match(line)
        js_match = js_pattern.match(line)

        if not py_match and not js_match:
            continue

        if py_match:
            indent_text = py_match.group(1)
            indent = len(indent_text.expandtabs(8))
            end = n

            for j in range(start + 1, n):
                candidate = lines[j]

                if not candidate.strip():
                    continue

                leading = candidate[
                    :len(candidate) - len(candidate.lstrip(" \t"))
                ]
                candidate_indent = len(leading.expandtabs(8))

                if candidate_indent <= indent:
                    end = j
                    break

        else:
            # JavaScript: count braces from the function's opening
            # line until its matching closing brace.
            depth = 0
            seen_open = False
            end = n

            for j in range(start, n):
                for ch in lines[j]:
                    if ch == "{":
                        depth += 1
                        seen_open = True
                    elif ch == "}":
                        depth -= 1

                if seen_open and depth <= 0:
                    end = j + 1
                    break

        function_ranges.append((start, end))

    # Remove duplicate or overlapping function ranges.
    function_ranges.sort()
    filtered_ranges = []

    for start, end in function_ranges:
        if filtered_ranges and start < filtered_ranges[-1][1]:
            continue
        filtered_ranges.append((start, end))

    function_ranges = [
        (start, end, number)
        for number, (start, end) in enumerate(filtered_ranges, 1)
    ]

    # ---------------------------------------------------------
    # 2. Create output entries.
    #    Each entry is (original_line_index, display_text, kind).
    #    kind is "normal" or "marker".
    # ---------------------------------------------------------
    entries = []
    covered = set()

    def add_numbered_line(index, content, kind="normal"):
        entries.append((index, content, kind))

    def process_function(start, end, function_number):
        covered.update(range(start, end))

        # Keep the function's original local line numbers.
        local_indices = list(range(start, end))
        non_empty = [
            idx for idx in local_indices
            if lines[idx].strip()
        ]

        if len(non_empty) <= max_lines:
            for idx in local_indices:
                add_numbered_line(
                    idx,
                    f"[{function_number}..{idx - start + 1}] "
                    f"{lines[idx]}",
                )
            return

        # Keep the first and last non-empty lines.
        first = non_empty[:keep_first_lines]
        last = non_empty[-keep_last_lines:] if keep_last_lines else []
        kept = set(first + last)

        first_omitted = next(
            idx for idx in non_empty if idx not in kept
        )
        omitted_count = sum(
            1 for idx in non_empty if idx not in kept
        )

        for idx in local_indices:
            local_line_number = idx - start + 1
            prefix = f"[{function_number}..{local_line_number}] "

            if idx in kept:
                add_numbered_line(idx, prefix + lines[idx])

            elif idx == first_omitted:
                add_numbered_line(
                    idx,
                    prefix + f"... truncated lines: {omitted_count} ...",
                    "marker",
                )

    for start, end, function_number in function_ranges:
        process_function(start, end, function_number)

    # ---------------------------------------------------------
    # 3. Process contiguous text outside detected functions.
    #    This uses the separate non-function truncation limits.
    # ---------------------------------------------------------
    ordinary_indices = [
        idx for idx in range(n) if idx not in covered
    ]

    # Group ordinary lines into contiguous regions.
    regions = []

    for idx in ordinary_indices:
        if not regions or idx != regions[-1][-1] + 1:
            regions.append([idx])
        else:
            regions[-1].append(idx)

    for region in regions:
        non_empty = [
            idx for idx in region if lines[idx].strip()
        ]

        if len(non_empty) <= non_function_max_lines:
            for idx in region:
                add_numbered_line(
                    idx,
                    f"[{idx + 1:4d}] {lines[idx]}",
                )
            continue

        first = non_empty[:non_function_keep_first_lines]
        last = (
            non_empty[-non_function_keep_last_lines:]
            if non_function_keep_last_lines else []
        )
        kept = set(first + last)

        first_omitted = next(
            idx for idx in non_empty if idx not in kept
        )
        omitted_count = sum(
            1 for idx in non_empty if idx not in kept
        )

        for idx in region:
            if idx in kept:
                add_numbered_line(
                    idx,
                    f"[{idx + 1:4d}] {lines[idx]}",
                )

            elif idx == first_omitted:
                add_numbered_line(
                    idx,
                    f"[{idx + 1:4d}] "
                    f"... truncated lines: {omitted_count} ...",
                    "marker",
                )

            elif lines[idx].strip():
                continue

            else:
                # Preserve blank lines in ordinary text.
                add_numbered_line(
                    idx,
                    f"[{idx + 1:4d}] {lines[idx]}",
                )

    # ---------------------------------------------------------
    # 4. Restore original source order and render.
    # ---------------------------------------------------------
    entries.sort(key=lambda entry: entry[0])

    output = []
    console = []

    for _, content, kind in entries:
        output.append(content)

        if kind == "marker":
            console.append(f"{RED}{content}{RESET}")
        else:
            console.append(f"{GREEN}{content}{RESET}")

    result = "\n".join(output)

    if print_console:
        print("\n".join(console))

    return result
    
    
    
    
    
    
def truncate_outermost_brackets_by_lines(
    text,
    max_lines=10,
    keep_first_lines=7,
    keep_last_lines=3,
    non_function_max_lines=20,
    non_function_keep_first_lines=14,
    non_function_keep_last_lines=6,
    print_console=True,
):
    """
    Robustly detects Python/JavaScript functions and ordinary text,
    normalizing whitespace and ignoring trailing paste artifacts.
    """
    if not text:
        return ""


    # 1. Strip unwanted control chars (like \x16 / Ctrl+V), keep tabs/newlines
    cleaned_text = "".join(ch for ch in text if ch in ('\n', '\r', '\t') or (ord(ch) >= 32 and ord(ch) != 127))

    # 2. Split lines and replace non-breaking spaces (\xa0) with normal spaces
    lines = [rl.replace('\xa0', ' ') for rl in cleaned_text.splitlines()]
 

 

    n = len(lines)
    if n == 0:
        return ""

    # ---------------------------------------------------------
    # 1. Flexible Function Detection Patterns
    # ---------------------------------------------------------
    function_ranges = []

    # Matches Python: def func_name(...)
    py_pattern = re.compile(
        r"^[ \t]*(?:async[ \t]+)?def[ \t]+"
        r"([A-Za-z_]\w*)[ \t]*\("
    )

    # Matches JS: function func_name(...) OR const func_name = (...) =>
    js_pattern = re.compile(
        r"^[ \t]*(?:async[ \t]+|export[ \t]+|const[ \t]+|let[ \t]+|var[ \t]+)*"
        r"(?:function[ \t]+)?([A-Za-z_$][\w$]*)[ \t]*[:=]?[ \t]*\(?"
    )

    for start, line in enumerate(lines):
        # Strip potential trailing paste tags for matching purposes
        match_line = re.sub(r'[ \t]+/APASTE/.*$', '', line)
        
        py_match = py_pattern.match(match_line)
        # For JS, check if 'function' or standard signature is present with an opening brace on the line or nearby
        js_match = js_pattern.match(match_line) and ('{' in line or (start + 1 < n and '{' in lines[start + 1]))

        if not py_match and not js_match:
            continue

        if py_match:
            indent_text = py_match.group(1) if len(py_match.groups()) > 0 and py_match.group(1) else ""
            # Fallback indent calculation
            leading = line[:len(line) - len(line.lstrip(" \t"))]
            indent = len(leading.expandtabs(8))
            end = n

            for j in range(start + 1, n):
                candidate = lines[j]
                if not candidate.strip():
                    continue
                cand_leading = candidate[:len(candidate) - len(candidate.lstrip(" \t"))]
                candidate_indent = len(cand_leading.expandtabs(8))
                if candidate_indent <= indent:
                    end = j
                    break
        else:
            # JavaScript: robust brace counting ignoring strings and comments
            depth = 0
            seen_open = False
            end = n

            for j in range(start, n):
                # Remove string literals and comments so braces inside them don't throw off depth
                line_no_strings = re.sub(r'//.*|/\*[\s\S]*?\*/|["\'].*?["\']', '', lines[j])
                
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

    # Remove overlapping ranges
    function_ranges.sort()
    filtered_ranges = []
    for start, end in function_ranges:
        if filtered_ranges and start < filtered_ranges[-1][1]:
            continue
        filtered_ranges.append((start, end))

    function_ranges = [
        (start, end, number)
        for number, (start, end) in enumerate(filtered_ranges, 1)
    ]

    # ---------------------------------------------------------
    # 2. Build Output Entries with Line Numbering
    # ---------------------------------------------------------
    entries = []
    covered = set()

    def add_numbered_line(index, content, kind="normal"):
        entries.append((index, content, kind))

    def process_function(start, end, function_number):
        covered.update(range(start, end))
        local_indices = list(range(start, end))
        non_empty = [idx for idx in local_indices if lines[idx].strip()]

        if len(non_empty) <= max_lines:
            for idx in local_indices:
                add_numbered_line(
                    idx,
                    f"[{function_number}..{idx - start + 1}] {lines[idx]}",
                )
            return

        first = non_empty[:keep_first_lines]
        last = non_empty[-keep_last_lines:] if keep_last_lines else []
        kept = set(first + last)

        first_omitted = next(idx for idx in non_empty if idx not in kept)
        omitted_count = sum(1 for idx in non_empty if idx not in kept)

        for idx in local_indices:
            local_line_number = idx - start + 1
            prefix = f"[{function_number}..{local_line_number}] "

            if idx in kept:
                add_numbered_line(idx, prefix + lines[idx])
            elif idx == first_omitted:
                add_numbered_line(
                    idx,
                    prefix + f"... truncated lines: {omitted_count} ...",
                    "marker",
                )

    for start, end, function_number in function_ranges:
        process_function(start, end, function_number)

    # ---------------------------------------------------------
    # 3. Process Ordinary Text Regions
    # ---------------------------------------------------------
    ordinary_indices = [idx for idx in range(n) if idx not in covered]
    regions = []

    for idx in ordinary_indices:
        if not regions or idx != regions[-1][-1] + 1:
            regions.append([idx])
        else:
            regions[-1].append(idx)

    for region in regions:
        non_empty = [idx for idx in region if lines[idx].strip()]

        if len(non_empty) <= non_function_max_lines:
            for idx in region:
                add_numbered_line(idx, f"[{idx + 1:4d}] {lines[idx]}")
            continue

        first = non_empty[:non_function_keep_first_lines]
        last = non_empty[-non_function_keep_last_lines:] if non_function_keep_last_lines else []
        kept = set(first + last)

        first_omitted = next(idx for idx in non_empty if idx not in kept)
        omitted_count = sum(1 for idx in non_empty if idx not in kept)

        for idx in region:
            if idx in kept:
                add_numbered_line(idx, f"[{idx + 1:4d}] {lines[idx]}")
            elif idx == first_omitted:
                add_numbered_line(
                    idx,
                    f"[{idx + 1:4d}] ... truncated lines: {omitted_count} ...",
                    "marker",
                )
            elif not lines[idx].strip():
                add_numbered_line(idx, f"[{idx + 1:4d}] {lines[idx]}")

    entries.sort(key=lambda entry: entry[0])

    output = []
    console = []

    for _, content, kind in entries:
        output.append(content)
        if kind == "marker":
            console.append(f"{RED}{content}{RESET}")
        else:
            console.append(f"{GREEN}{content}{RESET}")

    result = "\n".join(output)

    if print_console:
        print("\n".join(console))

    return result
      
def flush_buffer_to_file(file_path):
    """Write the buffer content to the file and clear the buffer."""
    timestamp = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    with buffer_lock:
        if buffer:
            try:
                with file_lock:
                    with open(get_log_filepath(), 'a', encoding='utf-8') as logKey:
                        # 1. Join buffer into a single string
                        content = ''.join(buffer)
                        
                        # 2. Apply your outermost bracket/parenthesis truncation rule to the whole content
                        processed_content = truncate_outermost_brackets_by_lines(content, max_lines=10, keep_first_lines=7, keep_last_lines=3,
                        non_function_max_lines=30,
                        non_function_keep_first_lines=17,
                        non_function_keep_last_lines=12,
                        )
                        
                        # 3. Split into lines and write out with your formatting
                        for line in processed_content.splitlines():
                            logKey.write(f'UKWRT: {line}                  {timestamp} {last_window_title} \n')
                            
                buffer.clear()
            except Exception as e:
                print(f"Error writing buffer to file: {e}")

def poll_window_changes(file_path, interval=0.5):
    """Poll for active window changes and log them."""
    global last_window_title
    while running:
        try:
            current_window_title = get_active_window_title()
            if current_window_title != last_window_title and current_window_title != "Unsupported OS":
                # Flush buffer and log new window title
                flush_buffer_to_file(get_log_filepath())
                timestamp = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
                with file_lock:
                    with open(get_log_filepath(), 'a', encoding='utf-8') as logKey:
                        logKey.write(f"[{timestamp}] Window: {current_window_title}\n")
                last_window_title = current_window_title
        except Exception as e:
            print(f"Error polling window: {e}")
        time.sleep(interval)


def _ctrl_down():
    return bool(pressed_modifiers & {Key.ctrl, Key.ctrl_l, Key.ctrl_r})
def delete_word_left():
    """Drop token + trailing spaces back to previous \\b."""
    if not buffer:
        return
    i = len(buffer) - 1
    while i >= 0 and buffer[i] in (' ', '\t'):
        i -= 1
    while i >= 0 and buffer[i] != '\b':
        i -= 1
    cut = i if (i >= 0 and buffer[i] == '\b') else i + 1
    if cut < 0:
        cut = 0
    del buffer[cut:]











def move_to_word_start_left():
    global cursor_pos
    pos = cursor_pos
    if pos == 0:
        return
    while pos > 0 and buffer[pos - 1] == ' ':
        pos -= 1
    while pos > 0 and buffer[pos - 1] != ' ':
        pos -= 1
    cursor_pos = pos

def move_to_word_start_right():
    global cursor_pos
    pos = cursor_pos
    n = len(buffer)
    if pos == n:
        return
    while pos < n and buffer[pos] != ' ':
        pos += 1
    while pos < n and buffer[pos] == ' ':
        pos += 1
    cursor_pos = pos

def get_current_and_previous_line():
    """Returns (current_line_content, previous_line_content) as strings"""
    text = ''.join(buffer)
    lines = text.split('\n')
    
    if not lines:
        return "", ""
    
    # If cursor is exactly at end → current line is the last one (possibly empty)
    if cursor_pos == len(buffer):
        current = lines[-1]
        prev = lines[-2] if len(lines) >= 2 else ""
        return current, prev
    
    # Find which line the cursor is in
    cumulative = 0
    for i, line in enumerate(lines):
        line_len = len(line) + 1  # +1 for the \n (except possibly last line)
        if cumulative + len(line) >= cursor_pos:
            # Cursor is in this line
            current = line[:cursor_pos - cumulative]
            prev = lines[i-1] if i > 0 else ""
            return current, prev
        cumulative += line_len
    
    # Fallback (shouldn't reach here)
    return lines[-1] if lines else "", ""
    
def on_release(key):
    global ctrl_pressed
    if key in (keyboard.Key.ctrl, keyboard.Key.ctrl_l, keyboard.Key.ctrl_r):
        ctrl_pressed = False

# ── Debug printer (optional) ────────────────────────────────
def debug_buffer_printer():
    import time
    while running:
        time.sleep(6)
        with buffer_lock:
            text = ''.join(buffer)
            print(f"DEBUG buffer ({len(text)} chars, cursor={cursor_pos}):")
            print(repr(text[-180:]) if len(text) > 180 else repr(text))
            print("-" * 70)







CTRL_CHARS = {
    '\x12': "Ctrl+R",   # Ctrl + R
    '\x14': "Ctrl+T",   # Ctrl + T
    '\x19': "Ctrl+Y",   # Ctrl + Y
    '\x05': "Ctrl+E",   # Ctrl + E
    '\x16': "Ctrl+V",   # Ctrl + V  ← new
}

 












def on_press(key):
    """
    Handle key press events + detect clipboard pastes
    """
    global running, last_clipboard_content, last_clipboard_check_time,last_window_title, current_window_title
    
    current_time = time.time()

    try:
        with buffer_lock:

            
            # 1. Check clipboard for paste (once every ~0.4–0.8s is usually enough)
            
            if isinstance(key, KeyCode) and key.char in CTRL_CHARS:
                name = CTRL_CHARS[key.char]

                if name == "Ctrl+V":
            
            
                    
                     
                    current_window_title = get_active_window_title()
                    last_window_title = current_window_title
                    try:
                        current_clip = pyperclip.paste()
                        if 1:
                            

                            text = current_clip.strip()
                            if not text:
                                return


 
                            current_clip = pyperclip.paste()
                            text = current_clip.strip()
                            if text:
                                # 1. Optional safety check for total text length (e.g., max 100,000 total characters)
                                if len(text) > 100000:
                                    text = text[:100000] + "\n[TRUNCATED: Text too large]"

                                lines = text.splitlines()
                                
                                # 2. Limit to 500 lines max
                                if len(lines) >= 500:
                                    lines = lines[:500]
                                    
                                # 3. Truncate any individual line that is absurdly long (e.g., over 2000 characters)
                                sanitized_lines = []
                                for line in lines:
                                    if len(line) > 2000:
                                        line = line[:2000] + " ... [LINE TRUNCATED]"
                                    sanitized_lines.append(line)
                                    
                                max_len = max((len(line) for line in sanitized_lines), default=0)
                                
                                to_add = "\n".join(
                                    line.ljust(max_len) + " /APASTE/" for line in sanitized_lines
                                )
                                
                                buffer.append(to_add)

		                                  # Immediately flush paste to disk (already inside buffer_lock).
                                # Avoids losing the paste if the window title never changes.
                                timestamp = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
                                content = ''.join(buffer)
                                processed_content = truncate_outermost_brackets_by_lines(
                                    content,
                                    max_lines=10,
                                    keep_first_lines=7,
                                    keep_last_lines=3,
                                    non_function_max_lines=30,
                                    non_function_keep_first_lines=17,
                                    non_function_keep_last_lines=12,
                                )
                                with file_lock:
                                    with open(get_log_filepath(), 'a', encoding='utf-8') as logKey:
                                        for line in processed_content.splitlines():
                                            logKey.write(f'UKWRT: {line}                  {timestamp} {current_window_title} \n')
                                buffer.clear()
                            # Optional: you can also add newline after paste
                            # buffer.append('\n')

                    except Exception as paste_err:
                        # Very rare – but clipboard can be locked sometimes
                        buffer.append(f"[CLIPBOARD_ERROR: {str(paste_err)[:60]}]")
            
            
             
            # 2. Normal key handling
             
            if key == keyboard.Key.backspace:
                if buffer:
                    buffer.pop()
                return

            if key == keyboard.Key.space:
                buffer.append(' ')
                return

            if hasattr(key, 'char') and key.char is not None:
                buffer.append(key.char)
                return

            # Optional: log special keys you care about
            # You had this commented out – decide if you want it
            # special = f"[{key.name if hasattr(key, 'name') else str(key)}]"
            # buffer.append(special)

    except Exception as e:
        # Very defensive – we don't want listener to crash
        try:
            buffer.append(f"[ERROR:{str(e)[:50]}]")
        except:
            pass

    
    # Emergency stop (you had if 1==0 → disabled)
     
    # Uncomment and change condition if you want real esc-stop
    #
    # if key == keyboard.Key.esc:
    #     running = False
    #     flush_buffer_to_file(get_log_filepath())
    #     return False


# Example usage:
# listener = keyboard.Listener(on_press=on_press)
# listener.start()










def on_press1(key):
    """Handle key press events and manage buffer."""
    global running
    try:
        with buffer_lock:
            # Handle backspace in the buffer
            if key == keyboard.Key.backspace:
                if buffer:  # Remove the last entry if buffer is not empty
                    buffer.pop()
                return

            # Add key to buffer
            if key == keyboard.Key.space:
                buffer.append(' ')  # Log space as literal space
            elif hasattr(key, 'char') and key.char:
                buffer.append(key.char)  # Printable characters
            else:
                pass
                #buffer.append(f'[{key}]')  # Other special keys

    except Exception as e:
        print(f"Error processing key: {e}")

    # Stop the listener if Esc is pressed
    if 1==0:
        if key == keyboard.Key.esc:
            running = False  # Stop the polling thread
            flush_buffer_to_file(get_log_filepath())  # Flush any remaining buffer
            return False

def main():
    if platform.system() != "Linux":
        raise RuntimeError("This adaptation is intended for Ubuntu/Linux X11.")
    if os.environ.get("XDG_SESSION_TYPE", "").lower() == "wayland":
        raise RuntimeError("Wayland session detected. This script requires an X11/Xorg session.")
    if not os.environ.get("DISPLAY"):
        raise RuntimeError("DISPLAY is not set; an X11 desktop session is required.")

    print("jcxkeylog2_ubuntu.py is running in this user-started terminal.")
    print("It records keyboard input and Ctrl+V clipboard contents system-wide.")
    print("Use only on your own session; logs may contain passwords or private data.")
    print("Press Ctrl+C in this terminal to stop it.")
    ensure_single_instance()
    # Start the window polling thread
    polling_thread = threading.Thread(target=poll_window_changes, args=(get_log_filepath(), 0.5))
    polling_thread.daemon = True  # Ensure thread exits when main program exits
    polling_thread.start()

   
    with keyboard.Listener(on_press=on_press) as listener:
        listener.join()

if __name__ == "__main__":
    main()
    
    
  