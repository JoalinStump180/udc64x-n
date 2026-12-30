#!/usr/bin/env python3
r"""Recursively copy one file timestamp onto the other (Windows).

  python myts.py "V:\download1" *.mp4 *.webm "create_ts = modified_ts"
  python myts.py "V:\download1" *.mp4 *.webm "modified_ts = create_ts"
  Add --dry-run to preview.
"""
import fnmatch
import os
import re
import sys
from datetime import datetime

USAGE = 'usage: myts.py DIR PATTERN... "create_ts = modified_ts" | "modified_ts = create_ts" [--dry-run]'


def parse(argv):
    dry = "--dry-run" in argv
    args = []
    for a in argv:
        if a == "--dry-run":
            continue
        if '"' in a:  # repairs "V:\dir\" (the \" is read as a literal quote)
            head, tail = a.split('"', 1)
            args += [head] + tail.split()
        else:
            args.append(a)
    if not args:
        sys.exit(USAGE)
    rest = " ".join(args[1:])
    m = re.search(r"(create_ts|modified_ts)\s*=\s*(create_ts|modified_ts)\s*$", rest)
    if not m or m[1] == m[2] or not rest[:m.start()].split():
        sys.exit(USAGE)
    patterns = [p.lower() for p in rest[:m.start()].split()]
    return args[0], patterns, m[1], dry


def set_creation_time(path, ns):
    import ctypes
    from ctypes import wintypes
    k = ctypes.WinDLL("kernel32", use_last_error=True)
    k.CreateFileW.restype = wintypes.HANDLE
    k.CreateFileW.argtypes = [wintypes.LPCWSTR, wintypes.DWORD, wintypes.DWORD,
                              wintypes.LPVOID, wintypes.DWORD, wintypes.DWORD,
                              wintypes.HANDLE]
    k.SetFileTime.argtypes = [wintypes.HANDLE] + [ctypes.POINTER(wintypes.FILETIME)] * 3
    k.CloseHandle.argtypes = [wintypes.HANDLE]
    handle = k.CreateFileW(path, 0x100, 7, None, 3, 0x02000000, None)
    if handle == wintypes.HANDLE(-1).value:
        raise ctypes.WinError(ctypes.get_last_error())
    try:
        v = ns // 100 + 116444736000000000
        ft = wintypes.FILETIME(v & 0xFFFFFFFF, v >> 32)
        if not k.SetFileTime(handle, ctypes.byref(ft), None, None):
            raise ctypes.WinError(ctypes.get_last_error())
    finally:
        k.CloseHandle(handle)


def main():
    root, patterns, target, dry = parse(sys.argv[1:])
    if os.name != "nt":
        sys.exit("Windows only: the creation time can't be handled this way elsewhere")
    if not os.path.isdir(root):
        sys.exit(f"not a directory: {root}")

    def show(ns):
        return f"{datetime.fromtimestamp(ns / 1e9):%Y-%m-%d %H:%M:%S}"

    done = failed = 0
    for folder, _, files in os.walk(root):
        for name in files:
            if not any(fnmatch.fnmatchcase(name.lower(), p) for p in patterns):
                continue
            path = os.path.join(folder, name)
            try:
                st = os.stat(path)
                created = getattr(st, "st_birthtime_ns", st.st_ctime_ns)
                old, new = ((created, st.st_mtime_ns) if target == "create_ts"
                            else (st.st_mtime_ns, created))
                print(f"{target}: {show(old)} -> {show(new)}  {path}")
                if not dry:
                    if target == "create_ts":
                        set_creation_time(path, new)
                    else:
                        os.utime(path, ns=(st.st_atime_ns, new))
                done += 1
            except (OSError, ValueError, OverflowError) as e:
                print(f"ERROR {path}: {e}", file=sys.stderr)
                failed += 1

    print(f"{'would change' if dry else 'changed'}={done} failed={failed}")
    sys.exit(1 if failed else 0)


if __name__ == "__main__":
    main()
