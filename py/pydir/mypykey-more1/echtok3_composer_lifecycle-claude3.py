# -*- coding: utf-8 -*-
import os

DUMP_DIR = r"V:\udc64x"
MY_PID = os.getpid()
dumped_windows = set()
import win32gui
import win32process
import win32con
import win32api
import ctypes
from ctypes import wintypes
import threading
import time
from datetime import datetime
import traceback
import comtypes.stream
import uiautomation as auto
import comtypes
from dataclasses import dataclass, field
from typing import List, Tuple, Dict, Optional

STATE_LOCK = threading.RLock()
UIA_ELEMENT_UNAVAILABLE = 0x80040201  # UIA_E_ELEMENTNOTAVAILABLE
RPC_E_DISCONNECTED = 0x80010108
RPC_S_SERVER_UNAVAILABLE = 0x800706BA
LIFECYCLE_POLL_SECONDS = 0.35


import sys
import win32api
import win32event
import winerror
import platform
_SINGLE_INSTANCE_MUTEX = None

def ensure_single_instance(name="Global\\jcxkeylog2_single_instance_mutex"):
    global _SINGLE_INSTANCE_MUTEX
    if platform.system() != "Windows":
        return
    _SINGLE_INSTANCE_MUTEX = win32event.CreateMutex(None, False, name)
    if win32api.GetLastError() == winerror.ERROR_ALREADY_EXISTS:
        sys.exit(0)
from pathlib import Path
def _script_log_dir() -> Path:
    """Return (and create if needed) the log directory next to script or exe."""
    if getattr(sys, "frozen", False):
        target = Path(sys.executable).resolve()
    else:
        target = Path(__file__).resolve()
    log_dir = target.parent / f"{target.name}_output"
    log_dir.mkdir(parents=True, exist_ok=True)
    return log_dir

def get_dump_dir() -> str:
    return str(_script_log_dir())

def get_log_filepath() -> str:
    return str(_script_log_dir() / "keyfile.txt")


# ============================================================
# Configuration
# ============================================================

LOG_FILE = r"V:\udc64x\keyfile.txt"
running = True
user32 = ctypes.windll.user32

MAX_TEXT_LEN     = 8000000      # ignore controls larger than this
MAX_LIST_A_SIZE  = 400000      # keep only newest N segments per control
MAX_SEGMENT_LEN  = 200000       # truncate very long deltas

# Process names we never want to track
CONSOLE_PROCESSES = {
    "cmd.exe", "bash.exe", "powershell.exe", "pwsh.exe",
    "conhost.exe", "windowsterminal.exe", "wt.exe",
    "mintty.exe", "git-bash.exe", "python.exe", "pythonw.exe"
}

# ============================================================
# Per-control state
# ============================================================

@dataclass
class Segment:
    pos: int
    text: str

@dataclass
class ControlState:
    last_text: str = ""
    list_A: List[Segment] = field(default_factory=list)
    title: str = ""
    # Keep the actual UIA element proxy. Its lifetime is independent of
    # the browser's top-level HWND and can end while the browser stays open.
    uia_element: object = None
    runtime_id: tuple = None
    dumped: bool = False

control_states: Dict[tuple, ControlState] = {}
current_key: tuple = None


def dump_control_state(key: tuple, state: ControlState, reason: str):
    """Save the last successfully captured full text for one control lifetime."""
    if state.dumped:
        return

    state.dumped = True
    ts_now = datetime.now()
    ts_file = ts_now.strftime("%Y%m%d_%H%M%S_%f")
    ts_human = ts_now.strftime("%Y-%m-%d %H:%M:%S")
    dump_path = os.path.join(get_dump_dir(), f"{ts_file}.txt")

    header = (
        f"=== COMPOSER / CONTROL LIFETIME ENDED ===\n"
        f"Timestamp : {ts_human}\n"
        f"Reason    : {reason}\n"
        f"Control   : {key}\n"
        f"Title     : {state.title}\n"
        f"Length    : {len(state.last_text)}\n"
        f"=== TEXT ===\n"
    )
    body = state.last_text

    print("\n" + header + body + "\n==========================")

    try:
        with open(dump_path, "w", encoding="utf-8") as f:
            f.write(header)
            f.write(body)
            if state.list_A:
                f.write("\n\n=== SEGMENTS (list_A) ===\n")
                for seg in sorted(state.list_A, key=lambda s: s.pos):
                    f.write(f"pos={seg.pos}  {repr(seg.text)}\n")
        print(f"[LIFECYCLE] Saved dump to: {dump_path}")
        log_to_file(f"[LIFECYCLE DUMP] reason={reason} path={dump_path}")
    except Exception as e:
        # Allow a later retry if the disk write itself failed.
        state.dumped = False
        print(f"Dump file error: {e}")


def dump_closed_window(key: tuple, state: ControlState):
    # Retain the old entry point/name for compatibility.
    dump_control_state(key, state, "top-level window HWND became invalid")


def _exception_hresult(exc) -> Optional[int]:
    """Extract a COM HRESULT without assuming every exception means removal."""
    value = getattr(exc, "hresult", None)
    if value is None and getattr(exc, "args", None):
        first = exc.args[0]
        if isinstance(first, int):
            value = first
    if isinstance(value, int):
        return value & 0xFFFFFFFF
    return None


def _is_element_lifetime_error(exc) -> bool:
    hr = _exception_hresult(exc)
    return hr in {
        UIA_ELEMENT_UNAVAILABLE,
        RPC_E_DISCONNECTED,
        RPC_S_SERVER_UNAVAILABLE,
    }


def _probe_uia_element(element):
    """
    Return (valid, reason).
    A successful Current Name read means the UIA proxy is still callable.
    Generic/provider errors are NOT treated as destruction; only known
    element-unavailable/disconnected HRESULTs trigger a dump.
    """
    try:
        _ = element.Name
        return True, ""
    except Exception as exc:
        if _is_element_lifetime_error(exc):
            return False, f"UIA element became unavailable (HRESULT={_exception_hresult(exc):08X})"
        return None, f"temporary/ambiguous UIA probe error: {exc}"


def check_closed_windows():
    """Legacy top-level HWND check; now complements per-element lifecycle checks."""
    while running:
        try:
            with STATE_LOCK:
                items = list(control_states.items())
            for key, state in items:
                if state.dumped:
                    continue
                hwnd = key[0]
                if hwnd and hwnd not in dumped_windows:
                    try:
                        valid = bool(win32gui.IsWindow(hwnd))
                    except Exception:
                        valid = True
                    if not valid:
                        dumped_windows.add(hwnd)
                        dump_control_state(key, state, "top-level window HWND became invalid")
        except Exception as exc:
            print(f"check_closed_windows error: {exc}")
        time.sleep(0.5)


def check_invalid_composer_elements():
    """
    Poll retained UIA element proxies, not focus.
    Losing focus / switching tabs does not itself cause a dump.
    """
    while running:
        try:
            comtypes.CoInitialize()
            with STATE_LOCK:
                items = list(control_states.items())

            for key, state in items:
                if state.dumped or state.uia_element is None:
                    continue

                valid, reason = _probe_uia_element(state.uia_element)
                if valid is False:
                    print(f"[LIFECYCLE] Composer/control ended: {key}")
                    dump_control_state(key, state, reason)
                elif valid is None:
                    # Do not dump on transient accessibility/provider failures.
                    pass
        except Exception as exc:
            print(f"check_invalid_composer_elements error: {exc}")
        finally:
            try:
                comtypes.CoUninitialize()
            except Exception:
                pass
        time.sleep(LIFECYCLE_POLL_SECONDS)


def _process_name(pid: int) -> str:
    if not pid:
        return ""
    try:
        import psutil
        return psutil.Process(pid).name().lower()
    except Exception:
        pass
    try:
        handle = win32api.OpenProcess(0x1000, False, pid)
        try:
            buf = ctypes.create_unicode_buffer(260)
            size = ctypes.c_uint(260)
            if ctypes.windll.kernel32.QueryFullProcessImageNameW(
                handle, 0, buf, ctypes.byref(size)
            ):
                return os.path.basename(buf.value).lower()
        finally:
            win32api.CloseHandle(handle)
    except Exception:
        pass
    return ""
CONSOLE_CLASSES = {
    "consolewindowclass",
    "cascadia_hosting_window_class",
    "pseudoconsolewindow",
}

def get_uia_runtime_id(control):
    """Return UIA RuntimeId when the provider exposes it; otherwise None."""
    try:
        value = control.GetRuntimeId()
        if value:
            return tuple(int(x) for x in value)
    except Exception:
        pass
    return None


def get_control_key(focused) -> tuple:
    try:
        top = focused.GetTopLevelControl()
        win_hwnd = getattr(top, "NativeWindowHandle", 0) or 0
        ctrl_hwnd = getattr(focused, "NativeWindowHandle", 0) or 0
        pid = 0
        try:
            _, pid = win32process.GetWindowThreadProcessId(win_hwnd)
        except Exception:
            pass
        proc_name = _process_name(pid)
        title = (top.Name or "")[:60]
        cls = ""
        if win_hwnd:
            try:
                cls = win32gui.GetClassName(win_hwnd) or ""
            except Exception:
                pass
        runtime_id = get_uia_runtime_id(focused)
        # Keep the original first six fields intact; append element identity.
        return (win_hwnd, ctrl_hwnd, pid, proc_name, title, cls, runtime_id)
    except Exception:
        return (0, 0, 0, "unknown", "unknown", "", None)

def is_console_process(key: tuple) -> bool:
    if not key or len(key) < 6:
        return False
    pid, proc, cls = key[2], str(key[3]).lower(), str(key[5]).lower()
    if pid and pid == MY_PID:
        return True
    if cls in CONSOLE_CLASSES:
        return True
    if proc and proc != "unknown":
        return any(c in proc for c in CONSOLE_PROCESSES)
    return False   # unknown name + not a console class → allow Edge

# ============================================================
# Text helpers
# ============================================================

# ---------- Win32 / COM helpers (fix: Notepad 4096 cap, Word 2007) ----------
_WM_GETTEXT       = 0x000D
_WM_GETTEXTLENGTH = 0x000E
_EM_GETSEL        = 0x00B0
_SMTO_ABORTIFHUNG = 0x0002
_NOTEPAD_EDIT_CLASSES = {"edit", "richeditd2dpt", "richedit50w", "richedit20w"}
_RPC_RETRY_HRESULTS = (-2147418111, -2147417846)  # CALL_REJECTED, SERVERCALL_RETRYLATER
UIA_TEXT_SOURCES = ("TextPattern", "ValuePattern", "WM_GETTEXT", "WordCOM")

DEBUG_WORD = True          # print what Word 2007 exposes (set False when it works)
_word_dbg_last = 0.0
_word_err = ""

_word_dbg_show = False

def _dbg_word(msg, first=False, tag="WORD"):
    """Throttle per poll: only the first line of a poll decides; the rest follow it."""
    global _word_dbg_last, _word_dbg_show
    if not DEBUG_WORD:
        return
    if first:
        now = time.time()
        _word_dbg_show = (now - _word_dbg_last >= 2.0)
        if _word_dbg_show:
            _word_dbg_last = now
    if _word_dbg_show:
        print(f"[{tag}-DBG] " + msg)

_user32_cache = None
def _user32():
    global _user32_cache
    if _user32_cache is None:
        u = ctypes.WinDLL("user32", use_last_error=True)
        u.SendMessageTimeoutW.argtypes = [
            wintypes.HWND, wintypes.UINT, wintypes.WPARAM, wintypes.LPARAM,
            wintypes.UINT, wintypes.UINT, ctypes.POINTER(ctypes.c_size_t),
        ]
        u.SendMessageTimeoutW.restype = ctypes.c_size_t
        _user32_cache = u
    return _user32_cache

def _send_timeout(hwnd, msg, wparam=0, lparam=0, timeout_ms=800):
    """SendMessage that cannot hang on a frozen target. Returns int or None."""
    res = ctypes.c_size_t(0)
    ok = _user32().SendMessageTimeoutW(
        hwnd, msg, wparam, lparam, _SMTO_ABORTIFHUNG, timeout_ms, ctypes.byref(res)
    )
    return res.value if ok else None

def get_text_win32(hwnd):
    """Full text of a standard Edit/RichEdit control via WM_GETTEXT (no 4 KB cap)."""
    if not hwnd:
        return None
    n = _send_timeout(hwnd, _WM_GETTEXTLENGTH)
    if not n or n > MAX_TEXT_LEN:
        return None
    buf = ctypes.create_unicode_buffer(n + 1)
    got = _send_timeout(hwnd, _WM_GETTEXT, n + 1, ctypes.addressof(buf), timeout_ms=3000)
    if not got:
        return None
    return buf.value

def get_caret_win32(hwnd):
    try:
        s = ctypes.c_uint32(0)
        e = ctypes.c_uint32(0)
        if _send_timeout(hwnd, _EM_GETSEL, ctypes.addressof(s), ctypes.addressof(e)) is None:
            return None
        return int(s.value)
    except Exception:
        return None

def _top_info(focused):
    """(top_hwnd, top_class_lower, process_name_lower) for the focused control."""
    try:
        top = focused.GetTopLevelControl()
        top_hwnd = getattr(top, "NativeWindowHandle", 0) or 0
        cls = (win32gui.GetClassName(top_hwnd) or "").lower() if top_hwnd else ""
        pid = 0
        if top_hwnd:
            try:
                _, pid = win32process.GetWindowThreadProcessId(top_hwnd)
            except Exception:
                pass
        if not pid:
            pid = getattr(focused, "ProcessId", 0) or 0
        return top_hwnd, cls, _process_name(pid)
    except Exception:
        return 0, "", ""

def _find_notepad_edit(focused, top_hwnd):
    """Edit/RichEdit HWND behind the focused Notepad document, or 0."""
    try:
        h = getattr(focused, "NativeWindowHandle", 0) or 0
        if h and (win32gui.GetClassName(h) or "").lower() in _NOTEPAD_EDIT_CLASSES:
            return h
        # Only search children when focus really is the document area.
        if getattr(focused, "ControlTypeName", "") not in ("DocumentControl", "EditControl"):
            return 0
        found = []
        def cb(ch, _):
            try:
                if (win32gui.GetClassName(ch) or "").lower() in _NOTEPAD_EDIT_CLASSES \
                        and win32gui.IsWindowVisible(ch):
                    found.append(ch)
            except Exception:
                pass
            return True
        win32gui.EnumChildWindows(top_hwnd, cb, None)
        return found[0] if found else 0
    except Exception:
        return 0

def get_word_text(top_hwnd):
    """(text, caret) from the running Word via COM; works for Word 2007+."""
    global _word_err
    try:
        import pythoncom
        import win32com.client
    except Exception as ex:
        _word_err = f"import failed: {ex!r}"
        return None
    for _ in range(3):
        try:
            app = win32com.client.GetActiveObject("Word.Application")
            try:
                aw = app.ActiveWindow.Hwnd           # Word 2010+; AttributeError on 2007
                if aw and top_hwnd and win32gui.GetAncestor(aw, win32con.GA_ROOT) != top_hwnd:
                    _word_err = "ActiveWindow belongs to a different top-level window"
                    return None                      # another Word instance is focused
            except Exception:
                pass
            text = app.ActiveDocument.Content.Text or ""
            caret = None
            try:
                caret = int(app.Selection.Start)
            except Exception:
                pass
            _word_err = ""
            return text, caret
        except pythoncom.com_error as e:
            _word_err = f"com_error {e!r}"
            if getattr(e, "hresult", None) in _RPC_RETRY_HRESULTS:
                time.sleep(0.05)
                continue
            return None
        except Exception as e:
            _word_err = f"{type(e).__name__}: {e}"
            return None
    return None

def _uia_text_and_caret(focused):
    try:
        tp = focused.GetTextPattern()
        if tp:
            text = tp.DocumentRange.GetText(-1) or ""
            caret = None
            try:
                sel = tp.GetSelection()
                if sel:
                    caret = sel[0].Start
            except Exception:
                pass
            return text, caret, "TextPattern"
    except Exception:
        pass

    try:
        vp = focused.GetValuePattern()
        if vp:
            return (vp.Value or ""), None, "ValuePattern"
    except Exception:
        pass

    try:
        return (focused.Name or ""), None, "Name"
    except Exception:
        return "", None, "None"


def get_text_and_caret(focused):
    top_hwnd, top_cls, proc = _top_info(focused)

    # 1) Notepad: UIA text provider caps at 4096 chars -> ask the edit control directly.
    if top_cls == "notepad" or proc == "notepad.exe":
        h = _find_notepad_edit(focused, top_hwnd)
        try:
            hcls = win32gui.GetClassName(h) if h else ""
        except Exception:
            hcls = "?"
        _dbg_word(f"top_cls={top_cls!r} proc={proc!r} edit_hwnd={h} edit_cls={hcls!r}",
                  first=True, tag="NOTEPAD")
        if h:
            t = get_text_win32(h)
            _dbg_word(f"WM_GETTEXT -> {'None' if t is None else len(t)}", tag="NOTEPAD")
            if t is not None:
                return t, get_caret_win32(h), "WM_GETTEXT"

    # 2) UIA (works for Word 2013+/Office 16 and most other apps).
    text, caret, source = _uia_text_and_caret(focused)

    # 3) Word 2007/2010 has no UIA TextPattern -> use Word's object model.
    try:
        fcls = (focused.ClassName or "").lower()
    except Exception:
        fcls = ""
    is_word = (top_cls == "opusapp" or proc == "winword.exe"
               or fcls in ("_wwg", "_wwb", "_wwf", "_wwn"))
    if is_word:
        _dbg_word(f"focused cls={fcls!r} top_cls={top_cls!r} proc={proc!r} "
                  f"uia_source={source} uia_len={len(text or '')}", first=True)
        if source != "TextPattern" or not text:
            r = get_word_text(top_hwnd)
            if r is not None:
                _dbg_word(f"COM ok: len={len(r[0])} caret={r[1]}")
                return r[0], r[1], "WordCOM"
            _dbg_word(f"COM FAILED: {_word_err}")

    return text, caret, source

def find_change(old: str, new: str) -> Tuple[int, str, str]:
    if old == new:
        return 0, "", ""

    i = 0
    min_len = min(len(old), len(new))
    while i < min_len and old[i] == new[i]:
        i += 1

    j = 0
    while j < min_len - i and old[-(j + 1)] == new[-(j + 1)]:
        j += 1

    deleted  = old[i : len(old) - j]
    inserted = new[i : len(new) - j]
    return i, deleted, inserted

def apply_change(state: ControlState, pos: int, deleted: str, inserted: str):
    delta_len = len(inserted) - len(deleted)

    if delta_len != 0:
        for seg in state.list_A:
            if seg.pos > pos:
                seg.pos += delta_len

    if inserted and not deleted:
        state.list_A.append(Segment(pos=pos, text=inserted))
        msg = f"[INSERT] pos={pos}  text={repr(inserted)}"
        print(msg)
        log_to_file(msg)
    elif deleted and not inserted:
        msg = f"[DELETE] pos={pos}  len={len(deleted)}  text={repr(deleted)}"
        print(msg)
        log_to_file(msg)
    elif deleted and inserted:
        state.list_A.append(Segment(pos=pos, text=inserted))
        msg = f"[REPLACE] pos={pos}  del={repr(deleted)}  ins={repr(inserted)}"
        print(msg)
        log_to_file(msg)

    # hard limit per control
    if len(state.list_A) > MAX_LIST_A_SIZE:
        state.list_A[:] = state.list_A[-MAX_LIST_A_SIZE // 2 :]

# ============================================================
# Core tracking
# ============================================================

def grab_and_track():
    global current_key
    initialized_com = False
    try:
        comtypes.CoInitialize()
        initialized_com = True
        focused = auto.GetFocusedControl()
        if not focused:
            return

        key = get_control_key(focused)

        # ===== NEVER track consoles =====
        if is_console_process(key):
            return

        # Only treat controls exposing a real text/value pattern as text
        # composers. A button's accessible Name is not a composer document.
        current_text, caret, source = get_text_and_caret(focused)
        if source not in UIA_TEXT_SOURCES:
            return

        runtime_id = key[6] if len(key) > 6 else None

        with STATE_LOCK:
            state = control_states.get(key)
            # If the same key has already ended, treat this as a new lifetime.
            if state is None or state.dumped:
                state = ControlState(
                    title=key[4] if len(key) > 4 else "",
                    uia_element=focused,
                    runtime_id=runtime_id,
                )
                control_states[key] = state
                print(f"[NEW CONTROL] pid={key[2]} proc={key[3][:40]} runtime_id={runtime_id}")
                log_to_file(f"[NEW CONTROL] {key}")
            else:
                # Refresh the proxy while it is known to be the currently
                # focused instance of this element.
                state.uia_element = focused
                if runtime_id is not None:
                    state.runtime_id = runtime_id

            current_key = key

            if current_text is None:
                return

            if len(current_text) > MAX_TEXT_LEN:
                print(f"[SKIP] text too large ({len(current_text)} chars)")
                return

            # First successful non-empty capture establishes the baseline.
            if state.last_text == "":
                if current_text:
                    state.last_text = current_text
                    print(f"[BASELINE] {key[2]} len={len(current_text)} source={source}")
                    log_to_file(f"[BASELINE] {key} len={len(current_text)}")
                return

            if current_text == state.last_text:
                return

            pos, deleted, inserted = find_change(state.last_text, current_text)

            if len(inserted) > MAX_SEGMENT_LEN:
                inserted = inserted[:MAX_SEGMENT_LEN] + "…(truncated)"
            if len(deleted) > MAX_SEGMENT_LEN:
                deleted = deleted[:MAX_SEGMENT_LEN] + "…(truncated)"

            if deleted or inserted:
                apply_change(state, pos, deleted, inserted)

            state.last_text = current_text

    except Exception as e:
        print(f"grab_and_track error: {e}")
        traceback.print_exc()
    finally:
        if initialized_com:
            try:
                comtypes.CoUninitialize()
            except Exception:
                pass


def dump_list_A():
    global current_key

    if current_key is None or current_key not in control_states:
        print("No active control tracked.")
        return

    with STATE_LOCK:
        state = control_states[current_key]

    current_text = ""
    source = "N/A"
    try:
        comtypes.CoInitialize()
        focused = auto.GetFocusedControl()
        
        
        key = get_control_key(focused)

        # ===== NEVER track consoles =====
        if is_console_process(key):
            #pass
            return
            
            
        if focused:
            current_text, caret, source = get_text_and_caret(focused)
    except Exception as e:
        current_text = f"<error: {e}>"
    finally:
        try:
            comtypes.CoUninitialize()
        except Exception:
            pass

    print("\n" + "=" * 70)
    print(f"Control : {current_key}")
    print(f"Title   : {state.title}")
    print("\n===== last_text (previous) =====")
    #print(repr(state.last_text))
    print("----- length:", len(state.last_text))

    print("\n===== current_text (now) =====")
    #print(repr(current_text))
    print("----- length:", len(current_text), "  source:", source)

    print("\n===== list_A (sorted by pos) =====")
    sorted_list = sorted(state.list_A, key=lambda s: s.pos)
    if not sorted_list:
        print("  (empty)")
    else:
        for seg in sorted_list:
            print(f"  pos={seg.pos:5d}  {repr(seg.text)}")
    print("=" * 70 + "\n")

    log_to_file("=== dump (Ctrl+Enter) ===")
    log_to_file(f"Control: {current_key}")
    #log_to_file(f"last_text  ({len(state.last_text)}): {repr(state.last_text)}")
    #log_to_file(f"current_text ({len(current_text)}): {repr(current_text)}")
    for seg in sorted_list:
        log_to_file(f"  pos={seg.pos:5d}  {repr(seg.text)}")

def log_to_file(text: str):
    timestamp = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    log_file = get_log_filepath()
    try:
        with open(log_file, 'a', encoding='utf-8') as f:
            f.write(f"[{timestamp}] {text}\n")
    except Exception as e:
        print(f"Log error: {e}")

# ============================================================
# Keyboard hook
# ============================================================

LOWLEVELKEYBOARDPROC = ctypes.WINFUNCTYPE(
    ctypes.c_int, ctypes.c_int, wintypes.WPARAM, wintypes.LPARAM
)

class KBDLLHOOKSTRUCT(ctypes.Structure):
    _fields_ = [
        ("vkCode", ctypes.c_uint),
        ("scanCode", ctypes.c_uint),
        ("flags", ctypes.c_uint),
        ("time", ctypes.c_uint),
        ("dwExtraInfo", ctypes.POINTER(ctypes.c_ulong))
    ]

CARET_MOVE_KEYS = {
    win32con.VK_LEFT, win32con.VK_RIGHT, win32con.VK_UP, win32con.VK_DOWN,
    win32con.VK_HOME, win32con.VK_END,
    win32con.VK_PRIOR, win32con.VK_NEXT,
    win32con.VK_BACK, win32con.VK_DELETE,
    win32con.VK_SPACE, win32con.VK_RETURN,
}
for i in range(48, 58):          # 0-9
    CARET_MOVE_KEYS.add(i)

# One debounced capture timer prevents a new thread for every keystroke.
_capture_timer = None
_capture_timer_lock = threading.Lock()

def schedule_grab(delay=0.12):
    global _capture_timer
    with _capture_timer_lock:
        if _capture_timer is not None:
            try:
                _capture_timer.cancel()
            except Exception:
                pass
        _capture_timer = threading.Timer(delay, grab_and_track)
        _capture_timer.daemon = True
        _capture_timer.start()

@LOWLEVELKEYBOARDPROC
def low_level_keyboard_proc(nCode, wParam, lParam):
    try:
        if nCode == win32con.HC_ACTION and wParam == win32con.WM_KEYDOWN:
            kb = ctypes.cast(lParam, ctypes.POINTER(KBDLLHOOKSTRUCT)).contents
            vk = kb.vkCode

            # Ctrl+Enter → dump current control
            if vk == win32con.VK_RETURN and (user32.GetAsyncKeyState(win32con.VK_CONTROL) & 0x8000):
                dump_list_A()
                return user32.CallNextHookEx(None, nCode, wParam, ctypes.c_void_p(lParam))

            # Capture ordinary letters as well as caret/navigation keys.
            # Modifier-only presses are ignored.
            modifier_keys = {
                win32con.VK_SHIFT, win32con.VK_CONTROL, win32con.VK_MENU,
                win32con.VK_LSHIFT, win32con.VK_RSHIFT,
                win32con.VK_LCONTROL, win32con.VK_RCONTROL,
                win32con.VK_LMENU, win32con.VK_RMENU,
                win32con.VK_LWIN, win32con.VK_RWIN,
            }
            if vk not in modifier_keys:
                schedule_grab(0.12)

        return user32.CallNextHookEx(None, nCode, wParam, ctypes.c_void_p(lParam))
    except BaseException:
        return 0

# ============================================================
# Mouse hook
# ============================================================

WH_MOUSE_LL = 14
WM_LBUTTONUP = 0x0202

LOWLEVELMOUSEPROC = ctypes.WINFUNCTYPE(
    ctypes.c_int, ctypes.c_int, wintypes.WPARAM, wintypes.LPARAM
)

class MSLLHOOKSTRUCT(ctypes.Structure):
    _fields_ = [
        ("pt", wintypes.POINT),
        ("mouseData", wintypes.DWORD),
        ("flags", wintypes.DWORD),
        ("time", wintypes.DWORD),
        ("dwExtraInfo", ctypes.POINTER(ctypes.c_ulong))
    ]

@LOWLEVELMOUSEPROC
def low_level_mouse_proc(nCode, wParam, lParam):
    try:
        if nCode == win32con.HC_ACTION and wParam == WM_LBUTTONUP:
            threading.Timer(0.12, grab_and_track).start()
        return user32.CallNextHookEx(None, nCode, wParam, ctypes.c_void_p(lParam))
    except BaseException:
        return 0

# ============================================================
# Main
# ============================================================

if __name__ == "__main__":
    ensure_single_instance()


    if not ctypes.windll.shell32.IsUserAnAdmin():
        print("Please run as Administrator!")
        exit(1)

    # optional: try to import psutil for better process name
    try:
        import psutil
        print("psutil available – better process detection")
    except ImportError:
        print("psutil not installed – using limited process detection")
        print("  (pip install psutil  recommended)")

    kb_hook = None
    mouse_hook = None
    try:
        print("Installing hooks...")

        kb_hook = user32.SetWindowsHookExW(
            win32con.WH_KEYBOARD_LL,
            low_level_keyboard_proc,
            None, 0
        )
        if not kb_hook:
            raise ctypes.WinError()
        threading.Thread(target=check_closed_windows, daemon=True).start()
        threading.Thread(target=check_invalid_composer_elements, daemon=True).start()

        print("Program running... Press Ctrl+C to exit.")
        
        
        
        mouse_hook = user32.SetWindowsHookExW(
            WH_MOUSE_LL,
            low_level_mouse_proc,
            None, 0
        )
        if not mouse_hook:
            print("Warning: mouse hook failed, continuing with keyboard only")

        print("Program running... Press Ctrl+C to exit.")
        print(f"Logging to: {LOG_FILE}")
        print("[LIFECYCLE] UIA element invalidation triggers a full-text dump")
        print("[LIFECYCLE] Focus loss / tab switching alone does NOT trigger a dump")
        print("[TRACKING] Different apps / input controls are tracked separately")
        print("[TRACKING] cmd.exe / bash.exe / consoles are completely ignored")
        print("[TRACKING] Keyboard and mouse activity refresh text snapshots")
        print("[MANUAL] Ctrl+Enter → dump current control's change segments")

        msg = wintypes.MSG()
        while running:
            has_msg = user32.PeekMessageW(ctypes.byref(msg), None, 0, 0, win32con.PM_REMOVE)
            if has_msg:
                if msg.message == win32con.WM_QUIT:
                    break
                user32.TranslateMessage(ctypes.byref(msg))
                user32.DispatchMessageW(ctypes.byref(msg))
            else:
                time.sleep(0.01)

    except KeyboardInterrupt:
        print("\nCtrl+C received, shutting down...")
    except Exception as e:
        print(f"Fatal error: {e}")
        traceback.print_exc()
    finally:
        running = False
        if kb_hook:
            user32.UnhookWindowsHookEx(kb_hook)
        if mouse_hook:
            user32.UnhookWindowsHookEx(mouse_hook)
        print("Hooks removed.")
        time.sleep(0.3)
        try:
            comtypes.CoUninitialize()
        except Exception:
            pass
        print("Exit complete.")