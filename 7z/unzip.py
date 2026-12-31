
#
#
#
#python unzip_short.py a.zip C:\out

import os, shutil, sys, zipfile

MAX = 100  # max characters per directory or file name

def cut(name, is_file):
    stem, ext = os.path.splitext(name) if is_file else (name, "")
    return stem[:max(1, MAX - len(ext))].rstrip(" .") + ext

src, out = sys.argv[1], sys.argv[2]
with zipfile.ZipFile(src) as z:
    for info in z.infolist():
        parts = [p for p in info.filename.split("/") if p not in ("", ".", "..")]
        if not parts:
            continue
        last = len(parts) - 1
        parts = [cut(p, i == last and not info.is_dir()) for i, p in enumerate(parts)]
        dest = os.path.join(out, *parts)
        if info.is_dir():
            os.makedirs(dest, exist_ok=True)
            continue
        os.makedirs(os.path.dirname(dest), exist_ok=True)
        base, ext = os.path.splitext(dest)
        n = 1
        while os.path.exists(dest):   # truncation can cause collisions
            dest = f"{base}~{n}{ext}"
            n += 1
        with z.open(info) as s, open(dest, "xb") as d:
            shutil.copyfileobj(s, d)