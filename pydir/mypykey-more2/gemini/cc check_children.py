import ctypes
from ctypes import wintypes
import os

user32 = ctypes.windll.user32
kernel32 = ctypes.windll.kernel32
WNDENUMPROC = ctypes.WINFUNCTYPE(wintypes.BOOL, wintypes.HWND, ctypes.c_ssize_t)

def proc_name(hwnd):
    pid = wintypes.DWORD()
    user32.GetWindowThreadProcessId(hwnd, ctypes.byref(pid))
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

def text_of(fn, hwnd, n=256):
    buf = ctypes.create_unicode_buffer(n)
    fn(hwnd, buf, n)
    return buf.value

@WNDENUMPROC
def on_top(hwnd, _):
    if user32.IsWindowVisible(hwnd) and "baidunetdisk" in proc_name(hwnd):
        print(f"TOP HWND=0x{hwnd:X} cls={text_of(user32.GetClassNameW, hwnd)!r} title={text_of(user32.GetWindowTextW, hwnd)!r}")
        @WNDENUMPROC
        def on_child(child, _):
            print(f"  CHILD HWND=0x{child:X} vis={bool(user32.IsWindowVisible(child))} cls={text_of(user32.GetClassNameW, child)!r} title={text_of(user32.GetWindowTextW, child)!r}")
            return True
        user32.EnumChildWindows(hwnd, on_child, 0)
    return True

user32.EnumWindows(on_top, 0)