BIBLE DICTIONARY TRIAL — Genesis Chapter 1
==========================================

This is a small trial of features 1 and 2:
  1. English words found in the dictionary are highlighted.
  2. Click a highlighted word (desktop) or long-press it (touch) to show its definition.

Files
-----
01/1.htm       English-only Genesis 1 sample
01/1-ce.htm    English + Chinese Genesis 1 sample
 dictionary_data.js  Dictionary data (3,964 source records)
 dictionary-reader.js  Highlighting and lookup behavior
 dictionary-reader.css Styling for highlights and definition popup

How to try it
-------------
1. Extract the ZIP while preserving the folder structure.
2. Put the `01` folder and the three dictionary files into the same parent folder.
   The chapter files retain their original ../_assets/... references, so if you
   have the original WordProject download, place `01` beside its `_assets` folder.
3. Open 01/1.htm or 01/1-ce.htm in a browser.
4. On desktop, click a highlighted word. On a touchscreen, long-press it.
   Escape, clicking elsewhere, scrolling, or the × button closes the popup.

If testing against the original full WordProject tree, use these trial chapter
files in place of the corresponding Genesis 1 files. The original chapter text
has not otherwise been rewritten. The Chinese `.ce-append` text is intentionally
excluded from highlighting; English words in the English verses are processed.

Notes
-----
- Matching is case-insensitive and whole-token. Hyphenated dictionary headwords
  are supported. It does not attempt stemming (e.g. `created` is not treated as
  `create` unless `created` itself is in the dictionary).
- This is not the SPA yet. Chapter navigation remains the original page navigation.
- The dictionary source has 3,964 rows. The definition text is taken from each
  row's `bn_word` field, as supplied in the SQLite export.
