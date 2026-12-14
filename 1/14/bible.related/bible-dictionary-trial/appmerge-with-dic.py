from pathlib import Path
import re
from bs4 import BeautifulSoup, NavigableString, Tag
import shutil
import os

#BASE_DIR = Path(r"V:\udc64x\chinese_tr")
BASE_DIR = Path(__file__).resolve().parent
EN_DIR = BASE_DIR / "kj"
ZH_DIR = BASE_DIR / "guest"


# Dictionary integration:
# Put dictionary_data.js, dictionary-reader.js, and dictionary-reader.css
# in the same directory as this appmerge.py. They will be copied to BASE_DIR,
# and every generated *-ce.htm page will load them from there.
SCRIPT_DIR = Path(__file__).resolve().parent
DICTIONARY_ASSETS = (
    "dictionary_data.js",
    "dictionary-reader.js",
    "dictionary-reader.css",
)


def install_dictionary_assets() -> None:
    """Copy the dictionary runtime files to the site root (BASE_DIR)."""
    BASE_DIR.mkdir(parents=True, exist_ok=True)
    for name in DICTIONARY_ASSETS:
        source = SCRIPT_DIR / name
        if not source.is_file():
            raise FileNotFoundError(
                f"Missing dictionary asset: {source}\\n"
                "Keep the three dictionary files beside appmerge.py."
            )
        target = BASE_DIR / name
        shutil.copy2(source, target)
        print(f"Installed dictionary asset: {target}", flush=True)


def add_dictionary_to_page(soup: BeautifulSoup, output_file: Path) -> None:
    """Attach dictionary CSS/JS to a generated bilingual chapter page."""
    # Compute a relative path from this chapter file to the site root.
    rel_root = Path(os.path.relpath(BASE_DIR, output_file.parent)).as_posix()
    if not rel_root.endswith("/"):
        rel_root += "/"

    head = soup.head
    if head is None:
        head = soup.new_tag("head")
        if soup.html:
            soup.html.insert(0, head)
        else:
            soup.insert(0, head)

    css_href = f"{rel_root}dictionary-reader.css"
    if not head.find("link", href=css_href):
        css = soup.new_tag("link", rel="stylesheet", href=css_href)
        head.append(css)

    # Defer both classic scripts; their document order guarantees that the
    # dictionary data is initialized before dictionary-reader.js runs.
    body = soup.body
    script_parent = body if body is not None else soup
    data_src = f"{rel_root}dictionary_data.js"
    reader_src = f"{rel_root}dictionary-reader.js"

    if not script_parent.find("script", src=data_src):
        data_script = soup.new_tag("script", src=data_src)
        data_script["defer"] = "defer"
        script_parent.append(data_script)

    if not script_parent.find("script", src=reader_src):
        reader_script = soup.new_tag("script", src=reader_src)
        reader_script["defer"] = "defer"
        script_parent.append(reader_script)


BOOK_MAP = {
    # Pentateuch / Law (01-05)
    "01": ("GEN", "創世記"),
    "02": ("EXO", "出埃及記"),
    "03": ("LEV", "利未記"),
    "04": ("NUM", "民數記"),
    "05": ("DEU", "申命記"),
    # Historical Books (06-17)
    "06": ("JOS", "約書亞記"),
    "07": ("JDG", "士師記"),
    "08": ("RUT", "路得記"),
    "09": ("1SA", "撒母耳上"),
    "10": ("2SA", "撒母耳下"),
    "11": ("1KI", "列王紀上"),
    "12": ("2KI", "列王紀下"),
    "13": ("1CH", "歷代志上"),
    "14": ("2CH", "歷代志下"),
    "15": ("EZR", "以斯拉記"),
    "16": ("NEH", "尼希米記"),
    "17": ("EST", "以斯帖記"),
    # Wisdom & Poetry (18-22)
    "18": ("JOB", "約伯記"),
    "19": ("PSA", "詩篇"),
    "20": ("PRO", "箴言"),
    "21": ("ECC", "傳道書"),
    "22": ("SNG", "雅歌"),
    # Major Prophets (23-27)
    "23": ("ISA", "以賽亞書"),
    "24": ("JER", "耶利米書"),
    "25": ("LAM", "耶利米哀歌"),
    "26": ("EZK", "以西結書"),
    "27": ("DAN", "但以理書"),
    # Minor Prophets (28-39)
    "28": ("HOS", "何西阿書"),
    "29": ("JOL", "約珥書"),
    "30": ("AMO", "阿摩司書"),
    "31": ("OBA", "俄巴底亞書"),
    "32": ("JON", "約拿書"),
    "33": ("MIC", "彌迦書"),
    "34": ("NAM", "那鴻書"),
    "35": ("HAB", "哈巴谷書"),
    "36": ("ZEP", "西番雅書"),
    "37": ("HAG", "哈該書"),
    "38": ("ZEC", "撒迦利亞書"),
    "39": ("MAL", "瑪拉基書"),
    # Gospels & Acts (40-44)
    "40": ("MAT", "馬太福音"),
    "41": ("MRK", "馬可福音"),
    "42": ("LUK", "路加福音"),
    "43": ("JHN", "約翰福音"),
    "44": ("ACT", "使徒行傳"),
    # Pauline Epistles (45-57)
    "45": ("ROM", "羅馬書"),
    "46": ("1CO", "哥林多前書"),
    "47": ("2CO", "哥林多後書"),
    "48": ("GAL", "加拉太書"),
    "49": ("EPH", "以弗所書"),
    "50": ("PHP", "腓立比書"),
    "51": ("COL", "歌羅西書"),
    "52": ("1TH", "帖撒羅尼迦前書"),
    "53": ("2TH", "帖撒羅尼迦後書"),
    "54": ("1TI", "提摩太前書"),
    "55": ("2TI", "提摩太後書"),
    "56": ("TIT", "提多書"),
    "57": ("PHM", "腓利門書"),
    # General Epistles & Revelation (58-66)
    "58": ("HEB", "希伯來書"),
    "59": ("JAS", "雅各書"),
    "60": ("1PE", "彼得前書"),
    "61": ("2PE", "彼得後書"),
    "62": ("1JN", "約翰一書"),
    "63": ("2JN", "約翰二書"),
    "64": ("3JN", "約翰三書"),
    "65": ("JUD", "猶大書"),
    "66": ("REV", "啟示錄"),
}

CHAP_HREF_RE = re.compile(r"^(\d+)\.htm(#.*)?$", re.IGNORECASE)


def read_html_soup(path: Path) -> BeautifulSoup:
    raw = path.read_bytes()
    for enc in ("utf-8", "utf-8-sig", "cp950", "big5", "gb18030", "latin1"):
        try:
            text = raw.decode(enc)
            break
        except UnicodeDecodeError:
            continue
    return BeautifulSoup(text, "html.parser")


def extract_verse_spans_and_texts(soup: BeautifulSoup) -> list[tuple[str, Tag, str]]:
    body = soup.find(id="textBody") or soup
    results: list[tuple[str, Tag, str]] = []

    for span in body.find_all("span", class_="verse"):
        v_num = (span.get("id") or span.get_text(strip=True)).strip()
        if not v_num:
            continue

        parts: list[str] = []
        for node in span.next_siblings:
            if isinstance(node, Tag):
                if node.name == "span" and "verse" in (node.get("class") or []):
                    break
                if node.name in ("h3", "h4", "div"):
                    break
                if node.name == "br":
                    continue
                parts.append(node.get_text(" ", strip=True))
            elif isinstance(node, NavigableString):
                parts.append(str(node))

        cleaned = re.sub(r"\s+", " ", "".join(parts)).strip()
        results.append((v_num, span, cleaned))

    return results


def build_zh_lookup(zh_path: Path) -> dict[str, str]:
    if not zh_path.exists():
        return {}
    zh_soup = read_html_soup(zh_path)
    zh_map: dict[str, str] = {}
    for v_num, _, txt in extract_verse_spans_and_texts(zh_soup):
        if txt:
            zh_map[v_num] = f"{zh_map[v_num]} {txt}".strip() if v_num in zh_map else txt
    return zh_map


def rewrite_chapter_nav_links(soup: BeautifulSoup) -> None:
    """
    Updates relative chapter links like '2.htm#0' or '2.htm'
    in both top chapter bar and bottom next/prev arrows to '2-ce.htm#0'.
    """
    for a in soup.find_all("a", href=True):
        href = a["href"].strip()
        m = CHAP_HREF_RE.match(href)
        if m:
            chap_num, anchor = m.group(1), m.group(2) or ""
            a["href"] = f"{chap_num}-ce.htm{anchor}"



WRAPPER_LINK_RE = re.compile(
    r"((?:\.\./)?(?:kj/)?\d{2}/\d+)\.htm(#[^\"'\s>]*)?",
    re.IGNORECASE,
)


def rewrite_wrapper_files() -> None:
    """
    Rewrites chapter links (e.g., kj/01/1.htm#0 -> kj/01/1-ce.htm#0)
    in the frameset and navigation index files.
    """
    wrapper_candidates = [
        BASE_DIR / "index.htm",
        BASE_DIR / "clickme.htm",
        BASE_DIR / "langs" / "_drive.htm",
        BASE_DIR / "_assets" / "_tickbox.htm",
        BASE_DIR / "drop" / "_down.htm",
        EN_DIR / "index.htm",
    ]

    for path in wrapper_candidates:
        if not path.exists():
            continue

        raw = path.read_bytes()
        enc_used = "utf-8"
        for enc in ("utf-8", "utf-8-sig", "cp950", "big5", "gb18030", "latin1"):
            try:
                content = raw.decode(enc)
                enc_used = enc
                break
            except UnicodeDecodeError:
                continue

        # Rewrite both HTML attributes and any JS string URLs pointing to kj/XX/Y.htm or XX/Y.htm
        updated, count = WRAPPER_LINK_RE.subn(
            lambda m: f"{m.group(1)}-ce.htm{m.group(2) or ''}",
            content,
        )

        if count > 0:
            # Optional: save a .bak backup once before overwriting wrapper files
            bak_path = path.with_suffix(path.suffix + ".bak")
            if not bak_path.exists():
                bak_path.write_bytes(raw)

            path.write_text(updated, encoding=enc_used)
            print(f"Updated {count} link(s) in {path.relative_to(BASE_DIR)}", flush=True)
        else:
            print(f"No chapter links matched in {path.relative_to(BASE_DIR)}", flush=True)
OVERWRITE = False  # Set to True to overwrite existing *-ce.htm files

import sys

# Avoid console encoding errors with Traditional Chinese characters on Windows
if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")


def main() -> None:
    install_dictionary_assets()
    generated = 0
    skipped = 0
    total_books = len(BOOK_MAP)

    for book_idx, (book_code, (en_abbr, zh_abbr)) in enumerate(sorted(BOOK_MAP.items()), 1):
        en_book_dir = EN_DIR / book_code
        zh_book_dir = ZH_DIR / book_code
        if not en_book_dir.exists():
            print(f"[{book_idx}/{total_books}] Book {book_code} ({en_abbr}/{zh_abbr}): missing dir, skip", flush=True)
            continue

        htm_files = sorted(
            (p for p in en_book_dir.glob("*.htm") if not p.stem.endswith("-ce")),
            key=lambda p: (0, int(p.stem)) if p.stem.isdigit() else (1, p.stem),
        )
        book_gen = 0
        book_skip = 0

        for en_file in htm_files:
            chap_num = en_file.stem
            out_file = en_book_dir / f"{chap_num}-ce.htm"
            if out_file.exists() and not OVERWRITE:
                skipped += 1
                book_skip += 1
                continue

            en_soup = read_html_soup(en_file)
            zh_map = build_zh_lookup(zh_book_dir / en_file.name)

            en_items = extract_verse_spans_and_texts(en_soup)
            if not en_items:
                continue

            prefix = f"{en_abbr}{zh_abbr} {chap_num}"

            for v_num, span, _ in en_items:
                zh_txt = zh_map.get(v_num, "")
                if not zh_txt:
                    continue

                insert_after: Tag | NavigableString = span
                for node in list(span.next_siblings):
                    if isinstance(node, Tag):
                        if node.name == "span" and "verse" in (node.get("class") or []):
                            break
                        if node.name == "br":
                            break
                        insert_after = node
                    elif isinstance(node, NavigableString):
                        insert_after = node

                append_tag = en_soup.new_tag("span", **{"class": "ce-append"})
                append_tag.string = f" [{prefix}:{v_num}] {zh_txt}"
                insert_after.insert_after(append_tag)

            rewrite_chapter_nav_links(en_soup)
            add_dictionary_to_page(en_soup, out_file)
            out_file.write_text(str(en_soup), encoding="utf-8")
            generated += 1
            book_gen += 1
            print(f"  -> wrote {out_file.name} ({len(en_items)} verses)", flush=True)

        print(
            f"[{book_idx}/{total_books}] {book_code} {en_abbr}/{zh_abbr}: "
            f"generated={book_gen}, skipped={book_skip}",
            flush=True,
        )
        rewrite_wrapper_files()
    print(f"Done. Total generated={generated}, total skipped={skipped}.", flush=True)
    print(f"Generated {generated} *-ce.htm files (skipped {skipped} existing).")

    print(f"Generated {generated} *-ce.htm files with rewritten chapter navigation links.")


if __name__ == "__main__":
    main()