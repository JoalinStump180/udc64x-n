#!/usr/bin/env python3
r"""Python version of mythumbs_.cmd. Each JPG gets its source video's timestamps.
Needs mytruncate.py in the same folder, and ffmpeg + ffprobe on PATH.

  python mythumbs.py "V:\download1" *.mp4 *.webm --new       -> V:\mythumbs\download1\...
  python mythumbs.py "V:\download1" *.mp4 *.webm --inplace   -> JPGs next to each video
  Options: --dry-run, --max=N (process at most N videos)
"""
import fnmatch
import os
import subprocess
import sys

from mytruncate import fix_args, restore_times

USAGE = "usage: mythumbs.py DIR PATTERN... (--inplace | --new) [--dry-run] [--max=N]"


def duration(path):
    out = subprocess.run(
        ["ffprobe", "-v", "error", "-show_entries", "format=duration",
         "-of", "default=noprint_wrappers=1:nokey=1", path],
        capture_output=True, text=True, check=True).stdout.strip()
    return int(float(out))


def grab(src, t, jpg):
    subprocess.run(
        ["ffmpeg", "-nostdin", "-v", "error", "-y", "-ss", str(t), "-i", src,
         "-frames:v", "1", "-q:v", "2", "-update", "1", jpg],
        check=True)
    return os.path.isfile(jpg)


def main():
    args = fix_args(sys.argv[1:])
    limit = None
    flags, pos = set(), []
    for a in args:
        if a.startswith("--max="):
            limit = int(a[6:])
        elif a.startswith("--"):
            flags.add(a)
        else:
            pos.append(a)
    if (len(pos) < 2 or len(flags & {"--inplace", "--new"}) != 1
            or flags - {"--inplace", "--new", "--dry-run"}):
        sys.exit(USAGE)
    root = os.path.abspath(pos[0])
    patterns = [p.lower() for p in pos[1:]]
    if not os.path.isdir(root):
        sys.exit(f"not a directory: {root}")
    drive, _ = os.path.splitdrive(root)
    out_base = os.path.join(drive + os.sep, "mythumbs")

    done = skipped = failed = 0
    for folder, dirs, files in os.walk(root):
        dirs[:] = [d for d in dirs if os.path.normcase(os.path.join(folder, d))
                   != os.path.normcase(out_base)]
        for name in sorted(files):
            if not any(fnmatch.fnmatchcase(name.lower(), p) for p in patterns):
                continue
            if limit is not None and done >= limit:
                continue
            src = os.path.join(folder, name)
            try:
                st = os.stat(src)
                stem = os.path.splitext(name)[0]
                if "--new" in flags:       # same layout and names as the .cmd
                    rel = os.path.splitdrive(folder)[1].lstrip("\\/")
                    out = os.path.join(out_base, rel, stem[:98] + "_")
                    prefix = f"{st.st_size}__1__"
                    marker = os.path.join(out, f"OK__{st.st_size}")
                else:
                    out = folder
                    prefix = f"{name}__"
                    marker = None
                old = [os.path.join(out, f) for f in
                       (os.listdir(out) if os.path.isdir(out) else [])
                       if f.startswith(prefix) and f.endswith("[sec].jpg")]
                finished = os.path.isfile(marker) if marker else bool(old)
                if finished:               # no new frames, but fix their times
                    print(f"ALREADY: {src}")
                    if "--dry-run" not in flags:
                        for jpg in old:
                            restore_times(jpg, st)
                    skipped += 1
                    continue
                print(f"{src} -> {out}")
                if "--dry-run" in flags:
                    done += 1
                    continue
                dur = duration(src)
                times = range(7, dur + 1, max(1, dur // 10)) if dur >= 7 else [0]
                os.makedirs(out, exist_ok=True)
                made = 0
                for t in times:
                    jpg = os.path.join(out, f"{prefix}{t}[sec].jpg")
                    if grab(src, t, jpg):
                        restore_times(jpg, st)
                        made += 1
                if not made:
                    raise ValueError("no frames produced")
                if marker:
                    with open(marker, "w") as f:
                        f.write(f"OK__{st.st_size}\n")
                    restore_times(marker, st)
                done += 1
            except (OSError, ValueError, subprocess.CalledProcessError) as e:
                print(f"ERROR {src}: {e}", file=sys.stderr)
                failed += 1

    print(f"done={done} skipped={skipped} failed={failed}")
    sys.exit(1 if failed else 0)


if __name__ == "__main__":
    main()
