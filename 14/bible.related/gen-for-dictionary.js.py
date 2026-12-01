#!/usr/bin/env python3
"""
Export the SQLite `words` table to a browser-ready JavaScript data file.

Usage:
    python gen-for-dictionary.js.py
    python gen-for-dictionary.js.py dictionary dictionary_data.js

If no paths are supplied, the script reads `dictionary` and writes
`dictionary_data.js` in the same directory as this script.
"""
import json
import sqlite3
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
INPUT_DB = Path(sys.argv[1]) if len(sys.argv) > 1 else HERE / "dictionary"
OUTPUT_JS = Path(sys.argv[2]) if len(sys.argv) > 2 else HERE / "dictionary_data.js"

def main():
    if not INPUT_DB.is_file():
        raise FileNotFoundError(f"SQLite database not found: {INPUT_DB}")

    conn = sqlite3.connect(str(INPUT_DB))
    conn.row_factory = sqlite3.Row
    try:
        # Keep every original column and preserve the source record order.
        rows = conn.execute(
            'SELECT "_id", "en_word", "bn_word", "status", "user_created" '
            'FROM "words" ORDER BY "_id"'
        ).fetchall()
        data = [dict(row) for row in rows]
    finally:
        conn.close()

    js = (
        "// Generated from SQLite table: words\n"
        f"// Records: {len(data)}\n"
        "window.DICTIONARY_DATA = "
        + json.dumps(data, ensure_ascii=False, separators=(",", ":"))
        + ";\n"
    )
    OUTPUT_JS.parent.mkdir(parents=True, exist_ok=True)
    OUTPUT_JS.write_text(js, encoding="utf-8")

    size = OUTPUT_JS.stat().st_size
    print(f"Read {len(data):,} records from: {INPUT_DB}")
    print(f"Wrote: {OUTPUT_JS}")
    print(f"Output size: {size:,} bytes ({size / 1024 / 1024:.2f} MiB)")

if __name__ == "__main__":
    main()
