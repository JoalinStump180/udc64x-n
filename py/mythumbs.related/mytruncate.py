#!/usr/bin/env python3
"""Keep only the first N% (by bytes) of matching files, recursively.

  python mytruncate.py "V:\\download1" *.mp4 *.webm 20% --inplace
  python mytruncate.py "V:\\download1" *.mp4 *.webm 20% --new
  Options: --dry-run (change nothing), --force (cut MP4s even if unplayable)
"""
import fnmatch
import os
import struct
import sys

USAGE = 'usage: mytruncate.py DIR PATTERN... N%  (--inplace | --new) [--dry-run] [--force]'


def fix_args(argv):
    """cmd/PowerShell turn "V:\\dir\\" into an unterminated quote; undo that."""
    out = []
    for a in argv:
        if '"' in a:
            head, tail = a.split('"', 1)
            out += [head] + tail.split()
        else:
            out.append(a)
    return out


def set_creation_time(path, ns):
    """Windows only: os.utime() cannot set the creation time."""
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


def restore_times(path, st):
    os.utime(path, ns=(st.st_atime_ns, st.st_mtime_ns))
    if os.name == "nt":
        set_creation_time(path, getattr(st, "st_birthtime_ns", st.st_ctime_ns))


def mp4_index_kept(path, keep):
    """True if the whole 'moov' box (the MP4 index) lies in the first `keep` bytes."""
    pos = 0
    with open(path, "rb") as f:
        while pos + 8 <= keep:
            f.seek(pos)
            size, kind = struct.unpack(">I4s", f.read(8))
            if size == 1:                      # 64-bit size follows
                size = struct.unpack(">Q", f.read(8).ljust(8, b"\0"))[0]
            if kind == b"moov":
                return size == 0 or pos + size <= keep
            if size < 8:
                break
            pos += size
    return False


def copy_head(src, dst, n):
    with open(src, "rb") as fin, open(dst, "wb") as fout:
        while n > 0:
            chunk = fin.read(min(n, 8 << 20))
            if not chunk:
                break
            fout.write(chunk)
            n -= len(chunk)


def main():
    args = fix_args(sys.argv[1:])
    flags = {a for a in args if a.startswith("--")}
    pos = [a for a in args if not a.startswith("--")]
    if (len(pos) < 3 or not pos[-1].endswith("%")
            or len(flags & {"--inplace", "--new"}) != 1
            or flags - {"--inplace", "--new", "--dry-run", "--force"}):
        sys.exit(USAGE)

    root = os.path.abspath(pos[0])
    patterns = [p.lower() for p in pos[1:-1]]
    pct = float(pos[-1][:-1])
    if not 0 < pct < 100:
        sys.exit("percentage must be between 0 and 100")
    if not os.path.isdir(root):
        sys.exit(f"not a directory: {root}")

    drive, rest = os.path.splitdrive(root)
    out_base = os.path.join(drive + os.sep, "mytruncate")
    out_root = os.path.join(out_base, rest.lstrip("\\/"))
    if os.path.normcase(root + os.sep).startswith(os.path.normcase(out_base + os.sep)):
        sys.exit("source is inside the mytruncate output folder")

    done = skipped = failed = 0
    for folder, dirs, files in os.walk(root):
        # never walk into our own output (matters when DIR is the drive root)
        dirs[:] = [d for d in dirs if os.path.normcase(os.path.join(folder, d))
                   != os.path.normcase(out_base)]
        for name in files:
            if not any(fnmatch.fnmatchcase(name.lower(), p) for p in patterns):
                continue
            src = os.path.join(folder, name)
            try:
                st = os.stat(src)              # read times BEFORE opening the file
                keep = int(st.st_size * pct / 100)
                if (name.lower().endswith((".mp4", ".m4v", ".mov"))
                        and "--force" not in flags and not mp4_index_kept(src, keep)):
                    print(f"SKIP (would not play, index not in kept part): {src}")
                    restore_times(src, st)
                    skipped += 1
                    continue
                if "--new" in flags:
                    dst = os.path.join(out_root, os.path.relpath(src, root))
                else:
                    dst = src
                print(f"{st.st_size:>14,} -> {keep:>14,}  {dst}")
                if "--dry-run" not in flags:
                    if "--new" in flags:
                        os.makedirs(os.path.dirname(dst), exist_ok=True)
                        copy_head(src, dst, keep)
                        restore_times(src, st)
                    else:
                        os.truncate(src, keep)
                    restore_times(dst, st)
                else:
                    restore_times(src, st)
                done += 1
            except OSError as e:
                print(f"ERROR {src}: {e}", file=sys.stderr)
                failed += 1

    print(f"done={done} skipped={skipped} failed={failed}")
    sys.exit(1 if failed else 0)


if __name__ == "__main__":
    main()
