# -*- coding: utf-8 -*-
import os

DUMP_DIR = r"V:\udc64x"
MY_PID = os.getpid()
dumped_windows = set()
import win32gui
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

MAX_TEXT_LEN     = 50000000     # 50 MB-character safety ceiling per control/document
MAX_LIST_A_SIZE  = 400000      # keep only newest N segments per control
MAX_SEGMENT_LEN  = 2000000      # retain up to 2M chars per individual delta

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
            _, pid = win32gui.GetWindowThreadProcessId(win_hwnd)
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

def get_text_and_caret(focused):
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


def get_word_document_text(hwnd: int = 0):
    """Best-effort full-document fallback for Word versions with weak/no UIA text support.

    Word 2007 in particular may not expose the modern UIA TextPattern surface.
    Word's own COM object model can provide ActiveDocument.Content.Text instead.
    We only accept the COM instance when its main HWND matches the focused Word
    top-level HWND, to reduce the risk of capturing another Word window's document.
    Returns (text, diagnostic_source); returns (None, reason) on failure.
    """
    try:
        import win32com.client
        app = win32com.client.GetActiveObject("Word.Application")
        try:
            app_hwnd = int(app.Hwnd)
        except Exception:
            app_hwnd = 0

        if hwnd and app_hwnd and app_hwnd != int(hwnd):
            return None, f"Word COM HWND mismatch (focused={hwnd}, app={app_hwnd})"

        doc = app.ActiveDocument
        if doc is None:
            return None, "Word COM has no ActiveDocument"
        text = doc.Content.Text or ""
        return text, "WordCOM.ActiveDocument.Content.Text"
    except Exception as exc:
        return None, f"Word COM fallback unavailable: {exc}"


def get_capture_text(focused, key):
    """Retrieve text using UIA first, then Word COM when UIA is insufficient."""
    text, caret, source = get_text_and_caret(focused)
    proc = str(key[3]).lower() if key and len(key) > 3 else ""

    # Keep Office 16's UIA TextPattern path. For Word when TextPattern is absent
    # (a likely Word 2007 case), ask Word itself for the full document text.
    if "winword" in proc and source != "TextPattern":
        word_text, word_source = get_word_document_text(key[0] if key else 0)
        if word_text is not None:
            return word_text, caret, word_source
        print(f"[WORD FALLBACK] {word_source}")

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
        current_text, caret, source = get_capture_text(focused, key)
        if source not in ("TextPattern", "ValuePattern") and not source.startswith("WordCOM"):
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
            current_text, caret, source = get_capture_text(focused, key)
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
        print(f"[LIMITS] MAX_TEXT_LEN={MAX_TEXT_LEN:,} MAX_SEGMENT_LEN={MAX_SEGMENT_LEN:,}")
        print("[WORD] UIA TextPattern preferred; Word COM full-document fallback enabled")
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